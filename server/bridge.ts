/**
 * Puente local de Nomiaudit. Corre dentro de Vite (dev y preview) y solo atiende a la propia app.
 *  - /api/estado    qué proveedores tienen credencial (nunca devuelve la llave)
 *  - /api/ia        consulta a un modelo
 *  - /api/navegar   lectura GET de sitios de la lista permitida
 *  - /api/navegador navegador real del Mini-PC (abrir, acción, eventos, cerrar)
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import tls from 'node:tls'
import type { Plugin, PreviewServer, ViteDevServer } from 'vite'
import Anthropic from '@anthropic-ai/sdk'
import type { Accion } from '../src/agent/tiposNavegador.ts'
import { Navegador, borrarHuerfanos, borrarRestos, buscarNavegador } from './navegador.ts'

type Env = Record<string, string>
type Proveedor = 'claude' | 'gemini' | 'groq' | 'ollama'
interface Peticion { proveedor: Proveedor; modelo: string; sistema: string; mensajes: { rol: 'usuario' | 'asistente'; texto: string }[]; llave?: string }

export const SITIOS_PERMITIDOS = ['dian.gov.co', 'superfinanciera.gov.co', 'banrep.gov.co', 'suin-juriscol.gov.co', 'mintrabajo.gov.co', 'ctcp.gov.co', 'rues.org.co']

export function urlPermitida(u: string): URL | null {
  let url: URL
  try { url = new URL(u) } catch { return null }
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) return null
  return SITIOS_PERMITIDOS.some((d) => url.hostname === d || url.hostname.endsWith(`.${d}`)) ? url : null
}

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/
/** Bloquea llamadas desde otras páginas web (CSRF) y ataques de DNS rebinding. */
export function origenValido(req: Pick<IncomingMessage, 'headers'>): boolean {
  const { host, origin } = req.headers
  if (!host || !LOCAL.test(host)) return false
  if (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(String(req.headers['sec-fetch-site']))) return false
  return !origin || origin === `http://${host}`
}

const MAX_CUERPO = 256 * 1024
async function leerJson(req: IncomingMessage): Promise<unknown> {
  if (!/^application\/json/.test(req.headers['content-type'] ?? '')) throw new Error('Se espera application/json.')
  const partes: Buffer[] = []
  let n = 0
  for await (const p of req) { n += (p as Buffer).length; if (n > MAX_CUERPO) throw new Error('Petición demasiado grande.'); partes.push(p as Buffer) }
  return JSON.parse(Buffer.concat(partes).toString('utf8'))
}

async function postJson(url: string, cuerpo: unknown, headers: Record<string, string> = {}): Promise<any> {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(90_000) })
  if (!r.ok) throw new Error(`El proveedor respondió ${r.status}. ${(await r.text()).slice(0, 200)}`)
  return r.json()
}

async function preguntarClaude(p: Peticion, llave?: string): Promise<string> {
  // Sin llave explícita, el SDK busca ANTHROPIC_API_KEY o el perfil de `ant auth login`.
  const cliente = new Anthropic({ timeout: 90_000, maxRetries: 1, ...(llave ? { apiKey: llave } : {}) })
  const params = {
    model: p.modelo, max_tokens: 16_000, system: p.sistema, output_config: { effort: 'medium' as const },
    messages: p.mensajes.map((m) => ({ role: m.rol === 'usuario' ? ('user' as const) : ('assistant' as const), content: m.texto })),
  }
  try {
    // Reintento automático en otro modelo si un clasificador rechaza por error; Haiku no lo admite.
    const r = p.modelo.includes('haiku')
      ? await cliente.beta.messages.create(params)
      : await cliente.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
    if (r.stop_reason === 'refusal') throw new Error('Claude declinó responder esta consulta.')
    return r.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n')
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error('Credencial de Claude inválida o vencida.')
    if (e instanceof Anthropic.RateLimitError) throw new Error('Límite de uso de Claude alcanzado. Intenta más tarde.')
    if (e instanceof Anthropic.APIConnectionError) throw new Error('Sin conexión con la API de Claude.')
    if (e instanceof Anthropic.APIError) throw new Error(`Claude respondió ${e.status ?? 'error'}: ${e.message.slice(0, 200)}`)
    throw e
  }
}

const urlOllama = (env: Env) => {
  const u = new URL(env.OLLAMA_URL || 'http://localhost:11434')
  if (!['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) throw new Error('Ollama solo se admite en este equipo.')
  return u.origin
}

async function preguntar(p: Peticion, env: Env): Promise<string> {
  const chat = [{ role: 'system', content: p.sistema }, ...p.mensajes.map((m) => ({ role: m.rol === 'usuario' ? 'user' : 'assistant', content: m.texto }))]
  if (p.proveedor === 'claude') return preguntarClaude(p, p.llave || env.ANTHROPIC_API_KEY)
  if (p.proveedor === 'gemini') {
    const k = p.llave || env.GEMINI_API_KEY
    if (!k) throw new Error('Falta GEMINI_API_KEY.')
    const r = await postJson(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(p.modelo)}:generateContent`, {
      systemInstruction: { parts: [{ text: p.sistema }] }, contents: p.mensajes.map((m) => ({ role: m.rol === 'usuario' ? 'user' : 'model', parts: [{ text: m.texto }] })),
    }, { 'x-goog-api-key': k })
    return (r.candidates?.[0]?.content?.parts ?? []).map((x: { text?: string }) => x.text ?? '').join('')
  }
  if (p.proveedor === 'groq') {
    const k = p.llave || env.GROQ_API_KEY
    if (!k) throw new Error('Falta GROQ_API_KEY.')
    return (await postJson('https://api.groq.com/openai/v1/chat/completions', { model: p.modelo, messages: chat }, { authorization: `Bearer ${k}` })).choices?.[0]?.message?.content ?? ''
  }
  return (await postJson(`${urlOllama(env)}/api/chat`, { model: p.modelo, messages: chat, stream: false })).message?.content ?? ''
}

const entidades: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ' }
export function textoDeHtml(html: string): { titulo: string; texto: string } {
  const dec = (s: string) => s.replace(/&#(x[\da-f]+|\d+);/gi, (m, n: string) => { const c = n[0].toLowerCase() === 'x' ? parseInt(n.slice(1), 16) : Number(n); return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : m }).replace(/&(\w+);/g, (m, n: string) => entidades[n] ?? m)
  const titulo = dec(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.trim() ?? '')
  const texto = dec(html.replace(/<(script|style|noscript|svg|head)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<\/(p|div|li|tr|h\d|section|article)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t​]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim()
  return { titulo, texto }
}

const pedir = (url: URL) => fetch(url, { redirect: 'manual', headers: { accept: 'text/html', 'accept-language': 'es-CO' }, signal: AbortSignal.timeout(20_000) })
const causa = (e: unknown) => { const x = e as { name?: string; cause?: { code?: string } }; return x.cause?.code ?? x.name ?? 'desconocida' }

async function navegar(destino: string) {
  let url = urlPermitida(destino)
  if (!url) throw new Error(`Sitio fuera de la lista permitida: ${SITIOS_PERMITIDOS.join(', ')}.`)
  for (let salto = 0; salto < 5; salto++) {
    const actual = url
    // Varios portales oficiales cierran conexiones de forma intermitente: un solo reintento.
    const r = await pedir(actual).catch(() => pedir(actual)).catch((e: unknown) => { throw new Error(`${actual.hostname} no respondió (${causa(e)}). Intenta de nuevo o ábrelo en tu navegador.`) })
    const loc = r.headers.get('location')
    if (r.status >= 300 && r.status < 400 && loc) {
      const sig = urlPermitida(new URL(loc, url).href)
      if (!sig) throw new Error('El sitio redirige fuera de la lista permitida.')
      url = sig
      continue
    }
    if (!/text\/(html|plain)/.test(r.headers.get('content-type') ?? '')) throw new Error('Solo se leen páginas de texto. Descarga el archivo manualmente.')
    const { titulo, texto } = textoDeHtml((await r.text()).slice(0, 3_000_000))
    if (!r.ok) throw new Error(`${url.hostname} respondió ${r.status}.`)
    if (texto.length < 200) throw new Error(`${url.hostname} no entregó contenido legible: pide verificación antibots o carga con JavaScript. Ábrelo en tu navegador.`)
    return { url: url.href, estado: r.status, titulo, texto: texto.slice(0, 12_000), recortado: texto.length > 12_000 }
  }
  throw new Error('Demasiadas redirecciones.')
}

function validarPeticion(x: unknown): Peticion {
  const p = x as Peticion
  if (!['claude', 'gemini', 'groq', 'ollama'].includes(p?.proveedor) || typeof p.modelo !== 'string' || !/^[\w./:-]{1,80}$/.test(p.modelo) || typeof p.sistema !== 'string' || !Array.isArray(p.mensajes) || !p.mensajes.length) throw new Error('Petición inválida.')
  return p
}

/** Transmite estado, imagen y descargas del navegador por Server-Sent Events. */
function transmitir(nav: Navegador, req: IncomingMessage, res: ServerResponse) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' })
  const soltar = nav.escuchar((e) => {
    // Con la conexión congestionada se descartan imágenes, nunca estados ni descargas.
    if ('marco' in e && res.writableLength > 2_000_000) return
    res.write(`data: ${JSON.stringify(e)}\n\n`)
  })
  const latido = setInterval(() => res.write(': ok\n\n'), 20_000)
  req.on('close', () => { clearInterval(latido); soltar() })
}

export function manejador(env: Env, nav = new Navegador(env, urlPermitida)) {
  return async (req: IncomingMessage, res: ServerResponse, sig: () => void) => {
    const ruta = req.url?.split('?')[0] ?? ''
    if (!ruta.startsWith('/api/')) return sig()
    const enviar = (codigo: number, cuerpo: unknown) => { res.statusCode = codigo; res.setHeader('content-type', 'application/json; charset=utf-8'); res.setHeader('cache-control', 'no-store'); res.end(JSON.stringify(cuerpo)) }
    if (!origenValido(req)) return enviar(403, { error: 'Origen no permitido.' })
    try {
      if (ruta === '/api/estado' && req.method === 'GET') return enviar(200, { claude: !!env.ANTHROPIC_API_KEY, gemini: !!env.GEMINI_API_KEY, groq: !!env.GROQ_API_KEY, sitios: SITIOS_PERMITIDOS, navegador: !!buscarNavegador(env) })
      if (ruta === '/api/ia' && req.method === 'POST') return enviar(200, { texto: await preguntar(validarPeticion(await leerJson(req)), env) })
      if (ruta === '/api/navegar' && req.method === 'POST') return enviar(200, await navegar(String((await leerJson(req) as { url?: string }).url ?? '')))
      if (ruta === '/api/navegador/eventos' && req.method === 'GET') return transmitir(nav, req, res)
      if (ruta === '/api/navegador/abrir' && req.method === 'POST') { await leerJson(req); await nav.abrir(); return enviar(200, nav.estado) }
      if (ruta === '/api/navegador/accion' && req.method === 'POST') return enviar(200, { valor: (await nav.accion(await leerJson(req) as Accion)) ?? null })
      if (ruta === '/api/navegador/cerrar' && req.method === 'POST') { await leerJson(req); nav.cerrar(); return enviar(200, {}) }
      return enviar(404, { error: 'Ruta no encontrada.' })
    } catch (e) {
      return enviar(502, { error: e instanceof Error ? e.message : 'Error desconocido.', codigo: (e as { codigo?: string })?.codigo })
    }
  }
}

/**
 * Suma los certificados del sistema a los de Node: antivirus y proxies corporativos (Norton, Zscaler) firman
 * HTTPS con una raíz que Windows conoce y Node no. La verificación TLS sigue activa.
 */
function confiarEnSistema() {
  try { tls.setDefaultCACertificates([...new Set([...tls.getCACertificates('default'), ...tls.getCACertificates('system')])]) } catch { /* Node anterior a 22.19: usa --use-system-ca */ }
}

export function puenteNomiaudit(env: Env): Plugin {
  confiarEnSistema()
  const nav = new Navegador(env, urlPermitida), h = manejador(env, nav)
  // El perfil temporal guarda cookies: se borra al cerrar, con Ctrl+C y, si el proceso murió de golpe, en el siguiente inicio.
  const salir = () => { nav.cerrar(); borrarRestos() }, senal = () => { salir(); process.exit(130) }
  const montar = (s: Pick<ViteDevServer | PreviewServer, 'httpServer' | 'middlewares'>) => {
    s.middlewares.use((a, b, c) => void h(a, b, c))
    if (!s.httpServer) return
    borrarHuerfanos()
    process.once('exit', salir)
    process.once('SIGINT', senal); process.once('SIGHUP', senal)
    s.httpServer.once('close', () => { nav.cerrar(); process.off('SIGINT', senal); process.off('SIGHUP', senal); setTimeout(() => process.off('exit', salir), 5000).unref() })
  }
  return {
    name: 'nomiaudit-puente',
    configureServer: montar,
    configurePreviewServer: montar,
  }
}
