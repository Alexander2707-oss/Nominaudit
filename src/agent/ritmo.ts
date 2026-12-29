/** Cadencia visible del agente. La pausa y la toma de control interrumpen cualquier espera. */
export type Velocidad = 'humano' | 'normal' | 'rapido'
export interface Ritmo { nombre: string; /** ms por tecla: mínimo y máximo */ tecla: [number, number]; pausa: number; cursor: number; rueda: { px: number; ms: number }; /** ms entre pasos de las tareas simuladas */ tick: number }
export const RITMOS: Record<Velocidad, Ritmo> = {
  humano: { nombre: 'Lento / Humano', tecla: [90, 170], pausa: 1200, cursor: 900, rueda: { px: 70, ms: 110 }, tick: 2200 },
  normal: { nombre: 'Normal', tecla: [35, 70], pausa: 600, cursor: 450, rueda: { px: 120, ms: 60 }, tick: 1300 },
  rapido: { nombre: 'Rápido', tecla: [8, 20], pausa: 200, cursor: 160, rueda: { px: 240, ms: 30 }, tick: 650 },
}
export const ritmoDe = (v?: Velocidad) => RITMOS[v ?? 'humano'] ?? RITMOS.humano

export class Interrumpido extends Error { constructor() { super('Paso interrumpido.'); this.name = 'Interrumpido' } }
export const revisar = (s: AbortSignal) => { if (s.aborted) throw new Interrumpido() }
export const esperar = (ms: number, s: AbortSignal) => new Promise<void>((ok, mal) => {
  if (s.aborted) return mal(new Interrumpido())
  const parar = () => { clearTimeout(t); mal(new Interrumpido()) }
  const t = setTimeout(() => { s.removeEventListener('abort', parar); ok() }, ms)
  s.addEventListener('abort', parar, { once: true })
})
/** Tiempo de una tecla. Los textos largos se aceleran para no pasar de unos 8 segundos en el modo lento. */
export const msTecla = (r: Ritmo, largo: number, azar = Math.random()) => Math.min(r.tecla[0] + azar * (r.tecla[1] - r.tecla[0]), (r.pausa * 7) / Math.max(1, largo))
