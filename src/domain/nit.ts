const PESOS = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71]

/** Dígito de verificación DIAN (módulo 11). */
export function calcularDV(nit: string): number {
  const d = nit.replace(/\D/g, '')
  if (!d || d.length > 15) return NaN
  const suma = [...d].reverse().reduce((s, c, i) => s + Number(c) * PESOS[i], 0)
  const r = suma % 11
  return r > 1 ? 11 - r : r
}

const miles = (s: string) => s.replace(/\B(?=(\d{3})+(?!\d))/g, '.')

export function formatoNit(nit: string, dv?: number | null): string {
  if (!/^\d+$/.test(nit)) return nit
  return dv === null || dv === undefined ? miles(nit) : `${miles(nit)}-${dv}`
}

export interface ResultadoNit { ok: boolean; nit: string; dv: number; mensaje: string }

/** Valida la estructura del NIT. No consulta la DIAN: un NIT bien formado puede no existir. */
export function validarNit(entrada: string): ResultadoNit {
  const limpio = entrada.trim().replace(/[.\s]/g, '')
  const m = /^(\d{6,10})(?:-(\d))?$/.exec(limpio)
  if (!m) return { ok: false, nit: '', dv: NaN, mensaje: 'Formato inválido. Usa 900123456-7.' }
  const dv = calcularDV(m[1])
  if (m[2] !== undefined && Number(m[2]) !== dv) {
    return { ok: false, nit: m[1], dv, mensaje: `Dígito de verificación incorrecto: es ${dv}, no ${m[2]}.` }
  }
  return { ok: true, nit: m[1], dv, mensaje: `Estructura válida. DV ${dv}.` }
}
