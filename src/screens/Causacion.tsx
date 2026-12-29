import { useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type { Documento, TipoDocumento } from '../domain/tipos'
import { ajusteDiferenciaCambio, auditarDocumento, construirAsiento, requiereAcuse } from '../domain/causacion'
import { validarPartidaDoble } from '../domain/asientos'
import { cop, num, parseValor } from '../domain/dinero'
import { fechaCO, finDeMes, mesDe } from '../domain/fechas'
import { formatoNit } from '../domain/nit'
import { decodificarXml } from '../domain/ubl'
import { PUC, nombreCuenta } from '../domain/puc'
import { listosParaLote, pendiente, useApp, useDocumentos, useEmpresa } from '../store/app'
import { avisar, confirmar, reportar, useSesion } from '../store/sesion'
import { Boton, Campo, Encabezado, Fila, Insignia, Modal, TD, TH, Tabla, Tarjeta, Vacio } from '../ui/base'
import { Icono } from '../ui/Icono'
import { TablaAsiento } from '../ui/TablaAsiento'
import { EntradaDian, FichaFiscal } from '../ui/EntradaDian'
import { ir } from '../ui/rutas'

const TIPOS: [TipoDocumento, string][] = [['compra', 'Compras'], ['venta', 'Ventas'], ['soporte', 'Documento Soporte'], ['nota_credito', 'Notas Crédito'], ['nota_debito', 'Notas Débito']]

export function Causacion({ tipo }: { tipo?: string }) {
  const docs = useDocumentos(), e = useEmpresa(), activo = TIPOS.find(([t]) => t === tipo)?.[0] ?? 'compra'
  const s = useApp(useShallow((x) => ({ terceros: x.terceros, fechaCorte: x.fechaCorte, contabilizarLote: x.contabilizarLote, importarXml: x.importarXml, sugerir: x.sugerir })))
  const { docSel, set } = useSesion(useShallow((x) => ({ docSel: x.docSel, set: x.set })))
  const [soloPend, setSolo] = useState(false), [entrada, setEntrada] = useState(false), [informe, setInforme] = useState<{ nombre: string; ok: boolean; mensaje: string }[] | null>(null), archivo = useRef<HTMLInputElement>(null), detalle = useRef<HTMLDivElement>(null)
  const lista = useMemo(() => docs.filter((d) => d.tipo === activo && (!soloPend || pendiente(d))).sort((a, b) => Number(pendiente(b)) - Number(pendiente(a)) || b.fecha.localeCompare(a.fecha)), [docs, activo, soloPend])
  const listos = useMemo(() => listosParaLote(s, e, docs), [s.terceros, s.fechaCorte, e, docs])
  const sel = lista.find((d) => d.id === docSel) ?? lista[0]
  const sinPuc = docs.filter((d) => d.estado === 'Pendiente')

  const leer = async (fs: FileList | null) => {
    if (!fs?.length) return
    const xs = await Promise.all([...fs].map(async (f) => { try { return { nombre: f.name, texto: decodificarXml(await f.arrayBuffer()) } } catch (x) { return { nombre: f.name, texto: '', error: x instanceof Error ? x.message : 'No se pudo leer el archivo.' } } }))
    const ok = s.importarXml(xs.filter((x) => !('error' in x))), r = [...ok, ...xs.flatMap((x) => ('error' in x ? [{ nombre: x.nombre, ok: false, mensaje: x.error! }] : []))]
    if (r.length === 1) reportar(r[0]); else setInforme(r)
    if (archivo.current) archivo.current.value = ''
  }
  return (
    <>
      <Encabezado titulo="Causación Inteligente DIAN" sub="Lectura de XML UBL 2.1, sugerencia PUC NIIF y acuses de recibo RADIAN">
        <input ref={archivo} type="file" accept=".xml,text/xml" multiple hidden onChange={(x) => void leer(x.target.files)} />
        {sinPuc.length > 0 && <Boton icono="star_shine" onClick={() => reportar(s.sugerir(sinPuc.map((d) => d.id)))}>Sugerir PUC ({sinPuc.length})</Boton>}
        <Boton icono="link" onClick={() => setEntrada(true)}>Token, XML o CUFE</Boton>
        <Boton icono="upload_file" onClick={() => archivo.current?.click()}>Importar XML</Boton>
        <Boton variante="oro" icono="wand_stars" disabled={!listos.length} onClick={() => confirmar({ titulo: `Causar lote de ${listos.length}`, texto: listos.map((d) => `${d.folio} · ${d.cuenta} · ${cop(d.total)}`).join('\n'), boton: 'Contabilizar lote', ok: () => reportar(s.contabilizarLote(listos.map((d) => d.id))) })}>Causar Lote IA ({listos.length})</Boton>
      </Encabezado>
      <div className="flex flex-wrap items-center gap-2">
        {TIPOS.filter(([t]) => t !== 'nota_debito' || t === activo || docs.some((d) => d.tipo === t)).map(([t, n]) => { const c = docs.filter((d) => d.tipo === t && pendiente(d)).length; return <button key={t} type="button" aria-pressed={t === activo} onClick={() => ir(`causacion/${t}`)} className={`l-md rounded-full border px-3 py-2 ${t === activo ? 'border-gold bg-gold text-on-gold' : 'border-outline bg-card text-muted hover:text-on-surface'}`}>{n} ({c})</button> })}
        <label className="b-sm ml-auto flex items-center gap-2 text-muted"><input type="checkbox" className="accent-gold" checked={soloPend} onChange={(x) => setSolo(x.target.checked)} />Solo pendientes</label>
      </div>
      {lista.length ? (
        <Tabla cabeza={<><TH>Estado</TH><TH>Fecha / Folio</TH><TH>Tercero / NIT</TH><TH>PUC Sugerido IA</TH><TH der>Impuestos</TH><TH der>Total COP</TH><TH der>Acción</TH></>}>
          {lista.map((d) => <FilaDoc key={d.id} d={d} activa={d.id === sel?.id} onSel={(ver) => { set({ docSel: d.id }); if (ver) requestAnimationFrame(() => detalle.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })) }} />)}
        </Tabla>
      ) : <Tarjeta><Vacio icono="receipt_long">No hay documentos aquí. Importa los XML que descargas de la DIAN.</Vacio></Tarjeta>}
      {sel && <div ref={detalle} className="scroll-mt-32"><Detalle key={sel.id} d={sel} /></div>}
      {entrada && <EntradaDian onCerrar={() => setEntrada(false)} onInforme={setInforme} />}
      {informe && <Modal titulo="Resultado de la importación" onCerrar={() => setInforme(null)}><ul className="divide-y divide-outline">{informe.map((r, i) => <li key={i} className="flex gap-3 py-2"><Icono n={r.ok ? 'check_circle' : 'warning'} className="mt-0.5 text-[18px] text-gold" /><span className="b-sm min-w-0"><b className="block truncate">{r.nombre}</b><span className="text-muted">{r.mensaje}</span></span></li>)}</ul></Modal>}
    </>
  )
}

function useAnalisis(d: Documento) {
  const e = useEmpresa(), docs = useDocumentos(), terceros = useApp((s) => s.terceros), corte = useApp((s) => s.fechaCorte)
  return useMemo(() => {
    const t = terceros.find((x) => x.nit === d.terceroNit), cuenta = d.cuenta ?? ''
    const { lineas, impuestos } = construirAsiento(d, e, t, cuenta)
    return { t, lineas, impuestos, v: validarPartidaDoble(lineas, { fecha: d.fecha, bloqueadoHasta: e.bloqueadoHasta }), h: auditarDocumento(d, e, t, docs, corte) }
  }, [d, e, docs, terceros, corte])
}

function FilaDoc({ d, activa, onSel }: { d: Documento; activa: boolean; onSel: (ver?: boolean) => void }) {
  const { t, impuestos: i, h } = useAnalisis(d), contabilizar = useApp((s) => s.contabilizar)
  const crit = h.some((x) => x.nivel === 'critico'), p = pendiente(d)
  return (
    <tr onClick={() => onSel()} className={`cursor-pointer ${activa ? 'bg-gold/15' : 'hover:bg-gold/5'}`}>
      <TD><Insignia fuerte={p} neutra={!p} icono={crit && p ? 'warning' : undefined}>{requiereAcuse(d) && p ? 'Sin acuse' : d.estado}</Insignia></TD>
      <TD mono><button type="button" onClick={(x) => { x.stopPropagation(); onSel(true) }} className="text-left">{fechaCO(d.fecha)}<span className="block text-gold">{d.folio}</span></button></TD>
      <TD><span className="t-sm block">{t?.nombre ?? 'Tercero sin crear'}</span><span className="m-sm text-muted">{t?.tipo === 'exterior' ? `Exterior · USD ${num(d.valorUsd ?? 0, 2)}` : `NIT ${formatoNit(d.terceroNit, t?.dv)}`}</span></TD>
      <TD>{d.cuenta ? <><span className="m-sm mr-2 text-gold">{d.cuenta}</span><Insignia neutra={(d.confianza ?? 0) < 80}>{d.confianza}%</Insignia><span className="block text-muted">{nombreCuenta(d.cuenta)}</span></> : <span className="text-muted">Sin clasificar</span>}</TD>
      <TD der mono>IVA {cop(d.iva)}<span className="block text-muted">Rte {cop(i.reteFuente)}</span>{i.reteIca > 0 && <span className="block text-muted">ICA {cop(i.reteIca)}</span>}</TD>
      <TD der mono className="text-[13px]">{cop(d.total)}</TD>
      <TD der>{p && !crit && (d.confianza ?? 0) >= 80 ? <Boton chico variante="oro" onClick={(x) => { x.stopPropagation(); onSel(); reportar(contabilizar(d.id)) }}>Causar</Boton> : <Boton chico onClick={(x) => { x.stopPropagation(); onSel(true) }}>{p ? 'Revisar' : 'Ver'}</Boton>}</TD>
    </tr>
  )
}

function Detalle({ d }: { d: Documento }) {
  const { t, lineas, impuestos, v, h } = useAnalisis(d), p = pendiente(d)
  const s = useApp(useShallow((x) => ({ cambiarCuenta: x.cambiarCuenta, emitirAcuse: x.emitirAcuse, contabilizar: x.contabilizar, rechazar: x.rechazar, reabrir: x.reabrir, reversarAsiento: x.reversarAsiento, crearTarea: x.crearTarea })))
  const [cuenta, setCuenta] = useState(d.cuenta ?? ''), crit = h.some((x) => x.nivel === 'critico')
  return (
    <Tarjeta className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="flex min-w-0 flex-col gap-4 lg:col-span-5">
        <div className="rounded-sm border border-outline p-4">
          <div className="mb-3 flex items-center justify-between gap-2"><h2 className="t-md">Vista del documento · {d.folio}</h2><Insignia icono={h.some((x) => x.codigo === 'CUFE') ? 'warning' : undefined}>{h.some((x) => x.codigo === 'CUFE') ? 'CUFE inválido' : 'CUFE con estructura válida'}</Insignia></div>
          <div className="rounded-sm border border-outline bg-surface p-3">
            <p className="t-sm flex justify-between gap-2">{t?.nombre ?? (d.terceroNit === d.detalle?.emisor.nit ? d.detalle.emisor.nombre : d.detalle?.receptor.nombre) ?? '—'}<span className="m-sm text-gold">{formatoNit(d.terceroNit, t?.dv)}</span></p>
            <div className="my-2 divide-y divide-outline border-y border-outline">{d.lineas.map((l, i) => <Fila key={i} valor={cop(l.cantidad * l.valorUnitario)}>{num(l.cantidad, l.cantidad % 1 ? 2 : 0)} × {l.descripcion}</Fila>)}</div>
            <Fila valor={cop(d.base)}>Base gravable</Fila><Fila valor={cop(d.iva)}>IVA</Fila><Fila valor={cop(d.total)} fuerte>Total</Fila>
            {impuestos.neto !== d.total && <Fila valor={cop(impuestos.neto)} fuerte oro>Neto después de retenciones</Fila>}
            <Fila valor={d.tipo === 'compra' ? (d.radian.length ? `Eventos ${d.radian.join(', ')}` : 'Sin eventos') : 'No aplica'}>Acuse RADIAN</Fila>
            <Fila valor={d.origen === 'XML' ? 'XML importado' : d.origen === 'CUFE' ? 'Consulta por CUFE, sin XML' : `${d.origen} (ficticio)`}>Origen</Fila>
          </div>
          {d.detalle && <details className="mt-3"><summary className="l-lg cursor-pointer text-gold">Datos extraídos del documento</summary><FichaFiscal d={d} /></details>}
        </div>
        {impuestos.notas.length > 0 && <ul className="b-sm list-disc space-y-1 pl-5 text-muted">{impuestos.notas.map((n) => <li key={n}>{n}</li>)}</ul>}
      </div>
      <div className="flex min-w-0 flex-col gap-4 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="t-md">Asiento Contable NIIF (Débito / Crédito)</h2><span className="m-sm text-gold">{v.diferencia === 0 ? 'Cuadrado · Dif $ 0' : `Descuadre ${cop(v.diferencia)}`}</span></div>
        {p && h.map((x) => <p key={x.mensaje} className={`b-sm flex items-start gap-2 rounded-sm border p-2 ${x.nivel === 'critico' ? 'border-gold bg-gold/15' : 'border-outline'}`}><Icono n={x.nivel === 'critico' ? 'block' : 'info'} className="mt-px text-[16px] text-gold" /><span className="flex-1">{x.mensaje}</span>{x.codigo === 'RADIAN' && <Boton chico onClick={() => reportar(s.emitirAcuse(d.id))}>Emitir acuse (simulado)</Boton>}</p>)}
        {d.cuenta ? <TablaAsiento lineas={lineas} /> : <Vacio icono="rule">Asigna una cuenta PUC para ver el asiento.</Vacio>}
        {p && <div className="flex items-end gap-2"><div className="flex-1"><Campo etiqueta="Cuenta PUC" mono list="puc" value={cuenta} onChange={(x) => setCuenta(x.target.value.trim())} ayuda={d.razon} /></div><Boton className="mb-5" disabled={!cuenta || cuenta === d.cuenta} onClick={() => reportar(s.cambiarCuenta(d.id, cuenta))}>Asignar</Boton>
          <datalist id="puc">{Object.entries(PUC).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</datalist></div>}
        <div className="mt-auto flex flex-wrap items-center justify-end gap-2 border-t border-outline pt-4">
          {p && <><Boton onClick={() => confirmar({ titulo: `Rechazar ${d.folio}`, texto: 'El documento sale de la cola y no se contabiliza. Puedes reabrirlo después.', boton: 'Rechazar', ok: () => reportar(s.rechazar(d.id, 'Rechazado por el contador')) })}>Rechazar</Boton>
            <Boton icono="smart_toy" onClick={() => { s.crearTarea({ tipo: 'causar', titulo: `Causar ${d.folio}`, ref: d.id }); ir('agente') }}>Enviar al agente</Boton>
            <Boton variante="oro" icono="check_circle" disabled={!v.ok || crit || !d.cuenta} onClick={() => reportar(s.contabilizar(d.id))}>Contabilizar en NIIF</Boton></>}
          {d.estado === 'Rechazado' && <Boton icono="undo" onClick={() => reportar(s.reabrir(d.id))}>Reabrir</Boton>}
          {d.asientoId && d.origen !== 'POS' && <Boton icono="undo" onClick={() => confirmar({ titulo: `Reversar ${d.folio}`, texto: 'Se crea un asiento contrario y el documento vuelve a revisión. El original se conserva en el libro.', boton: 'Reversar', ok: () => reportar(s.reversarAsiento(d.asientoId!)) })}>Reversar asiento</Boton>}
        </div>
        {d.moneda === 'USD' && d.asientoId && <AjusteTrm d={d} />}
      </div>
    </Tarjeta>
  )
}

function AjusteTrm({ d }: { d: Documento }) {
  const { asientos, asentar, fechaCorte } = useApp(useShallow((s) => ({ asientos: s.asientos, asentar: s.asentar, fechaCorte: s.fechaCorte })))
  const [trm, setTrm] = useState(String(d.trm ?? ''))
  const saldo = asientos.filter((a) => a.empresaId === d.empresaId).flatMap((a) => a.lineas).filter((l) => l.cuenta === '221005' && l.nit === d.terceroNit).reduce((x, l) => x + l.credito - l.debito, 0)
  const valor = parseValor(trm), a = ajusteDiferenciaCambio(d.valorUsd ?? 0, saldo, Number.isFinite(valor) && valor > 0 ? valor : (d.trm ?? 0), d.terceroNit)
  return (
    <div className="rounded-sm border border-outline p-4">
      <h3 className="t-sm mb-2">Diferencia en cambio al cierre</h3>
      <div className="flex flex-wrap items-end gap-3"><div className="w-40"><Campo etiqueta="TRM de cierre" mono value={trm} onChange={(e) => setTrm(e.target.value)} inputMode="decimal" /></div>
        <p className="b-sm flex-1 text-muted">Saldo en libros {cop(saldo)}. {a.texto}{a.diferencia !== 0 && ` ${cop(Math.abs(a.diferencia))}`}</p>
        <Boton disabled={!a.lineas.length} onClick={() => { const r = asentar({ tipo: 'DC', fecha: finDeMes(mesDe(fechaCorte)), descripcion: `Ajuste TRM ${d.folio}`, lineas: a.lineas }); avisar(r.mensaje, r.ok ? 'ok' : 'error') }}>Registrar ajuste</Boton></div>
    </div>
  )
}
