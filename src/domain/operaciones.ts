import type { ActivoFijo, LineaAsiento, Producto, UnidadPH } from './tipos'
import { C, D } from './asientos'
import { interesMora } from './liquidadores'
import { P } from './parametros'
import { parseValor } from './dinero'
import { calcularDV, validarNit } from './nit'

/* ---------- Inventario ---------- */
export const existencias = (p: Producto) => Object.values(p.bodegas).reduce((s, n) => s + n, 0)

/** Entrada valorada a costo promedio ponderado. */
export function entradaPromedio(p: Producto, bodega: string, cantidad: number, costoUnitario: number): Producto {
  const stock = existencias(p), total = stock + cantidad
  return { ...p, costoPromedio: total ? Math.round((stock * p.costoPromedio + cantidad * costoUnitario) / total) : 0, bodegas: { ...p.bodegas, [bodega]: (p.bodegas[bodega] ?? 0) + cantidad } }
}

/** Descuenta de la bodega con más unidades. Devuelve null si no hay existencias suficientes. */
export function salida(p: Producto, cantidad: number): Producto | null {
  if (cantidad > existencias(p)) return null
  const bodegas = { ...p.bodegas }
  let falta = cantidad
  for (const b of Object.keys(bodegas).sort((x, y) => bodegas[y] - bodegas[x])) { const q = Math.min(falta, bodegas[b]); bodegas[b] -= q; falta -= q }
  return { ...p, bodegas }
}

export function trasladar(p: Producto, de: string, a: string, cantidad: number): Producto | null {
  if (de === a || cantidad <= 0 || (p.bodegas[de] ?? 0) < cantidad) return null
  return { ...p, bodegas: { ...p.bodegas, [de]: p.bodegas[de] - cantidad, [a]: (p.bodegas[a] ?? 0) + cantidad } }
}

export interface Importacion { cifCop: number; arancel: number; iva: number; gastos: number; costoTotal: number; costoUnitario: number }
/** Liquidación aduanera: arancel sobre CIF e IVA sobre CIF + arancel. El IVA es descontable, no va al costo. */
export function liquidarImportacion(o: { fob: number; flete: number; seguro: number; trm: number; arancelPct: number; ivaPct: number; gastos: number; cantidad: number }): Importacion {
  const cifCop = Math.round((o.fob + o.flete + o.seguro) * o.trm)
  const arancel = Math.round((cifCop * o.arancelPct) / 100)
  const costoTotal = cifCop + arancel + o.gastos
  return { cifCop, arancel, iva: Math.round(((cifCop + arancel) * o.ivaPct) / 100), gastos: o.gastos, costoTotal, costoUnitario: o.cantidad ? Math.round(costoTotal / o.cantidad) : 0 }
}
export const asientoImportacion = (i: Importacion): LineaAsiento[] => [
  D('143505', i.costoTotal, 'Mercancía importada'), D('240810', i.iva, 'IVA en importación', '', { base: i.cifCop + i.arancel }),
  C('221005', i.cifCop, 'Proveedor del exterior (CIF)'), C('233595', i.arancel + i.iva + i.gastos, 'Tributos aduaneros y gastos'),
].filter((l) => l.debito || l.credito)

/* ---------- POS ---------- */
export interface ItemPos { producto: Producto; cantidad: number }
export function totalizarPos(items: ItemPos[]) {
  const base = items.reduce((s, i) => s + i.producto.precio * i.cantidad, 0)
  const iva = items.reduce((s, i) => s + Math.round((i.producto.precio * i.cantidad * i.producto.tarifaIva) / 100), 0)
  const costo = items.reduce((s, i) => s + i.producto.costoPromedio * i.cantidad, 0)
  return { base, iva, total: base + iva, costo, exigeFactura: base > P.topePosUvt * P.uvt }
}

/* ---------- Facturación por voz / WhatsApp ---------- */
export interface OrdenVoz { ok: boolean; cliente: string; nit: string; dv: number; cantidad: number; producto: string; precio: number; iva: boolean; diasPago: number; base: number; valorIva: number; total: number; faltantes: string[] }

export function interpretarOrden(texto: string): OrdenVoz {
  const cliente = /factura(?:r|le)?\s+a\s+(.+?)\s+(?:con\s+)?nit\b/i.exec(texto)?.[1]?.trim() ?? ''
  const crudo = /nit\s*:?\s*([\d.]+(?:-\d)?)/i.exec(texto)?.[1]?.replace(/\.$/, '') ?? ''
  const v = validarNit(crudo)
  const resto = crudo ? texto.slice(texto.indexOf(crudo) + crudo.length) : texto
  const item = /(\d+)\s+(.+?)\s+a\s+(?:razón de\s+)?\$?\s*([\d.,]+)(\s*mil\b)?/i.exec(resto)
  const cantidad = item ? Number(item[1]) : 0
  const precio = item ? Math.round(parseValor(item[3].replace(/[.,]$/, '')) * (item[4] ? 1000 : 1)) : 0
  const iva = /(m[aá]s|\+|con)\s+iva/i.test(texto)
  const diasPago = Number(/a\s+(\d+)\s+d[ií]as/i.exec(texto)?.[1] ?? 0)
  const base = cantidad * precio, valorIva = iva ? Math.round(base * 0.19) : 0
  const faltantes = [!cliente && 'cliente', !v.ok && (crudo ? v.mensaje : 'NIT'), !cantidad && 'cantidad', !precio && 'precio'].filter(Boolean) as string[]
  return { ok: faltantes.length === 0, cliente, nit: v.nit, dv: v.ok ? v.dv : calcularDV(v.nit), cantidad, producto: item?.[2] ?? '', precio, iva, diasPago, base, valorIva, total: base + valorIva, faltantes }
}

/* ---------- Propiedad horizontal (Ley 675 de 2001) ---------- */
export function liquidarPH(unidades: UnidadPH[], presupuestoMes: number) {
  const suma = unidades.reduce((s, u) => s + u.coeficiente, 0)
  const filas = unidades.map((u) => {
    const cuota = Math.round((presupuestoMes * u.coeficiente) / 100)
    const mora = interesMora(u.saldoMora, u.mesesMora * 30)
    return { ...u, cuota, mora, total: cuota + u.saldoMora + mora }
  })
  return { filas, suma, coeficientesOk: Math.abs(suma - 100) < 0.001, cuotas: filas.reduce((s, f) => s + f.cuota, 0), mora: filas.reduce((s, f) => s + f.mora, 0), fondoImprevistos: Math.round(presupuestoMes * 0.01) }
}

/* ---------- Restobar y alojamientos ---------- */
/** INC del 8% (art. 512-1 E.T.); la propina voluntaria no integra la base. */
export function cuentaRestobar(consumo: number, propinaPct: number, personas: number) {
  const inc = Math.round(consumo * 0.08), propina = Math.round((consumo * propinaPct) / 100), total = consumo + inc + propina
  return { inc, propina, total, porPersona: Math.ceil(total / Math.max(1, personas)) }
}
/** Servicios hoteleros a no residentes: exentos de IVA con soporte de no residencia (art. 481 lit. d E.T.). */
export function liquidarEstadia(noches: number, tarifa: number, noResidente: boolean) {
  const base = Math.max(0, noches) * tarifa, iva = noResidente ? 0 : Math.round(base * 0.19)
  return { base, iva, total: base + iva }
}

/* ---------- Activos fijos ---------- */
export const cuotaDepreciacion = (a: ActivoFijo) => (a.mesesDepreciados >= a.vidaMeses ? 0 : a.mesesDepreciados === a.vidaMeses - 1 ? a.costo - a.residual - Math.round((a.costo - a.residual) / a.vidaMeses) * a.mesesDepreciados : Math.round((a.costo - a.residual) / a.vidaMeses))
export const asientoDepreciacion = (activos: ActivoFijo[]): LineaAsiento[] => activos.flatMap((a) => {
  const v = cuotaDepreciacion(a)
  return v ? [D(a.cuentaGasto, v, a.nombre), C(a.cuentaDepreciacion, v, a.nombre)] : []
})
