/**
 * Máquina de estados del agente. Cada paso es una función pura del estado contable:
 * la navegación es simulada, pero las validaciones y cálculos son los reales de la app.
 */
import type { Asiento, Documento, Empresa, MovimientoBanco, ReglaPuc, Tercero } from '../domain/tipos'
import { auditarDocumento, construirAsiento, requiereAcuse, sugerirCuenta } from '../domain/causacion'
import { validarPartidaDoble } from '../domain/asientos'
import { ALTA_CONFIANZA, cruzar, registrosDeCuenta } from '../domain/conciliacion'
import { cuantos, cop } from '../domain/dinero'
import { calcularDV, formatoNit, validarNit } from '../domain/nit'
import { nombreCuenta } from '../domain/puc'
import { form300 } from '../domain/reportes'
import { periodoIva } from '../domain/calendario'
import { FUENTES, P } from '../domain/parametros'
import { fechaCO } from '../domain/fechas'
import { type LecturaCufe, cufesEn } from '../domain/entrada'
import { comoUrl, interpretarWeb } from './web'

export type EstadoTarea = 'En espera' | 'Ejecutando' | 'Esperando aprobación' | 'Pausado' | 'Completado' | 'Error'
export type TipoTarea = 'causar' | 'conciliar' | 'iva' | 'auditar' | 'buscar' | 'navegar' | 'web' | 'cufe'
/** Tareas que usan el navegador real compartido, una a la vez. */
export const esWeb = (t: { tipo: TipoTarea }) => t.tipo === 'navegar' || t.tipo === 'web' || t.tipo === 'cufe'

export interface Bloque { titulo: string; texto: string; enlace?: string; destacado?: boolean }
export interface Paso { accion: string; url: string; log: string; bloques: Bloque[]; cursor: [number, number]; ts?: string; actor?: 'IA' | 'Humano' }
export interface Propuesta { texto: string; accion: 'contabilizar' | 'confirmar_cruces' | 'continuar_web' | 'registrar_cufe'; /** Acción web exacta que se aprueba */ clave?: string; lectura?: LecturaCufe }
export interface Tarea {
  id: string; empresaId: string; tipo: TipoTarea; titulo: string; ref?: string
  estado: EstadoTarea; estadoPrevio?: EstadoTarea; control: 'IA' | 'Humano'
  pasos: Paso[]; propuesta?: Propuesta; resultado?: string; real?: boolean; creada: string
  /** Tareas web: paso por el que se reanuda y acción ya aprobada */
  indice?: number; aprobado?: string
}

export interface Contexto { empresa: Empresa; terceros: Tercero[]; documentos: Documento[]; asientos: Asiento[]; movimientos: MovimientoBanco[]; reglas: ReglaPuc[]; fechaCorte: string }
export interface Avance { paso?: Paso; estado: EstadoTarea; propuesta?: Propuesta; resultado?: string }

/** Tabla de transiciones permitidas. Cualquier otra se ignora. */
const TRANSICIONES: Record<EstadoTarea, EstadoTarea[]> = {
  'En espera': ['Ejecutando', 'Pausado', 'Error'],
  Ejecutando: ['Ejecutando', 'Esperando aprobación', 'Pausado', 'Completado', 'Error'],
  'Esperando aprobación': ['En espera', 'Completado', 'Pausado', 'Error'],
  Pausado: ['En espera', 'Ejecutando', 'Esperando aprobación', 'Completado'],
  Completado: [], Error: ['En espera'],
}
export const puedePasar = (de: EstadoTarea, a: EstadoTarea) => TRANSICIONES[de].includes(a)

const paso = (accion: string, url: string, log: string, bloques: Bloque[], cursor: [number, number]): Paso => ({ accion, url, log, bloques, cursor })
const error = (log: string, url = 'nomiaudit://error'): Avance => ({ estado: 'Error', resultado: log, paso: paso('Error', url, log, [{ titulo: 'No se pudo continuar', texto: log, destacado: true }], [50, 50]) })

export function avanzar(t: Tarea, c: Contexto): Avance {
  const n = t.pasos.filter((p) => p.actor !== 'Humano').length
  if (t.tipo === 'causar') return causar(t, c, n)
  if (t.tipo === 'conciliar') return conciliar(t, c, n)
  if (t.tipo === 'iva') return iva(c, n)
  if (t.tipo === 'auditar') return auditar(c, n)
  if (t.tipo === 'buscar') return buscar(t, n)
  return error('Tipo de tarea no soportado por el simulador.')
}

function causar(t: Tarea, c: Contexto, n: number): Avance {
  const d = c.documentos.find((x) => x.id === t.ref)
  if (!d) return error('El documento ya no existe.')
  if (d.estado === 'Aprobado / Causado') return { estado: 'Completado', resultado: `${d.folio} ya estaba contabilizado.` }
  if (d.estado === 'Rechazado') return error(`${d.folio} está rechazado. Reábrelo para causarlo.`)
  const ter = c.terceros.find((x) => x.nit === d.terceroNit), nombre = ter?.nombre ?? d.terceroNit
  if (n === 0) return { estado: 'Ejecutando', paso: paso('Leyendo documento', `sim://catalogo-dian/documento/${d.folio}`, `Leyendo ${d.folio} de ${nombre}`, [
    { titulo: `Factura electrónica ${d.folio}`, texto: `${nombre} · ${fechaCO(d.fecha)} · Total ${cop(d.total)}`, destacado: true },
    { titulo: 'Detalle', texto: d.lineas.map((l) => `${l.cantidad} × ${l.descripcion}`).join('. ') },
  ], [34, 26]) }
  if (n === 1) {
    if (ter?.tipo === 'exterior') return { estado: 'Ejecutando', paso: paso('Validando tercero', 'sim://terceros/exterior', `${nombre} es del exterior: no aplica DV`, [{ titulo: 'Proveedor del exterior', texto: 'Se causa con documento soporte. Revisa retención de los arts. 406 a 408 E.T.', destacado: true }], [42, 30]) }
    const dv = calcularDV(d.terceroNit)
    if (!ter || (ter.dv !== null && ter.dv !== dv)) return error(`El DV del NIT ${d.terceroNit} no es válido. Corrige el tercero antes de causar.`, 'sim://rut/consulta')
    return { estado: 'Ejecutando', paso: paso('Validando NIT', `sim://rut/consulta?nit=${d.terceroNit}`, `NIT ${formatoNit(d.terceroNit, dv)}: dígito de verificación correcto`, [
      { titulo: 'Verificación de NIT (módulo 11)', texto: `${nombre} · NIT ${formatoNit(d.terceroNit, dv)} · DV calculado ${dv}`, destacado: true },
      { titulo: 'Régimen registrado', texto: `${ter.regimen}${ter.autorretenedor ? ' · Autorretenedor' : ''}${ter.servicioPublico ? ' · Servicio público domiciliario' : ''}. El estado del RUT no se consultó en la DIAN.` },
    ], [58, 34]) }
  }
  const s = d.cuenta ? { cuenta: d.cuenta, confianza: d.confianza ?? 100, razon: d.razon ?? 'Cuenta definida por el contador' } : sugerirCuenta(d, c.empresa, ter, c.reglas, c.documentos)
  if (n === 2) return { estado: 'Ejecutando', paso: paso('Clasificando PUC', `sim://puc/buscar?q=${encodeURIComponent(d.lineas[0]?.descripcion ?? '')}`, `PUC ${s.cuenta} (${s.confianza}%)`, [
    { titulo: `${s.cuenta} ${nombreCuenta(s.cuenta)}`, texto: `${s.razon}. Confianza ${s.confianza}%.`, destacado: true },
  ], [28, 48]) }
  const { lineas, impuestos } = construirAsiento(d, c.empresa, ter, s.cuenta)
  if (n === 3) return { estado: 'Ejecutando', paso: paso('Calculando impuestos', 'nomiaudit://motor/impuestos', `Retefuente ${cop(impuestos.reteFuente)} · ReteIVA ${cop(impuestos.reteIva)} · ReteICA ${cop(impuestos.reteIca)}`, [
    { titulo: 'Liquidación', texto: `Base ${cop(impuestos.base)} · IVA ${cop(impuestos.iva)} · Neto ${cop(impuestos.neto)}`, destacado: true }, ...impuestos.notas.map((x) => ({ titulo: 'Regla aplicada', texto: x })),
  ], [66, 40]) }
  const v = validarPartidaDoble(lineas, { fecha: d.fecha, bloqueadoHasta: c.empresa.bloqueadoHasta })
  const crit = auditarDocumento({ ...d, confianza: s.confianza }, c.empresa, ter, c.documentos, c.fechaCorte).filter((h) => h.nivel === 'critico' && h.codigo !== 'RADIAN')
  if (!v.ok) return error(v.errores.join(' '))
  if (crit.length) return error(`Auditoría: ${crit.map((h) => h.mensaje).join(' ')}`)
  const acuse = requiereAcuse(d)
  return {
    estado: 'Esperando aprobación',
    propuesta: { accion: 'contabilizar', texto: `Asiento de ${d.folio} por ${cop(v.debito)}, cuadrado.${acuse ? ' Al aprobar se registran también los acuses 030 y 032 (simulados).' : ''}` },
    paso: paso('Listo para revisar', 'nomiaudit://asiento/propuesto', `Asiento cuadrado por ${cop(v.debito)}. Espera tu aprobación`, lineas.map((l) => ({ titulo: `${l.cuenta} ${nombreCuenta(l.cuenta)}`, texto: l.debito ? `Débito ${cop(l.debito)}` : `Crédito ${cop(l.credito)}` })), [72, 70]),
  }
}

function conciliar(t: Tarea, c: Contexto, n: number): Avance {
  const b = c.empresa.bancos.find((x) => x.id === t.ref) ?? c.empresa.bancos[0]
  const movs = c.movimientos.filter((m) => m.cuentaBancoId === b.id)
  if (!movs.length) return { estado: 'Completado', resultado: `${b.banco} no tiene movimientos en el extracto.`, paso: paso('Leyendo extracto', `sim://banco/${b.id}`, 'Extracto vacío', [], [40, 40]) }
  if (n === 0) return { estado: 'Ejecutando', paso: paso('Leyendo extracto', `sim://banco/${b.id}/extracto`, `${cuantos(movs.length, 'movimiento leído', 'movimientos leídos')} de ${b.banco}`, movs.slice(0, 6).map((m) => ({ titulo: m.descripcion, texto: `${fechaCO(m.fecha)} · ${cop(m.valor)}` })), [36, 32]) }
  const r = cruzar(movs, registrosDeCuenta(c.asientos, b, movs.reduce((x, m) => (m.fecha < x ? m.fecha : x), '9999')))
  const altos = r.cruces.filter((x) => x.registro && !x.movimiento.asientoId && x.confianza >= ALTA_CONFIANZA)
  if (n === 1) return { estado: 'Ejecutando', paso: paso('Cruzando con libros', 'nomiaudit://conciliacion', `${altos.length} cruces de alta confianza, ${r.cruces.filter((x) => !x.registro).length} sin registro`, r.cruces.slice(0, 6).map((x) => ({ titulo: x.movimiento.descripcion, texto: x.registro ? `${x.registro.numero} · ${x.confianza}%` : x.gasto ? `Sugerencia: ${x.gasto.nombre} (${x.gasto.cuenta})` : 'Sin registro contable', destacado: x.confianza >= ALTA_CONFIANZA })), [62, 46]) }
  if (!altos.length) return { estado: 'Completado', resultado: 'No hay cruces nuevos de alta confianza.' }
  return { estado: 'Esperando aprobación', propuesta: { accion: 'confirmar_cruces', texto: `Confirmar ${cuantos(altos.length, 'cruce', 'cruces')} de ${b.banco} con confianza de ${ALTA_CONFIANZA}% o más.` }, paso: paso('Listo para revisar', 'nomiaudit://conciliacion/propuesta', `${cuantos(altos.length, 'cruce', 'cruces')} esperan tu aprobación`, altos.map((x) => ({ titulo: x.movimiento.descripcion, texto: `${x.registro!.numero} · ${cop(x.movimiento.valor)} · ${x.confianza}%`, destacado: true })), [70, 66]) }
}

function iva(c: Contexto, n: number): Avance {
  const p = periodoIva(c.empresa.periodicidadIva, c.fechaCorte), f = form300(c.asientos, p)
  if (n === 0) return { estado: 'Ejecutando', paso: paso('Leyendo libro auxiliar', 'nomiaudit://libro/2408', `Movimientos de la 2408, ${p.texto}`, [{ titulo: 'IVA generado', texto: cop(f.ivaGenerado) }, { titulo: 'IVA descontable', texto: cop(f.ivaDescontable) }], [40, 38]) }
  const pend = c.documentos.filter((d) => d.estado !== 'Aprobado / Causado' && d.estado !== 'Rechazado' && d.iva > 0 && d.fecha >= p.desde && d.fecha <= p.hasta)
  const texto = `${f.saldoPagar ? `Saldo a pagar ${cop(f.saldoPagar)}` : `Saldo a favor ${cop(f.saldoFavor)}`}. ${pend.length ? `${pend.length} documentos con IVA siguen sin causar y pueden cambiarlo.` : 'No hay documentos con IVA pendientes.'}`
  return { estado: 'Completado', resultado: texto, paso: paso('Revisión terminada', 'nomiaudit://impuestos/300', texto, [{ titulo: `Borrador Form. 300 · ${p.texto}`, texto, destacado: true }, ...pend.slice(0, 5).map((d) => ({ titulo: d.folio, texto: `IVA pendiente ${cop(d.iva)}` }))], [56, 44]) }
}

function auditar(c: Contexto, n: number): Avance {
  const pend = c.documentos.filter((d) => d.estado !== 'Aprobado / Causado' && d.estado !== 'Rechazado')
  if (n === 0) return { estado: 'Ejecutando', paso: paso('Abriendo buzón', 'sim://buzon/documentos', `${cuantos(pend.length, 'documento', 'documentos')} por revisar`, pend.slice(0, 6).map((d) => ({ titulo: d.folio, texto: cop(d.total) })), [30, 30]) }
  const h = pend.flatMap((d) => auditarDocumento(d, c.empresa, c.terceros.find((t) => t.nit === d.terceroNit), c.documentos, c.fechaCorte).map((x) => ({ titulo: `${d.folio} · ${x.codigo}`, texto: x.mensaje, destacado: x.nivel === 'critico' })))
  const texto = h.length ? `${cuantos(h.filter((x) => x.destacado).length, 'hallazgo crítico', 'hallazgos críticos')} y ${cuantos(h.filter((x) => !x.destacado).length, 'aviso', 'avisos')} en ${cuantos(pend.length, 'documento', 'documentos')}.` : 'Sin hallazgos.'
  return { estado: 'Completado', resultado: texto, paso: paso('Auditoría terminada', 'nomiaudit://auditoria', texto, h, [60, 50]) }
}

const NORMAS: Bloque[] = [
  { titulo: 'Art. 392 E.T. Honorarios, comisiones, servicios y arrendamientos', texto: 'Fundamento de la retención en la fuente por estos conceptos.' },
  { titulo: 'Art. 437-2 E.T. Agentes de retención de IVA', texto: 'Quiénes practican ReteIVA, entre ellos los Grandes Contribuyentes.' },
  { titulo: 'Art. 476 E.T. Servicios excluidos de IVA', texto: 'Incluye salud, y computación en la nube, hosting y páginas web.' },
  { titulo: 'Art. 641 E.T. Extemporaneidad', texto: '5% por mes o fracción sobre el impuesto a cargo, sin superar el 100%.' },
  { titulo: 'Art. 635 E.T. Interés moratorio', texto: `Usura de consumo menos dos puntos. Tasa cargada: ${P.tasaMora}% E.A. (${P.tasaMoraPeriodo}).` },
  { titulo: 'Art. 911 E.T. Régimen Simple', texto: 'Sus contribuyentes no son sujetos ni agentes de retención de renta, salvo pagos laborales.' },
  { titulo: 'Art. 114-1 E.T. Exoneración de aportes', texto: 'Salud del empleador, SENA e ICBF por trabajadores que devenguen menos de 10 SMMLV.' },
  { titulo: 'Ley 675 de 2001. Propiedad horizontal', texto: 'Expensas comunes por coeficiente y fondo de imprevistos de al menos el 1%.' },
]
const limpiar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function buscarNormas(q: string): Bloque[] {
  const w = limpiar(q).split(/[^a-z0-9]+/).filter((x) => x.length > 2 && !/^(que|para|con|los|las|del|una|cual|como|tarifa|cuanto|esta|buscar)$/.test(x))
  const todo: Bloque[] = [...FUENTES.map((f) => ({ titulo: f.dato, texto: f.norma, enlace: f.url })), ...NORMAS]
  return todo.map((b) => ({ b, n: w.filter((x) => limpiar(`${b.titulo} ${b.texto}`).includes(x)).length })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 5).map((x) => x.b)
}

function buscar(t: Tarea, n: number): Avance {
  const q = t.ref ?? ''
  const nit = /\b\d[\d.]{6,13}\d(?:-\d)?\b/.exec(q)?.[0]
  if (n === 0) return { estado: 'Ejecutando', paso: paso('Buscando', `sim://normativa/buscar?q=${encodeURIComponent(q)}`, `Buscando "${q}" en la base local`, [{ titulo: 'Base normativa local', texto: 'Búsqueda sin conexión. Activa la navegación real para leer el portal oficial.' }], [38, 22]) }
  if (nit) {
    const v = validarNit(nit)
    const texto = v.nit ? `${v.mensaje} NIT ${formatoNit(v.nit, v.dv)}.` : v.mensaje
    return { estado: 'Completado', resultado: texto, paso: paso('NIT verificado', `sim://rut/consulta?nit=${v.nit}`, texto, [{ titulo: v.ok ? 'Dígito de verificación correcto' : 'NIT con error', texto: `${texto} Esta validación es matemática: no confirma el estado en la DIAN.`, destacado: true }], [52, 36]) }
  }
  const b = buscarNormas(q)
  const texto = b.length ? `${b.length} resultados en la base local.` : 'Sin resultados en la base local. Prueba con la navegación real en dian.gov.co.'
  return { estado: 'Completado', resultado: texto, paso: paso('Resultados', `sim://normativa/buscar?q=${encodeURIComponent(q)}`, texto, b.length ? b.map((x, i) => ({ ...x, destacado: i === 0 })) : [{ titulo: 'Sin resultados', texto }], [46, 40]) }
}

export interface Orden { tipo: TipoTarea; titulo: string; ref?: string }

/** Convierte una frase del contador en una tarea. Devuelve null si es una pregunta abierta. */
export function interpretar(texto: string, c: Contexto): Orden | null {
  const q = limpiar(texto)
  const cufe = cufesEn(texto)
  if (cufe.length === 1) {
    const d = c.documentos.find((x) => x.cufe.toLowerCase() === cufe[0])
    return d ? { tipo: 'causar', titulo: `Causar ${d.folio}`, ref: d.id } : { tipo: 'cufe', titulo: `Consultar CUFE ${cufe[0].slice(0, 12)}…`, ref: cufe[0] }
  }
  const web = interpretarWeb(texto)
  if (web?.length === 1 && web[0].a === 'ir') return { tipo: 'navegar', titulo: `Leer ${web[0].url}`, ref: web[0].url }
  if (web) return { tipo: 'web', titulo: texto.trim().length > 60 ? `${texto.trim().slice(0, 59)}…` : texto.trim(), ref: texto.trim() }
  const url = comoUrl(texto) ?? /https?:\/\/\S+/.exec(texto)?.[0]
  if (url) return { tipo: 'navegar', titulo: `Leer ${url}`, ref: url }
  const doc = c.documentos.filter((x) => q.includes(limpiar(x.folio))).sort((a, b) => b.folio.length - a.folio.length)[0]
  if (doc) return { tipo: 'causar', titulo: `Causar ${doc.folio}`, ref: doc.id }
  if (/concilia/.test(q)) { const b = c.empresa.bancos.find((x) => q.includes(limpiar(x.banco).split(' ').at(-1)!)) ?? c.empresa.bancos[0]; return { tipo: 'conciliar', titulo: `Conciliar ${b.banco}`, ref: b.id } }
  if (/audit|hallazgo|inconsisten/.test(q)) return { tipo: 'auditar', titulo: 'Auditar documentos pendientes' }
  if (/(revis|calcul|liquid|borrador|cuanto).*(iva|300)/.test(q)) return { tipo: 'iva', titulo: 'Revisar borrador Form. 300' }
  if (/\b\d[\d.]{6,13}\d(-\d)?\b/.test(texto)) return { tipo: 'buscar', titulo: 'Verificar NIT', ref: texto }
  if (/^(busca|buscar|consulta|consultar)\b/.test(q)) return { tipo: 'buscar', titulo: texto.slice(0, 60), ref: texto }
  return null
}
