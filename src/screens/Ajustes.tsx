import { useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { MODELOS, consultarModelo } from '../agent/modelos'
import { PUC, nombreCuenta } from '../domain/puc'
import { useApp, useEmpresa } from '../store/app'
import { avisar, confirmar, reportar, useSesion } from '../store/sesion'
import { Boton, Campo, Encabezado, Insignia, Tarjeta, Vacio } from '../ui/base'
import { Icono } from '../ui/Icono'

const hora = (ts: string) => new Date(ts).toLocaleString('es-CO', { hour12: false, dateStyle: 'short', timeStyle: 'medium' })

export function Ajustes() {
  const e = useEmpresa(), s = useApp(useShallow((x) => ({ instrucciones: x.instrucciones, modelosEditados: x.modelosEditados, modeloId: x.modeloId, conectores: x.conectores, permisos: x.permisos, reglas: x.reglas[x.empresaId], ajustar: x.ajustar, guardarRegla: x.guardarRegla, borrarRegla: x.borrarRegla, alternar: x.alternarConector, reiniciar: x.reiniciar, registrar: x.registrar })))
  const { puente, llaves, set } = useSesion(useShallow((x) => ({ puente: x.puente, llaves: x.llaves, set: x.set })))
  const bitacora = useApp(useShallow((x) => x.bitacora.filter((b) => b.empresaId === x.empresaId).slice(0, 60)))
  const [ins, setIns] = useState(s.instrucciones), [mods, setMods] = useState(s.modelosEditados), [ll, setLl] = useState(llaves), [r, setR] = useState({ patron: '', cuenta: '', nota: '' }), [probando, setProbando] = useState(false)
  const activo = MODELOS.find((m) => m.id === s.modeloId)!
  const guardar = () => { if (Object.values(mods).some((m) => m && !/^[\w./:-]{1,80}$/.test(m))) return avisar('Un ID de modelo tiene caracteres no válidos.', 'error'); s.ajustar({ instrucciones: ins, modelosEditados: mods }); set({ llaves: ll }); s.registrar('Configuración guardada', 'Modelos e instrucciones del agente'); avisar('Configuración guardada. Las llaves viven solo en esta pestaña.') }
  const probar = async () => { setProbando(true); try { await consultarModelo({ proveedor: activo.proveedor, modelo: mods[activo.id] || activo.modelo, llave: activo.proveedor === 'ollama' || activo.proveedor === 'reglas' ? undefined : ll[activo.proveedor], sistema: 'Responde solo: ok', mensajes: [{ rol: 'usuario', texto: 'ping' }] }); avisar(`${activo.nombre} responde.`) } catch (x) { avisar(x instanceof Error ? x.message : 'Sin respuesta.', 'error') } finally { setProbando(false) } }
  const llave = (k: 'claude' | 'gemini' | 'groq', t: string) => <div className="relative"><Campo etiqueta={t} type="password" autoComplete="off" mono placeholder={puente?.[k] ? 'Configurada en .env.local' : 'Solo para pruebas, no se guarda'} value={ll[k] ?? ''} onChange={(x) => setLl({ ...ll, [k]: x.target.value.trim() || undefined })} />{(puente?.[k] || llaves[k]) && <Insignia className="absolute -top-1.5 right-0">Con llave</Insignia>}</div>
  return (
    <>
      <Encabezado titulo="Cerebro IA e Integraciones" sub="Modelos, reglas contables por empresa y conectores"><Boton icono="bolt" disabled={activo.proveedor === 'reglas' || probando} onClick={() => void probar()}>{probando ? 'Probando…' : 'Probar modelo activo'}</Boton><Boton variante="oro" icono="save" onClick={guardar}>Guardar configuración</Boton></Encabezado>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Tarjeta className="flex flex-col gap-4"><h2 className="h-sm flex items-center gap-2"><Icono n="key" className="text-[20px] text-gold" />Motores de Inteligencia Artificial</h2>
          <p className="b-sm text-muted">Activo: <b className="text-on-surface">{activo.nombre}</b>. {puente ? 'Puente local conectado.' : 'Puente local sin conexión: ejecuta npm run dev.'} Lo recomendado es dejar las llaves en <code className="m-sm">.env.local</code>.</p>
          {llave('claude', 'Anthropic Claude API')}{llave('gemini', 'Google Gemini API')}{llave('groq', 'Groq API')}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{MODELOS.filter((m) => m.editable).map((m) => <Campo key={m.id} etiqueta={`ID ${m.nombre}`} mono value={mods[m.id] ?? m.modelo} onChange={(x) => setMods({ ...mods, [m.id]: x.target.value.trim() })} />)}</div>
          <label className="b-sm flex items-start gap-2"><input type="checkbox" className="mt-0.5 accent-gold" checked={s.permisos.contextoIA} onChange={(x) => { const v = x.target.checked, f = () => s.ajustar({ permisos: { ...s.permisos, contextoIA: v } }); if (v) confirmar({ titulo: 'Compartir contexto con la IA', texto: 'Se enviarán al proveedor activo el régimen, saldos de bancos, documentos pendientes y obligaciones de la empresa. No se envían llaves ni datos de empleados.', boton: 'Compartir', ok: f }); else f() }} /><span>Compartir contexto con la IA<span className="block text-muted">Apagado, el modelo recibe solo tu pregunta y las instrucciones.</span></span></label>
        </Tarjeta>
        <Tarjeta className="flex flex-col gap-4"><h2 className="h-sm flex items-center gap-2"><Icono n="rule" className="text-[20px] text-gold" />Reglas Contables del Agente</h2>
          <label><span className="l-md mb-1 block text-muted">Instrucciones para el modelo</span><textarea rows={7} value={ins} onChange={(x) => setIns(x.target.value)} className="entrada b-sm" /></label>
          <div><p className="l-md mb-1 text-muted">Reglas PUC de {e.nombre}</p>{s.reglas?.length ? <ul className="divide-y divide-outline">{s.reglas.map((x) => <li key={x.id} className="flex items-center justify-between gap-2 py-2"><span className="b-sm min-w-0">Si dice "<b>{x.patron}</b>" → <span className="m-sm text-gold">{x.cuenta}</span> {nombreCuenta(x.cuenta)}{x.nota && <span className="block text-muted">{x.nota}</span>}</span><button type="button" aria-label={`Borrar regla ${x.patron}`} onClick={() => s.borrarRegla(x.id)} className="p-1 text-muted hover:text-gold"><Icono n="delete" className="text-[17px]" /></button></li>)}</ul> : <Vacio icono="rule">Sin reglas propias.</Vacio>}</div>
          <form className="grid grid-cols-2 items-end gap-3" onSubmit={(x) => { x.preventDefault(); const y = s.guardarRegla(r); reportar(y); if (y.ok) setR({ patron: '', cuenta: '', nota: '' }) }}><Campo etiqueta="Texto en la factura" value={r.patron} onChange={(x) => setR({ ...r, patron: x.target.value })} /><Campo etiqueta="Cuenta PUC" mono list="puc-reglas" value={r.cuenta} onChange={(x) => setR({ ...r, cuenta: x.target.value.trim() })} /><Campo etiqueta="Nota" value={r.nota} onChange={(x) => setR({ ...r, nota: x.target.value })} /><Boton type="submit" icono="add">Agregar regla</Boton><datalist id="puc-reglas">{Object.entries(PUC).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</datalist></form>
        </Tarjeta>
      </div>
      <section><h2 className="h-sm">Integraciones y Canales</h2><p className="b-sm mb-3 text-muted">Los interruptores guardan tu preferencia. Ningún canal tiene conexión real todavía.</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">{s.conectores.map((c) => <button key={c.id} type="button" role="switch" aria-checked={c.activo} onClick={() => s.alternar(c.id)} className="flex items-center justify-between rounded-md border border-outline bg-card p-4 text-left hover:border-gold"><span><span className="t-sm block">{c.nombre}</span><span className={`b-sm ${c.activo ? 'text-gold' : 'text-muted'}`}>{c.id === 'buzon' ? e.correoFacturas : c.detalle}</span></span><span aria-hidden="true" className={`flex h-5 w-9 items-center rounded-full border p-0.5 transition-colors ${c.activo ? 'justify-end border-gold bg-gold' : 'border-outline bg-surface'}`}><i className={`h-3.5 w-3.5 rounded-full ${c.activo ? 'bg-on-gold' : 'bg-muted'}`} /></span></button>)}</div>
      </section>
      <Tarjeta><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="h-sm flex items-center gap-2"><Icono n="history" className="text-[20px] text-gold" />Bitácora de auditoría</h2><Boton chico icono="restart_alt" onClick={() => confirmar({ titulo: 'Restablecer datos demo', texto: 'Se borran los cambios de las tres empresas: asientos, cruces, XML importados, tareas y bitácora. No se puede deshacer.', boton: 'Restablecer', ok: () => { s.reiniciar(); avisar('Datos demo restablecidos.') } })}>Restablecer datos demo</Boton></div>
        {bitacora.length ? <ul className="max-h-80 divide-y divide-outline overflow-auto">{bitacora.map((b) => <li key={b.id} className="grid gap-x-4 py-2 sm:grid-cols-[10rem_5rem_1fr]"><span className="m-sm text-muted">{hora(b.ts)}</span><span className="l-md text-gold">{b.actor}</span><span className="b-sm"><b>{b.accion}</b> · {b.detalle}</span></li>)}</ul> : <Vacio icono="history">Aún no hay acciones registradas.</Vacio>}
      </Tarjeta>
    </>
  )
}
