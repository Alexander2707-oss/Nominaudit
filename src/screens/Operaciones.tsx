import { useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type { Producto } from '../domain/tipos'
import { cop, num, parseValor } from '../domain/dinero'
import { mesDe } from '../domain/fechas'
import { formatoNit } from '../domain/nit'
import { asientoNomina, resumenNomina } from '../domain/nomina'
import { cuentaRestobar, existencias, interpretarOrden, liquidarEstadia, liquidarImportacion, liquidarPH, totalizarPos } from '../domain/operaciones'
import { P } from '../domain/parametros'
import { useApp, useAsientos, useDocumentos, useEmpresa } from '../store/app'
import { avisar, confirmar, reportar, useSesion } from '../store/sesion'
import { Boton, Campo, Encabezado, Fila, Insignia, Modal, Pestanas, Selector, TD, TH, Tabla, Tarjeta } from '../ui/base'
import { Icono } from '../ui/Icono'
import { TablaAsiento } from '../ui/TablaAsiento'
import { ir } from '../ui/rutas'

const VISTAS: [string, string][] = [['pos', 'Facturación POS & WhatsApp'], ['nomina', 'Nómina Electrónica & PILA'], ['inventario', 'Inventario e Importaciones'], ['ph', 'Propiedad Horizontal'], ['sectores', 'Restobar y Alojamientos']]
const n0 = (s: string) => { const v = parseValor(s); return Number.isFinite(v) ? v : 0 }

export function Operaciones({ vista = 'pos' }: { vista?: string }) {
  const v = VISTAS.some(([x]) => x === vista) ? vista : 'pos'
  return <><Encabezado titulo="Operaciones, Nómina e Industria" sub="POS y WhatsApp IA, nómina y PILA, inventarios multibodega y módulos sectoriales" /><Pestanas etiqueta="Módulos operativos" ids={VISTAS} activa={v} onCambio={(x) => ir(`operaciones/${x}`)} />{v === 'pos' && <Pos />}{v === 'nomina' && <Nomina />}{v === 'inventario' && <Inventario />}{v === 'ph' && <PH />}{v === 'sectores' && <Sectores />}</>
}

const Dato = ({ t, v, oro }: { t: string; v: string; oro?: boolean }) => <div className="rounded-sm border border-outline bg-surface p-3"><span className="l-md block text-muted">{t}</span><span className={`m-lg ${oro ? 'text-gold' : ''}`}>{v}</span></div>
const useProductos = () => { const e = useEmpresa(); return useApp(useShallow((s) => s.productos.filter((p) => p.empresaId === e.id))) }

function Pos() {
  const docs = useDocumentos(), corte = useApp((s) => s.fechaCorte), [abierto, setAbierto] = useState(false), hoy = docs.filter((d) => d.origen === 'POS' && d.fecha === corte && d.asientoId)
  return <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12"><Tarjeta className="flex flex-col gap-4 lg:col-span-7"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="h-sm">Facturación Electrónica POS</h2><Insignia>Simulado, sin resolución DIAN</Insignia></div><div className="grid grid-cols-2 gap-3"><Dato t="Ventas POS del corte" v={cop(hoy.reduce((s, d) => s + d.total, 0))} oro /><Dato t="Tiquetes emitidos" v={String(hoy.length)} /></div>
    {hoy.slice(0, 5).map((d) => <Fila key={d.id} valor={cop(d.total)}>{d.folio} · {d.lineas.map((l) => `${l.cantidad} × ${l.descripcion}`).join(', ')}</Fila>)}<Boton variante="oro" icono="point_of_sale" className="self-start" onClick={() => setAbierto(true)}>Nueva Factura POS</Boton></Tarjeta><Voz />{abierto && <CajaPos cerrar={() => setAbierto(false)} />}</div>
}

function CajaPos({ cerrar }: { cerrar: () => void }) {
  const ps = useProductos(), emitir = useApp((s) => s.emitirPos), [c, setC] = useState<Record<string, number>>({}), [medio, setMedio] = useState<'efectivo' | 'banco'>('efectivo')
  const items = ps.filter((p) => c[p.id] > 0).map((producto) => ({ producto, cantidad: c[producto.id] })), t = totalizarPos(items)
  return <Modal titulo="Nueva factura POS" onCerrar={cerrar}><div className="divide-y divide-outline">{ps.map((p) => <div key={p.id} className="flex items-center justify-between gap-3 py-3"><div><p className="t-sm">{p.nombre}</p><p className="m-sm text-muted">{cop(p.precio)} + IVA {p.tarifaIva}% · {num(existencias(p))} disp.</p></div><input type="number" min={0} max={existencias(p)} aria-label={`Cantidad de ${p.nombre}`} value={c[p.id] ?? 0} onChange={(e) => setC({ ...c, [p.id]: Math.max(0, Math.floor(Number(e.target.value))) })} className="entrada m-md w-24! text-right" /></div>)}</div>
    <div className="my-4"><Fila valor={cop(t.base)}>Base</Fila><Fila valor={cop(t.iva)}>IVA</Fila><Fila fuerte oro valor={cop(t.total)}>Total</Fila></div>{t.exigeFactura && <p className="b-sm mb-4 rounded-sm border border-gold bg-gold/15 p-3">La base supera 5 UVT ({cop(P.topePosUvt * P.uvt)}). Usa factura electrónica con datos del cliente, por ejemplo desde la orden de voz.</p>}
    <div className="flex items-end justify-between gap-3"><div className="w-48"><Selector etiqueta="Medio de pago" valor={medio} onCambio={(v) => setMedio(v as 'efectivo')} opciones={[['efectivo', 'Efectivo'], ['banco', 'Transferencia']]} /></div><Boton variante="oro" disabled={!items.length || t.exigeFactura} onClick={() => { const r = emitir(items, medio); reportar(r); if (r.ok) cerrar() }}>Emitir y contabilizar</Boton></div></Modal>
}

interface Reconocedor { lang: string; interimResults: boolean; start: () => void; onresult: (e: { results: { 0: { transcript: string } }[] }) => void; onerror: (e: { error: string }) => void; onend: () => void }

function Voz() {
  const emitir = useApp((s) => s.emitirOrden), [texto, setTexto] = useState('Factura a Ferretería Central Demo NIT 999.000.203 10 cajas de tornillo a $45.000 más IVA, pago a 15 días.'), [oyendo, setOyendo] = useState(false), o = useMemo(() => interpretarOrden(texto), [texto])
  const dictar = () => {
    const w = window as unknown as Record<string, (new () => Reconocedor) | undefined>, R = w.SpeechRecognition ?? w.webkitSpeechRecognition
    if (!R) return avisar('Este navegador no admite dictado. Escribe la orden.', 'error')
    const r = new R()
    r.lang = 'es-CO'; r.interimResults = false
    r.onresult = (e) => setTexto(e.results[0][0].transcript); r.onerror = (e) => avisar(e.error === 'not-allowed' ? 'Permite el micrófono para dictar.' : 'No se entendió el audio. Intenta de nuevo.', 'error'); r.onend = () => setOyendo(false)
    setOyendo(true); r.start()
  }
  return <Tarjeta className="flex flex-col gap-3 border-gold/40! lg:col-span-5"><div className="flex items-center justify-between"><h2 className="t-md flex items-center gap-2"><Icono n="mic" className="text-[20px] text-gold" />Facturación por Voz / WhatsApp IA</h2><Boton chico icono="mic" disabled={oyendo} onClick={dictar}>{oyendo ? 'Escuchando…' : 'Dictar'}</Boton></div><textarea aria-label="Orden de facturación" rows={4} value={texto} onChange={(e) => setTexto(e.target.value)} className="entrada b-sm" />
    {o.ok ? <><div><Fila valor={formatoNit(o.nit, o.dv)}>{o.cliente}</Fila><Fila valor={cop(o.base)}>{o.cantidad} × {o.producto}</Fila><Fila valor={cop(o.valorIva)}>IVA</Fila><Fila valor={o.diasPago ? `Crédito a ${o.diasPago} días` : 'Contado'}>Pago</Fila></div><div className="flex items-center justify-between gap-3 rounded-sm border border-gold/40 bg-gold/15 p-3"><span className="m-sm text-gold">Total: {cop(o.total)}</span><Boton chico variante="oro" onClick={() => { const r = emitir(o); reportar(r); if (r.ok) { useSesion.getState().set({ docSel: null }); ir('causacion/venta') } }}>Crear factura</Boton></div></> : <p className="b-sm text-muted">Falta: {o.faltantes.join(', ')}.</p>}
    <p className="l-md font-normal text-muted">El dictado usa el servicio de voz del navegador. WhatsApp no está conectado: pega aquí el mensaje.</p></Tarjeta>
}

function Nomina() {
  const e = useEmpresa(), as = useAsientos(), corte = useApp((s) => s.fechaCorte), emps = useApp(useShallow((s) => s.empleados.filter((x) => x.empresaId === s.empresaId))), { editar, contabilizar } = useApp(useShallow((s) => ({ editar: s.editarEmpleado, contabilizar: s.contabilizarNomina })))
  const r = useMemo(() => resumenNomina(emps, e), [emps, e]), mes = mesDe(corte), hecha = as.some((a) => a.tipo === 'NM' && mesDe(a.fecha) === mes && !a.reversadoPor), [ver, setVer] = useState(false)
  const campo = (id: string, k: 'salario' | 'dias' | 'horasExtra', v: number, etiqueta: string, max: number) => <input type="number" min={0} max={max} disabled={hecha} aria-label={etiqueta} value={v} onChange={(x) => editar(id, { [k]: Math.min(max, Math.max(0, Math.round(Number(x.target.value)))) })} className={`entrada m-sm text-right disabled:opacity-60 ${k === 'dias' ? 'w-16!' : 'w-32!'}`} />
  return <><div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12"><Tarjeta className="flex flex-col gap-4 lg:col-span-7"><h2 className="h-sm">Nómina Electrónica ({mes})</h2><div className="grid grid-cols-1 gap-3 sm:grid-cols-3"><Dato t="Empleados activos" v={String(emps.length)} /><Dato t="Devengado total" v={cop(r.devengado)} /><Dato t="Total PILA" v={cop(r.pila)} oro /></div><div className="flex flex-wrap gap-2"><Boton variante="oro" disabled={hecha} onClick={() => confirmar({ titulo: `Contabilizar nómina ${mes}`, texto: `Neto a pagar ${cop(r.neto)} y PILA ${cop(r.pila)}. No se transmite a la DIAN ni al operador PILA.`, boton: 'Contabilizar', ok: () => reportar(contabilizar()) })}>{hecha ? 'Nómina contabilizada' : 'Contabilizar nómina'}</Boton><Boton onClick={() => setVer(true)}>Ver asiento</Boton></div></Tarjeta>
    <Tarjeta className="lg:col-span-5"><h2 className="t-md mb-2">Desglose PILA</h2><Fila valor={cop(r.salud)}>Salud (4% empleado{e.exoneradoParafiscales ? ', empleador exonerado art. 114-1' : ' + 8,5%'})</Fila><Fila valor={cop(r.pension)}>Pensión (4% + 12% y fondo de solidaridad)</Fila><Fila valor={cop(r.arl)}>ARL según nivel de riesgo</Fila><Fila valor={cop(r.caja)}>Caja de compensación (4%)</Fila><Fila valor={cop(r.parafiscales)}>ICBF y SENA</Fila><Fila fuerte oro valor={cop(r.pila)}>Total</Fila></Tarjeta></div>
    <Tabla cabeza={<><TH>Empleado</TH><TH der>Salario</TH><TH der>Días</TH><TH der>Horas extra $</TH><TH der>Aux. transporte</TH><TH der>Deducciones</TH><TH der>Neto</TH></>}>{r.filas.map((f) => <tr key={f.empleado.id}><TD><span className="t-sm block">{f.empleado.nombre}</span><span className="text-muted">{f.empleado.cargo} · ARL {f.empleado.riesgo}</span></TD><TD der>{campo(f.empleado.id, 'salario', f.empleado.salario, `Salario de ${f.empleado.nombre}`, 1e9)}{f.empleado.salario < P.smmlv && <span className="l-md block text-gold">Menor al SMMLV</span>}</TD><TD der>{campo(f.empleado.id, 'dias', f.empleado.dias, `Días de ${f.empleado.nombre}`, 30)}</TD><TD der>{campo(f.empleado.id, 'horasExtra', f.empleado.horasExtra, `Horas extra de ${f.empleado.nombre}`, 1e8)}</TD><TD der mono>{cop(f.auxilio)}</TD><TD der mono>{cop(f.saludEmp + f.pensionEmp + f.fsp)}</TD><TD der mono className="text-gold">{cop(f.neto)}</TD></tr>)}</Tabla><p className="b-sm text-muted">Estimación: no incluye retención en la fuente por salarios, incapacidades ni salario integral.</p>
    {ver && <Modal titulo="Asiento de nómina propuesto" ancho="max-w-3xl" onCerrar={() => setVer(false)}><TablaAsiento lineas={asientoNomina(emps, e)} /></Modal>}</>
}

function Inventario() {
  const ps = useProductos(), trasladar = useApp((s) => s.trasladarStock), [tr, setTr] = useState<Producto | null>(null), bodegas = [...new Set(ps.flatMap((p) => Object.keys(p.bodegas)))]
  return <><Tabla cabeza={<><TH>SKU</TH><TH>Producto</TH>{bodegas.map((b) => <TH key={b} der>{b}</TH>)}<TH der>Costo promedio</TH><TH der>Valor</TH><TH /></>}>{ps.map((p) => <tr key={p.id}><TD mono className="text-gold">{p.sku}</TD><TD>{p.nombre}</TD>{bodegas.map((b) => <TD key={b} der mono>{num(p.bodegas[b] ?? 0)}</TD>)}<TD der mono>{cop(p.costoPromedio)}</TD><TD der mono>{cop(existencias(p) * p.costoPromedio)}</TD><TD der>{bodegas.length > 1 && <Boton chico onClick={() => setTr(p)}>Trasladar</Boton>}</TD></tr>)}</Tabla>
    <p className="b-sm text-muted">Valor del kárdex: {cop(ps.reduce((s, p) => s + existencias(p) * p.costoPromedio, 0))}. Es una muestra de referencias y no cubre toda la cuenta 1435.</p><Importar ps={ps} bodegas={bodegas} />{tr && <Traslado p={tr} bodegas={bodegas} cerrar={() => setTr(null)} f={trasladar} />}</>
}

function Traslado({ p, bodegas, cerrar, f }: { p: Producto; bodegas: string[]; cerrar: () => void; f: (id: string, de: string, a: string, c: number) => { ok: boolean; mensaje: string } }) {
  const [de, setDe] = useState(bodegas[0]), [a, setA] = useState(bodegas[1]), [c, setC] = useState('1')
  return <Modal titulo={`Trasladar ${p.nombre}`} ancho="max-w-md" onCerrar={cerrar}><div className="grid grid-cols-2 gap-3"><Selector etiqueta={`Desde (${num(p.bodegas[de] ?? 0)} disp.)`} valor={de} opciones={bodegas} onCambio={setDe} /><Selector etiqueta="Hacia" valor={a} opciones={bodegas} onCambio={setA} /><Campo etiqueta="Cantidad" type="number" min={1} mono value={c} onChange={(e) => setC(e.target.value)} /></div><Boton variante="oro" className="mt-4 w-full" onClick={() => { const r = f(p.id, de, a, Math.floor(Number(c))); reportar(r); if (r.ok) cerrar() }}>Trasladar</Boton></Modal>
}

function Importar({ ps, bodegas }: { ps: Producto[]; bodegas: string[] }) {
  const registrar = useApp((s) => s.registrarImportacion), [f, setF] = useState({ fob: '8.400', flete: '620', seguro: '84', trm: '3.850', arancelPct: '5', ivaPct: '19', gastos: '1.850.000', cantidad: '200' }), [pid, setPid] = useState(ps[0]?.id ?? ''), [bod, setBod] = useState(bodegas[0] ?? '')
  const v = Object.fromEntries(Object.entries(f).map(([k, x]) => [k, n0(x)])) as Record<keyof typeof f, number>, i = liquidarImportacion(v)
  const campos: [keyof typeof f, string][] = [['fob', 'FOB (USD)'], ['flete', 'Flete (USD)'], ['seguro', 'Seguro (USD)'], ['trm', 'TRM'], ['arancelPct', 'Arancel %'], ['ivaPct', 'IVA %'], ['gastos', 'Gastos nacionales (COP)'], ['cantidad', 'Unidades']]
  return <Tarjeta><h2 className="h-sm">Liquidación de importación (DIM)</h2><p className="b-sm mb-4 text-muted">Valores de ejemplo. Verifica la subpartida arancelaria y la TRM de la declaración.</p><div className="grid grid-cols-1 gap-6 lg:grid-cols-2"><div className="grid grid-cols-2 gap-3"><Selector etiqueta="Producto" valor={pid} onCambio={setPid} opciones={ps.map((p) => [p.id, p.nombre] as [string, string])} /><Selector etiqueta="Bodega" valor={bod} onCambio={setBod} opciones={bodegas} />{campos.map(([k, t]) => <Campo key={k} etiqueta={t} mono inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />)}</div>
    <div><Fila valor={cop(i.cifCop)}>Valor en aduana (CIF)</Fila><Fila valor={cop(i.arancel)}>Arancel</Fila><Fila valor={cop(i.iva)}>IVA descontable</Fila><Fila valor={cop(i.gastos)}>Gastos nacionales</Fila><Fila fuerte valor={cop(i.costoTotal)}>Costo de la mercancía</Fila><Fila fuerte oro valor={cop(i.costoUnitario)}>Costo unitario</Fila><Boton className="mt-4" variante="oro" disabled={!i.costoTotal || !Number.isInteger(v.cantidad) || v.cantidad < 1} onClick={() => confirmar({ titulo: 'Registrar importación', texto: `Costo ${cop(i.costoTotal)} por ${num(v.cantidad)} unidades. Se recalcula el costo promedio y se contabiliza.`, boton: 'Registrar', ok: () => reportar(registrar(pid, bod, v.cantidad, i)) })}>Registrar entrada</Boton></div></div></Tarjeta>
}

function PH() {
  const us = useApp(useShallow((s) => s.unidadesPH.filter((u) => u.empresaId === s.empresaId))), [p, setP] = useState('8.000.000'), r = liquidarPH(us, n0(p))
  return <><div className="flex flex-wrap items-end justify-between gap-3"><div className="w-64"><Campo etiqueta="Presupuesto mensual (COP)" mono value={p} onChange={(e) => setP(e.target.value)} /></div><Insignia fuerte={!r.coeficientesOk}>Coeficientes: {num(r.suma, 2)}%</Insignia></div><div className="grid grid-cols-1 gap-3 sm:grid-cols-3"><Dato t="Cuotas del mes" v={cop(r.cuotas)} oro /><Dato t="Intereses de mora" v={cop(r.mora)} /><Dato t="Fondo de imprevistos (1%)" v={cop(r.fondoImprevistos)} /></div>
    <Tabla cabeza={<><TH>Unidad</TH><TH>Propietario</TH><TH der>Coeficiente</TH><TH der>Cuota</TH><TH der>Saldo en mora</TH><TH der>Interés</TH><TH der>Total</TH></>}>{r.filas.map((u) => <tr key={u.id}><TD className="font-semibold">{u.unidad}</TD><TD>{u.propietario}</TD><TD der mono>{num(u.coeficiente, 2)}%</TD><TD der mono>{cop(u.cuota)}</TD><TD der mono>{cop(u.saldoMora)}{u.mesesMora > 0 && <span className="block text-muted">{u.mesesMora} meses</span>}</TD><TD der mono>{cop(u.mora)}</TD><TD der mono className="text-gold">{cop(u.total)}</TD></tr>)}</Tabla><p className="b-sm text-muted">Ley 675 de 2001. Interés de ejemplo a la tasa DIAN cargada: el tope legal es 1,5 veces el bancario corriente, salvo que la asamblea fije uno menor.</p></>
}

function Sectores() {
  const [c, setC] = useState('186.000'), [pr, setPr] = useState('10'), [pe, setPe] = useState('3'), [no, setNo] = useState('2'), [ta, setTa] = useState('240.000'), [ex, setEx] = useState(false), r = cuentaRestobar(n0(c), n0(pr), Math.floor(n0(pe))), h = liquidarEstadia(Math.floor(n0(no)), n0(ta), ex)
  return <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2"><Tarjeta><h2 className="h-sm mb-4">Restobar: cuenta de mesa</h2><div className="mb-4 grid grid-cols-3 gap-3"><Campo etiqueta="Consumo sin INC" mono value={c} onChange={(e) => setC(e.target.value)} /><Campo etiqueta="Propina %" mono value={pr} onChange={(e) => setPr(e.target.value)} /><Campo etiqueta="Personas" mono value={pe} onChange={(e) => setPe(e.target.value)} /></div><Fila valor={cop(r.inc)}>Impuesto al consumo 8%</Fila><Fila valor={cop(r.propina)}>Propina voluntaria</Fila><Fila fuerte oro valor={cop(r.total)}>Total</Fila><Fila valor={cop(r.porPersona)}>Por persona</Fila></Tarjeta>
    <Tarjeta><h2 className="h-sm mb-4">Alojamientos: liquidar estadía</h2><div className="mb-4 grid grid-cols-2 gap-3"><Campo etiqueta="Noches" mono value={no} onChange={(e) => setNo(e.target.value)} /><Campo etiqueta="Tarifa por noche" mono value={ta} onChange={(e) => setTa(e.target.value)} /></div><label className="b-sm mb-3 flex items-center gap-2"><input type="checkbox" className="accent-gold" checked={ex} onChange={(e) => setEx(e.target.checked)} />Huésped no residente con soporte migratorio</label><Fila valor={cop(h.base)}>Hospedaje</Fila><Fila valor={cop(h.iva)}>IVA {ex ? 'exento (art. 481 E.T.)' : '19%'}</Fila><Fila fuerte oro valor={cop(h.total)}>Total</Fila></Tarjeta><p className="b-sm text-muted lg:col-span-2">Calculadoras de apoyo: no generan asientos.</p></div>
}
