import { useMemo, useRef, useState } from 'react'
import { abrirHumano, ocupadoPorIA } from '../agent/compartido'
import { TIPOS_DEMO, xmlDemo } from '../data/xmlDemo'
import { cop, num } from '../domain/dinero'
import { type LecturaCufe, detectarEntrada, leerDetalleDian, nitDelToken, urlConsultaDian } from '../domain/entrada'
import { fechaCO } from '../domain/fechas'
import { formatoNit } from '../domain/nit'
import type { Documento, ParteFiscal, TipoDocumento } from '../domain/tipos'
import { type DocumentoLeido, decodificarXml, leerUBL } from '../domain/ubl'
import { useApp, useDocumentos, useEmpresa } from '../store/app'
import { confirmar, reportar, useSesion } from '../store/sesion'
import { Boton, Fila, Insignia, Modal, Selector } from './base'
import { Icono } from './Icono'
import { ir } from './rutas'

export interface Informe { nombre: string; ok: boolean; mensaje: string }
const NOMBRE = { xml: 'XML', cufe: 'CUFE', token: 'Token de acceso', detalle: 'Detalle de la DIAN', desconocido: 'Sin reconocer' }
const dato = (n: number | null) => (n === null ? 'No viene en el documento' : cop(n))
const parte = (p: ParteFiscal) => `${p.nombre || 'Sin razón social'} · ${formatoNit(p.nit, p.dv === '' ? undefined : Number(p.dv))}`

/** Campos extraídos. Lo que el documento no trae se dice; no se completa. */
export function FichaFiscal({ d }: { d: Pick<Documento, 'folio' | 'fecha' | 'cufe' | 'base' | 'iva' | 'total' | 'lineas' | 'detalle'> }) {
  const f = d.detalle
  if (!f) return null
  return (
    <div className="divide-y divide-outline">
      <div className="py-2"><Fila valor={f.prefijo || 'Sin prefijo'}>Prefijo</Fila><Fila valor={f.numero}>Número</Fila><Fila valor={`${fechaCO(d.fecha)}${f.hora ? ` ${f.hora}` : ''}`}>Emisión</Fila>{f.referencia && <Fila valor={f.referencia}>Corrige a</Fila>}
        <p className="b-sm py-1 text-muted">{f.codigoUnico}<span className="m-sm block break-all text-on-surface">{d.cufe || 'No viene en el documento'}</span></p></div>
      <div className="py-2"><Fila valor={parte(f.emisor)}>Emisor</Fila><Fila valor={parte(f.receptor)}>Receptor</Fila></div>
      <div className="py-2"><Fila valor={dato(f.subtotal)}>Subtotal</Fila>{!!f.descuentos && <Fila valor={cop(f.descuentos)}>Descuentos</Fila>}{!!f.cargos && <Fila valor={cop(f.cargos)}>Cargos</Fila>}{!!f.anticipos && <Fila valor={cop(f.anticipos)}>Anticipos</Fila>}<Fila valor={dato(f.baseGravable)}>Base gravable</Fila>
        {f.impuestos.map((t, i) => <Fila key={i} valor={cop(t.valor)}>{t.nombre}{t.tarifa !== null && ` ${num(t.tarifa, t.tarifa % 1 ? 2 : 0)}%`}{t.base !== null && ` sobre ${cop(t.base)}`}</Fila>)}
        {f.retenciones.map((t, i) => <Fila key={`r${i}`} valor={cop(t.valor)}>{t.nombre}{t.tarifa !== null && ` ${num(t.tarifa, 2)}%`} (retención informada)</Fila>)}
        {!f.retenciones.length && <Fila valor="No vienen en el documento">Retenciones</Fila>}<Fila fuerte valor={cop(d.total)}>Total</Fila></div>
      <div className="py-2">{d.lineas.length ? d.lineas.map((l, i) => <Fila key={i} valor={cop(l.cantidad * l.valorUnitario)}>{num(l.cantidad, l.cantidad % 1 ? 2 : 0)} × {l.descripcion}{l.codigo && ` (${l.codigo})`}</Fila>) : <Fila valor="No vienen en la consulta">Líneas</Fila>}</div>
    </div>
  )
}

interface Analisis { tipo: keyof typeof NOMBRE; ok: boolean; mensaje: string; valor: string; leido?: DocumentoLeido; lectura?: LecturaCufe }

export function EntradaDian({ onCerrar, onInforme }: { onCerrar: () => void; onInforme: (r: Informe[]) => void }) {
  const e = useEmpresa(), docs = useDocumentos(), app = useApp.getState, [texto, setTexto] = useState(''), [fallo, setFallo] = useState(''), [sobre, setSobre] = useState(false), [demo, setDemo] = useState<TipoDocumento>('compra')
  const archivo = useRef<HTMLInputElement>(null), real = useApp((s) => s.permisos.navegacionReal)
  const r = useMemo((): Analisis => {
    const en = detectarEntrada(texto)
    if (en.tipo === 'xml') { try { return { tipo: 'xml', ok: true, mensaje: 'XML leído. Revisa los datos antes de enviarlo.', valor: en.valor, leido: leerUBL(en.valor, e.nit) } } catch (x) { return { tipo: 'xml', ok: false, mensaje: x instanceof Error ? x.message : 'Error al leer el XML.', valor: '' } } }
    const l = en.tipo === 'cufe' && en.ok && texto.trim().length > 250 ? leerDetalleDian(texto) : null
    if (l && l.faltantes.length < 6) return { tipo: 'detalle', ok: !l.faltantes.length, mensaje: l.faltantes.length ? `Al detalle le falta: ${l.faltantes.join(', ')}. No se completa por suposición: carga el XML.` : `Documento ${l.folio} del ${fechaCO(l.fecha)} por ${cop(l.total!)}.`, valor: en.valor, lectura: l }
    return en
  }, [texto, e.nit])
  const previo = r.tipo === 'cufe' && r.ok ? docs.find((d) => d.cufe.toLowerCase() === r.valor) : undefined
  const ver = (id: string) => { const d = app().documentos.find((x) => x.id === id)!; useSesion.getState().set({ docSel: id }); ir(`causacion/${d.tipo}`); onCerrar() }

  const cargar = async (fs: FileList | null) => {
    if (!fs?.length) return
    setFallo('')
    const xs = await Promise.all([...fs].map(async (f) => { try { if (/\.zip$/i.test(f.name)) throw new Error('Es un ZIP. Extráelo y carga el XML que contiene.'); return { nombre: f.name, texto: decodificarXml(await f.arrayBuffer()) } } catch (x) { return { nombre: f.name, texto: '', error: x instanceof Error ? x.message : 'No se pudo leer el archivo.' } } }))
    if (archivo.current) archivo.current.value = ''
    if (xs.length === 1) { setTexto(xs[0].texto); return setFallo('error' in xs[0] ? `${xs[0].nombre}: ${xs[0].error}` : '') }
    const ok = app().importarXml(xs.filter((x) => !('error' in x)))
    onInforme([...ok, ...xs.flatMap((x) => ('error' in x ? [{ nombre: x.nombre, ok: false, mensaje: x.error! }] : []))])
    onCerrar()
  }
  const importar = () => { const x = app().importarXml([{ nombre: r.leido?.doc.folio ?? 'XML pegado', texto: r.valor }])[0]; reportar(x); if (x.ok) ver(app().documentos[0].id) }
  const registrar = () => { if (!r.lectura) return; const x = app().registrarLectura(r.lectura); reportar(x); if (x.id) ver(x.id) }
  const conPermiso = (hacer: () => void) => (real ? hacer() : confirmar({ titulo: 'Activar navegador real', texto: 'Se abrirá un Chrome o Edge de este equipo con un perfil temporal, separado del tuyo. Puedes desactivarlo en el Mini-PC.', boton: 'Activar y abrir', ok: () => { app().ajustar({ permisos: { ...app().permisos, navegacionReal: true } }); hacer() } }))
  const consultar = () => conPermiso(() => { app().crearTarea({ tipo: 'cufe', titulo: `Consultar CUFE ${r.valor.slice(0, 12)}…`, ref: r.valor }); ir('agente'); onCerrar() })
  const acceder = () => conPermiso(() => {
    if (ocupadoPorIA()) return reportar({ ok: false, mensaje: 'El agente está usando el Mini-PC. Toma el control primero.' })
    const enlace = r.valor
    ir('agente'); onCerrar(); void abrirHumano(enlace)
  })
  const nit = r.tipo === 'token' && r.ok ? nitDelToken(r.valor) : ''

  return (
    <Modal titulo="Token, XML o CUFE" onCerrar={onCerrar}>
      <div className="flex flex-col gap-4" onDragOver={(x) => { x.preventDefault(); setSobre(true) }} onDragLeave={() => setSobre(false)} onDrop={(x) => { x.preventDefault(); setSobre(false); void cargar(x.dataTransfer.files) }}>
        <label className="block"><span className="l-md mb-1 block text-muted">Pega un CUFE, el enlace de acceso de la DIAN o el contenido de un XML. También puedes soltar archivos .xml aquí.</span>
          <textarea autoFocus spellCheck={false} rows={5} value={texto} onChange={(x) => { setTexto(x.target.value); setFallo('') }} className={`entrada m-sm h-auto! py-2 break-all ${sobre ? 'border-gold!' : ''}`} /></label>
        <div className="flex flex-wrap items-end gap-2">
          <input ref={archivo} type="file" accept=".xml,text/xml" multiple hidden onChange={(x) => void cargar(x.target.files)} />
          <Boton icono="upload_file" onClick={() => archivo.current?.click()}>Cargar .xml</Boton>
          <div className="flex flex-wrap items-end gap-2 sm:ml-auto"><div className="w-44"><Selector oculta etiqueta="Tipo de ejemplo" valor={demo} opciones={TIPOS_DEMO} onCambio={(v) => setDemo(v as TipoDocumento)} /></div>
            <Boton onClick={() => { const t = app().terceros.find((x) => x.nit.startsWith('999000') && x.tipo === 'juridica' && x.nit !== e.nit)!; setFallo(''); setTexto(xmlDemo(demo, e, t, app().fechaCorte, docs.length + 1000)) }}>Ejemplo DEMO / MOCK</Boton></div>
        </div>
        {(fallo || texto.trim()) && <div role="status" className={`b-sm flex items-start gap-3 rounded-sm border p-3 ${r.ok && !fallo ? 'border-outline' : 'border-gold bg-gold/15'}`}><Icono n={r.ok && !fallo ? 'check_circle' : 'warning'} className="mt-0.5 text-[18px] text-gold" /><span className="min-w-0 flex-1 break-words">{fallo || r.mensaje}</span>{!fallo && <Insignia>{NOMBRE[r.tipo]}</Insignia>}</div>}
        {r.leido && <><FichaFiscal d={r.leido.doc} />{r.leido.avisos.map((a) => <p key={a} className="b-sm flex gap-2 text-muted"><Icono n="info" className="mt-0.5 text-[15px] text-gold" />{a}</p>)}<div className="flex justify-end"><Boton variante="oro" onClick={importar}>Enviar a Causación</Boton></div></>}
        {r.lectura && r.ok && <><p className="b-sm text-muted">{parte(r.lectura.emisor)}. Se crea un borrador en revisión: para contabilizar hará falta el XML.</p><div className="flex justify-end"><Boton variante="oro" onClick={registrar}>Crear borrador</Boton></div></>}
        {r.tipo === 'cufe' && r.ok && (previo
          ? <div className="flex items-center justify-between gap-3"><p className="b-sm">Ya está en la app: {previo.folio}, {previo.estado}.</p><Boton variante="oro" onClick={() => ver(previo.id)}>Ver documento</Boton></div>
          : <><p className="b-sm text-muted">Un CUFE identifica la factura, pero no contiene sus datos. Consúltalo en la DIAN y pega aquí el detalle, o carga el XML. La DIAN puede pedir una verificación que debes completar tú.</p>
            <div className="flex flex-wrap justify-end gap-2"><a href={urlConsultaDian(r.valor)} target="_blank" rel="noreferrer" className="l-lg inline-flex min-h-9 items-center gap-2 rounded-sm border border-outline px-4 hover:border-gold">Abrir en mi navegador <Icono n="open_in_new" className="text-[14px]" /></a><Boton variante="oro" icono="smart_toy" onClick={consultar}>Consultar en el Mini-PC</Boton></div></>)}
        {r.tipo === 'token' && r.ok && <><p className="b-sm text-muted">{nit && !nit.startsWith(e.nit) ? `Atención: el enlace es del NIT ${nit} y la empresa activa es ${e.nit}. ` : ''}Da acceso a los documentos de la empresa. No lo compartas: Nomiaudit no lo guarda ni lo escribe en la bitácora.</p>
          <div className="flex flex-wrap justify-end gap-2"><a href={r.valor} target="_blank" rel="noreferrer" className="l-lg inline-flex min-h-9 items-center gap-2 rounded-sm border border-outline px-4 hover:border-gold">Abrir en mi navegador <Icono n="open_in_new" className="text-[14px]" /></a><Boton variante="oro" onClick={acceder}>Abrir en el Mini-PC</Boton></div></>}
      </div>
    </Modal>
  )
}
