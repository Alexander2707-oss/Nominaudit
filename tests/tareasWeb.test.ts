import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const CUFE = 'ab12'.repeat(24)
const DETALLE = `CUFE: ${CUFE}\nSerie: A\nFolio: 1\nFecha de emisión: 10-12-2026\nDATOS DEL EMISOR\nNIT: 800197268\nNombre: X\nDATOS DEL RECEPTOR\nNIT: 901482310\nNombre: Y\nTOTALES\nIVA: $19.000\nTotal: $119.000`
const m = vi.hoisted(() => ({ url: '', bloqueo: '', texto: '', envia: false, cargando: false, carga: false, lento: 0, sinChrome: false, hechas: [] as { tipo: string; evento?: string; actor?: string }[], cerrado: 0 }))
vi.mock('../src/agent/navegador', () => {
  const nav = { set: () => {}, cursor: null, get estado() { return { abierto: true, url: m.url, titulo: 'T', cargando: m.cargando, atras: false, adelante: false, error: '', bloqueo: m.bloqueo, dialogo: null, ancho: 1200, alto: 720 } } }
  return {
    useNavegador: { getState: () => nav }, conectar: async () => { if (m.sinChrome) throw Object.assign(new Error('No encontré Chrome ni Edge.'), { codigo: 'SIN_NAVEGADOR' }) }, desconectar: () => { m.cerrado++ },
    orden: async (a: { tipo: string; url?: string }) => {
      m.hechas.push(a)
      if (a.tipo === 'ir' && m.lento) await new Promise((ok) => setTimeout(ok, m.lento))
      if (a.tipo === 'ir') m.url = a.url!
      if (a.tipo === 'raton' && (a as { evento?: string }).evento === 'arriba' && m.envia && m.carga) m.cargando = true
      if (a.tipo === 'leer') return { url: m.url, titulo: 'T', texto: m.texto, recortado: false, xml: false }
      if (a.tipo === 'localizar') return { x: 1, y: 1, etiqueta: 'Presentar', desplazar: 0, envia: m.envia, clave: false, lista: false, tapado: false }
    },
  }
})
const { useApp } = await import('../src/store/app')
const s = () => useApp.getState(), t = (id: string) => s().tareas.find((x) => x.id === id)!
const clics = () => m.hechas.filter((a) => a.evento === 'abajo').length

describe('tareas web en el store', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    Object.assign(m, { url: '', bloqueo: '', texto: 'hola', envia: false, cargando: false, carga: false, lento: 0, sinChrome: false, hechas: [], cerrado: 0 })
    s().reiniciar(); s().ajustar({ empresaId: 'andina', velocidad: 'rapido', permisos: { navegacionReal: true, contextoIA: false } })
  })
  afterEach(async () => { s().ajustar({ permisos: { navegacionReal: false, contextoIA: false } }); await vi.runAllTimersAsync(); vi.useRealTimers() })

  it('CUFE bloqueado: control humano, devolver, aprobar y borrador en Causación', async () => {
    Object.assign(m, { bloqueo: 'pide verificación', texto: DETALLE })
    const id = s().crearTarea({ tipo: 'cufe', titulo: 'c', ref: CUFE })
    await vi.runAllTimersAsync()
    expect(t(id)).toMatchObject({ estado: 'Pausado', control: 'Humano' })
    m.bloqueo = ''
    s().reanudar(id); await vi.runAllTimersAsync()
    expect(t(id)).toMatchObject({ estado: 'Esperando aprobación', control: 'IA' })
    expect(s().documentos.some((d) => d.cufe === CUFE)).toBe(false)
    expect(s().aprobar(id).ok).toBe(true)
    expect(s().documentos[0]).toMatchObject({ folio: 'A1', origen: 'CUFE', total: 119_000, estado: 'En revisión' })
  })
  it('tomar control corta el paso y las tareas esperan su turno', async () => {
    const a = s().crearTarea({ tipo: 'navegar', titulo: 'a', ref: 'https://www.dian.gov.co' })
    await vi.advanceTimersByTimeAsync(100)
    const b = s().crearTarea({ tipo: 'navegar', titulo: 'b', ref: 'https://www.rues.org.co' })
    s().tomarControl(a); await vi.runAllTimersAsync()
    expect(t(a)).toMatchObject({ estado: 'Pausado', control: 'Humano' })
    expect(t(b).estado).toBe('En espera')
    expect(m.hechas.filter((x) => x.tipo === 'ir')).toHaveLength(0)
    s().reanudar(a); await vi.runAllTimersAsync()
    expect([t(a).estado, t(b).estado]).toEqual(['Completado', 'Completado'])
  })
  it('pausar y reanudar de inmediato no duplica la ejecución', async () => {
    const id = s().crearTarea({ tipo: 'navegar', titulo: 'a', ref: 'https://www.dian.gov.co' })
    await vi.advanceTimersByTimeAsync(60)
    s().pausar(id); s().reanudar(id); await vi.runAllTimersAsync()
    expect(t(id).estado).toBe('Completado')
    expect(m.hechas.filter((x) => x.tipo === 'ir')).toHaveLength(1)
  })
  it('rechazar un envío no hace clic; aprobar lo hace una vez', async () => {
    Object.assign(m, { envia: true, url: 'https://www.dian.gov.co/' })
    const a = s().crearTarea({ tipo: 'web', titulo: 'a', ref: 'haz clic en Presentar' }); await vi.runAllTimersAsync()
    expect(t(a).estado).toBe('Esperando aprobación')
    s().rechazarTarea(a); await vi.runAllTimersAsync()
    expect(clics()).toBe(0)
    const b = s().crearTarea({ tipo: 'web', titulo: 'b', ref: 'haz clic en Presentar' }); await vi.runAllTimersAsync()
    expect(s().aprobar(b).ok).toBe(true); await vi.runAllTimersAsync()
    expect(t(b).estado).toBe('Completado')
    expect(clics()).toBe(1)
  })
  it('una aprobación nunca pulsa dos veces, aunque se interrumpa la carga', async () => {
    for (const corte of ['pausar', 'tomarControl'] as const) {
      Object.assign(m, { envia: true, url: 'https://www.dian.gov.co/', hechas: [], cargando: false })
      const id = s().crearTarea({ tipo: 'web', titulo: corte, ref: `haz clic en Presentar; ${corte === 'pausar' ? 'baja' : 'sube'}` }); await vi.runAllTimersAsync()
      s().aprobar(id); m.carga = true
      for (let i = 0; i < 100 && !clics(); i++) await vi.advanceTimersByTimeAsync(50)
      await vi.advanceTimersByTimeAsync(400)
      expect(clics()).toBe(1)
      s()[corte](id); await vi.advanceTimersByTimeAsync(50)
      // El envío aprobado termina de llegar al sitio: no se detiene la carga.
      expect(m.hechas.some((x) => x.tipo === 'detener')).toBe(false)
      m.cargando = m.carga = false
      s().reanudar(id); await vi.runAllTimersAsync()
      expect(t(id).estado).toBe('Completado')
      expect(clics()).toBe(1)
      expect(t(id).pasos.filter((p) => p.accion === 'Clic')).toHaveLength(1)
    }
  })
  it('tomar control invalida una aprobación que no se alcanzó a usar', async () => {
    Object.assign(m, { envia: true, url: 'https://www.dian.gov.co/' })
    const id = s().crearTarea({ tipo: 'web', titulo: 'a', ref: 'haz clic en Presentar' }); await vi.runAllTimersAsync()
    s().aprobar(id); await vi.advanceTimersByTimeAsync(20)
    s().tomarControl(id); await vi.runAllTimersAsync()
    s().reanudar(id); await vi.runAllTimersAsync()
    expect(t(id).estado).toBe('Esperando aprobación')
    expect(clics()).toBe(0)
  })
  it('tomar control durante una carga lenta responde de inmediato', async () => {
    m.lento = 20_000
    const id = s().crearTarea({ tipo: 'navegar', titulo: 'a', ref: 'https://www.dian.gov.co' })
    for (let i = 0; i < 200 && !m.hechas.some((x) => x.tipo === 'ir'); i++) await vi.advanceTimersByTimeAsync(50)
    s().tomarControl(id); await vi.advanceTimersByTimeAsync(10)
    expect(m.hechas.slice(-2)).toMatchObject([{ tipo: 'detener' }, { tipo: 'control', actor: 'Humano' }])
  })
  it('sin Chrome ni Edge lee solo el texto y lo dice', async () => {
    m.sinChrome = true
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ url: 'https://www.dian.gov.co/', estado: 200, titulo: 'DIAN', texto: 'Contenido' }), { headers: { 'content-type': 'application/json' } }))
    const a = s().crearTarea({ tipo: 'navegar', titulo: 'a', ref: 'https://www.dian.gov.co' }); await vi.runAllTimersAsync()
    vi.unstubAllGlobals()
    expect(t(a)).toMatchObject({ estado: 'Completado' })
    expect(t(a).pasos[0].accion).toContain('solo texto')
    const b = s().crearTarea({ tipo: 'web', titulo: 'b', ref: 'haz clic en X' }); await vi.runAllTimersAsync()
    expect(t(b)).toMatchObject({ estado: 'Error', resultado: expect.stringContaining('Chrome') })
  })
  it('desactivar el permiso detiene todo y cierra el navegador', async () => {
    const id = s().crearTarea({ tipo: 'navegar', titulo: 'a', ref: 'https://www.dian.gov.co' })
    await vi.advanceTimersByTimeAsync(60)
    s().ajustar({ permisos: { navegacionReal: false, contextoIA: false } }); await vi.runAllTimersAsync()
    expect(t(id).estado).toBe('Error')
    expect(m.cerrado).toBe(1)
    expect(m.hechas.filter((x) => x.tipo === 'ir')).toHaveLength(0)
  })
})
