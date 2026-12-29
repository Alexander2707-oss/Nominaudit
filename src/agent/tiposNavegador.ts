/** Contrato entre el navegador del puente (Chrome real, aislado) y la app. */
export interface EstadoNav {
  abierto: boolean; url: string; titulo: string; cargando: boolean; atras: boolean; adelante: boolean
  /** Fallo de red, dirección no permitida o HTTP de error */
  error: string
  /** El sitio pide verificación humana o rechaza navegadores automatizados. Nunca se evade. */
  bloqueo: string
  dialogo: { tipo: 'alert' | 'confirm' | 'prompt' | 'beforeunload'; mensaje: string } | null
  ancho: number; alto: number
}
export const NAV_CERRADO: EstadoNav = { abierto: false, url: '', titulo: '', cargando: false, atras: false, adelante: false, error: '', bloqueo: '', dialogo: null, ancho: 1200, alto: 720 }

export type Actor = 'IA' | 'Humano'
export type Accion =
  | { tipo: 'ir'; url: string } | { tipo: 'atras' } | { tipo: 'adelante' } | { tipo: 'recargar' } | { tipo: 'detener' }
  | { tipo: 'raton'; evento: 'mover' | 'abajo' | 'arriba'; x: number; y: number; boton?: 'left' | 'middle' | 'right'; clics?: number; mod?: number }
  | { tipo: 'rueda'; x: number; y: number; dx: number; dy: number }
  | { tipo: 'tecla'; evento: 'abajo' | 'arriba'; key: string; code: string; codigo: number; mod?: number }
  | { tipo: 'insertar'; texto: string }
  | { tipo: 'leer' } | { tipo: 'localizar'; texto: string; campo: boolean } | { tipo: 'foco' } | { tipo: 'opciones' } | { tipo: 'elegir'; indice: number }
  | { tipo: 'dialogo'; aceptar: boolean; texto?: string }
  /** Con la IA al mando solo se admiten sitios oficiales y no se escribe en campos de contraseña. */
  | { tipo: 'control'; actor: Actor }

export interface Lectura { url: string; titulo: string; texto: string; recortado: boolean; xml: boolean }
export interface Elemento { x: number; y: number; etiqueta: string; /** Fuera de la vista: px que faltan por desplazar */ desplazar: number; envia: boolean; clave: boolean; lista: boolean; tapado: boolean }
export interface Foco { etiqueta: string; envia: boolean; clave: boolean }
export interface Opciones { opciones: string[]; actual: number }
export interface Descarga { id: string; nombre: string; ok: boolean; mensaje: string; /** Contenido en base64, solo de .xml */ datos?: string }
export type EventoNav = { estado: EstadoNav } | { marco: string } | { descarga: Descarga }
