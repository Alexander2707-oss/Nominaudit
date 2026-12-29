import { useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { periodoIva, periodoMes, vencimiento } from '../domain/calendario'
import { cuantos, cop, copM, parseValor, pct } from '../domain/dinero'
import { MESES, fechaCO, mesDe, sumarDias } from '../domain/fechas'
import { liquidarMora } from '../domain/liquidadores'
import { formatoNit } from '../domain/nit'
import { cuotaDepreciacion } from '../domain/operaciones'
import { P, FUENTES } from '../domain/parametros'
import { nombreCuenta } from '../domain/puc'
import { FORMATOS, type Formato, type Renglon, anexoIca, balanceGeneral, certificadosRetencion, estadoResultados, form300, form350, registrosExogena, serieMensual, validarExogena, xmlExogena } from '../domain/reportes'
import { pendiente, useApp, useAsientos, useDocumentos, useEmpresa } from '../store/app'
import { avisar, confirmar, reportar } from '../store/sesion'
import { Boton, Campo, Encabezado, Fila, Insignia, Modal, Pestanas, Selector, TD, TH, Tabla, Tarjeta, Vacio, descargar } from '../ui/base'
import { Icono } from '../ui/Icono'
import { TablaAsiento } from '../ui/TablaAsiento'
import { ir } from '../ui/rutas'

const VISTAS: [string, string][] = [['resumen', 'Resumen fiscal'], ['estados', 'Balance y PyG'], ['exogena', 'Exógena'], ['certificados', 'Certificados'], ['libro', 'Libro diario'], ['cierre', 'Cierre NIIF']]

export function Impuestos({ vista = 'resumen' }: { vista?: string }) {
  const v = VISTAS.some(([x]) => x === vista) ? vista : 'resumen', marco = useEmpresa().marco
  return (
    <>
      <Encabezado titulo="Impuestos, NIIF e Informes Electrónicos" sub={`Borradores calculados desde el libro diario · ${marco}`}>
        <Insignia fuerte className="px-3 py-2">UVT {P.ano}: {cop(P.uvt)}</Insignia>
        <Boton variante="oro" icono="download" onClick={() => ir('impuestos/estados')}>Paquete NIIF</Boton>
      </Encabezado>
      <Pestanas etiqueta="Vistas de impuestos" ids={VISTAS} activa={v} onCambio={(x) => ir(`impuestos/${x}`)} />
      {v === 'resumen' && <Resumen />}{v === 'estados' && <Estados />}{v === 'exogena' && <Exogena />}{v === 'certificados' && <Certificados />}{v === 'libro' && <Libro />}{v === 'cierre' && <Cierre />}
    </>
  )
}

function Resumen() {
  const e = useEmpresa(), as = useAsientos(), docs = useDocumentos(), corte = useApp((s) => s.fechaCorte), terceros = useApp((s) => s.terceros), [modal, setModal] = useState<'300' | '350' | 'ica' | null>(null)
  const pi = periodoIva(e.periodicidadIva, corte), pm = periodoMes(corte), pica = periodoIva('Bimestral', corte), ano = corte.slice(0, 4), anual = { desde: `${ano}-01-01`, hasta: corte }
  const d = useMemo(() => ({ iva: form300(as, pi), rete: form350(as, pm), ica: anexoIca(as, e, pica), er: estadoResultados(as, anual), certs: certificadosRetencion(as, terceros, anual).length, exo: validarExogena((Object.keys(FORMATOS) as Formato[]).flatMap((f) => registrosExogena(as, terceros, f, anual))) }), [as, e, corte, terceros])
  const vi = vencimiento(e.nit, pi.hasta), vr = vencimiento(e.nit, pm.hasta), simple = e.regimen === 'Simple'
  const porCausar = docs.filter((x) => pendiente(x) && x.iva > 0 && x.fecha >= pi.desde && x.fecha <= pi.hasta).length
  return (
    <>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Ficha t="Formulario 300 — IVA" s={pi.texto} tag={vi ? `Vence ${fechaCO(vi).slice(0, 5)}` : 'Fecha por confirmar'} v={cop(d.iva.saldoPagar || d.iva.saldoFavor)} n={d.iva.saldoPagar ? 'Saldo a pagar' : 'Saldo a favor'} b="Pre-validar" f={() => setModal('300')} oro />
        <Ficha t="Formulario 350 — Retefuente" s={pm.texto} tag={simple ? 'No aplica' : vr ? `Vence ${fechaCO(vr).slice(0, 5)}` : 'Fecha por confirmar'} v={cop(d.rete.total)} n={simple ? 'Simple: solo retención laboral' : 'Incluye autorretención'} b="Ver borrador" f={() => setModal('350')} />
        <Ficha t="ICA — Industria y Comercio" s={e.municipios.map((m) => m.nombre).join(' y ')} tag={`${e.municipios.length} ${e.municipios.length === 1 ? 'municipio' : 'municipios'}`} v={cop(d.ica.total)} n={simple ? 'Se integra al anticipo Simple' : `${pica.texto}, sin avisos y tableros`} b="Ver anexo" f={() => setModal('ica')} />
        <Ficha t="Información Exógena XML" s={`Formatos ${Object.keys(FORMATOS).join(', ')}`} tag={d.exo.length ? `${d.exo.length} por corregir` : 'Sin errores básicos'} v={`Año ${ano}`} n="Borrador, no reemplaza el prevalidador" b="Generar XML" f={() => ir('impuestos/exogena')} />
        <Ficha t="Certificados de Retención" s="Renta, IVA e ICA a terceros" tag="Art. 381 E.T." v={`${cuantos(d.certs, 'tercero', 'terceros')}`} n="Listos para imprimir o PDF" b="Emitir" f={() => ir('impuestos/certificados')} />
        <Ficha t="Estados Financieros NIIF" s="Balance General y PyG" tag="Tiempo real" v={`Utilidad: ${copM(d.er.utilidad)}`} n="Desde los saldos iniciales" b="Ver Balance" f={() => ir('impuestos/estados')} oro={false} />
      </div>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12"><Grafica /><Calculadora impuesto={d.iva.saldoPagar} vence={vi ?? sumarDias(corte, 15)} /></div>
      <details className="rounded-md border border-outline bg-card p-4"><summary className="t-sm">Parámetros normativos cargados</summary><ul className="mt-3 space-y-2">{FUENTES.map((f) => <li key={f.dato} className="b-sm"><b>{f.dato}</b> · <a className="text-gold hover:underline" href={f.url} target="_blank" rel="noreferrer">{f.norma}</a></li>)}</ul></details>
      {modal === '300' && <Modal titulo={`Borrador Form. 300 · ${pi.texto}`} onCerrar={() => setModal(null)} imprimible>
        <Fila valor={cop(d.iva.baseGravada)}>Ingresos gravados</Fila><Fila valor={cop(d.iva.ingresosSinIva)}>Ingresos excluidos o exentos</Fila><Fila valor={cop(d.iva.ivaGenerado)}>IVA generado</Fila><Fila valor={cop(-d.iva.ivaDescontable)}>IVA descontable</Fila><Fila valor={cop(-d.iva.reteIvaAFavor)}>Retenciones de IVA que le practicaron</Fila><Fila fuerte oro valor={cop(d.iva.saldoPagar || d.iva.saldoFavor)}>{d.iva.saldoPagar ? 'Saldo a pagar' : 'Saldo a favor'}</Fila>
        {porCausar > 0 && <p className="b-sm mt-4 flex gap-2 rounded-sm border border-gold bg-gold/15 p-3"><Icono n="warning" className="text-[16px] text-gold" />{porCausar} documentos con IVA del periodo siguen sin causar. El saldo puede cambiar.</p>}
        <p className="b-sm mt-4 text-muted">Borrador con datos DEMO. No incluye saldos a favor de periodos anteriores ni sanciones. No se transmite a la DIAN.</p></Modal>}
      {modal === '350' && <Modal titulo={`Borrador Form. 350 · ${pm.texto}`} onCerrar={() => setModal(null)} imprimible>
        {d.rete.conceptos.length ? <Tabla cabeza={<><TH>Concepto</TH><TH der>Base</TH><TH der>Retención</TH></>}>{d.rete.conceptos.map((c) => <tr key={c.cuenta}><TD>{c.nombre}</TD><TD der mono>{cop(c.base)}</TD><TD der mono>{cop(c.valor)}</TD></tr>)}</Tabla> : <Vacio>Sin retenciones en el periodo.</Vacio>}
        <div className="mt-3"><Fila valor={cop(d.rete.reteIva)}>Retenciones de IVA</Fila><Fila fuerte oro valor={cop(d.rete.total)}>Total retenciones</Fila></div><p className="b-sm mt-3 text-muted">Autorretención calculada al {pct(e.tarifaAutorretencion, 2)}: tarifa de ejemplo. Verifica la de tu CIIU.</p></Modal>}
      {modal === 'ica' && <Modal titulo={`Anexo ICA · ${pica.texto}`} onCerrar={() => setModal(null)} imprimible>
        <Tabla cabeza={<><TH>Municipio</TH><TH der>Base</TH><TH der>Tarifa x 1000</TH><TH der>Impuesto</TH></>}>{d.ica.municipios.map((m) => <tr key={m.nombre}><TD>{m.nombre}</TD><TD der mono>{cop(m.base)}</TD><TD der mono>{m.tarifa.toLocaleString('es-CO')}</TD><TD der mono>{cop(m.impuesto)}</TD></tr>)}</Tabla>
        <div className="mt-3"><Fila valor={cop(-d.ica.reteIcaAFavor)}>ReteICA a favor</Fila><Fila fuerte oro valor={cop(d.ica.total)}>Total ICA</Fila></div><p className="b-sm mt-3 text-muted">La distribución por municipio y las tarifas son de ejemplo. Verifica el acuerdo municipal, el periodo y avisos y tableros.</p></Modal>}
    </>
  )
}

function Ficha({ t, s, tag, v, n, b, f, oro }: { t: string; s: string; tag: string; v: string; n: string; b: string; f: () => void; oro?: boolean }) {
  return <Tarjeta destacada={oro} className="flex flex-col gap-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><h2 className="t-md">{t}</h2><p className="b-sm text-muted">{s}</p></div><Insignia fuerte={oro}>{tag}</Insignia></div><p className={`m-lg ${oro ? 'text-gold' : ''}`}>{v}</p><div className="mt-auto flex items-center justify-between gap-2 border-t border-outline pt-3"><span className="b-sm text-muted">{n}</span><Boton chico variante={oro ? 'oro' : 'borde'} onClick={f}>{b}</Boton></div></Tarjeta>
}

function Grafica() {
  const as = useAsientos(), corte = useApp((s) => s.fechaCorte), [foco, setFoco] = useState<number | null>(null)
  const datos = useMemo(() => { const [a, m] = corte.split('-').map(Number); return serieMensual(as, Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(a, m - 6 + i, 1)).toISOString().slice(0, 7))) }, [as, corte])
  const max = Math.max(1, ...datos.flatMap((d) => [d.ingresos, d.gastos])), alto = (v: number) => `${Math.max(0, (v / max) * 100)}%`, act = datos[foco ?? 5]
  return (
    <Tarjeta className="lg:col-span-7">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2"><div><h2 className="h-sm">Ingresos vs. Costos y Gastos</h2><p className="b-sm text-muted" aria-live="polite">{MESES[Number(act.mes.slice(5)) - 1]} {act.mes.slice(0, 4)}: ingresos <span className="m-sm text-gold">{copM(act.ingresos)}</span>, costos y gastos <span className="m-sm text-on-surface">{copM(act.gastos)}</span></p></div>
        <div className="l-md flex gap-3 text-muted"><span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-gold" />Ingresos</span><span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-muted/50" />Costos y gastos</span></div></div>
      <div className="flex border-b border-outline" onMouseLeave={() => setFoco(null)}>
        {datos.map((d, i) => { const m = MESES[Number(d.mes.slice(5)) - 1]; return <button key={d.mes} type="button" onMouseEnter={() => setFoco(i)} onFocus={() => setFoco(i)} onBlur={() => setFoco(null)} aria-label={`${m}: ingresos ${copM(d.ingresos)}, costos y gastos ${copM(d.gastos)}`} className={`flex-1 rounded-t-sm pt-2 ${foco === i ? 'bg-gold/5' : ''}`}><span className="flex h-44 items-end justify-center gap-1"><i className="w-1/5 max-w-6 rounded-t bg-gold" style={{ height: alto(d.ingresos) }} /><i className="w-1/5 max-w-6 rounded-t bg-muted/50" style={{ height: alto(d.gastos) }} /></span><span className={`l-md block py-2 ${i === 5 ? 'text-gold' : 'text-muted'}`}>{m}</span></button> })}
      </div>
    </Tarjeta>
  )
}

function Calculadora({ impuesto, vence }: { impuesto: number; vence: string }) {
  const [imp, setImp] = useState(cop(impuesto)), [v, setV] = useState(vence), [pago, setPago] = useState(sumarDias(vence, 5)), [red, setRed] = useState('1'), [emp, setEmp] = useState(false), [tasa, setTasa] = useState(String(P.tasaMora).replace('.', ','))
  const n = parseValor(imp), t = Number(tasa.replace(',', '.')), ok = Number.isFinite(n) && n >= 0 && t > 0 && v && pago
  const r = ok ? liquidarMora({ impuesto: n, vence: v, pago, reduccion: Number(red) as 1 | 0.75 | 0.5, emplazado: emp, tasa: t }) : null
  return (
    <Tarjeta className="lg:col-span-5"><div className="mb-4 flex items-center justify-between"><h2 className="h-sm">Calculadora Tributaria DIAN</h2><Icono n="calculate" className="text-[20px] text-gold" /></div>
      <div className="grid grid-cols-2 gap-3"><Campo etiqueta="Impuesto a cargo (COP)" mono value={imp} onChange={(e) => setImp(e.target.value)} onBlur={() => Number.isFinite(n) && setImp(cop(n))} /><Campo etiqueta="Tasa de mora % E.A." mono value={tasa} onChange={(e) => setTasa(e.target.value)} /><Campo etiqueta="Vencimiento" type="date" mono value={v} onChange={(e) => setV(e.target.value)} /><Campo etiqueta="Presentación y pago" type="date" mono value={pago} onChange={(e) => setPago(e.target.value)} />
        <Selector etiqueta="Reducción art. 640" valor={red} onCambio={setRed} opciones={[['1', 'Sin reducción'], ['0.75', 'Al 75%'], ['0.5', 'Al 50%']]} /><label className="b-sm flex items-center gap-2 self-end pb-2 text-muted"><input type="checkbox" className="accent-gold" checked={emp} onChange={(e) => setEmp(e.target.checked)} />Con emplazamiento</label></div>
      {r ? <div className="mt-4 border-t border-outline pt-3"><Fila valor={r.dias}>Días de mora</Fila><Fila oro valor={cop(r.sancion.valor)}>Extemporaneidad ({pct(r.sancion.tarifa, 0)}, art. {emp ? '642' : '641'}){r.sancion.aplicaMinima && r.dias > 0 && ' · sanción mínima'}</Fila><Fila oro valor={cop(r.interes)}>Intereses moratorios ({tasa}% E.A.)</Fila><div className="mt-2 flex items-center justify-between border-t border-outline pt-3"><span className="t-sm">Total proyectado</span><span className="m-lg text-gold">{cop(r.total)}</span></div></div> : <p className="b-sm mt-4 text-muted">Revisa el valor, la tasa y las fechas.</p>}
      <p className="l-md mt-3 font-normal text-muted">Tasa cargada: {P.tasaMoraPeriodo}. Usa la vigente el día del pago.</p>
    </Tarjeta>
  )
}

const Bloque = ({ t, filas, total }: { t: string; filas: Renglon[]; total: number }) => <div className="mb-4"><h3 className="t-sm border-b border-outline pb-1">{t}</h3>{filas.map((r) => <Fila key={r.cuenta} valor={cop(r.valor)}><span className="m-sm mr-2 text-gold">{r.cuenta}</span>{r.nombre}</Fila>)}<Fila fuerte valor={cop(total)}>Total {t.toLowerCase()}</Fila></div>

function Estados() {
  const e = useEmpresa(), as = useAsientos(), corte = useApp((s) => s.fechaCorte), [imprimir, setImp] = useState(false)
  const b = useMemo(() => balanceGeneral(as, corte), [as, corte]), r = useMemo(() => estadoResultados(as, { desde: `${corte.slice(0, 4)}-01-01`, hasta: corte }), [as, corte])
  const cuerpo = <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
    <Tarjeta><div className="mb-4 flex items-center justify-between"><h2 className="h-sm">Balance General</h2><Insignia fuerte={!b.cuadra}>{b.cuadra ? 'Activo = Pasivo + Patrimonio' : 'No cuadra'}</Insignia></div><Bloque t="Activo" filas={b.activos} total={b.totalActivo} /><Bloque t="Pasivo" filas={b.pasivos} total={b.totalPasivo} /><Bloque t="Patrimonio" filas={b.patrimonio} total={b.totalPatrimonio} /></Tarjeta>
    <Tarjeta><h2 className="h-sm mb-4">Estado de Resultados</h2><Bloque t="Ingresos" filas={r.ingresos} total={r.totalIngresos} /><Bloque t="Costos" filas={r.costos} total={r.totalCostos} /><Fila fuerte valor={cop(r.utilidadBruta)}>Utilidad bruta</Fila><div className="h-4" /><Bloque t="Gastos" filas={r.gastos} total={r.totalGastos} /><div className="flex items-center justify-between border-t border-gold pt-3"><span className="t-md">Resultado antes de renta</span><span className="m-lg text-gold">{cop(r.utilidad)}</span></div></Tarjeta></div>
  return <><div className="flex flex-wrap items-center justify-between gap-2"><p className="b-sm text-muted">Corte {fechaCO(corte)}. Los movimientos posteriores al corte no se incluyen.</p><Boton icono="print" onClick={() => setImp(true)}>Vista para PDF</Boton></div>{cuerpo}
    {imprimir && <Modal titulo={`${e.nombre} · NIT ${formatoNit(e.nit, e.dv)}`} ancho="max-w-5xl" imprimible onCerrar={() => setImp(false)}><p className="b-sm mb-4 text-muted">Estados financieros a {fechaCO(corte)} · {e.marco} · DATOS DEMO / MOCK, sin firma</p>{cuerpo}</Modal>}</>
}

function Exogena() {
  const e = useEmpresa(), as = useAsientos(), { corte, terceros, registrar } = useApp(useShallow((s) => ({ corte: s.fechaCorte, terceros: s.terceros, registrar: s.registrar }))), [f, setF] = useState<Formato>('1001')
  const ano = Number(corte.slice(0, 4)), regs = useMemo(() => registrosExogena(as, terceros, f, { desde: `${ano}-01-01`, hasta: `${ano}-12-31` }), [as, terceros, f, ano]), errores = validarExogena(regs)
  return <><div className="flex flex-wrap items-end justify-between gap-3"><div className="w-full sm:w-96"><Selector etiqueta="Formato" valor={f} onCambio={(v) => setF(v as Formato)} opciones={Object.entries(FORMATOS).map(([k, v]) => [k, `${k} · ${v}`] as [string, string])} /></div><Boton variante="oro" icono="download" disabled={!regs.length} onClick={() => { descargar(`BORRADOR_${f}_${ano}_${e.nit}.xml`, xmlExogena(e, f, regs, ano, corte), 'application/xml'); registrar('XML exógena generado', `Formato ${f}, ${regs.length} registros`); avisar(`Borrador del formato ${f} descargado.`) }}>Generar XML</Boton></div>
    <p className="b-sm flex gap-2 rounded-sm border border-outline p-3 text-muted"><Icono n="info" className="text-[16px] text-gold" />XML de estructura interna, no el esquema oficial del formato. Úsalo para revisar cifras y carga los datos en el prevalidador DIAN.</p>
    {errores.length > 0 && <p className="b-sm rounded-sm border border-gold bg-gold/15 p-3">{errores.join(' ')}</p>}
    {regs.length ? <Tabla cabeza={<><TH>Concepto</TH><TH>Tipo doc.</TH><TH>NIT</TH><TH>Razón social</TH><TH der>Valor</TH><TH der>Retención</TH></>}>{regs.map((r) => <tr key={r.concepto + r.nit}><TD mono className="text-gold">{r.concepto}</TD><TD mono>{r.tdoc}</TD><TD mono>{formatoNit(r.nit, r.dv ? Number(r.dv) : null)}</TD><TD>{r.nombre}</TD><TD der mono>{cop(r.valor)}</TD><TD der mono>{cop(r.retencion)}</TD></tr>)}</Tabla> : <Tarjeta><Vacio icono="info">Sin registros para este formato.</Vacio></Tarjeta>}</>
}

function Certificados() {
  const e = useEmpresa(), as = useAsientos(), corte = useApp((s) => s.fechaCorte), terceros = useApp((s) => s.terceros), [nit, setNit] = useState<string | null>(null), ano = corte.slice(0, 4)
  const cs = useMemo(() => certificadosRetencion(as, terceros, { desde: `${ano}-01-01`, hasta: `${ano}-12-31` }), [as, terceros, ano]), ver = nit === '*' ? cs : cs.filter((c) => c.nit === nit)
  if (!cs.length) return <Tarjeta><Vacio icono="info">{e.regimen === 'Simple' ? 'La empresa está en el Régimen Simple: no practica retención de renta a terceros.' : 'Sin retenciones practicadas este año.'}</Vacio></Tarjeta>
  return <><div className="flex justify-end"><Boton variante="oro" icono="print" onClick={() => setNit('*')}>Emitir lote ({cs.length})</Boton></div>
    <Tabla cabeza={<><TH>Tercero</TH><TH>Conceptos</TH><TH der>Retenido</TH><TH /></>}>{cs.map((c) => <tr key={c.nit}><TD><span className="t-sm block">{c.nombre}</span><span className="m-sm text-muted">{formatoNit(c.nit, terceros.find((t) => t.nit === c.nit)?.dv)}</span></TD><TD>{c.conceptos.map((x) => x.nombre).join(', ')}</TD><TD der mono>{cop(c.total)}</TD><TD der><Boton chico onClick={() => setNit(c.nit)}>Ver</Boton></TD></tr>)}</Tabla>
    {nit && <Modal titulo={`Certificado de retención ${ano}`} imprimible onCerrar={() => setNit(null)}>{ver.map((c) => <article key={c.nit} className="mb-6 break-after-page border-b border-outline pb-6 last:mb-0 last:border-0"><p className="b-sm mb-3"><b>{e.nombre}</b>, NIT {formatoNit(e.nit, e.dv)}, certifica que durante {ano} practicó retenciones a <b>{c.nombre}</b>, NIT {formatoNit(c.nit, terceros.find((t) => t.nit === c.nit)?.dv)}:</p>{c.conceptos.map((x) => <Fila key={x.cuenta} valor={cop(x.valor)}>{x.nombre} · base {cop(x.base)}</Fila>)}<Fila fuerte oro valor={cop(c.total)}>Total retenido</Fila><p className="b-sm mt-3 text-muted">Art. 381 E.T. · Expedido el {fechaCO(corte)} · DATOS DEMO / MOCK, sin validez</p></article>)}</Modal>}</>
}

function Libro() {
  const as = useAsientos(), reversar = useApp((s) => s.reversarAsiento), corte = useApp((s) => s.fechaCorte), [q, setQ] = useState(''), [mes, setMes] = useState(mesDe(corte)), [sel, setSel] = useState<string | null>(null)
  const lista = useMemo(() => { const t = q.toLowerCase(); return as.filter((a) => (!mes || a.fecha.startsWith(mes)) && (!t || a.numero.toLowerCase().includes(t) || a.descripcion.toLowerCase().includes(t) || a.lineas.some((l) => l.cuenta.startsWith(t) || l.nit === t || nombreCuenta(l.cuenta).toLowerCase().includes(t)))).sort((a, b) => b.fecha.localeCompare(a.fecha)) }, [as, q, mes]), a = as.find((x) => x.id === sel)
  return <><div className="grid gap-3 sm:grid-cols-[1fr_12rem]"><Campo etiqueta="Buscar por comprobante, cuenta, NIT o texto" value={q} onChange={(e) => setQ(e.target.value)} /><Campo etiqueta="Mes" type="month" mono value={mes} onChange={(e) => setMes(e.target.value)} /></div>
    {lista.length ? <Tabla cabeza={<><TH>Fecha</TH><TH>Comprobante</TH><TH>Descripción</TH><TH>Origen</TH><TH der>Valor</TH><TH /></>}>{lista.map((x) => <tr key={x.id}><TD mono>{fechaCO(x.fecha)}</TD><TD mono className="text-gold">{x.numero}</TD><TD>{x.descripcion}{x.reversadoPor && <Insignia neutra className="ml-2">Reversado</Insignia>}</TD><TD>{x.origen}</TD><TD der mono>{cop(x.lineas.reduce((s, l) => s + l.debito, 0))}</TD><TD der><Boton chico onClick={() => setSel(x.id)}>Ver</Boton></TD></tr>)}</Tabla> : <Tarjeta><Vacio icono="search">Ningún asiento coincide.</Vacio></Tarjeta>}
    {a && <Modal titulo={`${a.numero} · ${fechaCO(a.fecha)}`} ancho="max-w-3xl" onCerrar={() => setSel(null)}><p className="mb-3 text-muted">{a.descripcion}</p><TablaAsiento lineas={a.lineas} />{!a.reversadoPor && !a.reversaDe && a.tipo !== 'SI' && a.origen !== 'DEMO' && <div className="mt-4 flex justify-end"><Boton icono="undo" onClick={() => { setSel(null); confirmar({ titulo: `Reversar ${a.numero}`, texto: a.descripcion.startsWith('POS-') || a.tipo === 'IM' || a.tipo === 'DP' ? 'Se crea un asiento contrario. Las existencias o los meses depreciados no se devuelven: ajústalos aparte.' : 'Se crea un asiento contrario. El original se conserva.', boton: 'Reversar', ok: () => reportar(reversar(a.id)) }) }}>Reversar</Boton></div>}</Modal>}</>
}

function Cierre() {
  const e = useEmpresa(), { activos, corte, depreciar, cerrar } = useApp(useShallow((s) => ({ activos: s.activos, corte: s.fechaCorte, depreciar: s.depreciar, cerrar: s.cerrarPeriodo }))), mios = activos.filter((a) => a.empresaId === e.id), mes = mesDe(corte), [hasta, setHasta] = useState(e.bloqueadoHasta)
  const falta = mios.filter((a) => (a.ultimoMes ?? '') < mes && cuotaDepreciacion(a) > 0)
  return <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12"><div className="flex min-w-0 flex-col gap-4 lg:col-span-8"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="h-sm">Depreciación en línea recta</h2><Boton variante="oro" disabled={!falta.length} onClick={() => reportar(depreciar())}>{falta.length ? `Depreciar ${mes}` : `${mes} registrado`}</Boton></div>
    <Tabla cabeza={<><TH>Activo</TH><TH der>Costo</TH><TH der>Acumulada</TH><TH der>Cuota mes</TH><TH der>Vida</TH></>}>{mios.map((a) => <tr key={a.id}><TD>{a.nombre}</TD><TD der mono>{cop(a.costo)}</TD><TD der mono>{cop(Math.min(a.costo - a.residual, Math.round((a.costo - a.residual) / a.vidaMeses) * a.mesesDepreciados))}</TD><TD der mono className="text-gold">{cop(cuotaDepreciacion(a))}</TD><TD der mono>{a.mesesDepreciados}/{a.vidaMeses} m</TD></tr>)}</Tabla><p className="b-sm text-muted">La diferencia en cambio se registra desde el detalle de cada documento en USD contabilizado, en Causación.</p></div>
    <Tarjeta className="lg:col-span-4"><h2 className="h-sm mb-1 flex items-center gap-2"><Icono n="lock" className="text-[18px] text-gold" />Bloqueo por fecha</h2><p className="b-sm mb-4 text-muted">Nadie contabiliza en fechas iguales o anteriores.</p><Campo etiqueta="Bloqueado hasta" type="date" mono value={hasta} onChange={(x) => setHasta(x.target.value)} /><Boton className="mt-3 w-full" variante="oro" disabled={hasta === e.bloqueadoHasta} onClick={() => confirmar({ titulo: 'Cambiar bloqueo contable', texto: `${hasta && hasta > e.bloqueadoHasta ? 'Se cierra' : 'Se REABRE'} el periodo. Bloqueo actual: ${e.bloqueadoHasta || 'ninguno'}. Nuevo: ${hasta || 'ninguno'}.`, boton: 'Aplicar', ok: () => reportar(cerrar(hasta)) })}>Aplicar bloqueo</Boton></Tarjeta></div>
}
