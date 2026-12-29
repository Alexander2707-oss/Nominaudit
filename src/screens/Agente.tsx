import { type FormEvent, useEffect, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { MODELOS, consultarModelo } from '../agent/modelos'
import { type Tarea, buscarNormas, interpretar } from '../agent/motor'
import { calendario } from '../domain/calendario'
import { saldoCuenta } from '../domain/reportes'
import { contexto, pendiente, useApp, useTareas } from '../store/app'
import { avisar, confirmar, reportar, useSesion } from '../store/sesion'
import { Boton, Encabezado, Insignia, Vacio } from '../ui/base'
import { Icono } from '../ui/Icono'

const hora = (ts?: string) => (ts ? new Date(ts).toLocaleTimeString('es-CO', { hour12: false }) : '')
const abierta = (t: Tarea) => !['Completado', 'Error'].includes(t.estado)

export function Agente() {
  const tareas = useTareas(), [sel, setSel] = useState<string | null>(null)
  const s = useApp(useShallow((x) => ({ pausar: x.pausar, reanudar: x.reanudar, tomarControl: x.tomarControl, permisos: x.permisos, ajustar: x.ajustar, crearTarea: x.crearTarea })))
  const t = tareas.find((x) => x.id === sel) ?? tareas.find((x) => x.estado === 'Esperando aprobación') ?? tareas.find((x) => x.estado === 'Ejecutando') ?? tareas.find(abierta) ?? tareas[0]
  const nueva = (o: Parameters<typeof s.crearTarea>[0]) => setSel(s.crearTarea(o))
  const pausada = t?.estado === 'Pausado'
  const real = () => s.permisos.navegacionReal
    ? s.ajustar({ permisos: { ...s.permisos, navegacionReal: false } })
    : confirmar({ titulo: 'Activar navegación real', texto: 'El puente local podrá abrir páginas públicas en modo solo lectura: DIAN, Superfinanciera, Banco de la República, SUIN, MinTrabajo, CTCP y RUES.\n\nNo inicia sesión, no llena formularios y no descarga archivos.', boton: 'Activar', ok: () => s.ajustar({ permisos: { ...s.permisos, navegacionReal: true } }) })
  return (
    <>
      <Encabezado titulo="Mini-PC IA & Búsqueda Web en Vivo" sub="Navegación simulada con cálculos reales. Cada paso queda en la bitácora">
        <Insignia fuerte className="px-3 py-2">{t?.estado ?? 'Libre'}{t?.control === 'Humano' && ' · Tienes el control'}</Insignia>
        <Boton icono={pausada ? 'play_arrow' : 'pause'} disabled={!t || !(pausada || t.estado === 'En espera' || t.estado === 'Ejecutando' || t.estado === 'Esperando aprobación') || t.real} onClick={() => (pausada ? s.reanudar(t!.id) : s.pausar(t!.id))}>{t?.control === 'Humano' ? 'Devolver control' : pausada ? 'Reanudar' : 'Pausar'}</Boton>
        <Boton variante="oro" icono="pan_tool" disabled={!t || !abierta(t) || t.control === 'Humano' || t.real} onClick={() => { s.tomarControl(t!.id); setSel(t!.id) }}>Tomar Control</Boton>
      </Encabezado>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-8">
          <Visor t={t} real={s.permisos.navegacionReal} onReal={real} nueva={nueva} />
          <Cola tareas={tareas} activa={t?.id} onSel={setSel} />
        </div>
        <Panel t={t} nueva={nueva} />
      </div>
    </>
  )
}

function Visor({ t, real, onReal, nueva }: { t?: Tarea; real: boolean; onReal: () => void; nueva: (o: { tipo: Tarea['tipo']; titulo: string; ref?: string }) => void }) {
  const paso = t?.pasos.at(-1), [url, setUrl] = useState(''), navegar = useApp((s) => s.navegar), banco = useApp((s) => s.empresas.find((e) => e.id === s.empresaId)!.bancos[0])
  useEffect(() => setUrl(paso?.url ?? ''), [paso?.url, t?.id])
  const abrir = (e: FormEvent) => {
    e.preventDefault()
    const q = url.trim()
    if (!q || (q === paso?.url && !q.startsWith('https:'))) return
    const esUrl = /^https?:\/\//.test(q) || /^[\w-]+(\.[\w-]+)+(\/|$)/.test(q), destino = /^https?:/.test(q) ? q : `https://${q}`
    if (!esUrl) return nueva({ tipo: 'buscar', titulo: q.slice(0, 60), ref: q })
    if (t?.control === 'Humano' && abierta(t)) void navegar(t.id, destino)
    else nueva({ tipo: 'navegar', titulo: `Leer ${destino}`, ref: destino })
  }
  return (
    <section aria-label="Navegador del agente" className="overflow-hidden rounded-md border border-gold bg-surface">
      <div className="flex flex-wrap items-center gap-3 border-b border-outline bg-card px-4 py-2">
        <span className="flex gap-1.5" aria-hidden="true"><i className="h-2.5 w-2.5 rounded-full bg-outline" /><i className="h-2.5 w-2.5 rounded-full bg-outline" /><i className="h-2.5 w-2.5 rounded-full bg-gold" /></span>
        <form onSubmit={abrir} className="flex min-w-48 flex-1 items-center gap-2 rounded-sm border border-outline bg-surface px-3"><Icono n={/^https/.test(url) ? 'lock' : 'search'} className="text-[14px] text-gold" /><input aria-label="Dirección o búsqueda" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Busca una norma, un NIT o escribe una URL oficial" className="m-sm h-8 w-full bg-transparent outline-none placeholder:text-muted" /></form>
        <button type="button" role="switch" aria-checked={real} onClick={onReal} className={`l-md rounded-full border px-3 py-1.5 ${real ? 'border-gold bg-gold text-on-gold' : 'border-outline text-muted hover:border-gold'}`}>{real ? 'Web real: solo lectura' : 'Modo simulación'}</button>
      </div>
      <div className="relative min-h-[420px] p-4 sm:p-6">
        {paso ? <>
          <p className="l-md mb-3 flex items-center gap-2 text-gold"><Icono n="center_focus_strong" className="text-[16px]" />{paso.accion}</p>
          <div key={t!.pasos.length} className="aparece flex max-h-[520px] flex-col gap-3 overflow-auto">
            {paso.bloques.map((b, i) => <article key={i} className={`rounded-md border bg-card p-4 ${b.destacado ? 'border-gold' : 'border-outline'}`}><h3 className={`t-sm ${b.destacado ? 'text-gold' : ''}`}>{b.titulo}</h3><p className="b-sm whitespace-pre-line text-muted">{b.texto}</p>{b.enlace && <a href={b.enlace} target="_blank" rel="noreferrer" className="l-md mt-2 inline-flex items-center gap-1 text-gold hover:underline">Abrir fuente oficial <Icono n="open_in_new" className="text-[13px]" /></a>}</article>)}
          </div>
          {t!.estado === 'Ejecutando' && <span aria-hidden="true" className="pointer-events-none absolute z-10 flex text-gold transition-[left,top] duration-700 ease-out" style={{ left: `${paso.cursor[0]}%`, top: `${paso.cursor[1]}%` }}><Icono n="arrow_selector_tool" className="text-[24px]" /></span>}
        </> : (
          <div className="flex min-h-[370px] flex-col items-center justify-center gap-4 text-center">
            <Icono n="desktop_windows" className="text-[36px] text-gold" /><p className="max-w-sm text-muted">{t ? 'Preparando la tarea.' : 'El Mini-PC está libre. Elige una tarea o escribe una orden en el chat.'}</p>
            {!t && <div className="flex flex-wrap justify-center gap-2"><Boton onClick={() => nueva({ tipo: 'auditar', titulo: 'Auditar documentos pendientes' })}>Auditar pendientes</Boton><Boton onClick={() => nueva({ tipo: 'conciliar', titulo: `Conciliar ${banco.banco}`, ref: banco.id })}>Conciliar {banco.banco}</Boton><Boton onClick={() => nueva({ tipo: 'iva', titulo: 'Revisar borrador Form. 300' })}>Revisar IVA</Boton></div>}
          </div>
        )}
      </div>
    </section>
  )
}

function Cola({ tareas, activa, onSel }: { tareas: Tarea[]; activa?: string; onSel: (id: string) => void }) {
  return (
    <section className="rounded-md border border-outline bg-card p-4"><h2 className="h-sm mb-2">Cola de tareas</h2>
      {tareas.length ? <ul className="max-h-64 divide-y divide-outline overflow-auto">{tareas.map((t) => <li key={t.id}><button type="button" onClick={() => onSel(t.id)} className={`flex w-full items-center justify-between gap-3 px-2 py-2.5 text-left ${t.id === activa ? 'bg-gold/15' : 'hover:bg-gold/5'}`}><span className="min-w-0"><span className="t-sm block truncate">{t.titulo}</span><span className="b-sm line-clamp-2 text-muted">{t.resultado ?? t.pasos.at(-1)?.log ?? 'En cola'}</span></span><Insignia neutra={!abierta(t)} fuerte={t.estado === 'Esperando aprobación'} icono={t.estado === 'Error' ? 'warning' : undefined}>{t.estado}</Insignia></button></li>)}</ul> : <Vacio icono="schedule">Sin tareas todavía.</Vacio>}
    </section>
  )
}

function Panel({ t, nueva }: { t?: Tarea; nueva: (o: { tipo: Tarea['tipo']; titulo: string; ref?: string }) => void }) {
  const s = useApp(useShallow((x) => ({ aprobar: x.aprobar, rechazarTarea: x.rechazarTarea, pasoHumano: x.pasoHumano, decir: x.decir, chat: x.chats[x.empresaId], modeloId: x.modeloId, editados: x.modelosEditados })))
  const [texto, setTexto] = useState(''), [pensando, setPensando] = useState(false), fin = useRef<HTMLDivElement>(null)
  const humano = t?.control === 'Humano' && abierta(t)
  useEffect(() => { const c = fin.current?.parentElement; if (c) c.scrollTop = c.scrollHeight }, [t?.pasos.length, t?.estado, s.chat?.length, pensando])

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    const q = texto.trim()
    if (!q || pensando) return
    setTexto('')
    if (humano) return s.pasoHumano(t.id, q)
    const app = useApp.getState(), c = contexto(app), orden = interpretar(q, c)
    s.decir({ rol: 'usuario', texto: q })
    if (orden) { nueva(orden); return s.decir({ rol: 'asistente', texto: `${orden.titulo}: tarea creada.` }) }
    const m = MODELOS.find((x) => x.id === s.modeloId)!
    if (m.proveedor === 'reglas') {
      const n = buscarNormas(q)
      return s.decir({ rol: 'asistente', texto: n.length ? n.slice(0, 3).map((x) => `${x.titulo}. ${x.texto}`).join('\n\n') : 'Con reglas locales puedo causar un folio, conciliar un banco, auditar pendientes, revisar el IVA o validar un NIT. Para preguntas abiertas, elige un modelo de IA en la barra superior.' })
    }
    setPensando(true)
    try {
      const datos = app.permisos.contextoIA
        ? `\n\nContexto de la empresa activa:\n${JSON.stringify({ regimen: c.empresa.regimen, marco: c.empresa.marco, actividad: c.empresa.actividad, corte: c.fechaCorte, bancos: saldoCuenta(c.asientos, '1110'), pendientes: c.documentos.filter(pendiente).map((d) => ({ folio: d.folio, tipo: d.tipo, concepto: d.lineas[0]?.descripcion, base: d.base, iva: d.iva, cuenta: d.cuenta, confianza: d.confianza })), obligaciones: calendario(c.empresa, c.asientos, c.fechaCorte) })}`
        : '\n\nNo tienes acceso a los datos de la empresa. Si los necesitas, pide que activen "Compartir contexto con la IA" en Ajustes.'
      const historial = [...(useApp.getState().chats[app.empresaId] ?? [])].slice(-12)
      while (historial[0]?.rol === 'asistente') historial.shift()
      const r = await consultarModelo({ proveedor: m.proveedor, modelo: s.editados[m.id] || m.modelo, llave: m.proveedor === 'ollama' ? undefined : useSesion.getState().llaves[m.proveedor], mensajes: historial, sistema: `Eres el asistente contable de Nomiaudit para Colombia. Responde en español, breve y con la norma aplicable. No contabilizas ni transmites: solo propones. Si no estás seguro de una cifra vigente, dilo.\n\nReglas de la firma:\n${app.instrucciones}${datos}` })
      s.decir({ rol: 'asistente', texto: r || 'El modelo no devolvió texto.' })
    } catch (x) { avisar(x instanceof Error ? x.message : 'Error del modelo.', 'error'); s.decir({ rol: 'asistente', texto: `No pude consultar ${m.nombre}. ${x instanceof Error ? x.message : ''}` }) } finally { setPensando(false) }
  }
  return (
    <aside className="flex flex-col rounded-md border border-outline bg-card p-4 lg:sticky lg:top-32 lg:col-span-4 lg:h-[calc(100vh-14.5rem)] lg:min-h-[460px]">
      <div className="flex items-center justify-between border-b border-outline pb-3"><h2 className="h-sm">Bitácora Mini-PC</h2><span className="m-sm text-gold">{t && abierta(t) ? 'En vivo' : 'En reposo'}</span></div>
      <div className="flex max-h-[60vh] flex-1 flex-col gap-3 overflow-auto py-3 lg:max-h-none">
        {t && <p className="t-sm">{t.titulo}</p>}
        {t?.pasos.map((p, i) => <div key={i} className="flex gap-2"><Icono n={p.actor === 'Humano' ? 'pan_tool' : p.accion.startsWith('Error') || p.accion.includes('bloqueada') ? 'warning' : 'check_circle'} className="mt-0.5 text-[15px] text-gold" /><div className="min-w-0"><p className="b-sm break-words">{p.log}</p><p className="m-sm text-muted">{hora(p.ts)} · {p.accion}</p></div></div>)}
        {t?.estado === 'Completado' && <p className="b-sm rounded-sm border border-outline p-3">{t.resultado}</p>}
        {t?.propuesta && t.estado === 'Esperando aprobación' && (
          <div className="rounded-sm border border-gold bg-gold/15 p-3"><p className="t-sm mb-1 flex items-center gap-2 text-gold"><Icono n="fact_check" className="text-[16px]" />Listo para revisar</p><p className="b-sm mb-3">{t.propuesta.texto}</p>
            <div className="grid grid-cols-2 gap-2"><Boton variante="oro" onClick={() => reportar(s.aprobar(t.id))}>Aprobar</Boton><Boton onClick={() => s.rechazarTarea(t.id)}>Rechazar</Boton></div></div>
        )}
        {(s.chat ?? []).length > 0 && <div className="flex flex-col gap-2 border-t border-outline pt-3">{s.chat.map((m, i) => <p key={i} className={`b-sm max-w-[90%] rounded-md px-3 py-2 break-words whitespace-pre-line ${m.rol === 'usuario' ? 'self-end bg-gold/15' : 'self-start border border-outline'}`}>{m.texto}</p>)}</div>}
        {pensando && <p className="b-sm text-muted" role="status">Consultando el modelo…</p>}
        {!t && !(s.chat ?? []).length && <Vacio icono="history">Aquí verás cada paso del agente.</Vacio>}
        <div ref={fin} />
      </div>
      <form onSubmit={(e) => void enviar(e)} className="flex gap-2 border-t border-outline pt-3"><input aria-label="Orden para el agente" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={humano ? 'Escribe una nota para la bitácora' : 'Causar EA-4021, conciliar, auditar...'} className="entrada b-sm" /><Boton type="submit" variante="oro" disabled={!texto.trim() || pensando} aria-label="Enviar" className="px-3!"><Icono n="send" className="text-[16px]" /></Boton></form>
    </aside>
  )
}
