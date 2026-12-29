import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { calendario } from '../domain/calendario'
import { ALTA_CONFIANZA, cruzar, registrosDeCuenta } from '../domain/conciliacion'
import { cuantos, cop, num } from '../domain/dinero'
import { fechaCO, mesDe } from '../domain/fechas'
import { saldoCuenta } from '../domain/reportes'
import { requiereAcuse } from '../domain/causacion'
import { inicioDe, listosParaLote, pendiente, useApp, useAsientos, useDocumentos, useEmpresa, useMovimientos, useTareas } from '../store/app'
import { confirmar, reportar } from '../store/sesion'
import { Boton, Encabezado, Insignia, Tarjeta, Vacio } from '../ui/base'
import { Icono } from '../ui/Icono'
import { ir } from '../ui/rutas'

const MIN_POR_ACCION = 4

export function Dashboard() {
  const e = useEmpresa(), docs = useDocumentos(), asientos = useAsientos(), movs = useMovimientos(), tareas = useTareas()
  const s = useApp(useShallow((x) => ({ fechaCorte: x.fechaCorte, terceros: x.terceros, ajustar: x.ajustar, sincronizar: x.sincronizar, contabilizarLote: x.contabilizarLote, confirmarAltas: x.confirmarAltas, emitirAcuse: x.emitirAcuse, contabilizarNomina: x.contabilizarNomina, crearTarea: x.crearTarea })))
  const accionesIA = useApp((x) => x.bitacora.filter((b) => b.empresaId === x.empresaId && b.actor === 'IA').length)
  const pend = docs.filter(pendiente), listos = useMemo(() => listosParaLote(s, e, docs), [s.terceros, s.fechaCorte, e, docs])
  const obl = useMemo(() => calendario(e, asientos, s.fechaCorte), [e, asientos, s.fechaCorte])
  const prox = obl.filter((o) => o.dias !== null).sort((a, b) => a.dias! - b.dias!)[0]
  const bancos = saldoCuenta(asientos, '1110')
  const cruces = useMemo(() => e.bancos.map((b) => { const m = movs.filter((x) => x.cuentaBancoId === b.id); return { b, n: cruzar(m, registrosDeCuenta(asientos, b, inicioDe(m))).cruces.filter((c) => c.registro && !c.movimiento.asientoId && c.confianza >= ALTA_CONFIANZA).length } }).filter((x) => x.n), [e, movs, asientos])
  const sinAcuse = pend.filter(requiereAcuse), mes = mesDe(s.fechaCorte)
  const nomina = asientos.some((a) => a.tipo === 'NM' && mesDe(a.fecha) === mes && !a.reversadoPor)
  const sinConciliar = movs.filter((m) => !m.asientoId).length

  const causar = () => confirmar({ titulo: `Contabilizar ${cuantos(listos.length, 'documento', 'documentos')}`, texto: `Total ${cop(listos.reduce((t, d) => t + d.total, 0))}. Todos tienen confianza de 90% o más y no presentan hallazgos críticos.`, boton: 'Contabilizar', ok: () => reportar(s.contabilizarLote(listos.map((d) => d.id))) })
  const acciones = [
    listos.length && { t: `Causar ${cuantos(listos.length, 'documento', 'documentos')}`, tag: '≥90% IA', d: cop(listos.reduce((t, d) => t + d.total, 0)), b: 'Aprobar', f: causar },
    ...cruces.map((c) => ({ t: `Conciliar ${c.b.banco} ${c.b.numero}`, tag: `${cuantos(c.n, 'cruce', 'cruces')}`, d: 'Valor idéntico, diferencia $ 0', b: 'Aprobar', f: () => reportar(s.confirmarAltas(c.b.id)) })),
    sinAcuse.length && { t: `Acuse RADIAN de ${cuantos(sinAcuse.length, 'factura', 'facturas')}`, tag: 'Bloquea causación', d: 'Eventos 030 y 032 (simulado)', b: 'Emitir', f: () => { sinAcuse.forEach((d) => s.emitirAcuse(d.id)); reportar({ ok: true, mensaje: `${sinAcuse.length} acuses registrados (simulado).` }) } },
    !nomina && { t: `Nómina de ${mes}`, tag: 'Por contabilizar', d: 'Revisa novedades antes de aprobar', b: 'Revisar', f: () => ir('operaciones/nomina') },
    pend.length > listos.length && { t: `Revisar ${cuantos(pend.length - listos.length, 'documento', 'documentos')}`, tag: 'Criterio humano', d: 'Con hallazgos o confianza baja', b: 'Revisar', f: () => ir('causacion') },
  ].filter(Boolean) as { t: string; tag: string; d: string; b: string; f: () => void }[]

  const viva = tareas.find((t) => !['Completado', 'Error'].includes(t.estado)) ?? tareas[0], paso = viva?.pasos.at(-1)
  const kpi = [
    { t: 'Saldo en Bancos (libros)', i: 'verified', v: cop(bancos), d: sinConciliar ? `${cuantos(sinConciliar, 'movimiento', 'movimientos')} sin conciliar` : 'Todo conciliado', oro: true },
    { t: 'Documentos por Causar', i: 'receipt_long', v: `${pend.length} · ${cop(pend.reduce((t, d) => t + d.total, 0))}`, d: `${cuantos(listos.length, 'listo', 'listos')} con PUC ≥90%` },
    { t: 'Próximo Vencimiento DIAN', i: 'warning', v: prox ? `${prox.dias} días${prox.valor === null ? '' : ` · ${cop(prox.valor)}`}` : 'Sin fechas cargadas', d: prox?.nombre ?? 'Revisa el calendario DIAN', alerta: true },
    { t: 'Horas Ahorradas por IA (estimado)', i: 'bolt', v: `${num((accionesIA * MIN_POR_ACCION) / 60, 1)} h · ${cuantos(accionesIA, 'acción', 'acciones')}`, d: `A razón de ${MIN_POR_ACCION} min por acción` },
  ]

  return (
    <>
      <Encabezado titulo="Centro de Comando Ejecutivo" sub={<>{e.nombre} · {e.regimen} · {e.marco} · Corte <input type="date" aria-label="Fecha de corte" value={s.fechaCorte} onChange={(x) => x.target.value && s.ajustar({ fechaCorte: x.target.value })} className="m-sm rounded-sm border border-outline bg-card px-1.5 py-0.5" /></>}>
        <Boton icono="sync" onClick={() => reportar(s.sincronizar())}>Sincronizar DIAN (demo)</Boton>
        <Boton variante="oro" icono="desktop_windows" onClick={() => ir('agente')}>Abrir Mini-PC IA</Boton>
      </Encabezado>
      <section aria-label="Indicadores clave" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpi.map((k) => (
          <article key={k.t} className={`flex flex-col justify-between gap-3 rounded-md border p-6 ${k.alerta ? 'border-gold bg-gold/15' : 'border-outline bg-card'}`}>
            <header className="flex items-center justify-between gap-2"><h2 className={`l-md ${k.alerta ? 'text-gold' : 'text-muted'}`}>{k.t}</h2><Icono n={k.i} className="text-[20px] text-gold" /></header>
            <div><p className={`m-lg ${k.oro ? 'text-gold' : ''}`}>{k.v}</p><p className="b-sm text-muted">{k.d}</p></div>
          </article>
        ))}
      </section>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <Tarjeta className="lg:col-span-5">
          <h2 className="h-sm">Cola de Acciones IA</h2><p className="b-sm mb-2 text-muted">Priorizadas, esperan tu firma</p>
          {acciones.length ? <ul className="divide-y divide-outline">{acciones.map((a) => (
            <li key={a.t} className="flex items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="t-sm flex flex-wrap items-center gap-2">{a.t}<Insignia>{a.tag}</Insignia></p><p className="m-sm text-muted">{a.d}</p></div><Boton chico variante={a.b === 'Revisar' ? 'borde' : 'oro'} onClick={a.f}>{a.b}</Boton></li>
          ))}</ul> : <Vacio>No hay acciones pendientes.</Vacio>}
        </Tarjeta>
        <Tarjeta className="lg:col-span-4">
          <div className="mb-4 flex items-center justify-between"><h2 className="h-sm">Calendario Tributario</h2><span className="m-sm text-gold">Dígito {e.nit.slice(-1)}</span></div>
          <div className="flex flex-col gap-3">{obl.map((o) => (
            <button key={o.id} type="button" onClick={() => ir(o.id === 'exogena' ? 'impuestos/exogena' : 'impuestos')} className={`rounded-sm border p-3 text-left hover:border-gold ${o === prox ? 'border-gold bg-gold/15' : 'border-outline'}`}>
              <span className="flex items-start justify-between gap-2"><span className="t-sm">{o.nombre}</span><span className="m-sm shrink-0 text-gold">{o.vence ? fechaCO(o.vence) : 'Por confirmar'}</span></span>
              <span className="b-sm block text-muted">{o.detalle}{o.valor !== null && ` Borrador: ${cop(o.valor)}`}</span>
            </button>
          ))}</div>
        </Tarjeta>
        <section className="overflow-hidden rounded-md border border-gold bg-card lg:col-span-3">
          <div className="flex items-center justify-between border-b border-outline px-3 py-2.5"><span className="l-md flex items-center gap-1.5 text-gold"><span className="h-2 w-2 rounded-full bg-gold" />Mini-PC · {viva?.estado ?? 'Libre'}</span><button type="button" aria-label="Abrir Mini-PC" onClick={() => ir('agente')} className="text-muted hover:text-gold"><Icono n="open_in_full" className="text-[15px]" /></button></div>
          <div className="flex flex-col gap-3 p-3">
            <p className="m-sm flex items-center gap-2 truncate rounded-sm border border-outline px-2 py-1 text-muted"><Icono n="public" className="text-[13px] text-gold" /><span className="truncate">{paso?.url ?? 'sim://inicio'}</span></p>
            <div className="rounded-sm border border-gold/50 p-2"><p className="l-md mb-1 font-semibold text-gold">{paso?.accion ?? 'En espera de órdenes'}</p><p className="b-sm line-clamp-4">{paso?.log ?? 'Pide auditar, causar o conciliar y sigue cada paso en vivo.'}</p></div>
            {viva?.estado === 'Esperando aprobación' || viva ? <Boton chico variante="oro" onClick={() => ir('agente')}>{viva.estado === 'Esperando aprobación' ? 'Revisar propuesta' : 'Ver detalle'}</Boton>
              : <Boton chico variante="oro" onClick={() => { s.crearTarea({ tipo: 'auditar', titulo: 'Auditar documentos pendientes' }); ir('agente') }}>Auditar pendientes</Boton>}
          </div>
        </section>
      </div>
    </>
  )
}
