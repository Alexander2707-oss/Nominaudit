export const fechaCO = (iso: string) => iso.split('-').reverse().join('/')
const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`)
export const diasEntre = (desde: string, hasta: string) => Math.round((utc(hasta) - utc(desde)) / 86_400_000)
export const sumarDias = (iso: string, dias: number) => new Date(utc(iso) + dias * 86_400_000).toISOString().slice(0, 10)
export const mesDe = (iso: string) => iso.slice(0, 7)
export function finDeMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number)
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10)
}
export const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
export const esFecha = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(utc(s)) && new Date(utc(s)).toISOString().startsWith(s)
