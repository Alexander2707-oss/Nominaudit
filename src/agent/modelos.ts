export type ProveedorId = 'reglas' | 'claude' | 'gemini' | 'groq' | 'ollama'
export interface Modelo { id: string; proveedor: ProveedorId; nombre: string; modelo: string; editable?: boolean }

/** Los ID de modelos gratuitos cambian seguido: se pueden editar en Ajustes IA. */
export const MODELOS: Modelo[] = [
  { id: 'reglas', proveedor: 'reglas', nombre: 'Reglas locales (sin API)', modelo: '' },
  { id: 'opus', proveedor: 'claude', nombre: 'Claude Opus 5.6 (API)', modelo: 'claude-opus-5-6' },
  { id: 'sonnet', proveedor: 'claude', nombre: 'Claude Sonnet 5.6 (API)', modelo: 'claude-sonnet-5-6' },
  { id: 'haiku', proveedor: 'claude', nombre: 'Claude Haiku 5.5 (API)', modelo: 'claude-haiku-5-5' },
  { id: 'gemini', proveedor: 'gemini', nombre: 'Gemini Flash (Free)', modelo: 'gemini-3.8-flash', editable: true },
  { id: 'groq', proveedor: 'groq', nombre: 'Groq GPT-OSS (Free)', modelo: 'openai/gpt-oss-120b', editable: true },
  { id: 'ollama', proveedor: 'ollama', nombre: 'Ollama (Local)', modelo: 'llama3.3', editable: true },
]

export interface Mensaje { rol: 'usuario' | 'asistente'; texto: string }

export async function api<T>(ruta: string, cuerpo?: unknown): Promise<T> {
  let r: Response
  try {
    r = await fetch(ruta, cuerpo ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) } : undefined)
  } catch { throw new Error('El puente local no responde. Ejecuta la app con npm run dev.') }
  if (!r.headers.get('content-type')?.includes('json')) throw new Error('El puente local no está activo. Ejecuta la app con npm run dev.')
  const j = await r.json()
  if (!r.ok) throw Object.assign(new Error(j.error ?? `Error ${r.status}`), { codigo: j.codigo as string | undefined })
  return j as T
}

export interface EstadoPuente { claude: boolean; gemini: boolean; groq: boolean; sitios: string[]; navegador?: boolean }
export const estadoPuente = () => api<EstadoPuente>('/api/estado')
export const consultarModelo = (p: { proveedor: ProveedorId; modelo: string; sistema: string; mensajes: Mensaje[]; llave?: string }) => api<{ texto: string }>('/api/ia', p).then((r) => r.texto)

export interface PaginaReal { url: string; estado: number; titulo: string; texto: string; recortado: boolean }
export const navegarReal = (url: string) => api<PaginaReal>('/api/navegar', { url })
