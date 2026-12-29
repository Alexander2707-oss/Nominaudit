/**
 * Sesión única del navegador del Mini-PC, compartida por la persona, la app y el agente.
 * Vive en memoria: ni la imagen, ni el texto, ni la dirección completa se guardan en disco.
 */
import { create } from 'zustand'
import { api } from './modelos'
import { type Accion, type Descarga, type EstadoNav, type EventoNav, type Lectura, type Opciones, NAV_CERRADO } from './tiposNavegador'

interface Navegacion {
  estado: EstadoNav
  conexion: 'cerrada' | 'abriendo' | 'lista'
  fallo: string
  /** Última imagen de la página, en JPEG base64 */
  marco: string | null
  /** Lo que el agente va escribiendo en la barra */
  barra: string | null
  cursor: [number, number] | null
  actividad: string
  descargas: Descarga[]
  opciones: Opciones | null
  set: (p: Partial<Omit<Navegacion, 'set'>>) => void
}
export const useNavegador = create<Navegacion>((set) => ({ estado: NAV_CERRADO, conexion: 'cerrada', fallo: '', marco: null, barra: null, cursor: null, actividad: '', descargas: [], opciones: null, set }))
const nav = () => useNavegador.getState()

let fuente: EventSource | null = null, abriendo: Promise<void> | null = null, turno = 0

export function conectar(): Promise<void> {
  if (nav().conexion === 'lista' && nav().estado.abierto) return Promise.resolve()
  return (abriendo ??= (async () => {
    const mio = ++turno
    nav().set({ conexion: 'abriendo', fallo: '' })
    try {
      const estado = await api<EstadoNav>('/api/navegador/abrir', {})
      if (mio !== turno) throw new Error('El Mini-PC se cerró.')
      fuente?.close()
      const f = new EventSource('/api/navegador/eventos')
      fuente = f
      f.onmessage = (m) => {
        const e = JSON.parse(m.data) as EventoNav
        if ('marco' in e) return nav().set({ marco: e.marco })
        if ('descarga' in e) return nav().set({ descargas: [e.descarga, ...nav().descargas.filter((d) => d.id !== e.descarga.id)].slice(0, 10) })
        nav().set({ estado: e.estado, ...(e.estado.abierto ? {} : { marco: null, conexion: 'cerrada' as const, fallo: e.estado.error }) })
      }
      f.onerror = () => { if (f.readyState === EventSource.CLOSED) nav().set({ conexion: 'cerrada', fallo: 'Se perdió la conexión con el Mini-PC.' }) }
      nav().set({ conexion: 'lista', estado })
    } catch (x) {
      if (mio === turno) nav().set({ conexion: 'cerrada', fallo: x instanceof Error ? x.message : 'No se pudo abrir el navegador.' })
      throw x
    }
  })().finally(() => { abriendo = null }))
}
export function desconectar() {
  turno++
  const activo = nav().conexion !== 'cerrada'
  fuente?.close(); fuente = null
  nav().set({ estado: NAV_CERRADO, conexion: 'cerrada', fallo: '', marco: null, barra: null, cursor: null, actividad: '', descargas: [], opciones: null })
  if (activo) void api('/api/navegador/cerrar', {}).catch(() => {})
}

// Las acciones salen en orden: un clic nunca adelanta al movimiento ni a la tecla anterior.
let cola: Promise<unknown> = Promise.resolve()
export function orden<T = unknown>(a: Accion): Promise<T> {
  // Un diálogo de la página bloquea lo demás: su respuesta, detener y el cambio de control no esperan turno.
  const enviar = () => api<{ valor: T }>('/api/navegador/accion', a).then((r) => r.valor)
  if (a.tipo === 'dialogo' || a.tipo === 'detener' || a.tipo === 'control') return enviar()
  const p = cola.then(enviar, enviar)
  cola = p.catch(() => {})
  return p
}
export const leerPagina = () => orden<Lectura>({ tipo: 'leer' })
export const direccionActual = () => nav().estado.url
