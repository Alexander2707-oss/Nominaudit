/**
 * Puerta única para lo que el contador pega o suelta: XML, CUFE o enlace de acceso (token) de la DIAN.
 * Un CUFE es un hash SHA-384: identifica la factura, pero no contiene sus datos.
 */
import type { DetalleFiscal, Documento, ParteFiscal, TipoDocumento } from './tipos'
import { parseValor } from './dinero'
import { esFecha } from './fechas'

export type TipoEntrada = 'xml' | 'cufe' | 'token' | 'desconocido'
export interface Entrada { tipo: TipoEntrada; ok: boolean; mensaje: string; /** XML, CUFE en minúsculas o enlace. El token nunca se guarda ni se registra. */ valor: string }

const HOSTS_ACCESO = ['catalogo-vpfe.dian.gov.co', 'catalogo-vpfe-hab.dian.gov.co']
const HEX96 = /(?<![0-9a-f])[0-9a-f]{96}(?![0-9a-f])/gi
export const cufesEn = (t: string) => [...new Set((t.match(HEX96) ?? []).map((x) => x.toLowerCase()))]
export const urlConsultaDian = (cufe: string) => `https://${HOSTS_ACCESO[0]}/document/searchqr?documentkey=${cufe}`

/** Un CUFE impreso suele partirse en dos renglones: une los trozos que siguen a su etiqueta si suman 96. */
const unirCufe = (t: string) => t.replace(/(\b(?:CUFE|CUDE|CUDS)\b\s*[:=]?\s*)([0-9a-f]+(?:\s+[0-9a-f]+)+)(?![0-9a-z])/gi, (m, etiqueta: string, h: string) => {
  const p = h.split(/\s+/)
  let x = '', i = 0
  while (i < p.length && x.length < 96) x += p[i++]
  return x.length === 96 ? `${etiqueta}${x}\n${p.slice(i).join(' ')}` : m
})

const r = (tipo: TipoEntrada, ok: boolean, mensaje: string, valor = ''): Entrada => ({ tipo, ok, mensaje, valor })

export function detectarEntrada(texto: string): Entrada {
  const t = texto.replace(/^\uFEFF/, '').trim()
  if (!t) return r('desconocido', false, 'Pega un XML, un CUFE o el enlace de acceso de la DIAN.')
  if (t.startsWith('<')) return r('xml', true, 'XML detectado.', t)
  if (/\/user\/authtoken/i.test(t) || /[?&]token=/i.test(t)) return token(t)
  const c = cufesEn(unirCufe(t))
  if (c.length === 1) return r('cufe', true, 'CUFE con estructura válida (96 caracteres hexadecimales). Esto no confirma su estado en la DIAN.', c[0])
  if (c.length > 1) return r('cufe', false, `Hay ${c.length} códigos distintos. Ingresa uno a la vez.`)
  const etiquetado = /\b(?:CUFE|CUDE|CUDS|documentkey)\b\s*[:=]?\s*([^\s&"']+)/i.exec(t)?.[1], solo = t.replace(/\s+/g, '')
  const intento = etiquetado ?? (/^[0-9a-z]{40,}$/i.test(solo) ? solo : '')
  if (intento) {
    const malo = /[^0-9a-f]/i.exec(intento)
    if (/^[0-9a-f]{96}$/i.test(intento)) return r('cufe', true, 'CUFE con estructura válida (96 caracteres hexadecimales). Esto no confirma su estado en la DIAN.', intento.toLowerCase())
    return r('cufe', false, malo ? `CUFE inválido: "${malo[0]}" en la posición ${malo.index + 1} no es hexadecimal (0-9, a-f).` : `CUFE inválido: tiene ${intento.length} caracteres y debe tener 96.`)
  }
  if (/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(t)) return r('token', false, 'Parece solo el código del token. Pega el enlace completo que la DIAN envió por correo.')
  return r('desconocido', false, 'No reconozco el contenido. Debe ser un XML, un CUFE de 96 caracteres o el enlace de acceso de la DIAN.')
}

function token(t: string): Entrada {
  const crudo = /https?:\/\/[^\s<>"']+/i.exec(t)?.[0]
  let u: URL
  try { u = new URL(crudo ?? '') } catch { return r('token', false, 'El enlace de acceso está incompleto. Cópialo entero desde el correo de la DIAN.') }
  if (u.protocol !== 'https:' || !HOSTS_ACCESO.includes(u.hostname) || u.port || u.username) return r('token', false, `No abras este enlace: ${u.hostname} no es el catálogo oficial de la DIAN (${HOSTS_ACCESO[0]}). Puede ser suplantación.`)
  const faltan = ['pk', 'rk', 'token'].filter((k) => !u.searchParams.get(k))
  if (faltan.length) return r('token', false, `Al enlace de acceso le falta: ${faltan.join(', ')}. Cópialo entero desde el correo de la DIAN.`)
  return r('token', true, 'Enlace de acceso de la DIAN. Se abre en el Mini-PC y no se guarda.', u.href)
}
/** NIT que trae el enlace de acceso, para no abrir la sesión de otra empresa. */
export const nitDelToken = (enlace: string) => { try { const n = new URL(enlace).searchParams.get('rk')?.replace(/\D/g, '') ?? ''; return /^\d{8,10}$/.test(n) ? n : '' } catch { return '' } }

const PARAM_SECRETO = /token|secret|passw|(^|[_-])clave$|sess(ion)?_?id$|^session$|^sid$|^(o|x[_-])?auth(?!or(?!iz))|api_?key|signature|^sig$/i
const secretos = (u: URL) => { const todo = /\/authtoken/i.test(u.pathname); return [...new Set(u.searchParams.keys())].filter((k) => todo || PARAM_SECRETO.test(k) || (k === 'code' && u.searchParams.has('state'))) }
const URLS = /https?:\/\/[^\s<>"']+/gi
const LLAVES = /\b(sk-ant-|gsk_|AIza)[\w-]{8,}/g
/** Si el texto lleva una llave de API o un enlace con usuario, contraseña o token. */
export const traeCredenciales = (t: string) => t.search(LLAVES) >= 0 || (t.match(URLS) ?? []).some((x) => { try { const u = new URL(x); return !!(u.username || u.password || secretos(u).length) || /[#&?][^=&]*token=/i.test(u.hash) } catch { return false } })
/** Quita credenciales de una URL antes de mostrarla o registrarla. */
export function limpiarUrl(url: string): string {
  try {
    const u = new URL(url)
    if (u.username || u.password) { u.username = ''; u.password = '' }
    let q = u.search
    for (const k of secretos(u)) { u.searchParams.set(k, 'oculto'); q = u.search }
    return `${u.protocol === 'about:' ? u.href : `${u.origin}${u.pathname}${q}`}${/[=]/.test(u.hash) ? '' : u.hash}`
  } catch { return url.slice(0, 200) }
}
export const ocultarSecretos = (t: string) => t.replace(URLS, (u) => limpiarUrl(u)).replace(LLAVES, '$1•••')

/** Órdenes que llevan una contraseña o un código de acceso escrito. */
export function traeClave(texto: string): boolean {
  const t = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  return /\b(?:escribe|digita|teclea|ingresa|pon)\s+\S.*?\s+(?:en|como)\s+(?:(?:el|la|mi|su|campo|casilla|de)\s+)*["'“«]?(?:contrasena|clave|password|passw|pin\b|token|otp|cvv|codigo de (?:verificacion|seguridad|acceso))/.test(t)
    || /\b(?:contrasena|password)\s*(?:es\s|[:=])\s*\S|\b(?:clave|pin)\s*[:=]\s*\S/.test(t)
}

export interface LecturaCufe {
  cufe: string; tipo: 'factura' | 'nota_credito' | 'nota_debito' | 'soporte'
  folio: string; prefijo: string; numero: string; fecha: string
  emisor: ParteFiscal; receptor: ParteFiscal
  iva: number | null; total: number | null
  faltantes: string[]
}

/** Lee el detalle que muestra la consulta pública de la DIAN (o su copia pegada). Solo toma lo que está escrito. */
export function leerDetalleDian(texto: string): LecturaCufe | null {
  const junto = unirCufe(texto), c = cufesEn(junto)
  if (c.length !== 1) return null
  const t = junto.replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ')
  const tras = (zona: string, etiqueta: string) => new RegExp(`(?:^|\\n) *${etiqueta} *:? *\\n? *([^\\n]+)`, 'i').exec(zona)?.[1]?.trim() ?? ''
  const zona = (desde: RegExp, hasta: RegExp) => { const i = t.search(desde); if (i < 0) return ''; const z = t.slice(i).replace(desde, ''), f = z.search(hasta); return f < 0 ? z.slice(0, 600) : z.slice(0, f) }
  const ze = zona(/datos del emisor/i, /datos del receptor|totales/i), zr = zona(/datos del receptor/i, /totales|eventos|datos del emisor/i), zt = zona(/totales(?: e impuestos)?/i, /eventos|leg[ií]timo|validaciones/i)
  const parte = (z: string): ParteFiscal => { const m = /(\d[\d.]{4,13}\d)(?:-(\d))?/.exec(tras(z, 'NIT')); return { nit: (m?.[1] ?? '').replace(/\D/g, ''), dv: m?.[2] ?? '', nombre: tras(z, '(?:Nombre|Raz[oó]n social)') } }
  const dinero = (s: string) => { const n = /\d/.test(s) ? parseValor(s) : NaN; return Number.isFinite(n) && n >= 0 ? Math.round(n) : null }
  const prefijo = tras(t, '(?:Serie|Prefijo)').replace(/^(folio|n[uú]mero).*$/i, ''), numero = tras(t, '(?:Folio|N[uú]mero)')
  const f = /fecha(?: y hora)?(?: de)? (?:emisi[oó]n|generaci[oó]n)[^\d\n]*\n? *(?:(\d{4})[-/](\d{2})[-/](\d{2})|(\d{2})[-/](\d{2})[-/](\d{4}))/i.exec(t)
  const fecha = f ? (f[1] ? `${f[1]}-${f[2]}-${f[3]}` : `${f[6]}-${f[5]}-${f[4]}`) : ''
  const emisor = parte(ze), receptor = parte(zr), iva = dinero(tras(zt, 'IVA')), total = dinero(tras(zt, 'Total(?: a pagar)?'))
  const campos: [string, unknown][] = [['número', numero], ['fecha de emisión', esFecha(fecha)], ['NIT del emisor', emisor.nit], ['NIT del receptor', receptor.nit], ['IVA', iva !== null], ['total', total !== null]]
  return {
    cufe: c[0], tipo: /nota (?:de )?cr[eé]dito/i.test(t.slice(0, 1500)) ? 'nota_credito' : /nota (?:de )?d[eé]bito/i.test(t.slice(0, 1500)) ? 'nota_debito' : /documento soporte/i.test(t.slice(0, 1500)) ? 'soporte' : 'factura',
    folio: `${prefijo}${numero}`, prefijo, numero, fecha: esFecha(fecha) ? fecha : '', emisor, receptor, iva, total, faltantes: campos.filter(([, v]) => !v).map(([n]) => n),
  }
}

/** Borrador para revisión. No trae líneas ni forma de pago: por eso la auditoría impide contabilizarlo hasta cargar el XML. */
export function borradorDeCufe(l: LecturaCufe, nitEmpresa: string): Omit<Documento, 'id' | 'empresaId' | 'centroCosto' | 'estado'> {
  if (l.faltantes.length) throw new Error(`La consulta no trae: ${l.faltantes.join(', ')}. Carga el XML del documento.`)
  if (l.emisor.nit !== nitEmpresa && l.receptor.nit !== nitEmpresa) throw new Error(`El documento no corresponde a la empresa activa (emisor ${l.emisor.nit}, receptor ${l.receptor.nit}).`)
  if (l.iva! > l.total!) throw new Error('El IVA es mayor que el total: revisa la consulta.')
  const emitido = l.emisor.nit === nitEmpresa && l.tipo !== 'soporte', nota = l.tipo === 'nota_credito' || l.tipo === 'nota_debito'
  const tipo: TipoDocumento = l.tipo === 'factura' ? (emitido ? 'venta' : 'compra') : l.tipo
  const detalle: DetalleFiscal = { prefijo: l.prefijo, numero: l.numero, codigoUnico: nota ? 'CUDE' : l.tipo === 'soporte' ? 'CUDS' : 'CUFE', emisor: l.emisor, receptor: l.receptor, subtotal: null, baseGravable: null, descuentos: null, cargos: null, anticipos: null, impuestos: [{ codigo: '01', nombre: 'IVA', tarifa: null, base: null, valor: l.iva! }], retenciones: [] }
  return { tipo, sentido: nota ? (emitido ? 'emitida' : 'recibida') : undefined, folio: l.folio, fecha: l.fecha, formaPago: 'credito', terceroNit: emitido ? l.receptor.nit : l.emisor.nit, lineas: [], base: l.total! - l.iva!, iva: l.iva!, total: l.total!, moneda: 'COP', cufe: l.cufe, radian: [], origen: 'CUFE', detalle, faltantes: ['líneas', 'forma de pago', 'retenciones'] }
}
