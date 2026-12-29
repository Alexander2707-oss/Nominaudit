const fmt = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 })

/** Todos los valores contables se manejan en pesos enteros. */
export const pesos = (n: number) => Math.round(n)

export function cop(n: number): string {
  const v = Math.round(n)
  return `${v < 0 ? '-' : ''}$ ${fmt.format(Math.abs(v))}`
}

export const copSigno = (n: number) => (n > 0 ? `+${cop(n)}` : cop(n))
export const copM = (n: number) => `${n < 0 ? '-' : ''}$ ${(Math.abs(n) / 1e6).toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}M`
export const num = (n: number, d = 0) => n.toLocaleString('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d })
/** cuantos(1, 'documento', 'documentos') → '1 documento' */
export const cuantos = (n: number, uno: string, varios: string) => `${num(n)} ${n === 1 ? uno : varios}`
export const pct = (n: number, d = 1) => `${num(n, d)}%`

/** Los formularios DIAN se diligencian aproximados al múltiplo de mil más cercano (art. 577 E.T.). */
export const aMiles = (n: number) => Math.round(n / 1000) * 1000

/** Interpreta "$ 1.234.567,89", "1234567.89" o "1,234,567.89". Devuelve NaN si no es un número. */
export function parseValor(texto: string): number {
  let s = texto.replace(/[^\d.,-]/g, '')
  if (!/\d/.test(s)) return NaN
  const coma = s.lastIndexOf(','), punto = s.lastIndexOf('.')
  if (coma >= 0 && punto >= 0) {
    s = coma > punto ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  } else if (coma >= 0 || punto >= 0) {
    const sep = coma >= 0 ? ',' : '.'
    const partes = s.split(sep)
    // Un solo separador seguido de 3 dígitos se lee como miles (uso colombiano).
    s = partes.length > 2 || partes[1].length === 3 ? partes.join('') : partes.join('.')
  }
  return Number(s)
}
