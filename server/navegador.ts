/**
 * Navegador real del Mini-PC: un Chrome o Edge instalado, sin ventana, con perfil temporal que se borra al cerrar.
 * Se controla por una tubería privada (sin puerto de depuración abierto) y nunca usa el perfil del usuario.
 */
import { type ChildProcess, spawn } from 'node:child_process'
import { lookup } from 'node:dns/promises'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { BlockList, isIP } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Readable, Writable } from 'node:stream'
import { type Accion, type Actor, type EstadoNav, type EventoNav, NAV_CERRADO } from '../src/agent/tiposNavegador.ts'

const MAX_XML = 5_000_000
const INACTIVO = 60_000

const privadas = new BlockList()
for (const [r, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]] as const) privadas.addSubnet(r, n, 'ipv4')
for (const [r, n] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['64:ff9b::', 96]] as const) privadas.addSubnet(r, n, 'ipv6')
export function ipPrivada(ip: string): boolean {
  const v = isIP(ip)
  // BlockList también compara las IPv4 mapeadas en IPv6 (::ffff:a.b.c.d) contra las reglas IPv4.
  return v === 0 || privadas.check(ip, v === 6 ? 'ipv6' : 'ipv4')
}

/** Motivo para no abrir una dirección, o vacío si se puede. */
export async function motivoBloqueo(u: string, oficial: ((u: string) => unknown) | null, resolver = (h: string) => lookup(h, { all: true })): Promise<string> {
  let url: URL
  try { url = new URL(u) } catch { return 'La dirección no es válida.' }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return `No se abren direcciones ${url.protocol}`
  if (url.username || url.password) return 'La dirección incluye credenciales. Quítalas para abrirla.'
  if (oficial && !oficial(u)) return `El agente solo abre sitios oficiales, y ${url.hostname} no lo es. Toma el control para abrirlo tú.`
  const h = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return 'No se abren direcciones de este equipo ni de la red interna.'
  // Si el DNS falla, Chrome mostrará su propio error de red.
  const ips = isIP(h) ? [h] : await resolver(h).then((x) => x.map((y) => y.address), () => [] as string[])
  return ips.some(ipPrivada) ? 'No se abren direcciones de este equipo ni de la red interna.' : ''
}

const PERFIL = 'nomiaudit-nav-'
/** Perfiles cerrados que aún no se han podido borrar. */
const restos = new Set<string>()
function borrar(dir: string) {
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); restos.delete(dir) } catch { /* Chrome aún lo usa: se borra al volver a iniciar la app */ }
}
/** Al terminar el proceso ya no corren temporizadores: lo pendiente se borra en el acto. */
export const borrarRestos = () => { for (const d of restos) borrar(d) }
/** Borra perfiles de ejecuciones que terminaron de golpe. El nombre lleva el proceso dueño: si sigue vivo, no se toca. */
export function borrarHuerfanos(base = tmpdir()) {
  const vivo = (pid: number) => { try { process.kill(pid, 0); return true } catch (e) { return (e as { code?: string }).code !== 'ESRCH' } }
  for (const n of readdirSync(base)) { const pid = new RegExp(`^${PERFIL}(\\d+)-`).exec(n)?.[1]; if (pid && !vivo(Number(pid))) borrar(join(base, n)) }
}

export function buscarNavegador(env: Record<string, string>): string | null {
  const w = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean) as string[]
  const rutas = env.NAVEGADOR_PATH ? [env.NAVEGADOR_PATH]
    : process.platform === 'win32' ? w.flatMap((p) => [join(p, 'Google/Chrome/Application/chrome.exe'), join(p, 'Microsoft/Edge/Application/msedge.exe')])
      : process.platform === 'darwin' ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
        : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge']
  return rutas.find((r) => existsSync(r)) ?? null
}

/** Funciones que corren dentro de la página, en un mundo aislado que sus scripts no pueden alterar. */
const AYUDAS = `
const limpio = (s) => (s ?? '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/\\s+/g, ' ').trim().toLowerCase();
const visible = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05; };
const nombre = (e) => (e.getAttribute('aria-label') || (e.labels && e.labels[0] && e.labels[0].innerText) || (/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) ? (/^(submit|button|reset)$/.test(e.type) ? e.value : '') || e.placeholder || e.title || e.name || e.id : e.innerText || e.title || (e.querySelector('img') || {}).alt) || '').replace(/\\s+/g, ' ').trim().slice(0, 120);
const busqueda = (e) => e.type === 'search' || e.getAttribute('role') === 'searchbox' || !!e.closest('[role=search]') || /busc|search|consultar|^q$/.test(limpio(nombre(e) + ' ' + (e.name || '')));
const critico = (e) => /envi|present|firm|pag(ar|o)|transmit|acept|elimin|borr|confirm|autoriz|radic|registr|guard|continu|ingres|inici|anul|transfer|rechaz|aprob|finaliz|solicitar|generar|procesar|submit|sign|delete|accept|login/.test(limpio(nombre(e)));
const navega = (e) => { const a = e.closest('a[href]'); return !!a && /^https?:$/.test(a.protocol) && !a.getAttribute('href').startsWith('#') && a.getAttribute('role') !== 'button' && !a.hasAttribute('onclick') && !e.hasAttribute('onclick'); };
const inocuo = (e) => navega(e) || busqueda(e) || (!e.hasAttribute('onclick') && (/^(SUMMARY|LABEL)$/.test(e.tagName) || /^(checkbox|radio)$/.test(e.type) || /^(tab|option)$/.test(e.getAttribute('role') || '') || e.hasAttribute('aria-expanded') || e.hasAttribute('aria-haspopup')));
`
const LEER = `(() => { const x = document.getElementById('webkit-xml-viewer-source-xml'), t = x ? new XMLSerializer().serializeToString(x.firstElementChild || x) : (document.body ? document.body.innerText : ''); return { url: location.href, titulo: document.title, texto: t.slice(0, x ? 5000000 : 60000), recortado: !x && t.length > 60000, xml: !!x }; })()`
const REVISAR = `(() => { const n = performance.getEntriesByType('navigation')[0], t = document.body ? document.body.innerText.slice(0, 3000) : ''; const reto = [...document.querySelectorAll('iframe')].some((f) => /recaptcha\\/(api2|enterprise)\\/bframe|turnstile|hcaptcha|challenges\\.cloudflare/.test(f.src) && f.getBoundingClientRect().height > 40 && getComputedStyle(f).visibility !== 'hidden'); return { titulo: document.title, http: n ? n.responseStatus : 0, texto: t, reto }; })()`
const FOCO = `(() => { ${AYUDAS} const e = document.activeElement; if (!e || e === document.body) return { etiqueta: '', envia: false, clave: false }; return { etiqueta: nombre(e), envia: !busqueda(e), clave: e.type === 'password' }; })()`
const OPCIONES = `(() => { const e = document.activeElement; return e && e.tagName === 'SELECT' ? { opciones: [...e.options].slice(0, 400).map((o) => o.text), actual: e.selectedIndex } : { opciones: [], actual: -1 }; })()`
const elegir = (i: number) => `(() => { const e = document.activeElement; if (!e || e.tagName !== 'SELECT' || !e.options[${i}]) return false; e.selectedIndex = ${i}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`
const localizar = (texto: string, campo: boolean) => `(() => { ${AYUDAS}
const q = limpio(${JSON.stringify(texto)}), campo = ${campo};
const c = [...document.querySelectorAll(campo ? 'input:not([type=hidden]):not([type=submit]):not([type=button]),textarea,select,[contenteditable=true],[role=textbox],[role=combobox]' : 'a,button,summary,label,input[type=submit],input[type=button],input[type=checkbox],input[type=radio],[role=button],[role=link],[role=tab],[role=menuitem],[role=option],[onclick]')].filter(visible);
const p = (e) => { const n = limpio(nombre(e)); if (!n) return 0; return n === q ? 4 : n.startsWith(q) ? 3 : n.includes(q) ? 2 : campo && limpio([e.name, e.id, e.placeholder, e.title].join(' ')).includes(q) ? 1 : 0; };
const m = c.map((e) => [p(e), e]).filter((x) => x[0]).sort((a, b) => b[0] - a[0] || nombre(a[1]).length - nombre(b[1]).length)[0];
if (!m) return null;
const e = m[1], r = e.getBoundingClientRect(), y = r.top + r.height / 2, x = Math.min(Math.max(r.left + r.width / 2, 1), innerWidth - 1), fuera = y < 40 ? y - innerHeight / 2 : y > innerHeight - 40 ? y - innerHeight / 2 : 0;
const max = document.documentElement.scrollHeight - innerHeight - scrollY, d = Math.max(-scrollY, Math.min(max, fuera)), arriba = d ? null : document.elementFromPoint(x, y);
return { x, y, etiqueta: nombre(e), desplazar: Math.abs(d) < 2 ? 0 : d, envia: critico(e) || !inocuo(e), clave: e.type === 'password', lista: e.tagName === 'SELECT', tapado: !!arriba && !(e.contains(arriba) || arriba.contains(e) || (arriba.closest('label') && arriba.closest('label').control === e)) };
})()`

const ANTIBOT = /bloquead[ao] por controles de seguridad|captcha|no eres un robot|not a robot|verif\w+ (that )?(you are|que eres) (un |a )?human|unusual traffic|request blocked|acceso denegado|access denied|just a moment|incapsula|attention required/i
const TECLAS_TEXTO: Record<string, string> = { Enter: '\r', Tab: '' }

type Msg = { id?: number; sessionId?: string; method?: string; params?: any; result?: any; error?: { message: string } }

export class Navegador {
  estado: EstadoNav = { ...NAV_CERRADO }
  private env: Record<string, string>
  private oficial: (u: string) => unknown
  private proc: ChildProcess | null = null
  private perfil = ''
  private sesion = ''
  private marcoRaiz = ''
  private n = 0
  private espera = new Map<number, { ok: (x: any) => void; mal: (e: Error) => void; t: NodeJS.Timeout }>()
  private oyentes = new Set<(e: EventoNav) => void>()
  private ultimo: string | null = null
  private abriendo: Promise<void> | null = null
  private actor: Actor = 'Humano'
  private ocio: NodeJS.Timeout | null = null
  private bajadas = new Map<string, string>()
  /** Dirección rechazada por la política: evita que el error genérico de Chrome tape el motivo. */
  private rechazo = ''
  /** Cambia al detener: una dirección que aún se estaba comprobando ya no se abre. */
  private viaje = 0

  constructor(env: Record<string, string>, oficial: (u: string) => unknown) { this.env = env; this.oficial = oficial }

  escuchar(f: (e: EventoNav) => void): () => void {
    this.oyentes.add(f)
    if (this.ocio) { clearTimeout(this.ocio); this.ocio = null }
    f({ estado: this.estado })
    if (this.ultimo) f({ marco: this.ultimo })
    return () => { this.oyentes.delete(f); if (!this.oyentes.size) { this.actor = 'Humano'; this.vigilarOcio() } }
  }
  /** Sin ninguna pestaña de la app conectada, el navegador se cierra solo. */
  private vigilarOcio() { if (this.ocio) clearTimeout(this.ocio); this.ocio = setTimeout(() => this.cerrar(), INACTIVO); this.ocio.unref() }
  private emitir(e: EventoNav) { for (const f of this.oyentes) f(e) }
  private poner(p: Partial<EstadoNav>) { this.estado = { ...this.estado, ...p }; this.emitir({ estado: this.estado }) }

  abrir(): Promise<void> {
    if (this.estado.abierto) return Promise.resolve()
    return (this.abriendo ??= this.lanzar().catch((e) => { this.cerrar(); throw e }).finally(() => { this.abriendo = null }))
  }

  private async lanzar() {
    const exe = buscarNavegador(this.env)
    if (!exe) throw Object.assign(new Error('No encontré Chrome ni Edge en este equipo. Instala uno o define NAVEGADOR_PATH en .env.local.'), { codigo: 'SIN_NAVEGADOR' })
    this.perfil = mkdtempSync(join(tmpdir(), `${PERFIL}${process.pid}-`))
    const { ancho, alto } = this.estado
    const p = spawn(exe, ['--headless=new', '--remote-debugging-pipe', `--user-data-dir=${this.perfil}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--mute-audio', '--lang=es-CO', `--window-size=${ancho},${alto}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true })
    this.proc = p
    p.once('error', () => this.caido(p))
    p.once('exit', () => this.caido(p))
    ;(p.stdio[3] as Writable).on('error', () => {})
    let resto = ''
    const sale = p.stdio[4] as Readable
    sale.setEncoding('utf8')
    sale.on('error', () => {})
    sale.on('data', (d: string) => { resto += d; for (let i = resto.indexOf('\0'); i >= 0; i = resto.indexOf('\0')) { const m = JSON.parse(resto.slice(0, i)) as Msg; resto = resto.slice(i + 1); this.recibir(m) } })
    await this.cdp('Browser.getVersion', {}, false)
    const { targetInfos } = await this.cdp('Target.getTargets', {}, false)
    const { sessionId } = await this.cdp('Target.attachToTarget', { targetId: targetInfos.find((t: any) => t.type === 'page').targetId, flatten: true }, false)
    this.sesion = sessionId
    await this.cdp('Target.setDiscoverTargets', { discover: true }, false)
    await this.cdp('Browser.setDownloadBehavior', { behavior: 'allowAndName', downloadPath: this.perfil, eventsEnabled: true }, false)
    await this.cdp('Page.enable')
    this.marcoRaiz = (await this.cdp('Page.getFrameTree')).frameTree.frame.id
    await this.vigilarMarcos(this.sesion)
    await this.cdp('Emulation.setDeviceMetricsOverride', { width: ancho, height: alto, deviceScaleFactor: 1, mobile: false })
    await this.cdp('Page.startScreencast', { format: 'jpeg', quality: 72, maxWidth: ancho, maxHeight: alto })
    this.actor = 'Humano'
    this.poner({ ...NAV_CERRADO, abierto: true })
    if (!this.oyentes.size) this.vigilarOcio()
  }

  /** Un marco de otro sitio corre en su propio proceso: necesita su propio filtro antes de empezar a cargar. */
  private async vigilarMarcos(sesion: string) {
    await this.cdp('Fetch.enable', { patterns: [{ urlPattern: '*', resourceType: 'Document' }] }, sesion)
    await this.cdp('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true, filter: [{ type: 'iframe' }] }, sesion)
  }

  private caido(p: ChildProcess) {
    if (this.proc !== p) return
    this.limpiar()
    this.poner({ ...NAV_CERRADO, error: 'El navegador del Mini-PC se cerró. Vuelve a abrirlo.' })
  }
  private limpiar() {
    for (const e of this.espera.values()) { clearTimeout(e.t); e.mal(new Error('El navegador se cerró.')) }
    this.espera.clear(); this.bajadas.clear(); this.proc = null; this.ultimo = null; this.sesion = ''
    const dir = this.perfil
    this.perfil = ''
    // Chrome tarda en soltar los archivos del perfil en Windows.
    if (dir) { restos.add(dir); setTimeout(() => borrar(dir), 800) }
  }
  cerrar() {
    const p = this.proc
    if (this.ocio) { clearTimeout(this.ocio); this.ocio = null }
    if (!p) return
    this.limpiar()
    p.kill()
    this.poner({ ...NAV_CERRADO })
  }

  private cdp(method: string, params: object = {}, destino: boolean | string = true, ms = 15_000): Promise<any> {
    return new Promise((ok, mal) => {
      if (!this.proc) return mal(new Error('El navegador del Mini-PC está cerrado.'))
      const id = ++this.n
      const t = setTimeout(() => { this.espera.delete(id); mal(new Error('El navegador no respondió a tiempo.')) }, ms)
      this.espera.set(id, { ok, mal, t })
      ;(this.proc.stdio[3] as Writable).write(`${JSON.stringify({ id, method, params, ...(destino ? { sessionId: destino === true ? this.sesion : destino } : {}) })}\0`)
    })
  }
  /** Un clic o tecla que abre un diálogo no responde hasta que alguien lo cierre: no es un fallo. */
  private entrada(params: [string, object]): Promise<void> { return this.cdp(...params).then(() => {}, (e) => { if (!this.estado.dialogo) throw e }) }
  private aviso(p: Promise<unknown>) { p.catch(() => {}) }

  private recibir(m: Msg) {
    if (m.id) {
      const e = this.espera.get(m.id)
      if (!e) return
      this.espera.delete(m.id); clearTimeout(e.t)
      return m.error ? e.mal(new Error(m.error.message)) : e.ok(m.result)
    }
    const p = m.params
    switch (m.method) {
      case 'Page.screencastFrame': this.aviso(this.cdp('Page.screencastFrameAck', { sessionId: p.sessionId })); this.ultimo = p.data; return this.emitir({ marco: p.data })
      case 'Page.frameStartedLoading': case 'Page.frameStartedNavigating': if (p.frameId === this.marcoRaiz) this.poner({ cargando: true }); return
      case 'Page.frameNavigated': {
        if (p.frame.parentId) return
        const fallo = !!p.frame.unreachableUrl
        this.poner({ url: p.frame.unreachableUrl || (p.frame.url === 'about:blank' ? '' : p.frame.url), titulo: '', bloqueo: '', error: fallo ? this.rechazo || this.estado.error || 'No se pudo cargar la página. Revisa la dirección o tu conexión.' : '' })
        if (!fallo) this.rechazo = ''
        return this.aviso(this.historial())
      }
      case 'Page.navigatedWithinDocument': if (p.frameId === this.marcoRaiz) { this.poner({ url: p.url }); this.aviso(this.historial()) } return
      case 'Page.frameStoppedLoading': if (p.frameId === this.marcoRaiz) this.aviso(this.revisar()); return
      case 'Fetch.requestPaused': return this.aviso(this.filtrar(p, m.sessionId))
      case 'Target.attachedToTarget': if (p.targetInfo.type === 'iframe') this.aviso(this.vigilarMarcos(p.sessionId).then(() => this.cdp('Runtime.runIfWaitingForDebugger', {}, p.sessionId))); return
      case 'Page.javascriptDialogOpening': return this.poner({ dialogo: { tipo: p.type, mensaje: String(p.message).slice(0, 500) } })
      case 'Page.javascriptDialogClosed': return this.poner({ dialogo: null })
      // Un solo visor: las ventanas nuevas se abren en la misma pestaña, pasando por el mismo filtro.
      case 'Page.windowOpen': if (/^https?:/.test(p.url)) this.aviso(this.accion({ tipo: 'ir', url: p.url })); return
      case 'Target.targetCreated': if (p.targetInfo.type === 'page' && p.targetInfo.openerId) this.aviso(this.cdp('Target.closeTarget', { targetId: p.targetInfo.targetId }, false)); return
      case 'Browser.downloadWillBegin': {
        const nombre = String(p.suggestedFilename).replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 120)
        if (/\.xml$/i.test(nombre)) return void this.bajadas.set(p.guid, nombre)
        this.aviso(this.cdp('Browser.cancelDownload', { guid: p.guid }, false))
        return this.emitir({ descarga: { id: p.guid, nombre, ok: false, mensaje: 'Descarga bloqueada: el Mini-PC solo recibe archivos .xml. Si es un ZIP de la DIAN, descárgalo en tu navegador, extráelo y carga el XML.' } })
      }
      case 'Browser.downloadProgress': {
        const nombre = this.bajadas.get(p.guid)
        if (!nombre) return
        if (p.receivedBytes > MAX_XML || p.totalBytes > MAX_XML) { this.bajadas.delete(p.guid); this.aviso(this.cdp('Browser.cancelDownload', { guid: p.guid }, false)); return this.emitir({ descarga: { id: p.guid, nombre, ok: false, mensaje: 'El archivo supera 5 MB.' } }) }
        if (p.state === 'inProgress') return
        this.bajadas.delete(p.guid)
        const ruta = join(this.perfil, p.guid)
        try {
          if (p.state !== 'completed' || statSync(ruta).size > MAX_XML) throw new Error()
          const datos = readFileSync(ruta).toString('base64')
          rmSync(ruta, { force: true })
          return this.emitir({ descarga: { id: p.guid, nombre, ok: true, mensaje: 'XML recibido.', datos } })
        } catch { return this.emitir({ descarga: { id: p.guid, nombre, ok: false, mensaje: 'La descarga no terminó.' } }) }
      }
    }
  }

  private async filtrar(p: any, sesion = this.sesion) {
    const raiz = p.frameId === this.marcoRaiz, motivo = await motivoBloqueo(p.request.url, raiz && this.actor === 'IA' ? this.oficial : null)
    if (!motivo) return this.cdp('Fetch.continueRequest', { requestId: p.requestId }, sesion)
    if (raiz) this.rechazo = motivo
    await this.cdp('Fetch.failRequest', { requestId: p.requestId, errorReason: 'BlockedByClient' }, sesion)
  }
  private async historial() {
    const h = await this.cdp('Page.getNavigationHistory')
    this.poner({ atras: h.currentIndex > 1 || (h.currentIndex === 1 && h.entries[0].url !== 'about:blank'), adelante: h.currentIndex < h.entries.length - 1 })
  }
  private async revisar() {
    // Al confirmar la navegación el historial aún no incluye la página nueva.
    await this.historial().catch(() => {})
    if (this.estado.error || !this.estado.url) return this.poner({ cargando: false })
    const r = await this.evaluar(REVISAR).catch(() => null)
    if (!r) return this.poner({ cargando: false })
    const host = (() => { try { return new URL(this.estado.url).hostname } catch { return 'El sitio' } })()
    const bloqueo = r.reto || (r.texto.trim().length < 1500 && ANTIBOT.test(`${r.titulo} ${r.texto}`)) ? `${host} pide verificación humana o no admite navegadores automatizados. Nomiaudit no la evade: complétala tú aquí o abre la página en tu navegador.` : ''
    this.poner({ cargando: false, titulo: r.titulo, bloqueo, error: !bloqueo && r.http >= 400 ? `${host} respondió HTTP ${r.http}.` : '' })
  }
  private async evaluar(expression: string): Promise<any> {
    const { executionContextId } = await this.cdp('Page.createIsolatedWorld', { frameId: this.marcoRaiz, worldName: 'nomiaudit' })
    const r = await this.cdp('Runtime.evaluate', { expression, contextId: executionContextId, returnByValue: true, timeout: 5000 })
    if (r.exceptionDetails) throw new Error('No se pudo leer la página.')
    return r.result.value
  }
  private async ir(url: string) {
    const viaje = ++this.viaje
    const motivo = await motivoBloqueo(url, this.actor === 'IA' ? this.oficial : null)
    if (motivo) { this.poner({ error: motivo, bloqueo: '', cargando: false }); throw new Error(motivo) }
    if (viaje !== this.viaje) return
    this.rechazo = ''
    this.poner({ error: '', bloqueo: '', cargando: true })
    const r = await this.cdp('Page.navigate', { url }, true, 45_000).catch((e) => { this.poner({ cargando: false, error: 'La página tardó demasiado en responder.' }); throw e })
    if (r.errorText && r.errorText !== 'net::ERR_ABORTED') this.poner({ cargando: false, error: this.rechazo || errorRed(r.errorText) })
    if (r.errorText === 'net::ERR_ABORTED') this.poner({ cargando: false })
  }
  private async mover(d: -1 | 1) {
    const h = await this.cdp('Page.getNavigationHistory'), e = h.entries[h.currentIndex + d]
    if (!e || e.url === 'about:blank') return
    this.poner({ error: '', bloqueo: '' })
    await this.cdp('Page.navigateToHistoryEntry', { entryId: e.id })
  }

  async accion(a: Accion): Promise<unknown> {
    const num = (x: unknown, max = 20_000) => { const v = Number(x); if (!Number.isFinite(v) || Math.abs(v) > max) throw new Error('Coordenada inválida.'); return v }
    switch (a.tipo) {
      case 'ir': return this.ir(String(a.url))
      case 'atras': return this.mover(-1)
      case 'adelante': return this.mover(1)
      case 'recargar': this.poner({ error: '', bloqueo: '' }); return this.cdp('Page.reload').then(() => {})
      case 'detener': this.viaje++; await this.cdp('Page.stopLoading'); return this.poner({ cargando: false })
      case 'raton': return this.entrada(['Input.dispatchMouseEvent', { type: { mover: 'mouseMoved', abajo: 'mousePressed', arriba: 'mouseReleased' }[a.evento], x: num(a.x), y: num(a.y), button: a.evento === 'mover' ? 'none' : (a.boton ?? 'left'), clickCount: a.evento === 'mover' ? 0 : Math.min(3, a.clics ?? 1), modifiers: a.mod ?? 0 }])
      case 'rueda': return this.cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: num(a.x), y: num(a.y), deltaX: num(a.dx), deltaY: num(a.dy) }).then(() => {})
      case 'tecla': {
        const key = String(a.key).slice(0, 20), texto = a.evento === 'abajo' && !((a.mod ?? 0) & 6) ? ([...key].length === 1 ? key : TECLAS_TEXTO[key]) : undefined
        if (this.actor === 'IA' && texto) await this.sinClave()
        // Ctrl+A no selecciona por sí solo en un navegador controlado: hay que nombrar el comando.
        const commands = a.evento === 'abajo' && (a.mod ?? 0) & 6 && key.toLowerCase() === 'a' ? ['selectAll'] : undefined
        return this.entrada(['Input.dispatchKeyEvent', { type: a.evento === 'arriba' ? 'keyUp' : texto ? 'keyDown' : 'rawKeyDown', key, code: String(a.code).slice(0, 30), windowsVirtualKeyCode: a.codigo | 0, modifiers: a.mod ?? 0, ...(texto ? { text: texto } : {}), ...(commands ? { commands } : {}) }])
      }
      case 'insertar': if (this.actor === 'IA') await this.sinClave(); return this.cdp('Input.insertText', { text: String(a.texto).slice(0, 10_000) }).then(() => {})
      case 'leer': return this.evaluar(LEER)
      case 'localizar': return this.evaluar(localizar(String(a.texto).slice(0, 200), !!a.campo))
      case 'foco': return this.evaluar(FOCO)
      case 'opciones': return this.evaluar(OPCIONES)
      case 'elegir': return this.evaluar(elegir(a.indice | 0))
      case 'dialogo': return this.cdp('Page.handleJavaScriptDialog', { accept: !!a.aceptar, ...(a.texto !== undefined ? { promptText: String(a.texto).slice(0, 1000) } : {}) }).then(() => {})
      case 'control': this.actor = a.actor === 'IA' ? 'IA' : 'Humano'; return
      default: throw new Error('Acción desconocida.')
    }
  }
  private async sinClave() { if ((await this.evaluar(FOCO)).clave) throw new Error('El agente no escribe contraseñas. Toma el control e ingrésala tú.') }
}

function errorRed(t: string): string {
  if (/NAME_NOT_RESOLVED/.test(t)) return 'No existe ese sitio o falló el DNS.'
  if (/INTERNET_DISCONNECTED/.test(t)) return 'Este equipo no tiene conexión a internet.'
  if (/CERT_|SSL_/.test(t)) return 'El certificado de seguridad del sitio no es válido. No se abre por seguridad.'
  if (/TIMED_OUT/.test(t)) return 'El sitio tardó demasiado en responder.'
  if (/BLOCKED_BY_RESPONSE/.test(t)) return 'El sitio prohíbe mostrarse aquí (X-Frame-Options o CSP).'
  if (/CONNECTION_/.test(t)) return 'El sitio cerró o rechazó la conexión.'
  return `No se pudo cargar la página (${t.replace('net::', '')}).`
}
