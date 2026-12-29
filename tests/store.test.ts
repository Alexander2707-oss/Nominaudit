import { beforeEach, describe, expect, it } from 'vitest'
import { contexto, listosParaLote, pendiente, useApp } from '../src/store/app'
import { balanceGeneral } from '../src/domain/reportes'
import { interpretar } from '../src/agent/motor'
import { facturaXml } from './ubl.test'

const s = () => useApp.getState()
const mios = () => contexto(s())
const doc = (folio: string) => s().documentos.find((d) => d.folio === folio)!
const cuadra = () => s().empresas.forEach((e) => expect(balanceGeneral(s().asientos.filter((a) => a.empresaId === e.id), '2027-12-31').cuadra).toBe(true))
beforeEach(() => { s().reiniciar(); s().ajustar({ empresaId: 'andina' }) })

describe('causación en el store', () => {
  it('contabiliza una vez, reversa y vuelve a revisión', () => {
    const d = doc('EA-4021'), n = s().asientos.length
    expect(s().contabilizar(d.id).ok).toBe(true)
    expect(s().contabilizar(d.id).ok).toBe(false)
    expect(s().asientos.length).toBe(n + 1)
    expect(s().reversarAsiento(doc('EA-4021').asientoId!).ok).toBe(true)
    expect(doc('EA-4021').estado).toBe('En revisión')
    cuadra()
  })
  it('bloquea sin acuse y con CUFE inválido', () => {
    const d = doc('MF-7741')
    expect(s().contabilizar(d.id).mensaje).toContain('030')
    s().emitirAcuse(d.id)
    expect(s().contabilizar(d.id).ok).toBe(true)
    expect(s().contabilizar(doc('MF-7702-B').id).ok).toBe(false)
  })
  it('el lote solo toma documentos sin hallazgos críticos', () => {
    const l = listosParaLote(s(), mios().empresa, mios().documentos)
    expect(l.length).toBeGreaterThan(3)
    expect(l.map((d) => d.folio)).not.toContain('MF-7741')
    expect(s().contabilizarLote(l.map((d) => d.id)).mensaje).toContain(`${l.length} de ${l.length}`)
    cuadra()
  })
  it('respeta el bloqueo por fecha', () => {
    s().cerrarPeriodo('2026-12-31')
    expect(s().contabilizar(doc('EA-4021').id).ok).toBe(false)
    expect(s().contabilizarNomina().ok).toBe(false)
  })
  it('importa XML una sola vez', () => {
    const f = [{ nombre: 'a.xml', texto: facturaXml() }]
    expect(s().importarXml(f)[0].ok).toBe(true)
    expect(doc('TEST-1')).toMatchObject({ cuenta: '513520', estado: 'Sugerido por IA' })
    expect(s().importarXml(f)[0].mensaje).toContain('ya estaba')
  })
  it('una regla nueva reclasifica los pendientes', () => {
    expect(s().guardarRegla({ patron: 'montaje', cuenta: '523560', nota: '' }).ok).toBe(true)
    expect(doc('EM-0077')).toMatchObject({ cuenta: '523560', confianza: 99 })
    expect(s().guardarRegla({ patron: 'montaje', cuenta: '000000', nota: '' }).ok).toBe(false)
  })
})

describe('bancos y operaciones', () => {
  it('confirma cruces, causa GMF y protege lo conciliado', () => {
    expect(s().confirmarAltas('a-bcol').ok).toBe(true)
    expect(s().confirmarAltas('a-bcol').ok).toBe(false)
    const g = s().movimientos.find((m) => /GMF/.test(m.descripcion) && m.empresaId === 'andina')!
    expect(s().causarGasto(g.id).ok).toBe(true)
    expect(s().causarGasto(g.id).ok).toBe(false)
    const c = s().movimientos.find((m) => m.asientoId)!
    expect(s().reversarAsiento(c.asientoId!).mensaje).toContain('conciliado')
    cuadra()
  })
  it('extracto: no duplica', () => {
    const csv = 'fecha,desc,ref,valor\n29/12/2026,PAGO X,1,100000'
    expect(s().importarExtracto('a-bcol', csv).ok).toBe(true)
    expect(s().importarExtracto('a-bcol', csv).ok).toBe(false)
  })
  it('nómina y depreciación una vez por mes', () => {
    expect([s().contabilizarNomina().ok, s().contabilizarNomina().ok, s().depreciar().ok, s().depreciar().ok]).toEqual([true, false, true, false])
    cuadra()
  })
  it('POS descuenta inventario y respeta el tope', () => {
    const p = s().productos[0], antes = p.bodegas['Bogotá Zona Franca']
    expect(s().emitirPos([{ producto: p, cantidad: 2 }], 'efectivo').ok).toBe(true)
    expect(s().productos[0].bodegas['Bogotá Zona Franca']).toBe(antes - 2)
    expect(s().emitirPos([{ producto: p, cantidad: 100 }], 'efectivo').mensaje).toContain('5 UVT')
    cuadra()
  })
})

describe('agente', () => {
  const correr = (n = 12) => { for (let i = 0; i < n; i++) s().tick() }
  const tarea = (id: string) => s().tareas.find((t) => t.id === id)!
  it('causa con aprobación humana', () => {
    const d = doc('MF-7741'), n = s().asientos.length, id = s().crearTarea({ tipo: 'causar', titulo: 'x', ref: d.id })
    correr()
    expect(tarea(id).estado).toBe('Esperando aprobación')
    expect(s().asientos.length).toBe(n)
    expect(s().aprobar(id).ok).toBe(true)
    expect(tarea(id).estado).toBe('Completado')
    expect(doc('MF-7741').estado).toBe('Aprobado / Causado')
  })
  it('rechazar no registra nada', () => {
    const n = s().asientos.length, id = s().crearTarea({ tipo: 'causar', titulo: 'x', ref: doc('EA-4021').id })
    correr(); s().rechazarTarea(id)
    expect(tarea(id).resultado).toContain('Rechazado')
    expect(s().asientos.length).toBe(n)
  })
  it('pausa, toma de control y reanudación', () => {
    const id = s().crearTarea({ tipo: 'causar', titulo: 'x', ref: doc('EA-4021').id })
    correr(2); const p = tarea(id).pasos.length
    s().tomarControl(id); correr()
    expect(tarea(id)).toMatchObject({ estado: 'Pausado', control: 'Humano' })
    expect(tarea(id).pasos.length).toBe(p)
    s().pasoHumano(id, 'nota'); s().reanudar(id); correr()
    expect(tarea(id).estado).toBe('Esperando aprobación')
  })
  it('se detiene ante un CUFE inválido', () => {
    const id = s().crearTarea({ tipo: 'causar', titulo: 'x', ref: doc('MF-7702-B').id })
    correr()
    expect(tarea(id).estado).toBe('Error')
    expect(pendiente(doc('MF-7702-B'))).toBe(true)
  })
  it('sigue con su empresa aunque cambie el NIT activo', () => {
    const id = s().crearTarea({ tipo: 'causar', titulo: 'x', ref: doc('EA-4021').id })
    s().ajustar({ empresaId: 'dental' }); correr()
    expect(s().aprobar(id).ok).toBe(true)
    expect(s().asientos.at(-1)!.empresaId).toBe('andina')
  })
  it('interpreta órdenes', () => {
    const c = mios()
    expect(interpretar('causar ea-4021', c)?.tipo).toBe('causar')
    expect(interpretar('Causa MF-7702-B', c)?.ref).toContain('MF-7702-B')
    expect(interpretar('concilia davivienda', c)?.ref).toBe('a-dav')
    expect(interpretar('revisa el IVA', c)?.tipo).toBe('iva')
    expect(interpretar('NIT 800.197.268-4', c)?.tipo).toBe('buscar')
    expect(interpretar('¿qué opinas del cierre?', c)).toBeNull()
  })
  it('sin permiso no navega de verdad', async () => {
    const id = s().crearTarea({ tipo: 'navegar', titulo: 'x', ref: 'https://www.dian.gov.co' })
    await Promise.resolve()
    expect(tarea(id)).toMatchObject({ estado: 'Error' })
  })
})
