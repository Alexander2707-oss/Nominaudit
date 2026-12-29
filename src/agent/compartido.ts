/** Puente entre el navegador compartido y los módulos: lo que la persona hace en el Mini-PC llega a Causación y a la bitácora. */
import { detectarEntrada, leerDetalleDian, limpiarUrl, nitDelToken } from '../domain/entrada'
import { decodificarXml } from '../domain/ubl'
import { type Resultado, useApp } from '../store/app'
import { avisar } from '../store/sesion'
import { conectar, leerPagina, orden } from './navegador'
import type { Descarga } from './tiposNavegador'

const texto = (x: unknown) => (x instanceof Error ? x.message : 'Error del navegador.')
export const ocupadoPorIA = () => useApp.getState().tareas.some((t) => t.real && t.estado === 'Ejecutando')

/** Abre una dirección a nombre de la persona. La bitácora guarda la dirección sin credenciales. */
export async function abrirHumano(url: string): Promise<void> {
  const app = useApp.getState()
  if (!app.permisos.navegacionReal) return avisar('Activa el navegador real en el Mini-PC.', 'error')
  const nit = detectarEntrada(url).tipo === 'token' ? nitDelToken(url) : '', e = app.empresas.find((x) => x.id === app.empresaId)!
  if (nit && !nit.startsWith(e.nit)) avisar(`El enlace es del NIT ${nit} y la empresa activa es ${e.nit}. Verifica antes de importar.`, 'error')
  try {
    await conectar()
    await orden({ tipo: 'control', actor: 'Humano' })
    await orden({ tipo: 'ir', url })
    app.registrar(nit || /\/authtoken/i.test(url) ? 'Acceso DIAN abierto' : 'Navegación manual', limpiarUrl(url))
  } catch (x) { avisar(texto(x), 'error') }
}

/** Interpreta la página abierta: XML o detalle DIAN van a Causación; lo demás, a la bitácora del agente. */
export async function usarPagina(tareaId?: string): Promise<Resultado & { docId?: string }> {
  try {
    const l = await leerPagina(), app = useApp.getState()
    if (l.xml) return importar(l.titulo || 'Página XML', l.texto)
    const d = leerDetalleDian(l.texto)
    if (d && !d.faltantes.length) { const r = app.registrarLectura(d); return { ...r, docId: r.id } }
    app.anotarPagina(l, tareaId)
    return { ok: true, mensaje: d ? `Se guardó el texto. Al detalle le falta: ${d.faltantes.join(', ')}.` : 'Texto guardado en la bitácora del agente.' }
  } catch (x) { return { ok: false, mensaje: texto(x) } }
}

export function importarDescarga(d: Descarga): Resultado & { docId?: string } {
  try { return importar(d.nombre, decodificarXml(Uint8Array.from(atob(d.datos ?? ''), (c) => c.charCodeAt(0)).buffer)) } catch (x) { return { ok: false, mensaje: texto(x) } }
}
function importar(nombre: string, xml: string) {
  const r = useApp.getState().importarXml([{ nombre, texto: xml }])[0]
  return { ...r, docId: r.ok ? useApp.getState().documentos[0]?.id : undefined }
}
