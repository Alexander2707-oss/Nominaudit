import type { Asiento, CuentaBanco, LineaAsiento, MovimientoBanco } from './tipos'
import { C, D } from './asientos'
import { diasEntre, esFecha } from './fechas'
import { parseValor } from './dinero'

export interface RegistroLibro { asientoId: string; numero: string; fecha: string; descripcion: string; valor: number }

/** Movimientos del libro auxiliar de una cuenta bancaria (excluye saldos iniciales y asientos reversados). */
export function registrosDeCuenta(asientos: Asiento[], cuenta: CuentaBanco, desde: string): RegistroLibro[] {
  return asientos
    .filter((a) => a.fecha >= desde && a.tipo !== 'SI' && !a.reversadoPor && !a.reversaDe)
    .flatMap((a) => {
      const valor = a.lineas.filter((l) => l.cuenta === cuenta.cuentaPuc).reduce((s, l) => s + l.debito - l.credito, 0)
      return valor ? [{ asientoId: a.id, numero: a.numero, fecha: a.fecha, descripcion: a.descripcion, valor }] : []
    })
}

const palabras = (s: string) => new Set(s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !/^(pago|transf|recibo|caja|comprobante|egreso|demo|proveedor)$/.test(w)))

/** Puntaje 0-99. Exige valor idéntico: una diferencia de valor nunca se concilia sola. */
export function puntuar(m: MovimientoBanco, r: RegistroLibro): number {
  if (m.valor !== r.valor) return 0
  const dias = Math.abs(diasEntre(m.fecha, r.fecha))
  if (dias > 10) return 0
  let p = 70 + Math.max(0, 14 - dias * 3)
  const a = palabras(m.descripcion), b = palabras(r.descripcion)
  const comunes = [...a].filter((w) => b.has(w)).length
  if (comunes) p += Math.min(15, 8 + comunes * 4)
  else if (m.referencia && r.descripcion.includes(m.referencia)) p += 15
  return Math.min(99, p)
}

export interface Cruce { movimiento: MovimientoBanco; registro?: RegistroLibro; confianza: number; gasto?: GastoBancario }
export interface GastoBancario { cuenta: string; nombre: string }

export function clasificarGasto(m: MovimientoBanco): GastoBancario | undefined {
  if (m.valor >= 0) return undefined
  if (/gmf|4\s?x\s?(1000|mil)/i.test(m.descripcion)) return { cuenta: '511595', nombre: 'GMF 4x1000' }
  if (/comisi[oó]n|cuota (de )?manejo|cobro servicio|transacci[oó]n/i.test(m.descripcion)) return { cuenta: '530515', nombre: 'Comisión bancaria' }
  return undefined
}

/** Empareja de mayor a menor puntaje; cada registro se usa una sola vez. */
export function cruzar(movs: MovimientoBanco[], regs: RegistroLibro[]): { cruces: Cruce[]; sinBanco: RegistroLibro[] } {
  const usados = new Set<string>(), par = new Map<string, { r: RegistroLibro; p: number }>()
  for (const m of movs) if (m.asientoId) {
    const r = regs.find((x) => x.asientoId === m.asientoId)
    if (r) { par.set(m.id, { r, p: m.confianza ?? 100 }); usados.add(r.asientoId) }
  }
  movs.filter((m) => !m.asientoId)
    .flatMap((m) => regs.map((r) => ({ m, r, p: puntuar(m, r) })))
    .filter((x) => x.p >= 70)
    .sort((a, b) => b.p - a.p)
    .forEach(({ m, r, p }) => {
      if (par.has(m.id) || usados.has(r.asientoId)) return
      par.set(m.id, { r, p }); usados.add(r.asientoId)
    })
  return {
    cruces: movs.map((m) => ({ movimiento: m, registro: par.get(m.id)?.r, confianza: par.get(m.id)?.p ?? 0, gasto: par.has(m.id) ? undefined : clasificarGasto(m) })),
    sinBanco: regs.filter((r) => !usados.has(r.asientoId)),
  }
}

export const ALTA_CONFIANZA = 90

export function asientoGastoBancario(m: MovimientoBanco, cuenta: CuentaBanco): LineaAsiento[] {
  const g = clasificarGasto(m)
  if (!g) return []
  const v = Math.abs(m.valor)
  return [D(g.cuenta, v, m.descripcion), C(cuenta.cuentaPuc, v, `${cuenta.banco} ${m.referencia}`)]
}

/** CSV con columnas fecha, descripción, referencia, valor (separador coma o punto y coma). */
export function parseExtracto(texto: string): { filas: Omit<MovimientoBanco, 'id' | 'empresaId' | 'cuentaBancoId'>[]; errores: string[] } {
  const filas: Omit<MovimientoBanco, 'id' | 'empresaId' | 'cuentaBancoId'>[] = [], errores: string[] = []
  texto.replace(/^﻿/, '').split(/\r?\n/).forEach((cruda, i) => {
    if (!cruda.trim()) return
    const sep = cruda.includes(';') ? ';' : ','
    const c = [...cruda.matchAll(new RegExp(`(?:^|${sep})(?:"((?:[^"]|"")*)"|([^${sep}]*))`, 'g'))].map((m) => (m[1] ?? m[2] ?? '').replace(/""/g, '"').trim())
    if (i === 0 && /fecha/i.test(c[0])) return
    const f = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(c[0] ?? '')
    const fecha = f ? `${f[3]}-${f[2]}-${f[1]}` : (c[0] ?? '')
    const valor = Math.round(parseValor(c[3] ?? ''))
    if (c.length < 4 || !esFecha(fecha) || !Number.isFinite(valor) || valor === 0) { errores.push(`Fila ${i + 1}: se espera fecha, descripción, referencia, valor.`); return }
    filas.push({ fecha, descripcion: c[1], referencia: c[2], valor })
  })
  return { filas, errores }
}
