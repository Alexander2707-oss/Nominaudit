/** Pasos web que el contador puede pedir en lenguaje natural. */
import { limpiarUrl, ocultarSecretos, urlConsultaDian } from '../domain/entrada'

export type PasoWeb =
  | { a: 'ir'; url: string } | { a: 'atras' } | { a: 'adelante' } | { a: 'recargar' }
  | { a: 'clic'; texto: string } | { a: 'escribir'; texto: string; campo: string } | { a: 'enviar' }
  | { a: 'desplazar'; sentido: 1 | -1 } | { a: 'leer' } | { a: 'cufe'; cufe: string }

export const comoUrl = (q: string): string | null => {
  const t = q.trim()
  if (/^https?:\/\/\S+$/i.test(t)) return t
  return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(:\d+)?([/?#]\S*)?$/i.test(t) ? `https://${t}` : null
}
const sin = (s: string) => s.trim().replace(/^["“'«]+|["”'»]+$/g, '').trim()

function uno(t: string): PasoWeb | null {
  const q = t.trim().replace(/[.!]$/, '')
  let m: RegExpExecArray | null
  if ((m = /^(?:abre|abrir|ve a|ir a|navega a|entra a)\s+(?:la p[aá]gina\s+(?:de\s+)?)?(\S+)$/i.exec(q))) { const url = comoUrl(sin(m[1])); return url ? { a: 'ir', url } : null }
  if ((m = /^escribe\s+["“'«](.+?)["”'»]\s+en\s+(?:el campo\s+|la casilla\s+)?(.+)$/i.exec(q) ?? /^escribe\s+(\S+)\s+en\s+(?:el campo\s+|la casilla\s+)?(.+)$/i.exec(q))) return { a: 'escribir', texto: m[1], campo: sin(m[2]) }
  if (/^(?:pulsa|presiona|oprime|da)\s+(?:la tecla\s+)?enter$/i.test(q)) return { a: 'enviar' }
  if ((m = /^(?:(?:haz|da|dale)\s+)?clic\s+(?:en|sobre|a)\s+(?:el bot[oó]n\s+|el enlace\s+)?(.+)$/i.exec(q) ?? /^(?:pulsa|presiona|oprime)\s+(?:en\s+|el bot[oó]n\s+|el enlace\s+)?(.+)$/i.exec(q))) return { a: 'clic', texto: sin(m[1]) }
  if (/^(?:baja|desplaza(?:te)?(?: hacia)? abajo)(?: en la p[aá]gina)?$/i.test(q)) return { a: 'desplazar', sentido: 1 }
  if (/^(?:sube|desplaza(?:te)?(?: hacia)? arriba)(?: en la p[aá]gina)?$/i.test(q)) return { a: 'desplazar', sentido: -1 }
  if (/^(?:lee|leer|extrae|revisa)\s+(?:el texto de\s+)?(?:la|esta) p[aá]gina$/i.test(q)) return { a: 'leer' }
  if (/^(?:vuelve )?atr[aá]s$/i.test(q)) return { a: 'atras' }
  if (/^adelante$/i.test(q)) return { a: 'adelante' }
  if (/^recarga(?:r)?(?: la p[aá]gina)?$/i.test(q)) return { a: 'recargar' }
  return null
}

/** Devuelve los pasos solo si entiende la orden completa: no ejecuta la mitad. */
export function interpretarWeb(texto: string): PasoWeb[] | null {
  const partes = texto.split(/\s*(?:;|\n|,?\s+(?:y\s+)?(?:luego|despu[eé]s)\s+|,?\s+y\s+(?=(?:haz|da|pulsa|presiona|oprime|escribe|baja|sube|lee|extrae|abre)\b))\s*/i).filter((x) => x.trim())
  if (!partes.length || partes.length > 12) return null
  const p = partes.map(uno)
  return p.every(Boolean) ? (p as PasoWeb[]) : null
}

export function planWeb(t: { tipo: string; ref?: string }): PasoWeb[] {
  const ref = t.ref ?? ''
  if (t.tipo === 'cufe') return [{ a: 'ir', url: urlConsultaDian(ref) }, { a: 'cufe', cufe: ref }]
  if (t.tipo === 'web') { const p = interpretarWeb(ref) ?? []; return p.length && p.at(-1)!.a !== 'leer' ? [...p, { a: 'leer' }] : p }
  return [{ a: 'ir', url: ref }, { a: 'leer' }]
}
export { limpiarUrl, ocultarSecretos }
