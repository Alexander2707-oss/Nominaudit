import type { LineaAsiento } from './tipos'
import { existeCuenta } from './puc'

export interface Validacion { ok: boolean; debito: number; credito: number; diferencia: number; errores: string[] }

/** Regla de oro: ningún comprobante entra al libro si SUM(débito) !== SUM(crédito). */
export function validarPartidaDoble(lineas: LineaAsiento[], ctx: { fecha?: string; bloqueadoHasta?: string } = {}): Validacion {
  const errores: string[] = []
  const debito = lineas.reduce((s, l) => s + l.debito, 0)
  const credito = lineas.reduce((s, l) => s + l.credito, 0)
  if (lineas.length < 2) errores.push('El asiento necesita al menos dos líneas.')
  lineas.forEach((l, i) => {
    const n = `Línea ${i + 1}`
    if (!existeCuenta(l.cuenta)) errores.push(`${n}: la cuenta ${l.cuenta || '(vacía)'} no existe en el PUC.`)
    if (!Number.isInteger(l.debito) || !Number.isInteger(l.credito)) errores.push(`${n}: los valores deben ser pesos enteros.`)
    else if (l.debito < 0 || l.credito < 0) errores.push(`${n}: no se admiten valores negativos.`)
    else if (l.debito > 0 && l.credito > 0) errores.push(`${n}: no puede tener débito y crédito a la vez.`)
    else if (l.debito === 0 && l.credito === 0) errores.push(`${n}: no tiene valor.`)
  })
  if (debito !== credito) errores.push(`Descuadre: débito ${debito} ≠ crédito ${credito}.`)
  if (ctx.fecha && ctx.bloqueadoHasta && ctx.fecha <= ctx.bloqueadoHasta) errores.push(`Periodo cerrado hasta ${ctx.bloqueadoHasta}.`)
  return { ok: errores.length === 0, debito, credito, diferencia: debito - credito, errores }
}

const linea = (lado: 'debito' | 'credito') => (cuenta: string, valor: number, detalle: string, nit = '', extra: Partial<LineaAsiento> = {}): LineaAsiento => ({
  cuenta, detalle, nit, debito: 0, credito: 0, [lado]: valor, ...extra,
})
export const D = linea('debito')
export const C = linea('credito')

export const reversar = (lineas: LineaAsiento[]): LineaAsiento[] => lineas.map((l) => ({ ...l, debito: l.credito, credito: l.debito, base: l.base === undefined ? undefined : -l.base }))
