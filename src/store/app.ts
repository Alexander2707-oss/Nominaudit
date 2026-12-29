import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { useShallow } from 'zustand/react/shallow'
import type { ActivoFijo, Asiento, Documento, Empleado, Empresa, EntradaBitacora, LineaAsiento, MovimientoBanco, Producto, ReglaPuc, Tercero, TipoComprobante, UnidadPH } from '../domain/tipos'
import { C, D, reversar, validarPartidaDoble } from '../domain/asientos'
import { auditarDocumento, construirAsiento, cuentaIngreso, requiereAcuse, sugerirCuenta, tieneCriticos } from '../domain/causacion'
import { ALTA_CONFIANZA, asientoGastoBancario, cruzar, parseExtracto, registrosDeCuenta } from '../domain/conciliacion'
import { asientoNomina } from '../domain/nomina'
import { type Importacion, type ItemPos, type OrdenVoz, asientoDepreciacion, asientoImportacion, entradaPromedio, salida, totalizarPos, trasladar } from '../domain/operaciones'
import { leerUBL } from '../domain/ubl'
import { existeCuenta } from '../domain/puc'
import { finDeMes, mesDe } from '../domain/fechas'
import { CORTE_DEMO, PLANTILLAS_SYNC, crearDocumento, datosDemo } from '../data/demo'
import { type Contexto, type EstadoTarea, type Paso, type Tarea, type TipoTarea, avanzar, esWeb, puedePasar } from '../agent/motor'
import { type Mensaje, navegarReal } from '../agent/modelos'
import { correrWeb } from '../agent/ejecutor'
import { conectar, desconectar, orden, useNavegador } from '../agent/navegador'
import type { Lectura } from '../agent/tiposNavegador'
import { type Velocidad, ritmoDe } from '../agent/ritmo'
import { type LecturaCufe, borradorDeCufe, limpiarUrl, ocultarSecretos, traeCredenciales } from '../domain/entrada'
import { cuantos } from '../domain/dinero'

export interface Resultado { ok: boolean; mensaje: string }
const si = (mensaje: string): Resultado => ({ ok: true, mensaje })
const no = (mensaje: string): Resultado => ({ ok: false, mensaje })
type Actor = EntradaBitacora['actor']

export interface Conector { id: string; nombre: string; detalle: string; activo: boolean }
const CONECTORES: Conector[] = [
  ['dian', 'Portal DIAN', 'Importación de XML', true], ['bancos', 'Bancos colombianos', 'Extractos CSV', true], ['whatsapp', 'WhatsApp Bot IA', 'Facturas por texto o voz', true], ['buzon', 'Buzón Inteligente', 'Recepción de facturas', true],
  ['shopify', 'Shopify', 'Pedidos y facturación', false], ['meli', 'Mercado Libre CO', 'Ventas y retenciones', false], ['hotmart', 'Hotmart', 'Productos digitales', false], ['payu', 'PayU Latam', 'Conciliación de pasarela', false],
].map(([id, nombre, detalle, activo]) => ({ id, nombre, detalle, activo }) as Conector)

interface Datos {
  tema: 'oscuro' | 'claro'
  empresaId: string
  modeloId: string
  modelosEditados: Record<string, string>
  fechaCorte: string
  empresas: Empresa[]; terceros: Tercero[]; documentos: Documento[]; asientos: Asiento[]; movimientos: MovimientoBanco[]
  reglas: Record<string, ReglaPuc[]>; empleados: Empleado[]; productos: Producto[]; activos: ActivoFijo[]; unidadesPH: UnidadPH[]
  instrucciones: string
  conectores: Conector[]
  permisos: { navegacionReal: boolean; contextoIA: boolean }
  velocidad: Velocidad
  tareas: Tarea[]
  chats: Record<string, Mensaje[]>
  bitacora: EntradaBitacora[]
}

interface Acciones {
  ajustar: (p: Partial<Pick<Datos, 'tema' | 'empresaId' | 'modeloId' | 'modelosEditados' | 'fechaCorte' | 'instrucciones' | 'permisos' | 'velocidad'>>) => void
  registrar: (accion: string, detalle: string, actor?: Actor) => void
  asentar: (a: { tipo: TipoComprobante; fecha: string; descripcion: string; lineas: LineaAsiento[]; actor?: Actor; documentoId?: string; reversaDe?: string }) => Resultado & { id?: string }
  sugerir: (ids: string[]) => Resultado
  cambiarCuenta: (id: string, cuenta: string) => Resultado
  emitirAcuse: (id: string, actor?: Actor) => Resultado
  contabilizar: (id: string, actor?: Actor) => Resultado
  contabilizarLote: (ids: string[], actor?: Actor) => Resultado
  rechazar: (id: string, motivo: string) => Resultado
  reabrir: (id: string) => Resultado
  reversarAsiento: (id: string) => Resultado
  importarXml: (archivos: { nombre: string; texto: string }[]) => { nombre: string; ok: boolean; mensaje: string }[]
  /** Crea un borrador en revisión con lo leído en la consulta por CUFE. */
  registrarLectura: (l: LecturaCufe, empresaId?: string, actor?: Actor) => Resultado & { id?: string }
  sincronizar: () => Resultado
  conciliar: (movId: string, asientoId: string, confianza: number) => Resultado
  desconciliar: (movId: string) => void
  confirmarAltas: (bancoId: string, actor?: Actor) => Resultado
  causarGasto: (movId: string) => Resultado
  importarExtracto: (bancoId: string, texto: string) => Resultado
  contabilizarNomina: () => Resultado
  editarEmpleado: (id: string, p: Partial<Pick<Empleado, 'salario' | 'dias' | 'horasExtra'>>) => void
  emitirPos: (items: ItemPos[], medio: 'efectivo' | 'banco') => Resultado
  emitirOrden: (o: OrdenVoz) => Resultado
  trasladarStock: (id: string, de: string, a: string, cantidad: number) => Resultado
  registrarImportacion: (productoId: string, bodega: string, cantidad: number, i: Importacion) => Resultado
  depreciar: () => Resultado
  cerrarPeriodo: (hasta: string) => Resultado
  guardarRegla: (r: Omit<ReglaPuc, 'id'>) => Resultado
  borrarRegla: (id: string) => void
  alternarConector: (id: string) => void
  crearTarea: (t: { tipo: TipoTarea; titulo: string; ref?: string }) => string
  tick: () => void
  pausar: (id: string) => void
  reanudar: (id: string) => void
  tomarControl: (id: string) => void
  pasoHumano: (id: string, texto: string) => void
  aprobar: (id: string) => Resultado
  rechazarTarea: (id: string) => void
  cancelarTarea: (id: string) => void
  /** Guarda en la bitácora una página que el contador leyó en el Mini-PC. */
  anotarPagina: (l: Pick<Lectura, 'url' | 'titulo' | 'texto'>, tareaId?: string) => string
  navegar: (id: string) => Promise<void>
  decir: (m: Mensaje) => void
  reiniciar: () => void
}

export type App = Datos & Acciones

const inicial = (): Datos => ({
  tema: 'oscuro', empresaId: 'andina', modeloId: 'reglas', modelosEditados: {}, fechaCorte: CORTE_DEMO,
  ...datosDemo(),
  conectores: CONECTORES.map((c) => ({ ...c })), permisos: { navegacionReal: false, contextoIA: false }, velocidad: 'humano', tareas: [], chats: {}, bitacora: [],
})
const uid = () => crypto.randomUUID()
const ahora = () => new Date().toISOString()

/** Tareas que tienen tomado el Mini-PC, aunque sean de otra empresa. */
export const ocupaMiniPc = (t: Tarea) => !!t.real && (t.estado === 'Ejecutando' || (t.estado === 'Pausado' && t.estadoPrevio !== 'En espera') || (t.estado === 'Esperando aprobación' && t.propuesta?.accion === 'continuar_web'))

export const contexto = (s: Datos, empresaId = s.empresaId): Contexto => ({
  empresa: s.empresas.find((e) => e.id === empresaId)!, terceros: s.terceros, fechaCorte: s.fechaCorte, reglas: s.reglas[empresaId] ?? [],
  documentos: s.documentos.filter((d) => d.empresaId === empresaId), asientos: s.asientos.filter((a) => a.empresaId === empresaId), movimientos: s.movimientos.filter((m) => m.empresaId === empresaId),
})

export const useApp = create<App>()(persist((set, get) => {
  const editar = <K extends 'documentos' | 'movimientos' | 'tareas' | 'productos' | 'asientos'>(k: K, id: string, p: Partial<Datos[K][number]>) =>
    set((s) => ({ [k]: (s[k] as { id: string }[]).map((x) => (x.id === id ? { ...x, ...p } : x)) }) as unknown as Partial<App>)
  const docDe = (id: string) => get().documentos.find((d) => d.id === id)
  const terceroDe = (nit: string) => get().terceros.find((t) => t.nit === nit)
  const empresaDe = (id: string) => get().empresas.find((e) => e.id === id)!
  const tareaA = (t: Tarea, estado: EstadoTarea, p: Partial<Tarea> = {}) => { if (puedePasar(t.estado, estado)) editar('tareas', t.id, { ...p, estado }) }
  const log = (empresaId: string, actor: Actor, accion: string, detalle: string) =>
    set((s) => ({ bitacora: [{ id: uid(), ts: ahora(), empresaId, actor, accion, detalle }, ...s.bitacora].slice(0, 500) }))

  // El Mini-PC es uno solo: las tareas web corren de a una y se cortan con su propio interruptor.
  const cortes = new Map<string, AbortController>()
  const tareaDe = (id: string) => get().tareas.find((x) => x.id === id)
  const siguienteWeb = () => {
    if (cortes.size || !get().permisos.navegacionReal || get().tareas.some(ocupaMiniPc)) return
    const t = get().tareas.filter((x) => x.real && x.estado === 'En espera').at(-1)
    if (t) void ejecutarWeb(t.id)
  }
  const anotarPaso = (id: string, p: Paso, extra: Partial<Tarea> = {}) => {
    const t = tareaDe(id)
    if (!t) return
    editar('tareas', id, { pasos: [...t.pasos, { ...p, ts: ahora() }], ...extra })
    log(t.empresaId, p.actor ?? 'IA', p.accion, `${p.url} · ${p.log}`)
  }
  const ejecutarWeb = async (id: string) => {
    const corte = new AbortController(), nav = useNavegador.getState
    cortes.set(id, corte)
    tareaA(tareaDe(id)!, 'Ejecutando')
    try {
      await conectar()
      const f = await correrWeb(tareaDe(id)!, corte.signal, {
        orden, estado: () => nav().estado, mostrar: (p) => nav().set(p), cursor: () => nav().cursor, ritmo: () => ritmoDe(get().velocidad),
        paso: (p, indice) => { if (!corte.signal.aborted) anotarPaso(id, { ...p, actor: 'IA' }, { indice, aprobado: undefined }) },
      })
      const t = tareaDe(id)
      if (corte.signal.aborted || !t) return
      tareaA(t, f.estado, { resultado: f.resultado || undefined, propuesta: f.propuesta, ...(f.estado === 'Pausado' ? { control: 'Humano' as const, estadoPrevio: 'Ejecutando' as const } : {}) })
    } catch (x) {
      const t = tareaDe(id)
      if (corte.signal.aborted || !t) return
      // Sin Chrome ni Edge, una lectura simple todavía se resuelve con el lector de texto del puente.
      if ((x as { codigo?: string }).codigo === 'SIN_NAVEGADOR' && t.tipo === 'navegar') return await leerSinNavegador(id, t.ref ?? '', corte.signal)
      const m = x instanceof Error ? x.message : 'Error de red.'
      anotarPaso(id, { accion: 'Error de navegación', url: limpiarUrl(nav().estado.url || t.ref || ''), log: m, bloques: [{ titulo: 'No se pudo completar el paso', texto: m, destacado: true }], cursor: [50, 45] })
      tareaA(tareaDe(id)!, 'Error', { resultado: m })
    } finally { cortes.delete(id); siguienteWeb() }
  }
  const leerSinNavegador = async (id: string, url: string, corte: AbortSignal) => {
    const fin = (estado: 'Completado' | 'Error', p: Paso) => { if (corte.aborted) return; anotarPaso(id, p); const t = tareaDe(id); if (t) tareaA(t, estado, { resultado: p.log }) }
    try {
      const p = await navegarReal(url)
      fin('Completado', { accion: 'Página leída (solo texto)', url: limpiarUrl(p.url), log: `${p.titulo || p.url} (HTTP ${p.estado})`, bloques: [{ titulo: 'Sin navegador instalado', texto: 'No encontré Chrome ni Edge: se leyó solo el texto de la página.' }, { titulo: p.titulo || p.url, texto: p.texto.slice(0, 4000), destacado: true }], cursor: [40, 30] })
    } catch (x) {
      const m = x instanceof Error ? x.message : 'Error de red.'
      fin('Error', { accion: 'Error de navegación', url: limpiarUrl(url), log: m, bloques: [{ titulo: 'No se pudo abrir la página', texto: m, destacado: true }], cursor: [50, 45] })
    }
  }

  /** Única puerta de entrada al libro: valida partida doble, cuentas y periodo. */
  const asentarEn = (empresaId: string, a: Parameters<Acciones['asentar']>[0]): ReturnType<Acciones['asentar']> => {
    const e = empresaDe(empresaId), lineas = a.lineas.filter((l) => l.debito || l.credito)
    const v = validarPartidaDoble(lineas, { fecha: a.fecha, bloqueadoHasta: e.bloqueadoHasta })
    if (!v.ok) return no(v.errores.join(' '))
    const usados = get().asientos.filter((x) => x.empresaId === empresaId && x.tipo === a.tipo).map((x) => Number(x.numero.split('-')[1]))
    const numero = `${a.tipo}-${String(Math.max(0, ...usados) + 1).padStart(4, '0')}`, id = uid()
    const nuevo: Asiento = { id, empresaId, tipo: a.tipo, numero, fecha: a.fecha, descripcion: a.descripcion, lineas, origen: a.actor === 'IA' ? 'IA' : 'Humano', documentoId: a.documentoId, reversaDe: a.reversaDe }
    set((s) => ({ asientos: [...s.asientos, nuevo] }))
    log(empresaId, a.actor ?? 'Humano', `Asiento ${numero}`, `${a.descripcion}. Débito = Crédito = ${v.debito.toLocaleString('es-CO')}`)
    return { ok: true, mensaje: `${numero} contabilizado.`, id }
  }

  return {
    ...inicial(),
    ajustar: (p) => {
      const antes = get().permisos.navegacionReal
      set(p)
      if (antes && p.permisos && !p.permisos.navegacionReal) {
        for (const t of get().tareas.filter((x) => x.real && !['Completado', 'Error'].includes(x.estado) && x.propuesta?.accion !== 'registrar_cufe')) { cortes.get(t.id)?.abort(); tareaA(t, 'Error', { resultado: 'Desactivaste la navegación real.' }); if (tareaDe(t.id)?.estado === 'Pausado') get().cancelarTarea(t.id) }
        desconectar()
      }
      if (!antes && p.permisos?.navegacionReal) siguienteWeb()
    },
    registrar: (accion, detalle, actor = 'Humano') => log(get().empresaId, actor, accion, detalle),
    asentar: (a) => asentarEn(get().empresaId, a),

    sugerir: (ids) => {
      let n = 0
      for (const id of ids) {
        const d = docDe(id)
        if (!d || d.estado === 'Aprobado / Causado' || d.estado === 'Rechazado') continue
        const s = sugerirCuenta(d, empresaDe(d.empresaId), terceroDe(d.terceroNit), get().reglas[d.empresaId] ?? [], get().documentos)
        editar('documentos', id, { ...s, estado: s.confianza >= 80 ? 'Sugerido por IA' : 'En revisión' })
        n++
      }
      if (n) log(get().empresaId, 'IA', 'Sugerencia PUC', `${cuantos(n, 'documento clasificado', 'documentos clasificados')}`)
      return n ? si(`${cuantos(n, 'documento clasificado', 'documentos clasificados')}.`) : no('No hay documentos por clasificar.')
    },
    cambiarCuenta: (id, cuenta) => {
      const d = docDe(id)
      if (!d || d.estado === 'Aprobado / Causado') return no('El documento ya está contabilizado.')
      if (!existeCuenta(cuenta)) return no(`La cuenta ${cuenta} no existe en el PUC.`)
      editar('documentos', id, { cuenta, confianza: 100, razon: 'Cuenta definida por el contador', estado: 'En revisión' })
      log(d.empresaId, 'Humano', 'Cambio de PUC', `${d.folio}: ${d.cuenta ?? 'sin cuenta'} → ${cuenta}`)
      return si(`Cuenta ${cuenta} asignada a ${d.folio}.`)
    },
    emitirAcuse: (id, actor = 'Humano') => {
      const d = docDe(id)
      if (!d || d.tipo !== 'compra') return no('El acuse aplica a facturas de compra.')
      editar('documentos', id, { radian: [...new Set([...d.radian, '030' as const, '032' as const])].sort() })
      log(d.empresaId, actor, 'Acuse RADIAN simulado', `${d.folio}: eventos 030 y 032. No se transmitió a la DIAN`)
      return si(`Acuses 030 y 032 de ${d.folio} registrados (simulado).`)
    },
    contabilizar: (id, actor = 'Humano') => {
      const d = docDe(id)
      if (!d) return no('Documento no encontrado.')
      if (d.estado === 'Aprobado / Causado') return no(`${d.folio} ya está contabilizado.`)
      if (d.estado === 'Rechazado') return no(`${d.folio} está rechazado.`)
      if (!d.cuenta) return no(`${d.folio} no tiene cuenta PUC.`)
      const e = empresaDe(d.empresaId), t = terceroDe(d.terceroNit)
      const criticos = auditarDocumento(d, e, t, get().documentos, get().fechaCorte).filter((h) => h.nivel === 'critico')
      if (criticos.length) return no(`${d.folio}: ${criticos.map((h) => h.mensaje).join(' ')}`)
      const tipo: TipoComprobante = { compra: 'FC', venta: 'FV', soporte: 'DS', nota_credito: 'NC', nota_debito: 'ND' }[d.tipo] as TipoComprobante
      const r = asentarEn(d.empresaId, { tipo, fecha: d.fecha, descripcion: `${d.folio} ${t?.nombre ?? ''}`.trim(), lineas: construirAsiento(d, e, t, d.cuenta).lineas, actor, documentoId: id })
      if (r.ok) editar('documentos', id, { estado: 'Aprobado / Causado', asientoId: r.id })
      return r.ok ? si(`${d.folio}: ${r.mensaje}`) : r
    },
    contabilizarLote: (ids, actor = 'Humano') => {
      const r = ids.map((id) => get().contabilizar(id, actor)), ok = r.filter((x) => x.ok).length
      const mal = r.filter((x) => !x.ok)
      return { ok: ok > 0, mensaje: `${ok} de ${ids.length} documentos contabilizados.${mal.length ? ` ${mal[0].mensaje}` : ''}` }
    },
    rechazar: (id, motivo) => {
      const d = docDe(id)
      if (!d || d.estado === 'Aprobado / Causado') return no('Reversa el asiento antes de rechazar.')
      editar('documentos', id, { estado: 'Rechazado', razon: motivo })
      log(d.empresaId, 'Humano', 'Documento rechazado', `${d.folio}: ${motivo}`)
      return si(`${d.folio} rechazado.`)
    },
    reabrir: (id) => {
      const d = docDe(id)
      if (d?.estado !== 'Rechazado') return no('Solo se reabren documentos rechazados.')
      editar('documentos', id, { estado: 'En revisión' })
      log(d.empresaId, 'Humano', 'Documento reabierto', d.folio)
      return si(`${d.folio} vuelve a revisión.`)
    },
    reversarAsiento: (id) => {
      const a = get().asientos.find((x) => x.id === id)
      if (!a || a.reversadoPor || a.reversaDe) return no('El asiento no se puede reversar.')
      if (get().movimientos.some((m) => m.asientoId === id)) return no('El asiento está conciliado. Deshaz el cruce primero.')
      const r = asentarEn(a.empresaId, { tipo: 'RV', fecha: a.fecha, descripcion: `Reversión de ${a.numero}`, lineas: reversar(a.lineas), reversaDe: id })
      if (!r.ok) return r
      editar('asientos', id, { reversadoPor: r.id })
      if (a.documentoId) editar('documentos', a.documentoId, { estado: 'En revisión', asientoId: undefined })
      return si(`${a.numero} reversado con ${r.mensaje}`)
    },
    importarXml: (archivos) => archivos.map(({ nombre, texto }) => {
      try {
        const e = empresaDe(get().empresaId), { doc, tercero, avisos } = leerUBL(texto, e.nit)
        // El XML completa el borrador que se leyó por CUFE.
        const borrador = get().documentos.find((d) => d.empresaId === e.id && d.origen === 'CUFE' && d.cufe === doc.cufe && d.estado !== 'Aprobado / Causado')
        if (get().documentos.some((d) => d.empresaId === e.id && d !== borrador && ((doc.cufe && d.cufe === doc.cufe) || (d.folio === doc.folio && d.terceroNit === doc.terceroNit && d.tipo === doc.tipo)))) return { nombre, ok: false, mensaje: `${doc.folio} ya estaba importado.` }
        if (!terceroDe(tercero.nit)) set((s) => ({ terceros: [...s.terceros, tercero] }))
        const d: Documento = { ...doc, id: uid(), empresaId: e.id, estado: 'Pendiente', centroCosto: 'Sede Principal', municipio: e.municipios[0]?.nombre }
        set((s) => ({ documentos: [d, ...s.documentos.filter((x) => x !== borrador)] }))
        log(e.id, 'Humano', borrador ? 'XML completó borrador CUFE' : 'XML importado', `${nombre} → ${d.folio}`)
        get().sugerir([d.id])
        return { nombre, ok: true, mensaje: [`${d.folio} importado.`, ...avisos].join(' ') }
      } catch (x) { return { nombre, ok: false, mensaje: x instanceof Error ? x.message : 'Error al leer el XML.' } }
    }),
    registrarLectura: (l, empresaId = get().empresaId, actor = 'Humano') => {
      try {
        const e = empresaDe(empresaId), previo = get().documentos.find((d) => d.empresaId === empresaId && d.cufe === l.cufe)
        if (previo) return { ...no(`${previo.folio} ya estaba registrado con ese CUFE.`), id: previo.id }
        const d: Documento = { ...borradorDeCufe(l, e.nit), id: uid(), empresaId, estado: 'En revisión', centroCosto: 'Sede Principal', municipio: e.municipios[0]?.nombre }
        set((s) => ({ documentos: [d, ...s.documentos] }))
        log(empresaId, actor, 'Borrador por CUFE', `${d.folio} · ${l.cufe.slice(0, 12)}… · falta ${d.faltantes!.join(', ')}`)
        get().sugerir([d.id])
        return { ...si(`${d.folio} quedó en revisión. Carga el XML para contabilizarlo.`), id: d.id }
      } catch (x) { return no(x instanceof Error ? x.message : 'No se pudo leer la consulta.') }
    },
    sincronizar: () => {
      const { empresaId, documentos, fechaCorte } = get()
      const n = documentos.filter((d) => d.empresaId === empresaId && d.folio.startsWith('SIM-')).length
      const p = PLANTILLAS_SYNC[n % PLANTILLAS_SYNC.length]
      const d = crearDocumento({ ...structuredClone(p), empresaId, tipo: 'compra', folio: `SIM-${String(n + 1).padStart(4, '0')}`, fecha: fechaCorte, municipio: empresaDe(empresaId).municipios[0]?.nombre })
      set((s) => ({ documentos: [d, ...s.documentos] }))
      log(empresaId, 'IA', 'Sincronización simulada', `Llegó ${d.folio}. No se consultó la DIAN`)
      return si(`Llegó ${d.folio} (simulado). Para datos reales, importa los XML.`)
    },

    conciliar: (movId, asientoId, confianza) => {
      const m = get().movimientos.find((x) => x.id === movId)
      if (!m || m.asientoId) return no('El movimiento ya está conciliado.')
      const b = empresaDe(m.empresaId).bancos.find((x) => x.id === m.cuentaBancoId)!
      const r = registrosDeCuenta(get().asientos.filter((a) => a.empresaId === m.empresaId), b, '0000').find((x) => x.asientoId === asientoId)
      if (!r || r.valor !== m.valor) return no('Los valores no coinciden: no se puede conciliar.')
      if (get().movimientos.some((x) => x.asientoId === asientoId && x.cuentaBancoId === m.cuentaBancoId)) return no('Ese registro ya está cruzado con otro movimiento.')
      editar('movimientos', movId, { asientoId, confianza })
      log(m.empresaId, 'Humano', 'Conciliación', `${m.descripcion} ↔ ${r.numero}`)
      return si(`${m.descripcion} conciliado con ${r.numero}.`)
    },
    desconciliar: (movId) => {
      const m = get().movimientos.find((x) => x.id === movId)
      if (!m?.asientoId) return
      editar('movimientos', movId, { asientoId: undefined, confianza: undefined })
      log(m.empresaId, 'Humano', 'Cruce deshecho', m.descripcion)
    },
    confirmarAltas: (bancoId, actor = 'Humano') => {
      const e = get().empresas.find((x) => x.bancos.some((b) => b.id === bancoId))!, b = e.bancos.find((x) => x.id === bancoId)!
      const movs = get().movimientos.filter((m) => m.cuentaBancoId === bancoId)
      const altos = cruzar(movs, registrosDeCuenta(get().asientos.filter((a) => a.empresaId === e.id), b, inicioDe(movs))).cruces.filter((c) => c.registro && !c.movimiento.asientoId && c.confianza >= ALTA_CONFIANZA)
      altos.forEach((c) => editar('movimientos', c.movimiento.id, { asientoId: c.registro!.asientoId, confianza: c.confianza }))
      if (altos.length) log(e.id, actor, 'Conciliación masiva', `${cuantos(altos.length, 'cruce', 'cruces')} de ${b.banco}`)
      return altos.length ? si(`${cuantos(altos.length, 'cruce confirmado', 'cruces confirmados')}.`) : no('No hay cruces de alta confianza por confirmar.')
    },
    causarGasto: (movId) => {
      const m = get().movimientos.find((x) => x.id === movId)
      if (!m || m.asientoId) return no('El movimiento ya está conciliado.')
      const lineas = asientoGastoBancario(m, empresaDe(m.empresaId).bancos.find((b) => b.id === m.cuentaBancoId)!)
      if (!lineas.length) return no('El movimiento no es una comisión ni GMF.')
      const r = asentarEn(m.empresaId, { tipo: 'NB', fecha: m.fecha, descripcion: m.descripcion, lineas })
      if (r.ok) editar('movimientos', movId, { asientoId: r.id, confianza: 100 })
      return r
    },
    importarExtracto: (bancoId, texto) => {
      const { filas, errores } = parseExtracto(texto), { empresaId, movimientos } = get()
      const clave = (m: Pick<MovimientoBanco, 'fecha' | 'descripcion' | 'referencia' | 'valor'>) => `${m.fecha}|${m.descripcion}|${m.referencia}|${m.valor}`
      const ya = new Set(movimientos.filter((m) => m.cuentaBancoId === bancoId).map(clave))
      const nuevas = filas.filter((f) => !ya.has(clave(f)))
      set((s) => ({ movimientos: [...s.movimientos, ...nuevas.map((f) => ({ ...f, id: uid(), empresaId, cuentaBancoId: bancoId }))] }))
      if (nuevas.length) log(empresaId, 'Humano', 'Extracto importado', `${cuantos(nuevas.length, 'movimiento', 'movimientos')}`)
      return { ok: nuevas.length > 0, mensaje: `${cuantos(nuevas.length, 'movimiento importado', 'movimientos importados')}.${filas.length - nuevas.length ? ` ${filas.length - nuevas.length} repetidos.` : ''}${errores.length ? ` ${errores.length} filas con error. ${errores[0]}` : ''}` }
    },

    contabilizarNomina: () => {
      const { empresaId, fechaCorte, empleados, asientos } = get(), mes = mesDe(fechaCorte)
      if (asientos.some((a) => a.empresaId === empresaId && a.tipo === 'NM' && mesDe(a.fecha) === mes && !a.reversadoPor)) return no(`La nómina de ${mes} ya está contabilizada.`)
      const emps = empleados.filter((e) => e.empresaId === empresaId)
      if (!emps.length) return no('No hay empleados activos.')
      return asentarEn(empresaId, { tipo: 'NM', fecha: finDeMes(mes), descripcion: `Nómina ${mes}`, lineas: asientoNomina(emps, empresaDe(empresaId)) })
    },
    editarEmpleado: (id, p) => set((s) => ({ empleados: s.empleados.map((e) => (e.id === id ? { ...e, ...p } : e)) })),
    emitirPos: (items, medio) => {
      const { empresaId, fechaCorte, documentos } = get(), e = empresaDe(empresaId), t = totalizarPos(items)
      if (!items.length || t.base <= 0) return no('Agrega al menos un producto.')
      if (t.exigeFactura) return no('Supera 5 UVT: emite factura electrónica con los datos del cliente.')
      const nuevos: Producto[] = []
      for (const i of items) { const p = salida(i.producto, i.cantidad); if (!p) return no(`Sin existencias suficientes de ${i.producto.nombre}.`); nuevos.push(p) }
      const folio = `POS-${String(documentos.filter((d) => d.empresaId === empresaId && d.origen === 'POS').length + 1).padStart(4, '0')}`
      const cuenta = cuentaIngreso(e), cuentaCosto = { 416505: '616505', 412005: '612005' }[cuenta] ?? '613595'
      const nit = '222222222222'
      const d = crearDocumento({ empresaId, tipo: 'venta', folio, fecha: fechaCorte, terceroNit: nit, formaPago: 'contado', origen: 'POS', cuenta, confianza: 100, lineas: items.map((i) => ({ descripcion: i.producto.nombre, cantidad: i.cantidad, valorUnitario: i.producto.precio, tarifaIva: i.producto.tarifaIva })) })
      const r = asentarEn(empresaId, { tipo: 'FV', fecha: fechaCorte, descripcion: `${folio} Consumidor final`, documentoId: d.id, lineas: [
        D(medio === 'efectivo' ? '110505' : e.bancos[0].cuentaPuc, d.total, folio, nit), C(cuenta, d.base, 'Venta POS', nit), C('240801', d.iva, 'IVA generado', nit, { base: d.base }), D(cuentaCosto, t.costo, 'Costo de ventas'), C('143505', t.costo, 'Salida de inventario')] })
      if (!r.ok) return r
      set((s) => ({ documentos: [{ ...d, estado: 'Aprobado / Causado', asientoId: r.id }, ...s.documentos], productos: s.productos.map((p) => nuevos.find((x) => x.id === p.id) ?? p) }))
      return si(`${folio} emitido (simulado) y contabilizado.`)
    },
    emitirOrden: (o) => {
      if (!o.ok) return no(`Falta: ${o.faltantes.join(', ')}.`)
      const { empresaId, fechaCorte, documentos } = get()
      if (!terceroDe(o.nit)) set((s) => ({ terceros: [...s.terceros, { nit: o.nit, dv: o.dv, nombre: o.cliente, tipo: 'juridica', regimen: 'No responsable', declarante: false, autorretenedor: false, servicioPublico: false, actividad: 'Creado por voz: completar RUT' }] }))
      const folio = `VOZ-${String(documentos.filter((d) => d.empresaId === empresaId && d.origen === 'VOZ').length + 1).padStart(4, '0')}`
      const d = crearDocumento({ empresaId, tipo: 'venta', folio, fecha: fechaCorte, terceroNit: o.nit, formaPago: o.diasPago ? 'credito' : 'contado', origen: 'VOZ', lineas: [{ descripcion: o.producto, cantidad: o.cantidad, valorUnitario: o.precio, tarifaIva: o.iva ? 19 : 0 }] })
      set((s) => ({ documentos: [d, ...s.documentos] }))
      get().sugerir([d.id])
      return si(`${folio} creada. Apruébala en Causación.`)
    },
    trasladarStock: (id, de, a, cantidad) => {
      const p = get().productos.find((x) => x.id === id), n = p && trasladar(p, de, a, cantidad)
      if (!n) return no('Traslado inválido: revisa bodegas y existencias.')
      editar('productos', id, n)
      log(p!.empresaId, 'Humano', 'Traslado de bodega', `${cantidad} × ${p!.nombre}: ${de} → ${a}`)
      return si('Traslado registrado.')
    },
    registrarImportacion: (productoId, bodega, cantidad, i) => {
      const p = get().productos.find((x) => x.id === productoId)
      if (!p || cantidad <= 0 || i.costoTotal <= 0) return no('Completa producto, cantidad y valores.')
      const r = asentarEn(p.empresaId, { tipo: 'IM', fecha: get().fechaCorte, descripcion: `Importación ${p.nombre} × ${cantidad}`, lineas: asientoImportacion(i) })
      if (r.ok) editar('productos', productoId, entradaPromedio(p, bodega, cantidad, i.costoUnitario))
      return r
    },
    depreciar: () => {
      const { empresaId, fechaCorte, activos } = get(), mes = mesDe(fechaCorte)
      const lista = activos.filter((a) => a.empresaId === empresaId && (a.ultimoMes ?? '') < mes)
      const lineas = asientoDepreciacion(lista)
      if (!lineas.length) return no(`La depreciación de ${mes} ya está registrada.`)
      const r = asentarEn(empresaId, { tipo: 'DP', fecha: finDeMes(mes), descripcion: `Depreciación ${mes}`, lineas })
      if (r.ok) set((s) => ({ activos: s.activos.map((a) => (lista.some((x) => x.id === a.id) ? { ...a, mesesDepreciados: a.mesesDepreciados + 1, ultimoMes: mes } : a)) }))
      return r
    },
    cerrarPeriodo: (hasta) => {
      const { empresaId } = get(), prev = empresaDe(empresaId).bloqueadoHasta
      set((s) => ({ empresas: s.empresas.map((e) => (e.id === empresaId ? { ...e, bloqueadoHasta: hasta } : e)) }))
      log(empresaId, 'Humano', 'Bloqueo por fecha', `${prev || 'sin bloqueo'} → ${hasta || 'sin bloqueo'}`)
      return si(hasta ? `Periodo bloqueado hasta ${hasta}.` : 'Bloqueo retirado.')
    },

    guardarRegla: (r) => {
      if (r.patron.trim().length < 3) return no('El patrón necesita al menos 3 caracteres.')
      if (!existeCuenta(r.cuenta)) return no(`La cuenta ${r.cuenta} no existe en el PUC.`)
      const { empresaId } = get()
      set((s) => ({ reglas: { ...s.reglas, [empresaId]: [...(s.reglas[empresaId] ?? []), { ...r, id: uid() }] } }))
      log(empresaId, 'Humano', 'Regla PUC creada', `"${r.patron}" → ${r.cuenta}`)
      const ids = get().documentos.filter((d) => d.empresaId === empresaId && ['Pendiente', 'Sugerido por IA', 'En revisión'].includes(d.estado) && d.razon !== 'Cuenta definida por el contador').map((d) => d.id)
      if (ids.length) get().sugerir(ids)
      return si('Regla guardada y aplicada a los pendientes.')
    },
    borrarRegla: (id) => set((s) => ({ reglas: { ...s.reglas, [s.empresaId]: s.reglas[s.empresaId].filter((r) => r.id !== id) } })),
    alternarConector: (id) => set((s) => ({ conectores: s.conectores.map((c) => (c.id === id ? { ...c, activo: !c.activo } : c)) })),

    crearTarea: (o) => {
      // Última defensa: un enlace con token de acceso nunca queda guardado en una tarea.
      const secreta = !!o.ref && traeCredenciales(o.ref), t = { ...o, titulo: ocultarSecretos(o.titulo), ref: secreta ? ocultarSecretos(o.ref!) : o.ref }, id = uid(), { empresaId, tareas } = get()
      const viva = tareas.find((x) => x.empresaId === empresaId && x.tipo === t.tipo && x.ref === t.ref && !['Completado', 'Error'].includes(x.estado))
      if (viva) return viva.id
      set((s) => ({ tareas: [{ ...t, id, empresaId, estado: 'En espera' as const, control: 'IA' as const, pasos: [], creada: ahora(), real: esWeb(t) }, ...s.tareas].slice(0, 60) }))
      log(empresaId, 'Humano', 'Tarea creada', t.titulo)
      if (esWeb(t) && secreta) {
        const m = 'La orden trae credenciales. El agente no las usa ni las guarda: abre tú la dirección en la barra del Mini-PC.'
        anotarPaso(id, { accion: 'Navegación bloqueada', url: '', log: m, bloques: [{ titulo: 'Orden con credenciales', texto: m, destacado: true }], cursor: [50, 45] })
        tareaA(tareaDe(id)!, 'Error', { resultado: m })
      } else if (esWeb(t)) void get().navegar(id)
      return id
    },
    tick: () => {
      const s = get(), cola = s.tareas.filter((t) => !t.real)
      const t = cola.find((x) => x.estado === 'Ejecutando') ?? cola.filter((x) => x.estado === 'En espera').at(-1)
      if (!t) return
      if (t.estado === 'En espera') return tareaA(t, 'Ejecutando')
      const a = avanzar(t, contexto(s, t.empresaId))
      const pasos = a.paso ? [...t.pasos, { ...a.paso, ts: ahora(), actor: 'IA' as const }] : t.pasos
      tareaA(t, a.estado, { pasos, propuesta: a.propuesta, resultado: a.resultado })
      if (a.paso) log(t.empresaId, 'IA', a.paso.accion, a.paso.log)
    },
    pausar: (id) => { const t = tareaDe(id); if (t && puedePasar(t.estado, 'Pausado')) { tareaA(t, 'Pausado', { estadoPrevio: t.estado }); cortes.get(id)?.abort(); log(t.empresaId, 'Humano', 'Agente en pausa', t.titulo) } },
    reanudar: (id) => {
      const t = tareaDe(id)
      if (t?.estado !== 'Pausado') return
      const previo = t.estadoPrevio ?? 'En espera'
      // Una tarea web vuelve a la fila y retoma desde el paso interrumpido.
      tareaA(t, t.real && previo === 'Ejecutando' ? 'En espera' : previo, { control: 'IA', estadoPrevio: undefined, ...(t.real ? { resultado: undefined } : {}) })
      log(t.empresaId, 'Humano', 'Control devuelto a la IA', t.titulo)
      if (t.real) siguienteWeb()
    },
    tomarControl: (id) => { get().pausar(id); const t = get().tareas.find((x) => x.id === id); if (t?.estado === 'Pausado') { editar('tareas', id, { control: 'Humano', aprobado: undefined }); log(t.empresaId, 'Humano', 'Tomó el control', t.titulo) } },
    pasoHumano: (id, texto) => {
      const t = get().tareas.find((x) => x.id === id)
      if (!t) return
      const p: Paso = { accion: 'Nota del contador', url: t.pasos.at(-1)?.url ?? 'nomiaudit://notas', log: texto, bloques: [{ titulo: 'Nota del contador', texto, destacado: true }], cursor: [50, 40], ts: ahora(), actor: 'Humano' }
      editar('tareas', id, { pasos: [...t.pasos, p] })
      log(t.empresaId, 'Humano', 'Nota en tarea', texto)
    },
    aprobar: (id) => {
      const t = get().tareas.find((x) => x.id === id)
      if (t?.estado !== 'Esperando aprobación' || !t.propuesta) return no('La tarea no espera aprobación.')
      if (t.propuesta.accion === 'continuar_web') {
        if (!get().permisos.navegacionReal) return no('Activa la navegación real para continuar.')
        log(t.empresaId, 'Humano', 'Aprobó al agente', t.propuesta.texto)
        tareaA(t, 'En espera', { aprobado: t.propuesta.clave, propuesta: undefined })
        siguienteWeb()
        return si('Aprobado. El agente continúa.')
      }
      let r: Resultado
      if (t.propuesta.accion === 'registrar_cufe') r = get().registrarLectura(t.propuesta.lectura!, t.empresaId, 'IA')
      else if (t.propuesta.accion === 'confirmar_cruces') r = get().confirmarAltas(t.ref!, 'IA')
      else {
        const d = docDe(t.ref!)
        if (d && !d.cuenta) get().sugerir([d.id])
        if (d && requiereAcuse(d)) get().emitirAcuse(d.id, 'IA')
        r = get().contabilizar(t.ref!, 'IA')
      }
      log(t.empresaId, 'Humano', r.ok ? 'Aprobó al agente' : 'Aprobación fallida', `${t.titulo}. ${r.mensaje}`)
      tareaA(t, r.ok ? 'Completado' : 'Error', { resultado: r.mensaje, propuesta: undefined })
      return r
    },
    rechazarTarea: (id) => {
      const t = get().tareas.find((x) => x.id === id)
      if (!t || t.estado !== 'Esperando aprobación') return
      tareaA(t, 'Completado', { resultado: 'Rechazado por el contador. No se registró nada.', propuesta: undefined })
      log(t.empresaId, 'Humano', 'Rechazó al agente', t.titulo)
      if (t.real) siguienteWeb()
    },
    cancelarTarea: (id) => {
      const t = tareaDe(id)
      if (t?.estado !== 'Pausado') return
      tareaA(t, 'Completado', { resultado: 'Descartada por el contador.', propuesta: undefined })
      log(t.empresaId, 'Humano', 'Tarea descartada', t.titulo)
      if (t.real) siguienteWeb()
    },
    anotarPagina: (l, tareaId) => {
      const url = limpiarUrl(l.url), titulo = l.titulo || url
      const p: Paso = { accion: 'Página leída', url, log: titulo, bloques: [{ titulo, texto: l.texto.trim().slice(0, 4000) || 'La página no tiene texto legible.', destacado: true }], cursor: [50, 45], ts: ahora(), actor: 'Humano' }
      if (tareaId && tareaDe(tareaId)) { anotarPaso(tareaId, p); return tareaId }
      const id = uid(), { empresaId } = get()
      set((s) => ({ tareas: [{ id, empresaId, tipo: 'navegar' as const, titulo: `Página: ${titulo}`.slice(0, 80), estado: 'Completado' as const, control: 'Humano' as const, pasos: [p], resultado: titulo, creada: ahora(), real: true }, ...s.tareas].slice(0, 60) }))
      log(empresaId, 'Humano', p.accion, `${url} · ${titulo}`)
      return id
    },
    navegar: async (id) => {
      const t = tareaDe(id)
      if (!t) return
      if (get().permisos.navegacionReal) return siguienteWeb()
      const m = 'La navegación real está desactivada. Actívala en la barra del Mini-PC.'
      anotarPaso(id, { accion: 'Navegación bloqueada', url: limpiarUrl(t.ref ?? ''), log: m, bloques: [{ titulo: 'Permiso requerido', texto: 'El Mini-PC está en modo simulación. Activa la navegación real para abrir páginas.', destacado: true }], cursor: [50, 45] })
      tareaA(tareaDe(id)!, 'Error', { resultado: m })
    },
    decir: (m) => set((s) => ({ chats: { ...s.chats, [s.empresaId]: [...(s.chats[s.empresaId] ?? []), m].slice(-40) } })),
    reiniciar: () => { for (const c of cortes.values()) c.abort(); if (get().permisos.navegacionReal) desconectar(); set((s) => ({ ...inicial(), tema: s.tema, modeloId: s.modeloId, modelosEditados: s.modelosEditados, velocidad: s.velocidad })) },
  }
}, {
  name: 'nomiaudit:v1', version: 1, migrate: () => inicial() as App,
  onRehydrateStorage: () => (s) => {
    // Una tarea web no retoma tras recargar: solo quedan las propuestas que ya no usan el navegador.
    const viva = (t: Tarea) => t.real && !['Completado', 'Error'].includes(t.estado) && t.propuesta?.accion !== 'registrar_cufe'
    if (s?.tareas.some(viva)) s.tareas = s.tareas.map((t) => (viva(t) ? { ...t, estado: 'Error', control: 'IA', propuesta: undefined, resultado: 'Interrumpida al recargar.' } : t))
  },
}))

export const inicioDe = (movs: MovimientoBanco[]) => `${movs.reduce((x, m) => (m.fecha < x ? m.fecha : x), '9999-12-31').slice(0, 7)}-01`

export const useEmpresa = () => useApp((s) => s.empresas.find((e) => e.id === s.empresaId)!)
export const useDocumentos = () => useApp(useShallow((s) => s.documentos.filter((d) => d.empresaId === s.empresaId)))
export const useAsientos = () => useApp(useShallow((s) => s.asientos.filter((a) => a.empresaId === s.empresaId)))
export const useMovimientos = () => useApp(useShallow((s) => s.movimientos.filter((m) => m.empresaId === s.empresaId)))
export const useTareas = () => useApp(useShallow((s) => s.tareas.filter((t) => t.empresaId === s.empresaId)))

export const pendiente = (d: Documento) => d.estado !== 'Aprobado / Causado' && d.estado !== 'Rechazado'
/** Listos para lote: confianza alta y sin hallazgos críticos. */
export const listosParaLote = (s: Pick<Datos, 'terceros' | 'fechaCorte'>, e: Empresa, docs: Documento[], minimo = 90) =>
  docs.filter((d) => pendiente(d) && d.cuenta && (d.confianza ?? 0) >= minimo && !tieneCriticos(auditarDocumento(d, e, s.terceros.find((t) => t.nit === d.terceroNit), docs, s.fechaCorte)))
