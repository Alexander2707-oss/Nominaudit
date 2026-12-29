import type { Documento, LineaDocumento, Tercero, TipoDocumento } from './tipos'
import { calcularDV } from './nit'

export interface DocumentoLeido { doc: Omit<Documento, 'id' | 'empresaId' | 'centroCosto' | 'estado'>; tercero: Tercero; avisos: string[] }

const hijos = (e: Element, nombre: string) => [...e.children].filter((c) => c.localName === nombre)
/** Navega por nombre local, sin depender de los prefijos cbc/cac. */
const en = (e: Element | undefined, ...ruta: string[]): Element | undefined => ruta.reduce<Element | undefined>((x, n) => (x ? hijos(x, n)[0] : undefined), e)
const txt = (e: Element | undefined, ...ruta: string[]) => en(e, ...ruta)?.textContent?.trim() ?? ''
const valor = (e: Element | undefined, ...ruta: string[]) => Number(txt(e, ...ruta) || 0)

function raiz(xml: string): Element {
  // Sin DTD: evita entidades externas o expansiones en archivos de terceros.
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('El XML contiene un DTD, que no se admite por seguridad.')
  const d = new DOMParser().parseFromString(xml, 'application/xml')
  if (!d.documentElement || d.getElementsByTagName('parsererror').length) throw new Error('El archivo no es un XML válido.')
  return d.documentElement
}

/** Lee facturas, notas crédito y documentos soporte UBL 2.1 de la DIAN, sueltos o dentro de un AttachedDocument. */
export function leerUBL(xml: string, nitEmpresa: string): DocumentoLeido {
  let r = raiz(xml.trim().replace(/^﻿/, ''))
  if (r.localName === 'AttachedDocument') {
    const interno = txt(r, 'Attachment', 'ExternalReference', 'Description')
    if (!interno) throw new Error('El AttachedDocument no contiene la factura.')
    r = raiz(interno)
  }
  if (r.localName !== 'Invoice' && r.localName !== 'CreditNote') throw new Error(`Documento no soportado: ${r.localName}.`)
  const nota = r.localName === 'CreditNote', avisos: string[] = []

  const parte = (rol: string) => {
    const p = en(r, rol, 'Party'), fiscal = en(p, 'PartyTaxScheme'), id = en(fiscal, 'CompanyID') ?? en(p, 'PartyIdentification', 'ID')
    const nit = (id?.textContent ?? '').replace(/\D/g, '')
    return { nit, dv: id?.getAttribute('schemeID') ?? '', nombre: txt(fiscal, 'RegistrationName') || txt(p, 'PartyLegalEntity', 'RegistrationName') || txt(p, 'PartyName', 'Name') || nit, resp: txt(fiscal, 'TaxLevelCode').split(';'), natural: txt(r, rol, 'AdditionalAccountID') === '2' }
  }
  const emisor = parte('AccountingSupplierParty'), receptor = parte('AccountingCustomerParty')
  const codigo = txt(r, 'InvoiceTypeCode')
  const soporte = codigo === '05'
  if (emisor.nit !== nitEmpresa && receptor.nit !== nitEmpresa) throw new Error(`El documento no corresponde a la empresa activa (emisor ${emisor.nit || '?'}, receptor ${receptor.nit || '?'}).`)
  const emitido = emisor.nit === nitEmpresa && !soporte
  const otro = emitido ? receptor : emisor
  const tipo: TipoDocumento = nota ? 'nota_credito' : soporte ? 'soporte' : emitido ? 'venta' : 'compra'

  const moneda = txt(r, 'DocumentCurrencyCode') || 'COP'
  if (moneda !== 'COP' && moneda !== 'USD') throw new Error(`Moneda no soportada: ${moneda}.`)
  const trm = moneda === 'USD' ? valor(r, 'PaymentExchangeRate', 'CalculationRate') : 1
  if (!trm) throw new Error('Documento en USD sin tasa de cambio.')

  const tot = en(r, 'LegalMonetaryTotal')
  const usd = valor(tot, 'PayableAmount')
  // 01 = IVA. Otros tributos (INC 04, etc.) se avisan y no se mezclan con el IVA.
  let iva = 0, otros = 0
  for (const t of hijos(r, 'TaxTotal')) for (const s of hijos(t, 'TaxSubtotal')) {
    const v = valor(s, 'TaxAmount')
    if (txt(s, 'TaxCategory', 'TaxScheme', 'ID') === '01') iva += v
    else otros += v
  }
  iva = Math.round(iva * trm)
  if (otros) avisos.push(`Incluye otros tributos por ${Math.round(otros * trm)}: van al costo, revisa el total.`)
  const total = Math.round(usd * trm)
  const esperado = (valor(tot, 'LineExtensionAmount') - valor(tot, 'AllowanceTotalAmount') + valor(tot, 'ChargeTotalAmount') + otros) * trm + iva
  if (Math.abs(esperado - total) > 2) avisos.push('El total a pagar no coincide con líneas, descuentos, cargos e impuestos.')

  const lineas: LineaDocumento[] = hijos(r, nota ? 'CreditNoteLine' : 'InvoiceLine').map((l) => {
    const cantidad = valor(l, nota ? 'CreditedQuantity' : 'InvoicedQuantity') || 1
    const sub = en(l, 'TaxTotal', 'TaxSubtotal')
    return { descripcion: txt(l, 'Item', 'Description') || 'Sin descripción', cantidad, valorUnitario: (valor(l, 'LineExtensionAmount') * trm) / cantidad, tarifaIva: valor(sub, 'TaxCategory', 'Percent') }
  })
  const medio = hijos(r, 'PaymentMeans')[0]
  const dv = otro.nit ? calcularDV(otro.nit) : null
  if (otro.dv && dv !== null && Number(otro.dv) !== dv) avisos.push(`El XML trae DV ${otro.dv}, el correcto es ${dv}.`)
  return {
    doc: {
      tipo, sentido: nota ? (emitido ? 'emitida' : 'recibida') : undefined,
      folio: txt(r, 'ID'), fecha: txt(r, 'IssueDate'), vence: txt(medio, 'PaymentDueDate') || undefined,
      formaPago: txt(medio, 'ID') === '2' ? 'credito' : 'contado',
      terceroNit: otro.nit, lineas, base: total - iva, iva, total, moneda, valorUsd: moneda === 'USD' ? usd : undefined, trm: moneda === 'USD' ? trm : undefined,
      cufe: txt(r, 'UUID'), radian: [], origen: 'XML',
    },
    tercero: {
      nit: otro.nit, dv: otro.dv ? Number(otro.dv) : dv, nombre: otro.nombre, tipo: otro.natural ? 'natural' : 'juridica',
      // Códigos de responsabilidad del RUT: O-13 gran contribuyente, O-15 autorretenedor, O-47 Régimen Simple.
      regimen: otro.resp.includes('O-13') ? 'Gran Contribuyente' : otro.resp.includes('O-47') ? 'Simple' : 'Común',
      declarante: true, autorretenedor: otro.resp.includes('O-15'), servicioPublico: false, actividad: 'Importado de XML',
    },
    avisos,
  }
}
