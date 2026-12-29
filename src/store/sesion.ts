import { create } from 'zustand'
import type { EstadoPuente } from '../agent/modelos'

export interface Aviso { id: number; texto: string; tipo: 'ok' | 'error' }
export interface Pregunta { titulo: string; texto: string; boton: string; ok: () => void }
interface Sesion {
  avisos: Aviso[]
  /** Llaves de prueba: solo en memoria, se pierden al recargar. */
  llaves: Partial<Record<'claude' | 'gemini' | 'groq', string>>
  puente: EstadoPuente | null
  paleta: boolean
  docSel: string | null
  pregunta: Pregunta | null
  avisar: (texto: string, tipo?: Aviso['tipo']) => void
  cerrarAviso: (id: number) => void
  set: (p: Partial<Pick<Sesion, 'llaves' | 'puente' | 'paleta' | 'docSel' | 'pregunta'>>) => void
}

let n = 0
export const useSesion = create<Sesion>((set) => ({
  avisos: [], llaves: {}, puente: null, paleta: false, docSel: null, pregunta: null,
  avisar: (texto, tipo = 'ok') => {
    const id = ++n
    set((s) => ({ avisos: [...s.avisos.slice(-3), { id, texto, tipo }] }))
    setTimeout(() => set((s) => ({ avisos: s.avisos.filter((a) => a.id !== id) })), tipo === 'error' ? 8000 : 4500)
  },
  cerrarAviso: (id) => set((s) => ({ avisos: s.avisos.filter((a) => a.id !== id) })),
  set,
}))
export const avisar = (texto: string, tipo?: Aviso['tipo']) => useSesion.getState().avisar(texto, tipo)
export const confirmar = (pregunta: Pregunta) => useSesion.getState().set({ pregunta })
/** Muestra el resultado de una acción del store. */
export const reportar = (r: { ok: boolean; mensaje: string }) => avisar(r.mensaje, r.ok ? 'ok' : 'error')
