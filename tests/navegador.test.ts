import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type Puerto, correrWeb } from '../src/agent/ejecutor'
import { RITMOS, esperar, msTecla } from '../src/agent/ritmo'
import { type Accion, type EstadoNav, NAV_CERRADO } from '../src/agent/tiposNavegador'
import { interpretarWeb } from '../src/agent/web'
import { existsSync, mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { borrarHuerfanos, ipPrivada, motivoBloqueo } from '../server/navegador'
import { urlPermitida } from '../server/bridge'

const CUFE = 'ab12'.repeat(24)
function falso(o: { localizar?: object; texto?: string; bloqueo?: string } = {}) {
  let estado: EstadoNav = { ...NAV_CERRADO, abierto: true, url: 'https://www.dian.gov.co/' }
  const hechas: Accion[] = [], barras: string[] = [], pasos: { accion: string; indice: number }[] = []
  let cursor: [number, number] | null = null, ritmo = RITMOS.humano
  const n: Puerto = {
    orden: (async (a: Accion) => {
      hechas.push(a)
      if (a.tipo === 'ir') estado = { ...estado, url: a.url, titulo: 'T', bloqueo: o.bloqueo ?? '' }
      if (a.tipo === 'leer') return { url: estado.url, titulo: 'T', texto: o.texto ?? 'hola', recortado: false, xml: false }
      if (a.tipo === 'localizar') return { x: 10, y: 10, etiqueta: 'X', desplazar: 0, envia: false, clave: false, lista: false, tapado: false, ...o.localizar }
      if (a.tipo === 'foco') return { etiqueta: 'NIT', envia: true, clave: false }
    }) as Puerto['orden'],
    estado: () => estado, cursor: () => cursor, ritmo: () => ritmo,
    mostrar: (p) => { if (p.barra) barras.push(p.barra); if (p.cursor !== undefined) cursor = p.cursor },
    paso: (p, indice) => pasos.push({ accion: p.accion, indice }),
  }
  return { n, hechas, barras, pasos, desbloquear: () => { estado = { ...estado, bloqueo: '' } }, acelerar: () => { ritmo = RITMOS.rapido } }
}
const de = (h: Accion[], t: Accion['tipo']) => h.filter((a) => a.tipo === t)

describe('órdenes web', () => {
  it('encadena pasos o no ejecuta nada', () => {
    expect(interpretarWeb('Abre dian.gov.co y luego haz clic en "Factura electrónica" y lee la página')).toEqual([{ a: 'ir', url: 'https://dian.gov.co' }, { a: 'clic', texto: 'Factura electrónica' }, { a: 'leer' }])
    expect(interpretarWeb('escribe "900 123" en el campo NIT; pulsa enter')).toEqual([{ a: 'escribir', texto: '900 123', campo: 'NIT' }, { a: 'enviar' }])
    expect(interpretarWeb('abre dian.gov.co y luego conquista el mundo')).toBeNull()
    expect(interpretarWeb('causar EA-4021')).toBeNull()
  })
})

describe('ejecutor a ritmo humano', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })
  const web = (ref: string, extra = {}) => ({ tipo: 'web', ref, ...extra })

  it('escribe la dirección letra a letra antes de abrir', async () => {
    const f = falso(), p = correrWeb({ tipo: 'navegar', ref: 'https://www.dian.gov.co' }, new AbortController().signal, f.n)
    await vi.advanceTimersByTimeAsync(800)
    expect(f.barras.at(-1)!.length).toBeGreaterThan(2)
    expect(f.barras.at(-1)!.length).toBeLessThan(12)
    expect(de(f.hechas, 'ir')).toHaveLength(0)
    await vi.runAllTimersAsync()
    expect(await p).toMatchObject({ estado: 'Completado' })
    expect(f.barras.at(-1)).toBe('https://www.dian.gov.co/')
    expect(de(f.hechas, 'rueda').length).toBeGreaterThan(5)
    expect(f.hechas.at(-1)).toEqual({ tipo: 'control', actor: 'Humano' })
  })
  it('el ritmo cambia en caliente y ordena las velocidades', () => {
    expect(RITMOS.humano.tick).toBeGreaterThan(RITMOS.normal.tick)
    expect(msTecla(RITMOS.humano, 10, 0.5)).toBeGreaterThan(msTecla(RITMOS.rapido, 10, 0.5))
    expect(msTecla(RITMOS.humano, 500) * 500).toBeLessThan(9000)
  })
  it('pausar corta el paso y no toca nada más', async () => {
    const f = falso(), c = new AbortController(), p = correrWeb(web('abre dian.gov.co y luego haz clic en X'), c.signal, f.n).catch((e: Error) => e.name)
    await vi.advanceTimersByTimeAsync(500)
    c.abort()
    await vi.runAllTimersAsync()
    expect(await p).toBe('Interrumpido')
    expect(de(f.hechas, 'ir')).toHaveLength(0)
    expect(de(f.hechas, 'raton')).toHaveLength(0)
  })
  it('un botón que envía exige aprobación y solo vale para esa acción', async () => {
    const f = falso({ localizar: { etiqueta: 'Presentar', envia: true } }), s = new AbortController().signal
    const correr = async (extra = {}) => { const p = correrWeb(web('haz clic en Presentar', extra), s, f.n); await vi.runAllTimersAsync(); return p }
    const r = await correr()
    expect(r).toMatchObject({ estado: 'Esperando aprobación', propuesta: { accion: 'continuar_web' } })
    expect(de(f.hechas, 'raton')).toHaveLength(0)
    expect((await correr({ aprobado: 'otra' })).estado).toBe('Esperando aprobación')
    expect((await correr({ aprobado: r.propuesta!.clave })).estado).toBe('Completado')
    expect(de(f.hechas, 'raton').filter((a) => a.tipo === 'raton' && a.evento === 'abajo')).toHaveLength(1)
  })
  it('no escribe en campos de contraseña', async () => {
    const f = falso({ localizar: { clave: true } }), p = correrWeb(web('escribe "x" en clave'), new AbortController().signal, f.n).catch((e: Error) => e.message)
    await vi.runAllTimersAsync()
    expect(await p).toContain('contraseñas')
    expect(de(f.hechas, 'insertar')).toHaveLength(0)
  })
  it('ante un bloqueo entrega el control y retoma donde quedó', async () => {
    const f = falso({ bloqueo: 'pide verificación', texto: `CUFE: ${CUFE}\nSerie: A\nFolio: 1\nFecha de emisión: 10-12-2026\nDATOS DEL EMISOR\nNIT: 800197268\nDATOS DEL RECEPTOR\nNIT: 901482310\nTOTALES\nIVA: $0\nTotal: $100` })
    const p = correrWeb({ tipo: 'cufe', ref: CUFE }, new AbortController().signal, f.n)
    await vi.runAllTimersAsync()
    expect((await p).estado).toBe('Pausado')
    f.desbloquear()
    const q = correrWeb({ tipo: 'cufe', ref: CUFE, indice: f.pasos.at(-1)!.indice }, new AbortController().signal, f.n)
    await vi.runAllTimersAsync()
    expect(await q).toMatchObject({ estado: 'Esperando aprobación', propuesta: { accion: 'registrar_cufe', lectura: { folio: 'A1', total: 100 } } })
    expect(de(f.hechas, 'ir')).toHaveLength(1)
  })
  it('esperar se corta al instante', async () => {
    const c = new AbortController(), p = esperar(60_000, c.signal).catch((e: Error) => e.name)
    c.abort()
    expect(await p).toBe('Interrumpido')
  })
})

describe('límites del navegador real', () => {
  it('borra perfiles sin dueño y respeta los que siguen en uso', () => {
    const base = mkdtempSync(join(tmpdir(), 'prueba-')), muerto = join(base, 'nomiaudit-nav-999999999-a'), vivo = join(base, `nomiaudit-nav-${process.pid}-a`), ajeno = join(base, 'otra-carpeta')
    for (const d of [muerto, vivo, ajeno]) mkdirSync(d)
    borrarHuerfanos(base)
    expect([muerto, vivo, ajeno].map((d) => existsSync(d))).toEqual([false, true, true])
  })
  const dns = (ip: string) => async () => [{ address: ip, family: 4 }]
  it('bloquea equipo y red interna', async () => {
    for (const ip of ['127.0.0.1', '10.1.1.1', '192.168.0.1', '169.254.169.254', '::1', '::ffff:127.0.0.1', 'fd00::1', 'x']) expect(ipPrivada(ip), ip).toBe(true)
    expect(ipPrivada('8.8.8.8')).toBe(false)
    for (const u of ['http://localhost:5173', 'http://127.0.0.1', 'http://2130706433', 'http://[::1]/', 'http://[::ffff:7f00:1]/', 'file:///c:/', 'chrome://settings', 'https://u:p@dian.gov.co', 'x']) expect(await motivoBloqueo(u, null, dns('8.8.8.8')), u).not.toBe('')
    expect(await motivoBloqueo('https://interno.example', null, dns('10.0.0.5'))).toContain('red interna')
  })
  it('la persona abre sitios públicos y el agente solo oficiales', async () => {
    expect(await motivoBloqueo('https://example.com', null, dns('8.8.8.8'))).toBe('')
    expect(await motivoBloqueo('https://example.com', urlPermitida, dns('8.8.8.8'))).toContain('oficiales')
    expect(await motivoBloqueo('https://www.dian.gov.co', urlPermitida, dns('8.8.8.8'))).toBe('')
  })
})
