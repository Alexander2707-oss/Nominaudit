import type { Asiento, Empresa, Tercero } from './tipos'
import { aMiles } from './dinero'
import { clase, naturalezaDebito, nombreCuenta } from './puc'
import { P, RETENCIONES, enUvt } from './parametros'

export interface Rango { desde: string; hasta: string }
const enRango = (a: Asiento, r: Rango) => a.fecha >= r.desde && a.fecha <= r.hasta

/** Saldo por cuenta con el signo de su naturaleza. */
export function saldos(asientos: Asiento[], r: Rango = { desde: '0000', hasta: '9999' }): Map<string, number> {
  const m = new Map<string, number>()
  for (const a of asientos) if (enRango(a, r)) for (const l of a.lineas) {
    const s = naturalezaDebito(l.cuenta) ? l.debito - l.credito : l.credito - l.debito
    m.set(l.cuenta, (m.get(l.cuenta) ?? 0) + s)
  }
  return m
}

export const sumar = (m: Map<string, number>, prefijo: string) => [...m].reduce((s, [c, v]) => (c.startsWith(prefijo) ? s + v : s), 0)

export interface Renglon { cuenta: string; nombre: string; valor: number }
const agrupar = (m: Map<string, number>, cl: number): Renglon[] => {
  const g = new Map<string, number>()
  for (const [c, v] of m) if (clase(c) === cl) g.set(c.slice(0, 6), (g.get(c.slice(0, 6)) ?? 0) + v)
  return [...g].filter(([, v]) => v !== 0).sort(([a], [b]) => a.localeCompare(b)).map(([cuenta, valor]) => ({ cuenta, nombre: nombreCuenta(cuenta), valor }))
}

export interface EstadoResultados { ingresos: Renglon[]; gastos: Renglon[]; costos: Renglon[]; totalIngresos: number; totalGastos: number; totalCostos: number; utilidadBruta: number; utilidad: number }

export function estadoResultados(asientos: Asiento[], r: Rango): EstadoResultados {
  const m = saldos(asientos, r)
  // 4175 (devoluciones) es de naturaleza débito: ya entra restando porque su movimiento es débito en la clase 4.
  const totalIngresos = sumar(m, '4'), totalGastos = sumar(m, '5'), totalCostos = sumar(m, '6') + sumar(m, '7')
  return { ingresos: agrupar(m, 4), gastos: agrupar(m, 5), costos: [...agrupar(m, 6), ...agrupar(m, 7)], totalIngresos, totalGastos, totalCostos, utilidadBruta: totalIngresos - totalCostos, utilidad: totalIngresos - totalCostos - totalGastos }
}

export interface Balance { activos: Renglon[]; pasivos: Renglon[]; patrimonio: Renglon[]; totalActivo: number; totalPasivo: number; totalPatrimonio: number; cuadra: boolean }

export function balanceGeneral(asientos: Asiento[], hasta: string): Balance {
  const m = saldos(asientos, { desde: '0000', hasta })
  const utilidad = sumar(m, '4') - sumar(m, '5') - sumar(m, '6') - sumar(m, '7')
  // Las depreciaciones (1592) quedan negativas dentro del activo por su movimiento crédito.
  const patrimonio = [...agrupar(m, 3), { cuenta: '360505', nombre: 'Resultado del ejercicio', valor: utilidad }]
  const totalActivo = sumar(m, '1'), totalPasivo = sumar(m, '2'), totalPatrimonio = sumar(m, '3') + utilidad
  return { activos: agrupar(m, 1), pasivos: agrupar(m, 2), patrimonio, totalActivo, totalPasivo, totalPatrimonio, cuadra: totalActivo === totalPasivo + totalPatrimonio }
}

export const saldoCuenta = (asientos: Asiento[], prefijo: string, hasta = '9999') => sumar(saldos(asientos, { desde: '0000', hasta }), prefijo)

export function serieMensual(asientos: Asiento[], meses: string[]) {
  return meses.map((mes) => {
    const r = estadoResultados(asientos, { desde: `${mes}-01`, hasta: `${mes}-31` })
    return { mes, ingresos: r.totalIngresos, gastos: r.totalGastos + r.totalCostos }
  })
}

/** Movimiento del periodo para formularios. Excluye egresos (CE): el pago del impuesto no altera lo causado. */
const movimientoNeto = (asientos: Asiento[], prefijo: string, r: Rango, campo: 'valor' | 'base' = 'valor') =>
  asientos.filter((a) => enRango(a, r) && a.tipo !== 'CE' && a.tipo !== 'SI').flatMap((a) => a.lineas).filter((l) => l.cuenta.startsWith(prefijo))
    .reduce((s, l) => s + (campo === 'base' ? (l.base ?? 0) : naturalezaDebito(l.cuenta) ? l.debito - l.credito : l.credito - l.debito), 0)

export interface Form300 { baseGravada: number; ingresosSinIva: number; ivaGenerado: number; ivaDescontable: number; reteIvaAFavor: number; saldoPagar: number; saldoFavor: number }

/** Borrador del Formulario 300 a partir del libro. No reemplaza la revisión del contador ni los renglones oficiales. */
export function form300(asientos: Asiento[], r: Rango): Form300 {
  const ivaGenerado = aMiles(movimientoNeto(asientos, '240801', r))
  const ivaDescontable = aMiles(-movimientoNeto(asientos, '240810', r))
  const reteIvaAFavor = aMiles(movimientoNeto(asientos, '135517', r))
  const baseGravada = aMiles(movimientoNeto(asientos, '240801', r, 'base'))
  const ingresos = aMiles(movimientoNeto(asientos, '41', r))
  const neto = ivaGenerado - ivaDescontable - reteIvaAFavor
  return { baseGravada, ingresosSinIva: Math.max(0, ingresos - baseGravada), ivaGenerado, ivaDescontable, reteIvaAFavor, saldoPagar: Math.max(0, neto), saldoFavor: Math.max(0, -neto) }
}

export interface Form350 { conceptos: { cuenta: string; nombre: string; base: number; valor: number }[]; reteIva: number; total: number }

export function form350(asientos: Asiento[], r: Rango): Form350 {
  const conceptos = ['236505', '236515', '236525', '236530', '236540', '236575']
    .map((c) => ({ cuenta: c, nombre: nombreCuenta(c), base: aMiles(movimientoNeto(asientos, c, r, 'base')), valor: aMiles(movimientoNeto(asientos, c, r)) }))
    .filter((c) => c.valor !== 0)
  const reteIva = aMiles(movimientoNeto(asientos, '236701', r))
  return { conceptos, reteIva, total: conceptos.reduce((s, c) => s + c.valor, 0) + reteIva }
}

export interface AnexoIca { municipios: { nombre: string; base: number; tarifa: number; impuesto: number }[]; reteIcaAFavor: number; total: number }

export function anexoIca(asientos: Asiento[], e: Empresa, r: Rango): AnexoIca {
  const ingresos = movimientoNeto(asientos, '41', r)
  const municipios = e.municipios.map((m) => {
    const base = aMiles(ingresos * m.participacion)
    return { nombre: m.nombre, base, tarifa: m.tarifaIcaPorMil, impuesto: aMiles((base * m.tarifaIcaPorMil) / 1000) }
  })
  const reteIcaAFavor = aMiles(movimientoNeto(asientos, '135518', r))
  return { municipios, reteIcaAFavor, total: Math.max(0, municipios.reduce((s, m) => s + m.impuesto, 0) - reteIcaAFavor) }
}

export interface Certificado { nit: string; nombre: string; conceptos: { cuenta: string; nombre: string; base: number; valor: number }[]; total: number }

export function certificadosRetencion(asientos: Asiento[], terceros: Tercero[], r: Rango): Certificado[] {
  const g = new Map<string, Map<string, { base: number; valor: number }>>()
  for (const a of asientos) if (enRango(a, r)) for (const l of a.lineas) {
    if (!/^(2365(?!05|75)|2367|2368)/.test(l.cuenta) || !l.nit) continue
    const t = g.get(l.nit) ?? new Map()
    const c = t.get(l.cuenta) ?? { base: 0, valor: 0 }
    t.set(l.cuenta, { base: c.base + (l.base ?? 0), valor: c.valor + l.credito - l.debito })
    g.set(l.nit, t)
  }
  return [...g].map(([nit, t]) => {
    const conceptos = [...t].map(([cuenta, v]) => ({ cuenta, nombre: nombreCuenta(cuenta), ...v })).filter((c) => c.valor > 0)
    return { nit, nombre: terceros.find((x) => x.nit === nit)?.nombre ?? nit, conceptos, total: conceptos.reduce((s, c) => s + c.valor, 0) }
  }).filter((c) => c.total > 0).sort((a, b) => b.total - a.total)
}

export interface RegistroExogena { concepto: string; tdoc: string; nit: string; dv: string; nombre: string; valor: number; retencion: number }
export const FORMATOS = { '1001': 'Pagos o abonos en cuenta y retenciones practicadas', '1003': 'Retenciones que le practicaron', '1005': 'IVA descontable', '1006': 'IVA generado', '1007': 'Ingresos recibidos' } as const
export type Formato = keyof typeof FORMATOS

export function registrosExogena(asientos: Asiento[], terceros: Tercero[], formato: Formato, r: Rango): RegistroExogena[] {
  const g = new Map<string, RegistroExogena>()
  const add = (nit: string, concepto: string, valor: number, retencion: number) => {
    const t = terceros.find((x) => x.nit === nit)
    const k = `${concepto}|${nit}`
    const e = g.get(k) ?? { concepto, nit, tdoc: t?.tipo === 'exterior' ? '42' : t?.tipo === 'natural' ? '13' : '31', dv: t?.dv === null || t?.dv === undefined ? '' : String(t.dv), nombre: t?.nombre ?? '', valor: 0, retencion: 0 }
    e.valor += valor; e.retencion += retencion
    g.set(k, e)
  }
  for (const a of asientos) {
    if (!enRango(a, r) || a.tipo === 'SI') continue
    const pago = a.lineas.find((l) => l.nit && /^(14|15(?!92)|5|6)/.test(l.cuenta))
    for (const l of a.lineas) {
      const neto = l.debito - l.credito
      if (!l.nit) continue
      if (formato === '1001' && ['FC', 'DS', 'NC', 'ND', 'RV'].includes(a.tipo)) {
        if (l === pago) add(l.nit, conceptoPago(l.cuenta), neto, a.lineas.filter((x) => /^2365(?!75)/.test(x.cuenta)).reduce((s, x) => s + x.credito - x.debito, 0))
      } else if (formato === '1003' && /^1355/.test(l.cuenta)) add(l.nit, l.cuenta.startsWith('135515') ? '1302' : l.cuenta.startsWith('135517') ? '1306' : '1307', l.base ?? 0, neto)
      else if (formato === '1005' && l.cuenta.startsWith('240810')) add(l.nit, 'IVA', neto, 0)
      else if (formato === '1006' && l.cuenta.startsWith('240801')) add(l.nit, 'IVA', -neto, 0)
      else if (formato === '1007' && /^41/.test(l.cuenta)) add(l.nit, '4001', -neto, 0)
    }
  }
  const lista = [...g.values()].filter((x) => x.valor > 0 || x.retencion > 0)
  if (formato !== '1001' && formato !== '1007') return lista
  // Cuantías menores: se agrupan con NIT 222222222 si no hubo retención.
  const tope = enUvt(P.cuantiaMenorUvt), grandes = lista.filter((x) => x.valor >= tope || x.retencion > 0), menores = new Map<string, RegistroExogena>()
  for (const x of lista) if (!grandes.includes(x)) {
    const e = menores.get(x.concepto) ?? { concepto: x.concepto, tdoc: '43', nit: '222222222', dv: '', nombre: 'CUANTÍAS MENORES', valor: 0, retencion: 0 }
    e.valor += x.valor
    menores.set(x.concepto, e)
  }
  return [...grandes, ...menores.values()]
}

function conceptoPago(cuenta: string): string {
  if (/^14/.test(cuenta)) return RETENCIONES.compras.concepto1001
  if (/^15/.test(cuenta)) return '5008'
  if (/^5110/.test(cuenta)) return RETENCIONES.honorarios.concepto1001
  if (/^5120/.test(cuenta)) return RETENCIONES.arrendamiento_inmueble.concepto1001
  if (/^(5135|5145|5235)/.test(cuenta)) return RETENCIONES.servicios.concepto1001
  return '5016'
}

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!)

/** XML borrador con cabecera y registros. La especificación vigente de cada formato debe validarse con el prevalidador DIAN. */
export function xmlExogena(e: Empresa, formato: Formato, regs: RegistroExogena[], ano: number, fechaEnvio: string): string {
  const total = regs.reduce((s, x) => s + x.valor, 0)
  const filas = regs.map((x) => `  <reg cpt="${esc(x.concepto)}" tdoc="${x.tdoc}" nid="${esc(x.nit)}" dv="${x.dv}" raz="${esc(x.nombre)}" pais="169" valor="${Math.round(x.valor)}" ret="${Math.round(x.retencion)}"/>`)
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!-- BORRADOR NOMIAUDIT. Datos DEMO / MOCK. Validar con el prevalidador DIAN antes de presentar. -->',
    '<mas>', '  <Cab>',
    `    <Ano>${ano}</Ano>`, `    <Formato>${formato}</Formato>`, `    <NitInformante>${e.nit}</NitInformante>`, `    <RazonSocial>${esc(e.nombre)}</RazonSocial>`,
    `    <FecEnvio>${fechaEnvio}</FecEnvio>`, `    <FecInicial>${ano}-01-01</FecInicial>`, `    <FecFinal>${ano}-12-31</FecFinal>`, `    <ValorTotal>${Math.round(total)}</ValorTotal>`, `    <CantReg>${regs.length}</CantReg>`,
    '  </Cab>', ...filas, '</mas>',
  ].join('\n')
}

export function validarExogena(regs: RegistroExogena[]): string[] {
  return regs.flatMap((x) => {
    const e: string[] = []
    if (!x.nombre) e.push(`${x.nit}: sin razón social.`)
    if (x.tdoc === '31' && !x.dv) e.push(`${x.nit}: sin dígito de verificación.`)
    return e
  })
}
