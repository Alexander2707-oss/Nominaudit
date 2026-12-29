import { describe, expect, it } from 'vitest'
import { leerUBL } from '../src/domain/ubl'

export const facturaXml = (o: { emisor?: string; receptor?: string } = {}) => `<?xml version="1.0"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:a" xmlns:cbc="urn:b">
<cbc:ID>TEST-1</cbc:ID><cbc:UUID>${'ab'.repeat(48)}</cbc:UUID><cbc:IssueDate>2026-12-10</cbc:IssueDate><cbc:InvoiceTypeCode>01</cbc:InvoiceTypeCode><cbc:DocumentCurrencyCode>COP</cbc:DocumentCurrencyCode>
<cac:AccountingSupplierParty><cbc:AdditionalAccountID>1</cbc:AdditionalAccountID><cac:Party><cac:PartyTaxScheme><cbc:RegistrationName>Proveedor &amp; Cía Demo</cbc:RegistrationName><cbc:CompanyID schemeID="4">${o.emisor ?? '800197268'}</cbc:CompanyID><cbc:TaxLevelCode>O-13;O-15</cbc:TaxLevelCode></cac:PartyTaxScheme></cac:Party></cac:AccountingSupplierParty>
<cac:AccountingCustomerParty><cac:Party><cac:PartyTaxScheme><cbc:RegistrationName>Andina</cbc:RegistrationName><cbc:CompanyID schemeID="4">${o.receptor ?? '901482310'}</cbc:CompanyID></cac:PartyTaxScheme></cac:Party></cac:AccountingCustomerParty>
<cac:PaymentMeans><cbc:ID>2</cbc:ID><cbc:PaymentDueDate>2027-01-10</cbc:PaymentDueDate></cac:PaymentMeans>
<cac:TaxTotal><cbc:TaxAmount>19000</cbc:TaxAmount><cac:TaxSubtotal><cbc:TaxAmount>19000</cbc:TaxAmount><cac:TaxCategory><cbc:Percent>19</cbc:Percent><cac:TaxScheme><cbc:ID>01</cbc:ID></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal></cac:TaxTotal>
<cac:LegalMonetaryTotal><cbc:LineExtensionAmount>100000</cbc:LineExtensionAmount><cbc:TaxExclusiveAmount>100000</cbc:TaxExclusiveAmount><cbc:PayableAmount>119000</cbc:PayableAmount></cac:LegalMonetaryTotal>
<cac:InvoiceLine><cbc:InvoicedQuantity>2</cbc:InvoicedQuantity><cbc:LineExtensionAmount>100000</cbc:LineExtensionAmount><cac:TaxTotal><cac:TaxSubtotal><cac:TaxCategory><cbc:Percent>19</cbc:Percent></cac:TaxCategory></cac:TaxSubtotal></cac:TaxTotal><cac:Item><cbc:Description>Servicio de hosting</cbc:Description></cac:Item></cac:InvoiceLine>
</Invoice>`

describe('lector UBL 2.1', () => {
  it('lee una compra', () => {
    const { doc, tercero, avisos } = leerUBL(facturaXml(), '901482310')
    expect(doc).toMatchObject({ tipo: 'compra', folio: 'TEST-1', base: 100_000, iva: 19_000, total: 119_000, formaPago: 'credito', vence: '2027-01-10', terceroNit: '800197268' })
    expect(doc.lineas[0]).toMatchObject({ cantidad: 2, valorUnitario: 50_000, tarifaIva: 19 })
    expect(tercero).toMatchObject({ nombre: 'Proveedor & Cía Demo', regimen: 'Gran Contribuyente', autorretenedor: true, dv: 4 })
    expect(avisos).toEqual([])
  })
  it('la misma factura es venta para el emisor', () => expect(leerUBL(facturaXml(), '800197268').doc.tipo).toBe('venta'))
  it('abre un AttachedDocument', () => {
    const x = `<AttachedDocument xmlns:cac="a" xmlns:cbc="b"><cac:Attachment><cac:ExternalReference><cbc:Description><![CDATA[${facturaXml()}]]></cbc:Description></cac:ExternalReference></cac:Attachment></AttachedDocument>`
    expect(leerUBL(x, '901482310').doc.folio).toBe('TEST-1')
  })
  it('rechaza otra empresa, DTD y basura', () => {
    expect(() => leerUBL(facturaXml(), '900000000')).toThrow(/empresa activa/)
    expect(() => leerUBL('<!DOCTYPE x><Invoice/>', '1')).toThrow(/DTD/)
    expect(() => leerUBL('<Order/>', '1')).toThrow(/no soportado/)
  })
})
