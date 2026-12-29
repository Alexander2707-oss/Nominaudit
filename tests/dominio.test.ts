import { describe, expect, it } from 'vitest'
import { calcularDV, formatoNit, validarNit } from '../src/domain/nit'
import { aMiles, cop, parseValor } from '../src/domain/dinero'
import { C, D, reversar, validarPartidaDoble } from '../src/domain/asientos'
import { P, enUvt, sancionMinima } from '../src/domain/parametros'
import { ajusteDiferenciaCambio, auditarDocumento, calcularImpuestos, construirAsiento, sugerirCuenta } from '../src/domain/causacion'
import { interesMora, liquidarMora, mesesFraccion, sancionExtemporaneidad } from '../src/domain/liquidadores'
import { calendario, periodoIva, periodoMes, vencimiento } from '../src/domain/calendario'
import { asientoGastoBancario, cruzar, parseExtracto, registrosDeCuenta } from '../src/domain/conciliacion'
import { asientoNomina, liquidar, resumenNomina } from '../src/domain/nomina'
import { asientoImportacion, cuentaRestobar, entradaPromedio, interpretarOrden, liquidarEstadia, liquidarImportacion, liquidarPH, salida, totalizarPos, trasladar } from '../src/domain/operaciones'
import { balanceGeneral, certificadosRetencion, estadoResultados, form300, form350, registrosExogena, xmlExogena } from '../src/domain/reportes'
import { EMPRESAS, TERCEROS, crearDocumento, datosDemo } from '../src/data/demo'

const [andina, dental, cafe] = EMPRESAS
const t = (nit: string) => TERCEROS.find((x) => x.nit === nit)!
const doc = (o: object) => crearDocumento({ empresaId: 'andina', tipo: 'compra', folio: 'X-1', fecha: '2026-12-10', terceroNit: '999000102', lineas: [], municipio: 'Bogotá D.C.', radian: ['030', '032'], ...o } as Parameters<typeof crearDocumento>[0])
const linea = (descripcion: string, v: number, tarifaIva = 19) => [{ descripcion, cantidad: 1, valorUnitario: v, tarifaIva }]

describe('NIT', () => {
  it('calcula DV conocidos', () => {
    expect(calcularDV('800197268')).toBe(4) // DIAN
    expect(calcularDV('899999068')).toBe(1) // Ecopetrol
  })
  it('acepta y rechaza', () => {
    expect(validarNit('800.197.268-4').ok).toBe(true)
    expect(validarNit('800197268-5').mensaje).toContain('es 4')
    expect(validarNit('hola').ok).toBe(false)
    expect(formatoNit('800197268', 4)).toBe('800.197.268-4')
  })
})

describe('dinero', () => {
  it('formatea y lee', () => {
    expect(cop(-1234567)).toBe('-$ 1.234.567')
    expect([parseValor('$ 1.234.567,89'), parseValor('1,234,567.89'), parseValor('45.000'), parseValor('9.66'), parseValor('-412.800')]).toEqual([1234567.89, 1234567.89, 45000, 9.66, -412800])
    expect(parseValor('abc')).toBeNaN()
    expect(aMiles(1499)).toBe(1000)
  })
})

describe('partida doble', () => {
  const buenas = [D('513530', 100, 'a'), C('233550', 100, 'b')]
  it('acepta lo cuadrado y rechaza lo demás', () => {
    expect(validarPartidaDoble(buenas).ok).toBe(true)
    expect(validarPartidaDoble([D('513530', 100, 'a'), C('233550', 99, 'b')]).diferencia).toBe(1)
    expect(validarPartidaDoble([D('999999', 100, 'a'), C('233550', 100, 'b')]).ok).toBe(false)
    expect(validarPartidaDoble([D('513530', -5, 'a'), C('233550', -5, 'b')]).ok).toBe(false)
    expect(validarPartidaDoble([]).ok).toBe(false)
    expect(validarPartidaDoble(buenas, { fecha: '2026-10-31', bloqueadoHasta: '2026-10-31' }).ok).toBe(false)
  })
  it('la reversión también cuadra', () => expect(validarPartidaDoble(reversar(buenas)).ok).toBe(true))
})

describe('retenciones', () => {
  it('compras: aplica 2,5% desde 10 UVT', () => {
    const justo = doc({ lineas: linea('mercancía', enUvt(10)) }), bajo = doc({ lineas: linea('mercancía', enUvt(10) - 1) })
    expect(calcularImpuestos(justo, andina, t('999000102'), '143505').reteFuente).toBe(Math.round(enUvt(10) * 0.025))
    expect(calcularImpuestos(bajo, andina, t('999000102'), '143505').reteFuente).toBe(0)
  })
  it('servicios públicos, Simple y autorretenedor no se retienen', () => {
    expect(calcularImpuestos(doc({ lineas: linea('energía', 2_890_500, 0) }), andina, t('999000101'), '513530').reteFuente).toBe(0)
    expect(calcularImpuestos(doc({ lineas: linea('papel', 9e6) }), andina, t('999000107'), '519530').reteFuente).toBe(0)
    expect(calcularImpuestos(doc({ lineas: linea('internet', 9e6) }), andina, t('999000104'), '513535').reteFuente).toBe(0)
  })
  it('una empresa del Simple no practica retención de renta', () => expect(calcularImpuestos(doc({ lineas: linea('resina', 9e6) }), dental, t('999000301'), '143505').reteFuente).toBe(0))
  it('solo el Gran Contribuyente practica ReteIVA', () => {
    const d = doc({ lineas: linea('publicidad', 4_200_000) })
    expect(calcularImpuestos(d, cafe, t('999000108'), '523560').reteIva).toBe(Math.round(d.iva * 0.15))
    expect(calcularImpuestos(d, andina, t('999000108'), '523560').reteIva).toBe(0)
  })
  it('honorarios 11% a persona jurídica', () => expect(calcularImpuestos(doc({ lineas: linea('revisoría', 3_200_000) }), andina, t('999000106'), '511030').reteFuente).toBe(352_000))
})

describe('causación', () => {
  it('la regla de la empresa manda sobre el diccionario', () => {
    const d = doc({ lineas: linea('Energía solar', 1e6) })
    expect(sugerirCuenta(d, andina, t('999000101'), [{ id: '1', patron: 'energía', cuenta: '513595', nota: '' }], [])).toMatchObject({ cuenta: '513595', confianza: 99 })
    expect(sugerirCuenta(d, andina, t('999000101'), [], []).cuenta).toBe('513530')
    expect(sugerirCuenta(doc({ lineas: linea('zzz', 1) }), andina, undefined, [], []).confianza).toBeLessThan(80)
  })
  it('detecta acuse faltante, CUFE inválido, duplicado y total errado', () => {
    const d = doc({ lineas: linea('x', 1e6), radian: [], cufe: 'abc', total: 1 }), dup = { ...d, id: 'otro' }
    const cod = auditarDocumento(d, andina, t('999000102'), [d, dup], '2026-12-29').map((h) => h.codigo)
    expect(cod).toEqual(expect.arrayContaining(['RADIAN', 'CUFE', 'DUPLICADO', 'TOTAL']))
  })
  it('diferencia en cambio cuadra en ambos sentidos', () => {
    const sube = ajusteDiferenciaCambio(420, 1_617_000, 3900, 'x'), baja = ajusteDiferenciaCambio(420, 1_617_000, 3800, 'x')
    expect([sube.diferencia, baja.diferencia]).toEqual([21_000, -21_000])
    expect(validarPartidaDoble(sube.lineas).ok && validarPartidaDoble(baja.lineas).ok).toBe(true)
    expect(ajusteDiferenciaCambio(420, 1_617_000, 3850, 'x').lineas).toEqual([])
  })
})

describe('datos demo', () => {
  const g = datosDemo()
  it('todos los asientos cuadran', () => {
    for (const a of g.asientos) expect(validarPartidaDoble(a.lineas), `${a.id} ${a.descripcion}`).toMatchObject({ ok: true, diferencia: 0 })
  })
  it('todo documento demo propone un asiento cuadrado', () => {
    for (const d of g.documentos) {
      const e = g.empresas.find((x) => x.id === d.empresaId)!
      expect(validarPartidaDoble(construirAsiento(d, e, t(d.terceroNit), d.cuenta ?? '519595').lineas), d.id).toMatchObject({ ok: true })
    }
  })
  it('el balance cuadra y bancos no queda negativo', () => {
    for (const e of g.empresas) {
      const as = g.asientos.filter((a) => a.empresaId === e.id), b = balanceGeneral(as, '2026-12-31')
      expect(b.cuadra).toBe(true)
      for (const c of e.bancos) expect(c.saldoInicialExtracto, `${e.id} ${c.banco}`).toBeGreaterThan(0)
      expect(estadoResultados(as, { desde: '2026-07-01', hasta: '2026-12-31' }).totalIngresos).toBeGreaterThan(0)
    }
  })
  it('los formularios ignoran los pagos del impuesto', () => {
    const as = g.asientos.filter((a) => a.empresaId === 'andina')
    const f = form300(as, periodoIva('Bimestral', '2026-12-29'))
    expect(f.ivaGenerado).toBe(aMiles((141 + 96) * 1e6 * 0.19))
    expect(f.saldoPagar - f.saldoFavor).toBe(f.ivaGenerado - f.ivaDescontable - f.reteIvaAFavor)
    const r = form350(as, periodoMes('2026-12-29'))
    expect(r.conceptos.every((c) => c.valor > 0)).toBe(true)
  })
  it('certificados y exógena salen del libro', () => {
    const as = g.asientos.filter((a) => a.empresaId === 'andina'), r = { desde: '2026-01-01', hasta: '2026-12-31' }
    expect(certificadosRetencion(as, TERCEROS, r)[0].total).toBeGreaterThan(0)
    const regs = registrosExogena(as, TERCEROS, '1001', r), xml = xmlExogena(andina, '1001', regs, 2026, '2026-12-29')
    expect(new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagName('reg').length).toBe(regs.length)
    expect(regs.length).toBeGreaterThan(1)
  })
})

describe('liquidadores', () => {
  it('sanción mínima y tope', () => {
    expect(sancionMinima()).toBe(524_000)
    expect(sancionExtemporaneidad({ impuesto: 18_420_000, meses: 1 }).valor).toBe(921_000)
    expect(sancionExtemporaneidad({ impuesto: 1_000_000, meses: 1 })).toMatchObject({ valor: 524_000, aplicaMinima: true })
    expect(sancionExtemporaneidad({ impuesto: 1e8, meses: 40 }).tarifa).toBe(100)
    expect(sancionExtemporaneidad({ impuesto: 1e8, meses: 40, emplazado: true }).tarifa).toBe(200)
  })
  it('meses o fracción', () => {
    expect([mesesFraccion('2027-01-26', '2027-01-26'), mesesFraccion('2027-01-26', '2027-01-27'), mesesFraccion('2027-01-26', '2027-02-26'), mesesFraccion('2027-01-26', '2027-02-27')]).toEqual([0, 1, 1, 2])
  })
  it('interés simple diario', () => {
    expect(interesMora(1_000_000, 365)).toBe(Math.round(1_000_000 * P.tasaMora / 100))
    expect(liquidarMora({ impuesto: 1e6, vence: '2027-01-26', pago: '2027-01-20' })).toMatchObject({ dias: 0, total: 1e6 })
  })
})

describe('calendario', () => {
  it('usa el último dígito sin DV y no inventa fechas', () => {
    expect(vencimiento('901482310', '2026-12-31')).toBe('2027-01-26')
    expect(vencimiento('890102441', '2026-12-31')).toBe('2027-01-13')
    expect(vencimiento('890102441', '2027-02-28')).toBeNull()
    expect(periodoIva('Cuatrimestral', '2026-12-29')).toMatchObject({ desde: '2026-09-01', hasta: '2026-12-31' })
    expect(calendario(dental, [], '2026-12-29').map((o) => o.id)).toEqual(['rst', 'iva', 'exogena'])
  })
})

describe('conciliación', () => {
  const g = datosDemo(), e = g.empresas[0], banco = e.bancos[0]
  const regs = registrosDeCuenta(g.asientos.filter((a) => a.empresaId === e.id), banco, '2026-12-01')
  const movs = g.movimientos.filter((m) => m.cuentaBancoId === banco.id)
  it('cruza por valor, fecha y nombre, y nunca con valores distintos', () => {
    const { cruces, sinBanco } = cruzar(movs, regs)
    expect(cruces.filter((c) => c.registro)).toHaveLength(3)
    expect(cruces.every((c) => !c.registro || c.registro.valor === c.movimiento.valor)).toBe(true)
    expect(sinBanco).toHaveLength(1)
    expect(cruzar([{ ...movs[0], valor: movs[0].valor + 1 }], regs).cruces[0].registro).toBeUndefined()
  })
  it('un registro se usa una sola vez', () => {
    const { cruces } = cruzar([movs[0], { ...movs[0], id: 'dup' }], regs)
    expect(cruces.filter((c) => c.registro)).toHaveLength(1)
  })
  it('comisiones y GMF generan nota cuadrada', () => {
    const g4 = movs.find((m) => /GMF/.test(m.descripcion))!
    const l = asientoGastoBancario(g4, banco)
    expect(l[0].cuenta).toBe('511595')
    expect(validarPartidaDoble(l).ok).toBe(true)
  })
  it('lee extractos CSV y reporta filas malas', () => {
    const r = parseExtracto('fecha;descripcion;ref;valor\n28/12/2026;PAGO; 1;1.250.000\n2026-12-27,"X, Y",2,-412800\nmala;x;y;z')
    expect(r.filas.map((f) => f.valor)).toEqual([1_250_000, -412_800])
    expect(r.filas[1].descripcion).toBe('X, Y')
    expect(r.errores).toHaveLength(1)
  })
})

describe('nómina', () => {
  it('auxilio hasta 2 SMMLV y exoneración', () => {
    const base = { id: '1', empresaId: 'a', nombre: '', documento: '', cargo: '', dias: 30, horasExtra: 0, riesgo: 1 as const }
    expect(liquidar({ ...base, salario: 2 * P.smmlv }, true).auxilio).toBe(P.auxTransporte)
    expect(liquidar({ ...base, salario: 2 * P.smmlv + 1 }, true).auxilio).toBe(0)
    expect(liquidar({ ...base, salario: 3e6 }, true).salud).toBe(0)
    expect(liquidar({ ...base, salario: 3e6 }, false).salud).toBe(255_000)
    expect(liquidar({ ...base, salario: 10 * P.smmlv }, true).salud).toBeGreaterThan(0)
  })
  it('asiento cuadrado y PILA consistente', () => {
    const emps = datosDemo().empleados.filter((e) => e.empresaId === 'andina'), r = resumenNomina(emps, andina)
    expect(validarPartidaDoble(asientoNomina(emps, andina)).ok).toBe(true)
    expect(r.pila).toBe(r.salud + r.pension + r.arl + r.caja + r.parafiscales)
  })
})

describe('operaciones', () => {
  const p = datosDemo().productos[0]
  it('interpreta la orden de voz del diseño', () => {
    expect(interpretarOrden('Factura a Ferretería Central NIT 900.112.400 10 cajas de tornillo a $45.000 más IVA, pago a 15 días.')).toMatchObject({ ok: true, cliente: 'Ferretería Central', nit: '900112400', cantidad: 10, producto: 'cajas de tornillo', precio: 45_000, total: 535_500, diasPago: 15 })
    expect(interpretarOrden('Factura a Juan 3 cosas').ok).toBe(false)
    expect(interpretarOrden('Facturar a X NIT 900112400-1 2 cajas a 45 mil').faltantes[0]).toContain('verificación')
  })
  it('inventario: promedio, salida y traslado', () => {
    expect(entradaPromedio({ ...p, costoPromedio: 100, bodegas: { a: 10 } }, 'a', 10, 200).costoPromedio).toBe(150)
    expect(salida({ ...p, bodegas: { a: 3, b: 5 } }, 7)?.bodegas).toEqual({ a: 1, b: 0 })
    expect(salida({ ...p, bodegas: { a: 3 } }, 4)).toBeNull()
    expect(trasladar({ ...p, bodegas: { a: 3, b: 0 } }, 'a', 'b', 4)).toBeNull()
  })
  it('POS exige factura sobre 5 UVT', () => {
    expect(totalizarPos([{ producto: p, cantidad: 5 }])).toMatchObject({ base: 225_000, iva: 42_750, exigeFactura: false })
    expect(totalizarPos([{ producto: p, cantidad: 6 }]).exigeFactura).toBe(true)
  })
  it('importación, PH, restobar y alojamiento', () => {
    const i = liquidarImportacion({ fob: 1000, flete: 100, seguro: 10, trm: 4000, arancelPct: 10, ivaPct: 19, gastos: 200_000, cantidad: 100 })
    expect(i).toMatchObject({ cifCop: 4_440_000, arancel: 444_000, iva: 927_960 })
    expect(validarPartidaDoble(asientoImportacion(i)).ok).toBe(true)
    expect(liquidarPH(datosDemo().unidadesPH.slice(0, 4), 8_000_000)).toMatchObject({ coeficientesOk: true, cuotas: 8_000_000, fondoImprevistos: 80_000 })
    expect(cuentaRestobar(100_000, 10, 2)).toMatchObject({ inc: 8000, total: 118_000, porPersona: 59_000 })
    expect(liquidarEstadia(2, 100_000, true).iva).toBe(0)
  })
})
