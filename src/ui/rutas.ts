import { useSyncExternalStore } from 'react'

export const RUTAS = [
  { id: 'dashboard', texto: 'Dashboard', icono: 'dashboard' },
  { id: 'agente', texto: 'AI Agent & Mini-PC', icono: 'desktop_windows' },
  { id: 'causacion', texto: 'Causación DIAN', icono: 'receipt_long' },
  { id: 'conciliacion', texto: 'Conciliación', icono: 'account_balance' },
  { id: 'impuestos', texto: 'Impuestos & NIIF', icono: 'analytics' },
  { id: 'operaciones', texto: 'Operaciones & Nómina', icono: 'groups' },
  { id: 'ajustes', texto: 'Ajustes IA', icono: 'psychology' },
] as const
export type RutaId = (typeof RUTAS)[number]['id']

const leer = () => location.hash.replace(/^#\//, '')
const oir = (f: () => void) => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }
/** Rutas por hash: #/operaciones/nomina → ['operaciones', 'nomina'] */
export function useRuta(): [RutaId, string | undefined] {
  const [id, sub] = useSyncExternalStore(oir, leer).split('/')
  return [RUTAS.some((r) => r.id === id) ? (id as RutaId) : 'dashboard', sub || undefined]
}
export const ir = (ruta: string) => { location.hash = `#/${ruta}` }
