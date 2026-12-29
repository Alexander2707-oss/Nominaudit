/** XML UBL 2.1 de ejemplo. DEMO / MOCK: terceros, valores y CUFE son ficticios. */
import type { Empresa, Tercero, TipoDocumento } from '../domain/tipos'
import { calcularDV } from '../domain/nit'
import { cufeDemo } from './demo'

const x = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
export const TIPOS_DEMO: [TipoDocumento, string][] = [['compra', 'Factura de compra'], ['venta', 'Factura de venta'], ['nota_credito', 'Nota crédito'], ['nota_debito', 'Nota débito'], ['soporte', 'Documento soporte']]

export function xmlDemo(tipo: TipoDocumento, e: Empresa, t: Tercero, fecha: string, consecutivo: number, contenedor = false): string {
  const raiz = tipo === 'nota_credito' ? 'CreditNote' : tipo === 'nota_debito' ? 'DebitNote' : 'Invoice'
  const cant = { CreditNote: 'CreditedQuantity', DebitNote: 'DebitedQuantity', Invoice: 'InvoicedQuantity' }[raiz], tot = raiz === 'DebitNote' ? 'RequestedMonetaryTotal' : 'LegalMonetaryTotal'
  const folio = `DEMO${consecutivo}`, base = raiz === 'Invoice' ? 1_250_000 : 180_000, iva = tipo === 'soporte' ? 0 : Math.round(base * 0.19), pct = iva ? 19 : 0
  const parte = (rol: string, n: { nit: string; nombre: string }) => `<cac:${rol}><cbc:AdditionalAccountID>1</cbc:AdditionalAccountID><cac:Party><cac:PartyTaxScheme><cbc:RegistrationName>${x(n.nombre)}</cbc:RegistrationName><cbc:CompanyID schemeID="${calcularDV(n.nit)}" schemeName="31">${n.nit}</cbc:CompanyID><cbc:TaxLevelCode>R-99-PN</cbc:TaxLevelCode></cac:PartyTaxScheme></cac:Party></cac:${rol}>`
  const yo = { nit: e.nit, nombre: e.nombre }, [emisor, receptor] = tipo === 'venta' ? [yo, t] : [t, yo]
  const impuesto = `<cac:TaxTotal><cbc:TaxAmount currencyID="COP">${iva}</cbc:TaxAmount><cac:TaxSubtotal><cbc:TaxableAmount currencyID="COP">${base}</cbc:TaxableAmount><cbc:TaxAmount currencyID="COP">${iva}</cbc:TaxAmount><cac:TaxCategory><cbc:Percent>${pct}</cbc:Percent><cac:TaxScheme><cbc:ID>01</cbc:ID><cbc:Name>IVA</cbc:Name></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal></cac:TaxTotal>`
  const doc = `<?xml version="1.0" encoding="UTF-8"?>
<!-- DEMO / MOCK: documento ficticio sin validez fiscal -->
<${raiz} xmlns="urn:oasis:names:specification:ubl:schema:xsd:${raiz}-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
<cbc:ID>${folio}</cbc:ID><cbc:UUID schemeName="${raiz === 'Invoice' ? (tipo === 'soporte' ? 'CUDS' : 'CUFE') : 'CUDE'}-SHA384">${cufeDemo(`${consecutivo}${tipo.slice(-5)}${e.nit}`)}</cbc:UUID><cbc:IssueDate>${fecha}</cbc:IssueDate>
${raiz === 'Invoice' ? `<cbc:InvoiceTypeCode>${tipo === 'soporte' ? '05' : '01'}</cbc:InvoiceTypeCode>` : ''}<cbc:Note>DEMO / MOCK</cbc:Note><cbc:DocumentCurrencyCode>COP</cbc:DocumentCurrencyCode>
${parte('AccountingSupplierParty', emisor)}
${parte('AccountingCustomerParty', receptor)}
<cac:PaymentMeans><cbc:ID>1</cbc:ID><cbc:PaymentMeansCode>10</cbc:PaymentMeansCode></cac:PaymentMeans>
${impuesto}
<cac:${tot}><cbc:LineExtensionAmount currencyID="COP">${base}</cbc:LineExtensionAmount><cbc:TaxExclusiveAmount currencyID="COP">${base}</cbc:TaxExclusiveAmount><cbc:PayableAmount currencyID="COP">${base + iva}</cbc:PayableAmount></cac:${tot}>
<cac:${raiz}Line><cbc:ID>1</cbc:ID><cbc:${cant} unitCode="94">1</cbc:${cant}><cbc:LineExtensionAmount currencyID="COP">${base}</cbc:LineExtensionAmount>${impuesto}<cac:Item><cbc:Description>Servicio de hosting (DEMO)</cbc:Description></cac:Item></cac:${raiz}Line>
</${raiz}>`
  return contenedor ? `<?xml version="1.0" encoding="UTF-8"?>\n<AttachedDocument xmlns:cac="urn:a" xmlns:cbc="urn:b"><cac:Attachment><cac:ExternalReference><cbc:Description><![CDATA[${doc}]]></cbc:Description></cac:ExternalReference></cac:Attachment></AttachedDocument>` : doc
}
