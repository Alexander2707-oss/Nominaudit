import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { MODELOS } from '../agent/modelos'
import { buscarCuentas, PUC } from '../domain/puc'
import { calendario } from '../domain/calendario'
import { cop, cuantos } from '../domain/dinero'
import { fechaCO } from '../domain/fechas'
import { formatoNit } from '../domain/nit'
import { requiereAcuse } from '../domain/causacion'
import { pendiente, useApp, useAsientos, useDocumentos, useEmpresa, useTareas } from '../store/app'
import { useSesion } from '../store/sesion'
import { Icono } from './Icono'
import { ir, RUTAS, useRuta } from './rutas'

/** Panel desplegable que cierra con clic afuera o Escape. */
function Desplegable({ boton, children, className = '', etiqueta, clase = '' }: { boton: ReactNode; children: (cerrar: () => void) => ReactNode; className?: string; etiqueta: string; clase?: string }) {
  const [abierto, set] = useState(false), ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) set(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') set(false) }
    addEventListener('mousedown', fuera); addEventListener('keydown', esc)
    return () => { removeEventListener('mousedown', fuera); removeEventListener('keydown', esc) }
  }, [abierto])
  return (
    <div ref={ref} className="relative min-w-0">
      <button type="button" aria-label={etiqueta} aria-expanded={abierto} onClick={() => set(!abierto)} className={clase}>{boton}</button>
      {abierto && <div className={`aparece absolute top-full z-40 mt-2 max-h-[70vh] overflow-auto rounded-md border border-outline bg-card p-2 ${className}`}>{children(() => set(false))}</div>}
    </div>
  )
}

const cuadro = 'relative inline-flex h-9 w-9 items-center justify-center rounded-sm border border-outline bg-card transition-colors duration-100 hover:border-gold'

export function useAlertas() {
  const e = useEmpresa(), asientos = useAsientos(), docs = useDocumentos(), tareas = useTareas(), corte = useApp((s) => s.fechaCorte)
  return useMemo(() => {
    const a: { icono: string; titulo: string; texto: string; ruta: string }[] = []
    for (const o of calendario(e, asientos, corte)) if (o.dias !== null && o.dias <= 30) a.push({ icono: 'schedule', titulo: o.nombre, texto: o.dias < 0 ? `Venció hace ${-o.dias} días` : `Vence el ${fechaCO(o.vence!)} (${o.dias} días)`, ruta: 'impuestos' })
    const sin = docs.filter((d) => pendiente(d) && requiereAcuse(d)).length
    if (sin) a.push({ icono: 'warning', titulo: `${cuantos(sin, 'compra', 'compras')} sin acuse RADIAN`, texto: 'Faltan los eventos 030 y 032', ruta: 'causacion' })
    const esp = tareas.filter((t) => t.estado === 'Esperando aprobación').length
    if (esp) a.push({ icono: 'smart_toy', titulo: esp === 1 ? 'Una tarea espera aprobación' : `${esp} tareas esperan aprobación`, texto: 'El agente no avanza sin ti', ruta: 'agente' })
    return a
  }, [e, asientos, docs, tareas, corte])
}

const MEGA: { titulo: string; items: [string, string][] }[] = [
  { titulo: 'Causación y DIAN', items: [['Compras', 'causacion/compra'], ['Ventas', 'causacion/venta'], ['Documento soporte', 'causacion/soporte'], ['Notas crédito', 'causacion/nota_credito'], ['Libro diario', 'impuestos/libro']] },
  { titulo: 'Tesorería y cierre', items: [['Conciliación bancaria', 'conciliacion'], ['Depreciaciones y bloqueo', 'impuestos/cierre'], ['Balance y PyG', 'impuestos/estados']] },
  { titulo: 'Impuestos', items: [['Formularios 300 y 350', 'impuestos'], ['Información exógena', 'impuestos/exogena'], ['Certificados de retención', 'impuestos/certificados'], ['Sanciones e intereses', 'impuestos']] },
  { titulo: 'Operación e industria', items: [['POS y WhatsApp', 'operaciones/pos'], ['Nómina y PILA', 'operaciones/nomina'], ['Inventario e importaciones', 'operaciones/inventario'], ['Propiedad horizontal', 'operaciones/ph'], ['Restobar y alojamientos', 'operaciones/sectores']] },
]

export function Barra() {
  const { tema, empresas, modeloId, ajustar } = useApp(useShallow((s) => ({ tema: s.tema, empresas: s.empresas, modeloId: s.modeloId, ajustar: s.ajustar })))
  const e = useEmpresa(), docs = useDocumentos(), tareas = useTareas(), alertas = useAlertas(), [ruta] = useRuta(), abrir = useSesion((s) => s.set)
  const [mega, setMega] = useState(false)
  const pend = docs.filter(pendiente).length, viva = tareas.some((t) => t.estado === 'Ejecutando' || t.estado === 'En espera')
  const estado = alertas.some((a) => a.texto.startsWith('Venció')) ? 'Con alertas' : e.estado

  return (
    <header className="sticky top-0 z-30 border-b border-outline bg-surface">
      <div className="flex items-center justify-between gap-3 border-b border-outline px-4 py-2 lg:px-6">
        <div className="flex min-w-0 items-center gap-4">
          <a href="#/dashboard" className="flex shrink-0 items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-sm border border-gold bg-gold/15 text-[18px] text-gold"><Icono n="smart_toy" /></span>
            <span className="hidden sm:block"><span className="t-md block font-headline leading-5">Nomiaudit</span><span className="l-md block font-semibold text-gold">Executive CO</span></span>
          </a>
          <Desplegable etiqueta="Cambiar empresa" className="left-0 w-80" clase="flex min-w-0 max-w-full items-center gap-3 rounded-sm border border-outline bg-card px-3 py-1 text-left transition-colors duration-100 hover:border-gold"
            boton={<><span className="min-w-0"><span className="l-md block truncate font-semibold text-gold uppercase">Espacio Contador · {estado}</span><span className="m-sm block truncate"><span className="hidden md:inline">{e.nombre} · </span>NIT {formatoNit(e.nit, e.dv)}</span></span><Icono n="keyboard_arrow_down" className="text-[16px] text-muted" /></>}>
            {(cerrar) => empresas.map((x) => (
              <button key={x.id} type="button" onClick={() => { ajustar({ empresaId: x.id }); abrir({ docSel: null }); cerrar() }} className={`mb-1 flex w-full items-center justify-between rounded-sm p-2 text-left last:mb-0 ${x.id === e.id ? 'bg-gold/15' : 'hover:bg-gold/15'}`}>
                <span><span className="t-sm block">{x.nombre}</span><span className={`m-sm block ${x.id === e.id ? 'text-gold' : 'text-muted'}`}>NIT {formatoNit(x.nit, x.dv)} · {x.regimen}</span></span>
                {x.id === e.id && <Icono n="check_circle" className="text-[16px] text-gold" />}
              </button>
            ))}
          </Desplegable>
          <span title="Empresas, NIT, saldos y documentos ficticios" className="l-md hidden shrink-0 rounded-full border border-outline px-2 py-1 text-muted lg:inline">DEMO / MOCK</span>
        </div>
        <div className="flex shrink-0 items-center gap-2 lg:gap-3">
          <button type="button" onClick={() => abrir({ paleta: true })} aria-label="Buscar" className="b-sm flex h-9 items-center gap-2 rounded-sm border border-outline bg-card px-3 text-muted hover:border-gold 2xl:w-56">
            <Icono n="search" className="text-[16px]" /><span className="hidden flex-1 text-left 2xl:inline">NIT, FE-..., PUC...</span><span className="m-sm hidden xl:inline">{/Mac/.test(navigator.userAgent) ? '⌘K' : 'Ctrl K'}</span>
          </button>
          <label className="hidden items-center gap-2 rounded-full border border-gold/40 bg-gold/15 px-3 py-1 text-gold md:flex">
            <Icono n="star_shine" className="text-[15px]" /><span className="sr-only">Modelo de IA activo</span>
            <select value={modeloId} onChange={(x) => ajustar({ modeloId: x.target.value })} className="l-md max-w-44 bg-transparent">
              {MODELOS.map((m) => <option key={m.id} value={m.id} className="bg-card text-on-surface">{m.nombre}</option>)}
            </select>
          </label>
          <Desplegable etiqueta={`Alertas fiscales: ${alertas.length}`} className="right-0 w-80" clase={cuadro}
            boton={<><Icono n="notifications" className="text-[18px]" />{alertas.length > 0 && <span className="l-md absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold px-1 font-semibold text-on-gold">{alertas.length}</span>}</>}>
            {(cerrar) => alertas.length ? alertas.map((a) => (
              <a key={a.titulo} href={`#/${a.ruta}`} onClick={cerrar} className="flex gap-3 rounded-sm p-2 hover:bg-gold/15"><Icono n={a.icono} className="mt-0.5 text-[18px] text-gold" /><span><span className="t-sm block">{a.titulo}</span><span className="b-sm block text-muted">{a.texto}</span></span></a>
            )) : <p className="b-sm p-3 text-muted">Sin alertas.</p>}
          </Desplegable>
          <button type="button" className={`${cuadro} text-gold`} onClick={() => ajustar({ tema: tema === 'oscuro' ? 'claro' : 'oscuro' })} aria-label={tema === 'oscuro' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}><Icono n={tema === 'oscuro' ? 'light_mode' : 'dark_mode'} className="text-[18px]" /></button>
          <div className="hidden items-center gap-2 border-l border-outline pl-3 lg:flex" title="Perfil de ejemplo">
            <span className="l-md flex h-8 w-8 items-center justify-center rounded-full border border-gold bg-gold/15 text-gold">CD</span>
            <span className="hidden 2xl:block"><span className="l-md block">Contador Demo</span><span className="m-sm block text-muted">T.P. DEMO</span></span>
          </div>
        </div>
      </div>
      <nav aria-label="Navegación principal" className="flex items-center justify-between gap-3 bg-card/60 px-4 lg:px-6">
        <div className="sin-barra flex min-w-0 overflow-x-auto">
          {RUTAS.map((r) => {
            const act = r.id === ruta
            return (
              <a key={r.id} href={`#/${r.id}`} aria-current={act ? 'page' : undefined} className={`l-lg inline-flex items-center gap-2 border-b-2 px-3 py-3 whitespace-nowrap transition-colors duration-100 ${act ? 'border-gold text-gold' : 'border-transparent text-muted hover:text-on-surface'}`}>
                <Icono n={r.icono} className="text-[16px]" />{r.texto}
                {r.id === 'agente' && viva && <span className="l-md rounded-full bg-gold px-1.5 py-0.5 font-semibold text-on-gold">LIVE</span>}
                {r.id === 'causacion' && pend > 0 && <span className={`l-md rounded-full px-1.5 py-0.5 font-semibold ${act ? 'bg-gold text-on-gold' : 'bg-gold/15 text-gold'}`}>{pend}</span>}
              </a>
            )
          })}
        </div>
        <button type="button" aria-expanded={mega} onClick={() => setMega(!mega)} className="l-md inline-flex shrink-0 items-center gap-1 rounded-sm border border-outline px-2 py-1 text-muted hover:border-gold hover:text-on-surface"><Icono n="apps" className="text-[14px]" /><span className="hidden sm:inline">Accesos</span></button>
      </nav>
      {mega && (
        <div className="aparece absolute inset-x-0 top-full grid max-h-[70vh] grid-cols-1 gap-4 overflow-auto border-y border-gold bg-card px-6 py-4 sm:grid-cols-2 lg:grid-cols-4">
          {MEGA.map((g) => (
            <div key={g.titulo}><p className="l-md mb-2 font-semibold text-gold">{g.titulo}</p>
              {g.items.map(([t, r]) => <a key={t} href={`#/${r}`} onClick={() => setMega(false)} className="b-sm block rounded-sm px-2 py-1.5 hover:bg-gold/15">{t}</a>)}
            </div>
          ))}
        </div>
      )}
    </header>
  )
}

interface Opcion { id: string; icono: string; titulo: string; detalle: string; hacer: () => void }
export function Paleta() {
  const abierta = useSesion((s) => s.paleta), set = useSesion((s) => s.set)
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); set({ paleta: !useSesion.getState().paleta }) } }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [set])
  return abierta ? <PaletaAbierta cerrar={() => set({ paleta: false })} /> : null
}

function PaletaAbierta({ cerrar }: { cerrar: () => void }) {
  const [q, setQ] = useState(''), [i, setI] = useState(0), ref = useRef<HTMLDialogElement>(null)
  const docs = useDocumentos(), { terceros, empresas, ajustar, crearTarea } = useApp(useShallow((s) => ({ terceros: s.terceros, empresas: s.empresas, ajustar: s.ajustar, crearTarea: s.crearTarea })))
  useEffect(() => ref.current?.showModal(), [])
  const t = q.trim().toLowerCase(), d = t.replace(/[.\s-]/g, '')
  const ops = useMemo<Opcion[]>(() => {
    const o: Opcion[] = RUTAS.filter((r) => r.texto.toLowerCase().includes(t)).map((r) => ({ id: r.id, icono: r.icono, titulo: r.texto, detalle: 'Ir a la pantalla', hacer: () => ir(r.id) }))
    empresas.filter((e) => e.nombre.toLowerCase().includes(t) || (d && e.nit.startsWith(d))).forEach((e) => o.push({ id: e.id, icono: 'account_balance', titulo: e.nombre, detalle: `Cambiar a NIT ${formatoNit(e.nit, e.dv)}`, hacer: () => ajustar({ empresaId: e.id }) }))
    if (t.length < 2) return o
    docs.filter((x) => { const n = terceros.find((y) => y.nit === x.terceroNit)?.nombre.toLowerCase() ?? ''; return x.folio.toLowerCase().includes(t) || n.includes(t) || (d && x.terceroNit.startsWith(d)) }).slice(0, 6)
      .forEach((x) => o.push({ id: x.id, icono: 'receipt_long', titulo: `${x.folio} · ${terceros.find((y) => y.nit === x.terceroNit)?.nombre ?? x.terceroNit}`, detalle: `${x.estado} · ${cop(x.total)}`, hacer: () => { useSesion.getState().set({ docSel: x.id }); ir(`causacion/${x.tipo}`) } }))
    buscarCuentas(t).slice(0, 5).forEach((c) => o.push({ id: c, icono: 'rule', titulo: `${c} ${PUC[c]}`, detalle: 'Ver en el libro diario', hacer: () => ir(`impuestos/libro`) }))
    o.push({ id: 'agente', icono: 'smart_toy', titulo: `Buscar "${q}" con el agente`, detalle: 'Mini-PC', hacer: () => { crearTarea({ tipo: 'buscar', titulo: q.slice(0, 60), ref: q }); ir('agente') } })
    return o
  }, [t, d, q, docs, terceros, empresas, ajustar, crearTarea])
  const usar = (o?: Opcion) => { if (o) { o.hacer(); cerrar() } }
  return (
    <dialog ref={ref} aria-label="Buscador rápido" onCancel={(e) => { e.preventDefault(); cerrar() }} onMouseDown={(e) => { if (e.target === ref.current) cerrar() }} className="aparece mx-auto mt-[12vh] w-[calc(100%-2rem)] max-w-xl rounded-md border border-gold/50 bg-card p-0 backdrop:bg-surface/80">
      <div className="flex items-center gap-3 border-b border-outline px-4">
        <Icono n="search" className="text-[18px] text-muted" />
        <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setI(0) }} placeholder="NIT, folio, tercero, cuenta PUC o pantalla" aria-label="Buscar" className="h-12 w-full bg-transparent outline-none placeholder:text-muted"
          onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setI((i + 1) % ops.length) } else if (e.key === 'ArrowUp') { e.preventDefault(); setI((i - 1 + ops.length) % ops.length) } else if (e.key === 'Enter') usar(ops[i]) }} />
      </div>
      <ul className="max-h-[50vh] overflow-auto p-2">
        {ops.map((o, k) => <li key={o.id}><button type="button" onMouseEnter={() => setI(k)} onClick={() => usar(o)} className={`flex w-full items-center gap-3 rounded-sm px-3 py-2 text-left ${k === i ? 'bg-gold/15' : ''}`}><Icono n={o.icono} className="text-[18px] text-gold" /><span className="min-w-0"><span className="t-sm block truncate">{o.titulo}</span><span className="b-sm block truncate text-muted">{o.detalle}</span></span></button></li>)}
      </ul>
    </dialog>
  )
}
