import { useEffect, useLayoutEffect } from 'react'
import { estadoPuente } from './agent/modelos'
import { ritmoDe } from './agent/ritmo'
import { useApp } from './store/app'
import { useSesion } from './store/sesion'
import { Barra, Paleta } from './ui/Barra'
import { Boton, Modal } from './ui/base'
import { Icono } from './ui/Icono'
import { RUTAS, useRuta } from './ui/rutas'
import { Agente } from './screens/Agente'
import { Ajustes } from './screens/Ajustes'
import { Causacion } from './screens/Causacion'
import { Conciliacion } from './screens/Conciliacion'
import { Dashboard } from './screens/Dashboard'
import { Impuestos } from './screens/Impuestos'
import { Operaciones } from './screens/Operaciones'

function Avisos() {
  const { avisos, cerrarAviso } = useSesion()
  return (
    <div aria-live="polite" className="no-imprimir fixed right-4 bottom-4 z-50 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2">
      {avisos.map((a) => (
        <div key={a.id} role="status" className={`aparece b-sm flex items-start gap-3 rounded-md border bg-card p-3 ${a.tipo === 'error' ? 'border-gold' : 'border-outline'}`}>
          <Icono n={a.tipo === 'error' ? 'warning' : 'check_circle'} className="mt-px text-[18px] text-gold" /><span className="flex-1">{a.texto}</span>
          <button type="button" aria-label="Cerrar aviso" onClick={() => cerrarAviso(a.id)} className="text-muted hover:text-on-surface"><Icono n="close" className="text-[16px]" /></button>
        </div>
      ))}
    </div>
  )
}

function Confirmacion() {
  const p = useSesion((s) => s.pregunta), set = useSesion((s) => s.set)
  if (!p) return null
  const cerrar = () => set({ pregunta: null })
  return (
    <Modal titulo={p.titulo} onCerrar={cerrar} ancho="max-w-md">
      <p className="mb-6 whitespace-pre-line text-muted">{p.texto}</p>
      <div className="flex justify-end gap-2"><Boton onClick={cerrar}>Cancelar</Boton><Boton variante="oro" autoFocus onClick={() => { cerrar(); p.ok() }}>{p.boton}</Boton></div>
    </Modal>
  )
}

export function App() {
  const tema = useApp((s) => s.tema), empresaId = useApp((s) => s.empresaId), velocidad = useApp((s) => s.velocidad), [ruta, sub] = useRuta()
  useLayoutEffect(() => { document.documentElement.classList.toggle('dark', tema === 'oscuro') }, [tema])
  useEffect(() => { document.title = `${RUTAS.find((r) => r.id === ruta)!.texto} · Nomiaudit`; scrollTo(0, 0) }, [ruta])
  // El agente avanza desde la raíz: sigue trabajando aunque cambies de pantalla o de NIT.
  useEffect(() => { const t = setInterval(() => useApp.getState().tick(), ritmoDe(velocidad).tick); return () => clearInterval(t) }, [velocidad])
  useEffect(() => { estadoPuente().then((puente) => useSesion.getState().set({ puente })).catch(() => {}) }, [])
  return (
    <>
      <Barra />
      {/* La clave por empresa descarta formularios y selecciones del NIT anterior. */}
      <main key={empresaId} className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-4 lg:p-6">
        {ruta === 'dashboard' && <Dashboard />}
        {ruta === 'agente' && <Agente />}
        {ruta === 'causacion' && <Causacion tipo={sub} />}
        {ruta === 'conciliacion' && <Conciliacion />}
        {ruta === 'impuestos' && <Impuestos vista={sub} />}
        {ruta === 'operaciones' && <Operaciones vista={sub} />}
        {ruta === 'ajustes' && <Ajustes />}
      </main>
      <Paleta /><Confirmacion /><Avisos />
    </>
  )
}
