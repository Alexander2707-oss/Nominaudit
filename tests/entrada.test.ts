import { beforeEach, describe, expect, it } from 'vitest'
import { borradorDeCufe, detectarEntrada, leerDetalleDian, limpiarUrl, nitDelToken, ocultarSecretos, traeClave } from '../src/domain/entrada'
import { validarPartidaDoble } from '../src/domain/asientos'
import { construirAsiento } from '../src/domain/causacion'
import { decodificarXml, leerUBL } from '../src/domain/ubl'
import { registrosExogena } from '../src/domain/reportes'
import { TIPOS_DEMO, xmlDemo } from '../src/data/xmlDemo'
import { interpretar } from '../src/agent/motor'
import { contexto, useApp } from '../src/store/app'
import { facturaXml } from './ubl.test'

const CUFE = 'ab12'.repeat(24), ENLACE = 'https://catalogo-vpfe.dian.gov.co/User/AuthToken?pk=1|2&rk=901482310&token=11111111-2222-3333-4444-555555555555'
const s = () => useApp.getState()
beforeEach(() => { s().reiniciar(); s().ajustar({ empresaId: 'andina' }) })

describe('detección de entrada', () => {
  it('distingue token, XML y CUFE', () => {
    expect(detectarEntrada(ENLACE)).toMatchObject({ tipo: 'token', ok: true })
    expect(detectarEntrada(facturaXml())).toMatchObject({ tipo: 'xml', ok: true })
    for (const t of [CUFE, CUFE.toUpperCase(), ` ${CUFE.slice(0, 40)}\n${CUFE.slice(40)} `, `CUFE: ${CUFE}`, `https://catalogo-vpfe.dian.gov.co/document/searchqr?documentkey=${CUFE}`]) expect(detectarEntrada(t), t).toMatchObject({ tipo: 'cufe', ok: true, valor: CUFE })
  })
  it('une un CUFE etiquetado que viene en dos renglones', () => {
    const partido = `CUFE: ${CUFE.slice(0, 60)}\n${CUFE.slice(60)}\nFecha: hoy`
    expect(detectarEntrada(partido)).toMatchObject({ ok: true, valor: CUFE })
    expect(leerDetalleDian(DETALLE.replace(CUFE, `${CUFE.slice(0, 60)}\n${CUFE.slice(60)}`))).toMatchObject({ cufe: CUFE, folio: 'SETP990', total: 119_000, faltantes: [] })
    expect(detectarEntrada(`CUFE: ${CUFE.slice(0, 60)}\n${CUFE.slice(61)}`).ok).toBe(false)
  })
  it('explica qué está mal', () => {
    expect(detectarEntrada(CUFE.slice(1)).mensaje).toContain('95')
    expect(detectarEntrada(`g${CUFE.slice(1)}`).mensaje).toContain('"g"')
    expect(detectarEntrada('hola').tipo).toBe('desconocido')
    expect(detectarEntrada('').ok).toBe(false)
    expect(detectarEntrada(ENLACE.replace('&rk=901482310', '')).mensaje).toContain('rk')
  })
  it('rechaza enlaces que imitan a la DIAN', () => {
    for (const h of ['catalogo-vpfe.dian.gov.co.malo.com', 'catalogo-vpfe-dian.gov.co', 'malo.com']) expect(detectarEntrada(ENLACE.replace('catalogo-vpfe.dian.gov.co', h)), h).toMatchObject({ tipo: 'token', ok: false })
    expect(detectarEntrada(ENLACE.replace('https', 'http')).ok).toBe(false)
  })
  it('distingue parámetros corrientes de credenciales', () => {
    const u = 'https://www.dian.gov.co/buscar?author=garcia&code=12&palabraclave=iva'
    expect(limpiarUrl(u)).toBe(u)
    for (const q of ['code=x1&state=2', 'access_token=x1', 'oauth_verifier=x1', 'authorization=x1', 'PHPSESSID=x1', 'clave=x1']) expect(limpiarUrl(`https://www.dian.gov.co/?${q}`), q).not.toContain('x1')
    s().crearTarea({ tipo: 'navegar', titulo: 'a', ref: u })
    expect(s().tareas[0]).toMatchObject({ ref: u, resultado: expect.not.stringContaining('credenciales') })
    s().crearTarea({ tipo: 'navegar', titulo: 'b', ref: 'https://www.dian.gov.co/?token=x1' })
    expect(s().tareas[0]).toMatchObject({ estado: 'Error', resultado: expect.stringContaining('credenciales') })
  })
  it('reconoce órdenes con contraseñas y no estorba a las demás', () => {
    for (const t of ['escribe "MiClave#2026" en contraseña', 'abre dian.gov.co y luego escribe abc en el campo Clave', 'ingresa 1234 como PIN', 'mi contraseña es abc123', 'clave: abc123']) expect(traeClave(t), t).toBe(true)
    for (const t of ['escribe "900123" en el campo NIT', '¿Qué es la clave técnica de facturación?', 'la clave es conciliar primero', 'causar EA-4021']) expect(traeClave(t), t).toBe(false)
  })
  it('nunca deja el token a la vista', () => {
    expect(nitDelToken(ENLACE)).toBe('901482310')
    expect(limpiarUrl(ENLACE)).not.toMatch(/1111|901482310/)
    expect(ocultarSecretos(`mira ${ENLACE} ya`)).not.toContain('1111')
    expect(limpiarUrl('https://www.dian.gov.co/x?a=1')).toBe('https://www.dian.gov.co/x?a=1')
    const id = s().crearTarea({ tipo: 'navegar', titulo: `Leer ${ENLACE}`, ref: ENLACE })
    expect(JSON.stringify([s().tareas.find((t) => t.id === id), s().bitacora])).not.toContain('1111')
  })
})

describe('XML', () => {
  it('extrae el detalle fiscal', () => {
    const { doc } = leerUBL(facturaXml(), '901482310')
    expect(doc.detalle).toMatchObject({ prefijo: 'TEST-', numero: '1', codigoUnico: 'CUFE', emisor: { nit: '800197268', nombre: 'Proveedor & Cía Demo' }, receptor: { nit: '901482310' }, subtotal: 100_000, baseGravable: 100_000, descuentos: null, retenciones: [] })
    expect(doc.detalle!.impuestos).toEqual([{ codigo: '01', nombre: 'IVA', tarifa: 19, base: null, valor: 19_000 }])
  })
  it('informa XML roto, incompleto o de otro tipo', () => {
    const e = (x: string) => () => leerUBL(x, '901482310')
    expect(e(facturaXml().replace('</cbc:ID>', ''))).toThrow(/mal formado/)
    expect(e(facturaXml().replace('<cbc:IssueDate>2026-12-10</cbc:IssueDate>', ''))).toThrow(/falta fecha de emisión/)
    expect(e(facturaXml().replace('2026-12-10', '2026-13-40'))).toThrow(/Fecha/)
    expect(e(facturaXml().replace('119000', 'mucho'))).toThrow(/no numérico/)
    expect(e('<ApplicationResponse/>')).toThrow(/acuse/)
  })
  it('avisa lo que falta sin inventarlo', () => {
    const { doc, avisos } = leerUBL(facturaXml().replace(/<cbc:UUID>.*<\/cbc:UUID>/, ''), '901482310')
    expect(doc.cufe).toBe('')
    expect(avisos.join()).toContain('CUFE')
  })
  it('lee retenciones informadas y codificación ISO-8859-1', () => {
    const x = facturaXml().replace('<cac:LegalMonetaryTotal>', '<cac:WithholdingTaxTotal><cbc:TaxAmount>4000</cbc:TaxAmount><cac:TaxSubtotal><cbc:TaxableAmount>100000</cbc:TaxableAmount><cbc:TaxAmount>4000</cbc:TaxAmount><cac:TaxCategory><cbc:Percent>4</cbc:Percent><cac:TaxScheme><cbc:ID>06</cbc:ID></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal></cac:WithholdingTaxTotal><cac:LegalMonetaryTotal>')
    expect(leerUBL(x, '901482310').doc.detalle!.retenciones).toEqual([{ codigo: '06', nombre: 'ReteRenta', tarifa: 4, base: 100_000, valor: 4000 }])
    const latino = facturaXml().replace('<?xml version="1.0"?>', '<?xml version="1.0" encoding="ISO-8859-1"?>')
    expect(decodificarXml(Uint8Array.from(latino, (c) => c.charCodeAt(0)).buffer)).toContain('Cía Demo')
  })
  it('acepta la codificación mal declarada de .NET y decimales sin cero inicial', () => {
    const net = facturaXml().replace('<?xml version="1.0"?>', '<?xml version="1.0" encoding="utf-16"?>'), leer = (b: Uint8Array) => leerUBL(decodificarXml(b.buffer as ArrayBuffer), '901482310').doc.detalle!.emisor.nombre
    expect(leer(new TextEncoder().encode(net))).toBe('Proveedor & Cía Demo')
    expect(leer(new TextEncoder().encode(`\uFEFF${net.replace('utf-16', 'ISO-8859-1')}`))).toBe('Proveedor & Cía Demo')
    expect(leer(new Uint8Array(Uint16Array.from(`\uFEFF${net}`, (c) => c.charCodeAt(0)).buffer))).toBe('Proveedor & Cía Demo')
    expect(leerUBL(facturaXml().replace('<cbc:PayableAmount', '<cbc:AllowanceTotalAmount>.00</cbc:AllowanceTotalAmount><cbc:PayableAmount'), '901482310').doc.total).toBe(119_000)
  })
  it('suma el anticipo solo si el emisor lo restó', () => {
    const con = (pagar: number) => leerUBL(facturaXml().replace(/(<cbc:PayableAmount[^>]*>)119000/, `<cbc:PrepaidAmount>50000</cbc:PrepaidAmount>$1${pagar}`), '901482310')
    expect(con(69_000).doc).toMatchObject({ total: 119_000, base: 100_000 })
    expect(con(119_000).doc).toMatchObject({ total: 119_000, base: 100_000 })
    expect(con(119_000).avisos.join()).toContain('no los resta')
  })
  it('todo tipo de documento DEMO se importa y su asiento cuadra', () => {
    const { empresa: e, terceros } = contexto(s()), t = terceros.find((x) => x.nit === '999000104')!
    for (const [tipo] of TIPOS_DEMO) for (const contenedor of [false, true]) {
      const r = s().importarXml([{ nombre: 'x', texto: xmlDemo(tipo, e, t, s().fechaCorte, contenedor ? 1 : 2, contenedor) }])[0]
      expect(r.ok, `${tipo}: ${r.mensaje}`).toBe(true)
      const d = s().documentos[0]
      expect(d).toMatchObject({ tipo, origen: 'DEMO' })
      expect(validarPartidaDoble(construirAsiento(d, e, t, d.cuenta!).lineas).ok).toBe(true)
      expect(s().contabilizar(d.id).mensaje).toContain('contabilizado')
    }
  })
  it('nota débito: recibida aumenta el gasto, emitida aumenta el ingreso', () => {
    const { empresa: e, terceros } = contexto(s()), t = terceros.find((x) => x.nit === '999000104')!, x = xmlDemo('nota_debito', e, t, '2026-12-20', 9)
    const recibida = { ...leerUBL(x, e.nit).doc, id: 'a', empresaId: e.id, estado: 'Pendiente' as const, centroCosto: '' }
    expect(construirAsiento(recibida, e, t, '513520').lineas.find((l) => l.cuenta === '513520')!.debito).toBe(180_000)
    expect(construirAsiento({ ...recibida, sentido: 'emitida' }, e, t, '413595').lineas.find((l) => l.cuenta === '413595')!.credito).toBe(180_000)
  })
})

describe('nota débito', () => {
  const partes = () => { const { empresa: e, terceros } = contexto(s()); return { e, t: terceros.find((x) => x.nit === '999000104')! } }
  it('emitida sin forma de pago va a clientes, no a caja', () => {
    const { e, t } = partes(), xml = xmlDemo('nota_debito', e, t, '2026-12-20', 9)
    // Se invierten las partes para que la empresa activa sea la emisora.
    const rol = (x: string) => x.replaceAll('AccountingSupplierParty', '#').replaceAll('AccountingCustomerParty', 'AccountingSupplierParty').replaceAll('#', 'AccountingCustomerParty')
    const { doc, avisos } = leerUBL(rol(xml).replace(/<cac:PaymentMeans>[\s\S]*?<\/cac:PaymentMeans>/, ''), e.nit)
    expect(doc).toMatchObject({ sentido: 'emitida', formaPago: 'credito' })
    expect(avisos.join()).toContain('forma de pago')
    const l = construirAsiento({ ...doc, id: 'a', empresaId: e.id, estado: 'Pendiente', centroCosto: '' }, e, t, '413595').lineas
    expect(l[0]).toMatchObject({ cuenta: '130505' })
  })
  it('recibida entra a la exógena 1001 y reversarla no borra otras compras', () => {
    const { e, t } = partes(), rango = { desde: '2026-01-01', hasta: '2026-12-31' }
    const valor = () => registrosExogena(contexto(s()).asientos, s().terceros, '1001', rango).filter((x) => x.nit === t.nit).reduce((a, x) => a + x.valor, 0), antes = valor()
    s().importarXml([{ nombre: 'x', texto: xmlDemo('nota_debito', e, t, s().fechaCorte, 9) }])
    expect(s().contabilizar(s().documentos[0].id).ok).toBe(true)
    const a = s().asientos.at(-1)!
    expect(a.tipo).toBe('ND')
    expect(valor()).toBe(antes + s().documentos[0].base)
    s().reversarAsiento(a.id)
    expect(valor()).toBe(antes)
  })
})

const DETALLE = `Factura electrónica\nCUFE: ${CUFE}\nFactura Electrónica\nSerie: SETP\nFolio: 990\nFecha de emisión de la factura Electrónica: 10-12-2026\nDATOS DEL EMISOR\nNIT: 800197268\nNombre: Proveedor Demo\nDATOS DEL RECEPTOR\nNIT: 901482310\nNombre: Andina\nTOTALES E IMPUESTOS\nIVA: $19.000\nTotal: $119.000\nEventos de la factura electrónica`
describe('CUFE', () => {
  it('lee el detalle copiado de la DIAN', () => expect(leerDetalleDian(DETALLE)).toMatchObject({ folio: 'SETP990', fecha: '2026-12-10', emisor: { nit: '800197268', nombre: 'Proveedor Demo' }, receptor: { nit: '901482310' }, iva: 19_000, total: 119_000, faltantes: [] }))
  it('dice qué falta y no crea el borrador', () => {
    const l = leerDetalleDian(DETALLE.replace('Total: $119.000', ''))!
    expect(l.faltantes).toEqual(['total'])
    expect(() => borradorDeCufe(l, '901482310')).toThrow(/no trae: total/)
    expect(() => borradorDeCufe(leerDetalleDian(DETALLE)!, '1')).toThrow(/empresa activa/)
  })
  it('el borrador no se contabiliza hasta cargar su XML', () => {
    const r = s().registrarLectura(leerDetalleDian(DETALLE)!)
    expect(r.ok).toBe(true)
    expect(s().contabilizar(r.id!).mensaje).toContain('Carga el XML')
    expect(s().registrarLectura(leerDetalleDian(DETALLE)!).ok).toBe(false)
    const xml = facturaXml().replace('ab'.repeat(48), CUFE).replace('TEST-1', 'SETP990')
    expect(s().importarXml([{ nombre: 'x', texto: xml }])[0].ok).toBe(true)
    expect(s().documentos.filter((d) => d.cufe === CUFE)).toHaveLength(1)
    expect(s().documentos[0].origen).toBe('XML')
  })
  it('una orden con CUFE busca primero en la app', () => {
    const c = contexto(s()), d = c.documentos[2]
    expect(interpretar(`revisa ${d.cufe}`, c)).toMatchObject({ tipo: 'causar', ref: d.id })
    expect(interpretar(CUFE, c)).toMatchObject({ tipo: 'cufe', ref: CUFE })
  })
})
