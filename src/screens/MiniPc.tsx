import { type FormEvent, type KeyboardEvent, type MouseEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { abrirHumano, importarDescarga, usarPagina } from '../agent/compartido'
import { conectar, orden, useNavegador } from '../agent/navegador'
import type { Accion, Opciones } from '../agent/tiposNavegador'
import { useApp } from '../store/app'
import { avisar, reportar, useSesion } from '../store/sesion'
import { Boton } from '../ui/base'
import { Icono } from '../ui/Icono'
import { ir } from '../ui/rutas'

const enviar = (a: Accion) => orden(a).catch((x) => avisar(x instanceof Error ? x.message : 'Error del navegador.', 'error'))
const verEnCausacion = (r: { ok: boolean; mensaje: string; docId?: string }) => {
  reportar(r)
  const d = r.docId && useApp.getState().documentos.find((x) => x.id === r.docId)
  if (d) { useSesion.getState().set({ docSel: d.id }); ir(`causacion/${d.tipo}`) }
}

export function ControlesNav({ ocupado }: { ocupado: boolean }) {
  const e = useNavegador((s) => s.estado)
  const b = (n: string, t: string, activo: boolean, a: Accion) => <button type="button" aria-label={t} title={t} disabled={ocupado || !e.abierto || !activo} onClick={() => void enviar(a)} className="flex h-8 w-8 items-center justify-center rounded-sm text-on-surface hover:bg-gold/15 disabled:text-muted disabled:opacity-50"><Icono n={n} className="text-[18px]" /></button>
  return <span className="flex gap-0.5">{b('arrow_back', 'Atrás', e.atras, { tipo: 'atras' })}{b('arrow_forward', 'Adelante', e.adelante, { tipo: 'adelante' })}{e.cargando ? b('close', 'Detener', true, { tipo: 'detener' }) : b('refresh', 'Recargar', !!e.url, { tipo: 'recargar' })}</span>
}

const Capa = ({ children }: { children: ReactNode }) => <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 overflow-auto bg-surface p-6 text-center">{children}</div>

export function NavegadorVivo({ ocupado, tareaId }: { ocupado: boolean; tareaId?: string }) {
  const s = useNavegador(useShallow((x) => ({ estado: x.estado, conexion: x.conexion, fallo: x.fallo, actividad: x.actividad, descargas: x.descargas, set: x.set }))), { estado: e } = s
  const sitios = useSesion((x) => x.puente?.sitios) ?? [], [leyendo, setLeyendo] = useState(false)
  const abrir = () => void conectar().catch(() => {})
  useEffect(abrir, [])
  const fuera = /^https?:/.test(e.url) && <a href={e.url} target="_blank" rel="noreferrer" className="l-lg inline-flex min-h-9 items-center gap-2 rounded-sm border border-outline bg-card px-4 hover:border-gold">Abrir en mi navegador <Icono n="open_in_new" className="text-[14px]" /></a>
  const usar = async () => { setLeyendo(true); verEnCausacion(await usarPagina(tareaId)); setLeyendo(false) }
  return (
    <div>
      {e.abierto && (e.bloqueo || (e.error && e.titulo)) && <div role="alert" className="b-sm flex flex-wrap items-center gap-3 border-b border-gold bg-gold/15 px-4 py-3"><Icono n="warning" className="text-[18px] text-gold" /><span className="min-w-48 flex-1">{e.bloqueo || e.error}</span>{fuera}</div>}
      <div className="relative">
        <Pantalla ocupado={ocupado} />
        {!e.abierto ? <Capa><Icono n="desktop_windows" className="text-[36px] text-gold" />
          {s.conexion === 'abriendo' ? <p role="status" className="text-muted">Abriendo el navegador…</p> : <><p role="alert" className="max-w-md text-muted">{s.fallo || 'El navegador está cerrado.'}</p><Boton variante="oro" onClick={abrir}>Abrir navegador</Boton></>}</Capa>
          : e.error && !e.titulo && !e.bloqueo ? <Capa><Icono n="block" className="text-[36px] text-gold" /><div role="alert"><p className="t-md">No se pudo abrir la página</p><p className="max-w-md text-muted">{e.error}</p></div><div className="flex flex-wrap justify-center gap-2"><Boton icono="refresh" disabled={ocupado || !e.url} onClick={() => void abrirHumano(e.url)}>Reintentar</Boton>{fuera}</div></Capa>
            : !e.url && !e.cargando && <Capa><Icono n="public" className="text-[36px] text-gold" /><p className="max-w-md text-muted">Escribe una dirección arriba o abre un sitio oficial.</p><div className="flex flex-wrap justify-center gap-2">{sitios.map((x) => <Boton key={x} chico disabled={ocupado} onClick={() => void abrirHumano(`https://www.${x}`)}>{x}</Boton>)}</div></Capa>}
        {e.dialogo && <Dialogo key={e.dialogo.mensaje} {...e.dialogo} />}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-outline bg-card px-4 py-2">
        <p className="b-sm min-w-0 flex-1 text-muted" role="status">{ocupado ? <><b className="text-gold">El agente navega.</b> {s.actividad}</> : e.cargando ? 'Cargando…' : e.titulo || 'Tú tienes el teclado y el ratón. Pulsa F6 para salir de la página.'}</p>
        <Boton chico icono="find_in_page" disabled={!e.url || ocupado || leyendo || e.cargando || !!e.dialogo} onClick={() => void usar()}>Usar esta página</Boton>
      </div>
      {s.descargas.length > 0 && <ul className="divide-y divide-outline border-t border-outline bg-card px-4">{s.descargas.map((d) => <li key={d.id} className="b-sm flex flex-wrap items-center gap-3 py-2"><Icono n={d.ok ? 'download' : 'block'} className="text-[16px] text-gold" /><span className="min-w-40 flex-1"><b className="break-all">{d.nombre}</b> <span className="text-muted">{d.mensaje}</span></span>{d.ok && <Boton chico variante="oro" onClick={() => { const r = importarDescarga(d); if (r.ok) s.set({ descargas: s.descargas.filter((x) => x.id !== d.id) }); verEnCausacion(r) }}>Enviar a Causación</Boton>}</li>)}</ul>}
    </div>
  )
}

function Dialogo({ tipo, mensaje }: { tipo: string; mensaje: string }) {
  const [v, setV] = useState('')
  const responder = (aceptar: boolean) => void enviar({ tipo: 'dialogo', aceptar, ...(tipo === 'prompt' ? { texto: v } : {}) })
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-surface/80 p-4">
      <form role="alertdialog" aria-label="Mensaje de la página" onSubmit={(e: FormEvent) => { e.preventDefault(); responder(true) }} className="flex w-full max-w-md flex-col gap-4 rounded-md border border-gold bg-card p-6">
        <p className="l-md text-gold">La página dice</p><p className="whitespace-pre-line break-words">{tipo === 'beforeunload' ? '¿Salir de la página? Los cambios sin guardar se pierden.' : mensaje}</p>
        {tipo === 'prompt' && <input aria-label="Respuesta" autoFocus className="entrada" value={v} onChange={(e) => setV(e.target.value)} />}
        <div className="flex justify-end gap-2">{tipo !== 'alert' && <Boton onClick={() => responder(false)}>Cancelar</Boton>}<Boton type="submit" variante="oro" autoFocus={tipo !== 'prompt'}>Aceptar</Boton></div>
      </form>
    </div>
  )
}

const MOD = (e: { altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) => (e.altKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.metaKey ? 4 : 0) | (e.shiftKey ? 8 : 0)
const BOTON = ['left', 'middle', 'right'] as const

/** Imagen en vivo de la página. Traduce clic, rueda y teclado a la sesión real. */
function Pantalla({ ocupado }: { ocupado: boolean }) {
  const { marco, cursor, ancho, alto } = useNavegador(useShallow((x) => ({ marco: x.marco, cursor: x.cursor, ancho: x.estado.ancho, alto: x.estado.alto })))
  const caja = useRef<HTMLDivElement>(null), entrada = useRef<HTMLTextAreaElement>(null), rueda = useRef({ dx: 0, dy: 0, x: 0, y: 0, t: 0 }), movio = useRef(0), toque = useRef<number | null>(null), [lista, setLista] = useState<Opciones | null>(null)
  const punto = (e: { clientX: number; clientY: number }) => { const r = caja.current!.getBoundingClientRect(); return { x: Math.round(((e.clientX - r.left) * ancho) / r.width), y: Math.round(((e.clientY - r.top) * alto) / r.height) } }
  const rodar = (dx: number, dy: number, p: { x: number; y: number }) => {
    const w = rueda.current
    w.dx += dx; w.dy += dy; w.x = p.x; w.y = p.y
    w.t ||= window.setTimeout(() => { const { dx, dy, x, y } = w; Object.assign(w, { dx: 0, dy: 0, t: 0 }); void enviar({ tipo: 'rueda', x, y, dx, dy }) }, 40)
  }
  useEffect(() => {
    const c = caja.current!
    // React registra la rueda como pasiva: sin esto se desplazaría la app y no la página.
    const f = (e: WheelEvent) => { if (ocupado) return; e.preventDefault(); const k = e.deltaMode === 1 ? 32 : 1; rodar(e.deltaX * k, e.deltaY * k, punto(e)) }
    c.addEventListener('wheel', f, { passive: false })
    return () => c.removeEventListener('wheel', f)
  })
  const abajo = (e: MouseEvent) => {
    e.preventDefault(); entrada.current?.focus({ preventScroll: true })
    if (ocupado) return avisar('El agente está navegando. Pulsa Tomar Control para usar la página.')
    const boton = BOTON[e.button] ?? 'left', clics = Math.max(1, e.detail), mod = MOD(e)
    void enviar({ tipo: 'raton', evento: 'abajo', ...punto(e), boton, clics, mod })
    // El botón puede soltarse fuera de la imagen.
    window.addEventListener('mouseup', (u) => {
      void enviar({ tipo: 'raton', evento: 'arriba', ...punto(u), boton, clics, mod })
      if (boton === 'left') void orden<Opciones>({ tipo: 'opciones' }).then((o) => setLista(o.opciones.length ? o : null)).catch(() => {})
    }, { once: true })
  }
  const tecla = (e: KeyboardEvent, evento: 'abajo' | 'arriba') => {
    if (e.key === 'F6') { if (evento === 'abajo') { e.preventDefault(); entrada.current?.blur() } return }
    // Los atajos de la app, pegar y las funciones del navegador siguen siendo del usuario.
    if (ocupado || e.nativeEvent.isComposing || e.key === 'Dead' || e.key === 'Process' || e.key === 'Unidentified' || /^F\d+$/.test(e.key) || ((e.ctrlKey || e.metaKey) && !e.altKey && /^[vkrtwnl]$/i.test(e.key))) return
    e.preventDefault(); e.stopPropagation()
    void enviar({ tipo: 'tecla', evento, key: e.key, code: e.code, codigo: e.keyCode, mod: e.key.length === 1 && e.ctrlKey && e.altKey ? 0 : MOD(e) })
  }
  const volcar = (c: HTMLTextAreaElement) => { const t = c.value; c.value = ''; if (t && !ocupado) void enviar({ tipo: 'insertar', texto: t }) }
  return (
    <div ref={caja} className={`relative w-full touch-none overflow-hidden bg-surface focus-within:ring-2 focus-within:ring-gold ${ocupado ? 'cursor-not-allowed' : ''}`} style={{ aspectRatio: `${ancho}/${alto}` }}
      onMouseDown={abajo} onContextMenu={(e) => e.preventDefault()}
      onMouseMove={(e) => { if (ocupado || e.timeStamp - movio.current < 60) return; movio.current = e.timeStamp; void orden({ tipo: 'raton', evento: 'mover', ...punto(e), mod: MOD(e) }).catch(() => {}) }}
      onTouchStart={(e) => { toque.current = e.touches[0].clientY }} onTouchMove={(e) => { const y = e.touches[0].clientY; if (!ocupado && toque.current !== null) rodar(0, (toque.current - y) * 2, punto(e.touches[0])); toque.current = y }}>
      {/* Campo invisible: recibe teclado físico, tildes por composición, teclado táctil y pegado. No conserva lo escrito. */}
      <textarea ref={entrada} aria-label="Teclado de la página en vivo. F6 para salir" autoCapitalize="off" autoComplete="off" autoCorrect="off" spellCheck={false} className="absolute top-0 left-0 h-px w-px resize-none opacity-0"
        onKeyDown={(e) => tecla(e, 'abajo')} onKeyUp={(e) => tecla(e, 'arriba')} onPaste={(e) => { e.preventDefault(); const t = e.clipboardData.getData('text'); if (t && !ocupado) void enviar({ tipo: 'insertar', texto: t }) }}
        onInput={(e) => { if (!(e.nativeEvent as InputEvent).isComposing) volcar(e.currentTarget) }} onCompositionEnd={(e) => volcar(e.currentTarget)} />
      {marco && <img src={`data:image/jpeg;base64,${marco}`} alt="" draggable={false} className="block h-full w-full select-none" />}
      {ocupado && cursor && <span aria-hidden="true" className="pointer-events-none absolute z-10 flex text-gold" style={{ left: `${(cursor[0] / ancho) * 100}%`, top: `${(cursor[1] / alto) * 100}%` }}><Icono n="arrow_selector_tool" className="text-[24px]" /></span>}
      {lista && !ocupado && <div className="absolute inset-0 z-10 flex items-center justify-center bg-surface/80 p-4" onMouseDown={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) setLista(null) }}>
        <label className="w-full max-w-sm rounded-md border border-gold bg-card p-4"><span className="l-md mb-2 block text-gold">Elige una opción de la página</span>
          <select autoFocus size={Math.min(10, Math.max(2, lista.opciones.length))} className="entrada b-sm h-auto!" defaultValue={lista.actual} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') setLista(null); if (e.key === 'Enter') { void enviar({ tipo: 'elegir', indice: Number(e.currentTarget.value) }); setLista(null) } }} onKeyUp={(e) => e.stopPropagation()} onClick={(e) => { void enviar({ tipo: 'elegir', indice: Number(e.currentTarget.value) }); setLista(null) }}>{lista.opciones.map((o, i) => <option key={i} value={i} className="bg-card text-on-surface">{o || '(vacío)'}</option>)}</select></label></div>}
    </div>
  )
}
