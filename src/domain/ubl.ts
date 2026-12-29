import type { DetalleFiscal, Documento, LineaDocumento, Tercero, TipoDocumento, TributoLeido } from './tipos'
import { calcularDV } from './nit'
import { esFecha } from './fechas'

export interface DocumentoLeido { doc: Omit<Documento, 'id' | 'empresaId' | 'centroCosto' | 'estado'>; tercero: Tercero; avisos: string[] }

const hijos = (e: Element | undefined, nombre: string) => (e ? [...e.children].filter((c) => c.localName === nombre) : [])
/** Navega por nombre local, sin depender de los prefijos cbc/cac. */
const en = (e: Element | undefined, ...ruta: string[]): Element | undefined => ruta.reduce<Element | undefined>((x, n) => (x ? hijos(x, n)[0] : undefined), e)
const txt = (e: Element | undefined, ...ruta: string[]) => en(e, ...ruta)?.textContent?.trim() ?? ''
/** null si el campo no viene. Un texto que no es número es un error, no un cero. */
const opcional = (e: Element | undefined, ...ruta: string[]): number | null => {
  const t = txt(e, ...ruta)
  if (!t) return null
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(t)) throw new Error(`Valor no numérico en ${ruta.at(-1)}: "${t.slice(0, 30)}".`)
  return Number(t)
}
const valor = (e: Element | undefined, ...ruta: string[]) => opcional(e, ...ruta) ?? 0

const TRIBUTOS: Record<string, string> = { '01': 'IVA', '02': 'IC', '03': 'ICA', '04': 'INC', '05': 'ReteIVA', '06': 'ReteRenta', '07': 'ReteICA', '22': 'INC bolsas', '34': 'IBUA', '35': 'ICUI', ZZ: 'Otro tributo' }
const NO_FACTURA: Record<string, string> = { ApplicationResponse: 'un acuse o respuesta (ApplicationResponse), no una factura', NominaIndividual: 'una nómina electrónica, no una factura', NominaIndividualDeAjuste: 'un ajuste de nómina electrónica, no una factura' }
const MAX_XML = 5_000_000

function raiz(xml: string, donde = 'El archivo'): Element {
  // Sin DTD: evita entidades externas o expansiones en archivos de terceros.
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('El XML contiene un DTD, que no se admite por seguridad.')
  const d = new DOMParser().parseFromString(xml, 'application/xml')
  const malo = d.getElementsByTagName('parsererror')[0]
  if (!d.documentElement || malo) {
    const pos = /(?:line|línea)\D{0,12}(\d+)\D+(\d+)/i.exec(malo?.textContent ?? '') ?? /^(\d+):(\d+)/.exec(malo?.textContent?.trim() ?? '')
    throw new Error(`${donde} no es un XML válido: está mal formado${pos ? ` (línea ${pos[1]}, columna ${pos[2]})` : ''}.`)
  }
  return d.documentElement
}

/** Respeta la codificación declarada: hay facturadores que aún emiten ISO-8859-1. */
export function decodificarXml(b: ArrayBuffer): string {
  if (b.byteLength > MAX_XML) throw new Error('El archivo supera 5 MB. No parece una factura electrónica.')
  if (!b.byteLength) throw new Error('El archivo está vacío.')
  const u = new Uint8Array(b), bom = u[0] === 0xff && u[1] === 0xfe ? 'utf-16le' : u[0] === 0xfe && u[1] === 0xff ? 'utf-16be' : u[0] === 0xef && u[1] === 0xbb && u[2] === 0xbf ? 'utf-8' : ''
  const leida = /encoding\s*=\s*["']([\w-]+)["']/i.exec(new TextDecoder('latin1').decode(u.slice(0, 200)))?.[1]
  // Si la declaración se lee byte a byte, el archivo no es UTF-16 aunque lo diga: así guarda .NET sus textos.
  const declarada = /^utf-?16/i.test(leida ?? '') ? 'utf-8' : leida
  try { return new TextDecoder(bom || declarada || 'utf-8').decode(u) } catch { throw new Error(`Codificación no soportada: ${declarada}.`) }
}

/** Lee facturas, notas crédito y débito, y documentos soporte UBL 2.1 de la DIAN, sueltos o dentro de un AttachedDocument. */
export function leerUBL(xml: string, nitEmpresa: string): DocumentoLeido {
  if (xml.length > MAX_XML) throw new Error('El XML supera 5 MB. No parece una factura electrónica.')
  let r = raiz(xml.replace(/^\uFEFF/, '').trim())
  if (r.localName === 'AttachedDocument') {
    const interno = txt(r, 'Attachment', 'ExternalReference', 'Description')
    if (!interno) throw new Error('El AttachedDocument no contiene la factura.')
    r = raiz(interno.replace(/^\uFEFF/, '').trim(), 'La factura dentro del AttachedDocument')
  }
  const raizDoc = r.localName
  if (raizDoc !== 'Invoice' && raizDoc !== 'CreditNote' && raizDoc !== 'DebitNote') throw new Error(NO_FACTURA[raizDoc] ? `Este XML es ${NO_FACTURA[raizDoc]}.` : `Documento no soportado: ${raizDoc}.`)
  const credito = raizDoc === 'CreditNote', debito = raizDoc === 'DebitNote', nota = credito || debito, avisos: string[] = [], faltantes: string[] = []

  const parte = (rol: string) => {
    const p = en(r, rol, 'Party'), fiscal = en(p, 'PartyTaxScheme'), id = en(fiscal, 'CompanyID') ?? en(p, 'PartyIdentification', 'ID')
    const nit = (id?.textContent ?? '').replace(/\D/g, '')
    return { nit, dv: id?.getAttribute('schemeID') ?? '', nombre: txt(fiscal, 'RegistrationName') || txt(p, 'PartyLegalEntity', 'RegistrationName') || txt(p, 'PartyName', 'Name'), resp: txt(fiscal, 'TaxLevelCode').split(';'), natural: txt(r, rol, 'AdditionalAccountID') === '2' }
  }
  const emisor = parte('AccountingSupplierParty'), receptor = parte('AccountingCustomerParty')
  const tot = en(r, debito ? 'RequestedMonetaryTotal' : 'LegalMonetaryTotal') ?? en(r, 'LegalMonetaryTotal')
  const folio = txt(r, 'ID'), fecha = txt(r, 'IssueDate'), pagar = opcional(tot, 'PayableAmount')
  const nodosLinea = hijos(r, credito ? 'CreditNoteLine' : debito ? 'DebitNoteLine' : 'InvoiceLine')
  const obligatorios: [string, unknown][] = [['número', folio], ['fecha de emisión', fecha], ['NIT del emisor', emisor.nit], ['NIT del receptor', receptor.nit], ['total a pagar', pagar !== null], ['líneas', nodosLinea.length]]
  const ausentes = obligatorios.filter(([, v]) => !v).map(([n]) => n)
  if (ausentes.length) throw new Error(`XML incompleto: falta ${ausentes.join(', ')}.`)
  if (!esFecha(fecha)) throw new Error(`Fecha de emisión inválida: "${fecha.slice(0, 20)}".`)
  if (pagar! < 0) throw new Error('El total a pagar es negativo.')

  const codigo = txt(r, 'InvoiceTypeCode') || txt(r, 'CreditNoteTypeCode')
  const soporte = codigo === '05'
  if (emisor.nit !== nitEmpresa && receptor.nit !== nitEmpresa) throw new Error(`El documento no corresponde a la empresa activa (emisor ${emisor.nit}, receptor ${receptor.nit}).`)
  // 95 = nota de ajuste al documento soporte: el proveedor figura como emisor, pero la expide la empresa.
  const emitido = emisor.nit === nitEmpresa && !soporte && codigo !== '95'
  const otro = emitido ? receptor : emisor
  const tipo: TipoDocumento = credito ? 'nota_credito' : debito ? 'nota_debito' : soporte ? 'soporte' : emitido ? 'venta' : 'compra'

  const moneda = txt(r, 'DocumentCurrencyCode') || 'COP'
  if (moneda !== 'COP' && moneda !== 'USD') throw new Error(`Moneda no soportada: ${moneda}.`)
  const trm = moneda === 'USD' ? valor(r, 'PaymentExchangeRate', 'CalculationRate') : 1
  if (!trm) throw new Error('Documento en USD sin tasa de cambio.')
  const cop = (n: number | null) => (n === null ? null : Math.round(n * trm))

  const tributos = (nodo: string): TributoLeido[] => hijos(r, nodo).flatMap((t) => hijos(t, 'TaxSubtotal').map((s) => {
    const cod = txt(s, 'TaxCategory', 'TaxScheme', 'ID')
    return { codigo: cod, nombre: txt(s, 'TaxCategory', 'TaxScheme', 'Name') || TRIBUTOS[cod] || 'Tributo sin código', tarifa: opcional(s, 'TaxCategory', 'Percent'), base: cop(opcional(s, 'TaxableAmount')), valor: valor(s, 'TaxAmount') }
  }))
  // 01 = IVA. Otros tributos (INC 04, etc.) se avisan y no se mezclan con el IVA.
  const crudos = tributos('TaxTotal'), suma = (f: (t: TributoLeido) => boolean) => crudos.filter(f).reduce((s, t) => s + t.valor, 0)
  const iva = Math.round(suma((t) => t.codigo === '01') * trm), otros = suma((t) => t.codigo !== '01')
  const aCop = (t: TributoLeido) => ({ ...t, valor: Math.round(t.valor * trm) })
  const retenciones = tributos('WithholdingTaxTotal').map(aCop)
  if (otros) avisos.push(`Incluye otros tributos por ${Math.round(otros * trm)}: van al costo, revisa el total.`)
  if (retenciones.length) avisos.push('El XML trae retenciones informativas. El asiento usa las que calcula Nomiaudit: compáralas.')
  // El anticipo reduce lo que se paga, no el valor del documento. Algunos emisores lo informan sin restarlo: ahí no se suma.
  const bruto = valor(tot, 'LineExtensionAmount') - valor(tot, 'AllowanceTotalAmount') + valor(tot, 'ChargeTotalAmount') + otros + suma((t) => t.codigo === '01')
  const anticipo = valor(tot, 'PrepaidAmount'), restado = Math.abs(pagar! + anticipo - bruto) < Math.abs(pagar! - bruto), usd = restado ? pagar! + anticipo : pagar!
  if (anticipo) avisos.push(restado ? `Tiene anticipos por ${Math.round(anticipo * trm)}: cruza la cuenta de anticipos al pagar.` : `Informa anticipos por ${Math.round(anticipo * trm)}, pero no los resta del total. Verifica cuánto se debe pagar.`)
  const total = Math.round(usd * trm)
  if (iva > total) throw new Error('El IVA es mayor que el total del documento.')
  if (Math.abs(bruto * trm - total) > 2) avisos.push('El total a pagar no coincide con líneas, descuentos, cargos e impuestos.')

  const lineas: LineaDocumento[] = nodosLinea.map((l, i) => {
    const q = en(l, credito ? 'CreditedQuantity' : debito ? 'DebitedQuantity' : 'InvoicedQuantity'), cantidad = valor(q ? l : undefined, q?.localName ?? '') || 1
    if (!q) faltantes.push(`cantidad de la línea ${i + 1}`)
    const sub = hijos(l, 'TaxTotal').flatMap((t) => hijos(t, 'TaxSubtotal')), propio = sub.find((s) => txt(s, 'TaxCategory', 'TaxScheme', 'ID') === '01') ?? sub[0]
    return { descripcion: txt(l, 'Item', 'Description') || 'Sin descripción', cantidad, valorUnitario: (valor(l, 'LineExtensionAmount') * trm) / cantidad, tarifaIva: valor(propio, 'TaxCategory', 'Percent'), codigo: txt(l, 'Item', 'StandardItemIdentification', 'ID') || txt(l, 'Item', 'SellersItemIdentification', 'ID') || undefined, unidad: q?.getAttribute('unitCode') ?? undefined }
  })
  const uuid = en(r, 'UUID'), cufe = (uuid?.textContent ?? '').trim().toLowerCase(), esquema = uuid?.getAttribute('schemeName') ?? ''
  const codigoUnico: DetalleFiscal['codigoUnico'] = /CUDS/i.test(esquema) || soporte ? 'CUDS' : /CUDE/i.test(esquema) || nota ? 'CUDE' : 'CUFE'
  if (!cufe) faltantes.push(codigoUnico)
  if (!otro.nombre) faltantes.push('razón social')
  const medio = hijos(r, 'PaymentMeans')[0], forma = txt(medio, 'ID')
  // Sin forma de pago, una nota no puede suponer que entró dinero a caja.
  if (!forma && !credito) faltantes.push(`forma de pago (se trata como ${debito ? 'crédito' : 'contado'})`)
  if (faltantes.length) avisos.push(`El XML no trae: ${faltantes.join(', ')}.`)
  const dv = calcularDV(otro.nit)
  if (otro.dv && Number(otro.dv) !== dv) avisos.push(`El XML trae DV ${otro.dv}, el correcto es ${dv}.`)
  const ambiente = txt(r, 'ProfileExecutionID') || undefined
  if (ambiente === '2') avisos.push('Es del ambiente de pruebas de la DIAN: no se podrá contabilizar.')

  const autorizado = [...r.getElementsByTagName('*')].find((x) => x.localName === 'AuthorizedInvoices')
  const declarado = txt(autorizado, 'Prefix') || txt(r, 'AccountingSupplierParty', 'Party', 'PartyLegalEntity', 'CorporateRegistrationScheme', 'ID')
  const prefijo = declarado && folio.startsWith(declarado) ? declarado : /^(.*?)\d+$/.exec(folio)?.[1] ?? ''
  const ficha = ({ nit, dv, nombre }: typeof emisor) => ({ nit, dv, nombre })
  return {
    doc: {
      tipo, sentido: nota ? (emitido ? 'emitida' : 'recibida') : undefined,
      folio, fecha, vence: txt(medio, 'PaymentDueDate') || undefined,
      formaPago: forma === '2' || (!forma && nota) ? 'credito' : 'contado',
      terceroNit: otro.nit, lineas, base: total - iva, iva, total, moneda, valorUsd: moneda === 'USD' ? usd : undefined, trm: moneda === 'USD' ? trm : undefined,
      cufe, radian: [], origen: hijos(r, 'Note').some((n) => /DEMO \/ MOCK/.test(n.textContent ?? '')) ? 'DEMO' : 'XML', faltantes: faltantes.length ? faltantes : undefined,
      detalle: {
        prefijo, numero: folio.slice(prefijo.length), hora: txt(r, 'IssueTime') || undefined, codigoUnico, ambiente, emisor: ficha(emisor), receptor: ficha(receptor),
        subtotal: cop(opcional(tot, 'LineExtensionAmount')), baseGravable: cop(opcional(tot, 'TaxExclusiveAmount')), descuentos: cop(opcional(tot, 'AllowanceTotalAmount')), cargos: cop(opcional(tot, 'ChargeTotalAmount')), anticipos: cop(opcional(tot, 'PrepaidAmount')),
        impuestos: crudos.map(aCop), retenciones, referencia: txt(r, 'BillingReference', 'InvoiceDocumentReference', 'ID') || undefined,
      },
    },
    tercero: {
      nit: otro.nit, dv: otro.dv ? Number(otro.dv) : dv, nombre: otro.nombre || otro.nit, tipo: otro.natural ? 'natural' : 'juridica',
      // Códigos de responsabilidad del RUT: O-13 gran contribuyente, O-15 autorretenedor, O-47 Régimen Simple.
      regimen: otro.resp.includes('O-13') ? 'Gran Contribuyente' : otro.resp.includes('O-47') ? 'Simple' : 'Común',
      declarante: true, autorretenedor: otro.resp.includes('O-15'), servicioPublico: false, actividad: 'Importado de XML',
    },
    avisos,
  }
}
