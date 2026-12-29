/**
 * DATOS DEMO / MOCK. Empresas, terceros, NIT, saldos y movimientos ficticios.
 * Los asientos se generan con el mismo motor contable de la app, así que cuadran por construcción.
 */
import type { ActivoFijo, Asiento, Documento, Empleado, Empresa, LineaAsiento, LineaDocumento, MovimientoBanco, Producto, ReglaPuc, Tercero, TipoComprobante, UnidadPH } from '../domain/tipos'
import { C, D } from '../domain/asientos'
import { construirAsiento, cuentaIngreso, sugerirCuenta } from '../domain/causacion'
import { calcularDV } from '../domain/nit'
import { asientoNomina, resumenNomina } from '../domain/nomina'
import { asientoDepreciacion } from '../domain/operaciones'
import { saldoCuenta } from '../domain/reportes'
import { RETENCIONES } from '../domain/parametros'
import { finDeMes, sumarDias } from '../domain/fechas'

export const CORTE_DEMO = '2026-12-29'

/** Hash de ejemplo con forma de SHA-384. No es un CUFE real. */
export function cufeDemo(semilla: string): string {
  let h = 2166136261, s = ''
  for (let i = 0; s.length < 96; i++) {
    h = Math.imul(h ^ semilla.charCodeAt(i % semilla.length) ^ i, 16777619) >>> 0
    s += h.toString(16).padStart(8, '0')
  }
  return s.slice(0, 96)
}

const T = (nit: string, nombre: string, actividad: string, o: Partial<Tercero> = {}): Tercero => ({
  nit, dv: calcularDV(nit), nombre, actividad, tipo: 'juridica', regimen: 'Común', declarante: true, autorretenedor: false, servicioPublico: false, ...o,
})

export const TERCEROS: Tercero[] = [
  T('999000101', 'Energía Andina Demo S.A. ESP', 'Servicios públicos', { regimen: 'Gran Contribuyente', autorretenedor: true, servicioPublico: true }),
  T('999000102', 'Mayorista Ferretero Demo S.A.S.', 'Comercio al por mayor'),
  T('999000103', 'Logística Cordillera Demo S.A.S.', 'Transporte de carga'),
  T('999000104', 'Conexión Fibra Demo S.A.', 'Telecomunicaciones', { regimen: 'Gran Contribuyente', autorretenedor: true }),
  T('999000105', 'Inmobiliaria Sabana Demo S.A.S.', 'Arrendamiento de inmuebles'),
  T('999000106', 'Auditores Asociados Demo S.A.S.', 'Revisoría fiscal'),
  T('999000107', 'Papelería El Punto Demo', 'Comercio', { regimen: 'Simple' }),
  T('999000108', 'Eventos y Montajes Demo S.A.S.', 'Servicios diversos'),
  T('999000201', 'Almacenes Horizonte Demo S.A.', 'Grandes superficies', { regimen: 'Gran Contribuyente' }),
  T('999000202', 'Constructora Páramo Demo S.A.S.', 'Construcción'),
  T('999000203', 'Ferretería Central Demo S.A.S.', 'Comercio al detal', { regimen: 'Simple' }),
  T('999000301', 'Insumos Dentales Demo S.A.S.', 'Comercio de insumos'),
  T('999000302', 'Prepagada Salud Demo S.A.', 'Medicina prepagada', { regimen: 'Gran Contribuyente' }),
  T('999000401', 'Cooperativa Cafetera Demo', 'Comercio de café'),
  T('999000402', 'Tostadora Internacional Demo S.A.S.', 'Industria del café', { regimen: 'Gran Contribuyente' }),
  T('222222222222', 'Consumidor final', 'Varios', { tipo: 'natural', dv: null, regimen: 'No responsable', declarante: false }),
  T('EXT-001', 'Nimbus Cloud Demo Inc.', 'Computación en la nube', { tipo: 'exterior', dv: null }),
]

const E = (e: Omit<Empresa, 'dv' | 'estado' | 'bloqueadoHasta'>): Empresa => ({ ...e, dv: calcularDV(e.nit), estado: 'Al día', bloqueadoHasta: '2026-10-31' })

export const EMPRESAS: Empresa[] = [
  E({
    id: 'andina', nombre: 'Distribuidora Andina S.A.S.', nit: '901482310', regimen: 'Común', marco: 'NIIF Pymes', actividad: 'Comercio de ferretería', periodicidadIva: 'Bimestral',
    agenteRetencion: true, practicaReteIca: true, exoneradoParafiscales: true, tarifaAutorretencion: 1.1, correoFacturas: 'facturas@andina.demo',
    municipios: [{ nombre: 'Bogotá D.C.', tarifaIcaPorMil: 9.66, participacion: 0.7 }, { nombre: 'Medellín', tarifaIcaPorMil: 7, participacion: 0.3 }],
    bancos: [
      { id: 'a-bcol', banco: 'Bancolombia', numero: '402-88120', cuentaPuc: '11100501', saldoInicialExtracto: 0 },
      { id: 'a-dav', banco: 'Davivienda', numero: '0091-4421', cuentaPuc: '11100502', saldoInicialExtracto: 0 },
      { id: 'a-nequi', banco: 'Nequi Negocios', numero: '310-DEMO', cuentaPuc: '11100503', saldoInicialExtracto: 0 },
    ],
  }),
  E({
    id: 'dental', nombre: 'Clínica Dental El Poblado S.A.S.', nit: '900814220', regimen: 'Simple', marco: 'Microempresas', actividad: 'Servicios de salud dental', periodicidadIva: 'Anual',
    agenteRetencion: false, practicaReteIca: false, exoneradoParafiscales: true, tarifaAutorretencion: 0, correoFacturas: 'facturas@dental.demo',
    municipios: [{ nombre: 'Medellín', tarifaIcaPorMil: 5, participacion: 1 }],
    bancos: [
      { id: 'd-dav', banco: 'Davivienda', numero: '0455-1207', cuentaPuc: '11100501', saldoInicialExtracto: 0 },
      { id: 'd-bbva', banco: 'BBVA Colombia', numero: '8810-3302', cuentaPuc: '11100502', saldoInicialExtracto: 0 },
    ],
  }),
  E({
    id: 'cafe', nombre: 'Inversiones Café del Quindío Ltda.', nit: '890102441', regimen: 'Gran Contribuyente', marco: 'NIIF Plenas', actividad: 'Industria del café', periodicidadIva: 'Bimestral',
    agenteRetencion: true, practicaReteIca: false, exoneradoParafiscales: true, tarifaAutorretencion: 1.1, correoFacturas: 'facturas@cafe.demo',
    municipios: [{ nombre: 'Armenia', tarifaIcaPorMil: 6, participacion: 1 }],
    bancos: [
      { id: 'c-bog', banco: 'Banco de Bogotá', numero: '220-77410', cuentaPuc: '11100501', saldoInicialExtracto: 0 },
      { id: 'c-agr', banco: 'Banco Agrario', numero: '4540-9912', cuentaPuc: '11100502', saldoInicialExtracto: 0 },
    ],
  }),
]

export const REGLAS: Record<string, ReglaPuc[]> = {
  andina: [{ id: 'r1', patron: 'tornillería', cuenta: '143505', nota: 'Todo material de ferretería va a inventario' }],
  dental: [{ id: 'r2', patron: 'resina', cuenta: '616505', nota: 'Insumo clínico directo al costo del servicio' }],
  cafe: [{ id: 'r3', patron: 'café pergamino', cuenta: '143505', nota: 'Materia prima a inventario' }],
}

export const INSTRUCCIONES = `1. Verificar el RUT y el dígito de verificación antes de crear un tercero nuevo.
2. Calcular Retefuente desde 10 UVT en compras y 2 UVT en servicios (Decreto 572 de 2025), según la tabla vigente.
3. No contabilizar facturas a crédito sin acuse de recibo (eventos 030 y 032) en RADIAN.
4. Registrar el GMF (4x1000) en la cuenta PUC 511595.
5. Nunca inventar saldos, NIT ni resoluciones. Si falta un dato, pedirlo.`

export const EMPLEADOS: Empleado[] = [
  ['andina', 'Empleado Demo 01', 'Gerente comercial', 8_200_000, 0, 1], ['andina', 'Empleado Demo 02', 'Coordinadora contable', 4_600_000, 0, 1], ['andina', 'Empleado Demo 03', 'Vendedor', 2_400_000, 180_000, 1],
  ['andina', 'Empleado Demo 04', 'Bodeguero', 1_750_905, 210_000, 3], ['andina', 'Empleado Demo 05', 'Conductor', 1_950_000, 160_000, 4], ['andina', 'Empleado Demo 06', 'Auxiliar administrativo', 1_750_905, 0, 1],
  ['dental', 'Empleado Demo 07', 'Odontóloga', 5_800_000, 0, 2], ['dental', 'Empleado Demo 08', 'Auxiliar dental', 1_900_000, 90_000, 2], ['dental', 'Empleado Demo 09', 'Recepcionista', 1_750_905, 0, 1],
  ['cafe', 'Empleado Demo 10', 'Gerente de planta', 12_500_000, 0, 2], ['cafe', 'Empleado Demo 11', 'Catador', 5_200_000, 0, 2], ['cafe', 'Empleado Demo 12', 'Operario trilla', 1_850_000, 240_000, 3], ['cafe', 'Empleado Demo 13', 'Operario tostión', 1_850_000, 210_000, 3],
].map(([empresaId, nombre, cargo, salario, horasExtra, riesgo], i) => ({ id: `emp${i}`, empresaId, nombre, documento: `DEMO-${String(i + 1).padStart(4, '0')}`, cargo, salario, horasExtra, riesgo, dias: 30 }) as Empleado)

export const PRODUCTOS: Producto[] = [
  { id: 'p1', empresaId: 'andina', sku: 'TOR-014', nombre: 'Caja de tornillo 1/4', precio: 45_000, tarifaIva: 19, costoPromedio: 27_500, bodegas: { 'Bogotá Zona Franca': 820, 'Medellín': 310 } },
  { id: 'p2', empresaId: 'andina', sku: 'TAL-500', nombre: 'Taladro percutor 500W', precio: 268_000, tarifaIva: 19, costoPromedio: 174_000, bodegas: { 'Bogotá Zona Franca': 64, 'Medellín': 22 } },
  { id: 'p3', empresaId: 'andina', sku: 'PIN-GAL', nombre: 'Pintura vinilo galón', precio: 62_000, tarifaIva: 19, costoPromedio: 38_400, bodegas: { 'Bogotá Zona Franca': 240, 'Medellín': 0 } },
  { id: 'p4', empresaId: 'dental', sku: 'KIT-BLA', nombre: 'Kit blanqueamiento', precio: 190_000, tarifaIva: 19, costoPromedio: 98_000, bodegas: { 'Consultorio': 26 } },
  { id: 'p5', empresaId: 'cafe', sku: 'CAF-500', nombre: 'Café tostado 500 g', precio: 32_000, tarifaIva: 5, costoPromedio: 17_800, bodegas: { 'Armenia': 1450, 'Puerto Buenaventura': 600 } },
  { id: 'p6', empresaId: 'cafe', sku: 'CAF-KG', nombre: 'Café especial 1 kg', precio: 78_000, tarifaIva: 5, costoPromedio: 41_500, bodegas: { 'Armenia': 520, 'Puerto Buenaventura': 0 } },
]

const af = (empresaId: string, n: number, nombre: string, activo: string, dep: string, gasto: string, costo: number, vidaMeses: number, mesesDepreciados: number): ActivoFijo => ({ id: `af-${empresaId}-${n}`, empresaId, nombre, cuentaActivo: activo, cuentaDepreciacion: dep, cuentaGasto: gasto, costo, residual: 0, vidaMeses, mesesDepreciados })
const ACTIVOS_INICIO: ActivoFijo[] = [
  af('andina', 1, 'Camión de reparto', '154005', '159235', '516035', 126_000_000, 120, 24), af('andina', 2, 'Equipos de cómputo', '152805', '159220', '516020', 18_000_000, 36, 12),
  af('dental', 1, 'Unidad odontológica', '153205', '159225', '516025', 64_000_000, 96, 18), af('dental', 2, 'Muebles de consultorio', '152405', '159215', '516015', 15_600_000, 120, 18),
  af('cafe', 1, 'Trilladora', '152005', '159210', '516010', 240_000_000, 120, 36), af('cafe', 2, 'Bodega Armenia', '151605', '159205', '516005', 540_000_000, 540, 60),
]

export const UNIDADES_PH: UnidadPH[] = EMPRESAS.flatMap((e) => [
  ['Apto 101', 'Propietario Demo 1', 22.5, 0, 0], ['Apto 102', 'Propietario Demo 2', 22.5, 640_000, 2], ['Apto 201', 'Propietario Demo 3', 27.5, 0, 0], ['Local 1', 'Propietario Demo 4', 27.5, 1_180_000, 3],
].map(([unidad, propietario, coeficiente, saldoMora, mesesMora], i) => ({ id: `${e.id}-ph${i}`, empresaId: e.id, unidad, propietario, coeficiente, saldoMora, mesesMora }) as UnidadPH))

const L = (descripcion: string, cantidad: number, valorUnitario: number, tarifaIva: number): LineaDocumento => ({ descripcion, cantidad, valorUnitario, tarifaIva })

export function crearDocumento(o: Pick<Documento, 'empresaId' | 'tipo' | 'folio' | 'fecha' | 'terceroNit' | 'lineas'> & Partial<Documento>): Documento {
  const base = o.lineas.reduce((s, l) => s + Math.round(l.cantidad * l.valorUnitario), 0)
  const iva = o.lineas.reduce((s, l) => s + Math.round((l.cantidad * l.valorUnitario * l.tarifaIva) / 100), 0)
  return { id: `${o.empresaId}-${o.tipo}-${o.folio}`, base, iva, total: base + iva, moneda: 'COP', formaPago: 'credito', vence: sumarDias(o.fecha, 30), cufe: cufeDemo(`${o.empresaId}${o.folio}${o.fecha}`), radian: [], estado: 'Pendiente', centroCosto: 'Sede Principal', origen: 'DEMO', ...o }
}

type Plantilla = Omit<Parameters<typeof crearDocumento>[0], 'empresaId'> & { causado?: boolean; sinSugerencia?: boolean }
const ok = { radian: ['030', '032'] as Documento['radian'] }
const bog = { municipio: 'Bogotá D.C.' }

const DOCS: Record<string, Plantilla[]> = {
  andina: [
    { tipo: 'compra', folio: 'EA-3980', fecha: '2026-11-27', terceroNit: '999000101', lineas: [L('Energía eléctrica sede principal', 1, 2_710_300, 0)], ...ok, ...bog, causado: true },
    { tipo: 'compra', folio: 'MF-7702', fecha: '2026-12-04', terceroNit: '999000102', lineas: [L('Tornillería y fijaciones', 400, 27_000, 19)], ...ok, ...bog, causado: true },
    { tipo: 'compra', folio: 'EA-4021', fecha: '2026-12-28', terceroNit: '999000101', lineas: [L('Energía eléctrica sede principal', 1, 2_890_500, 0)], ...ok, ...bog },
    { tipo: 'compra', folio: 'MF-7741', fecha: '2026-12-22', terceroNit: '999000102', lineas: [L('Tornillería surtida caja x100', 320, 27_800, 19), L('Pintura vinilo galón (mercancía)', 60, 38_000, 19)], ...bog },
    { tipo: 'compra', folio: 'LC-0918', fecha: '2026-12-21', terceroNit: '999000103', lineas: [L('Flete Bogotá - Medellín', 1, 1_420_000, 0)], ...ok, ...bog },
    { tipo: 'compra', folio: 'CF-55120', fecha: '2026-12-20', terceroNit: '999000104', lineas: [L('Internet dedicado fibra 300 Mbps', 1, 389_000, 19)], ...ok, ...bog, centroCosto: 'Administración' },
    { tipo: 'compra', folio: 'IS-0231', fecha: '2026-12-01', terceroNit: '999000105', lineas: [L('Canon de arrendamiento bodega diciembre', 1, 6_800_000, 19)], ...ok, ...bog },
    { tipo: 'compra', folio: 'AA-0144', fecha: '2026-12-18', terceroNit: '999000106', lineas: [L('Honorarios revisoría fiscal diciembre', 1, 3_200_000, 19)], ...bog, centroCosto: 'Administración' },
    { tipo: 'compra', folio: 'PP-8812', fecha: '2026-12-15', terceroNit: '999000107', lineas: [L('Papelería y útiles de oficina', 1, 214_000, 19)], formaPago: 'contado', ...bog, sinSugerencia: true },
    { tipo: 'compra', folio: 'EM-0077', fecha: '2026-12-17', terceroNit: '999000108', lineas: [L('Montaje stand feria', 1, 1_900_000, 19)], ...ok, ...bog, centroCosto: 'Comercial' },
    { tipo: 'compra', folio: 'MF-7702-B', fecha: '2026-12-23', terceroNit: '999000102', lineas: [L('Tornillería y fijaciones', 100, 27_000, 19)], ...ok, ...bog, cufe: 'cufe-incompleto-demo' },
    { tipo: 'soporte', folio: 'DSE-0042', fecha: '2026-12-10', terceroNit: 'EXT-001', lineas: [L('Servidores en la nube (cloud, excluido de IVA)', 1, 1_617_000, 0)], moneda: 'USD', valorUsd: 420, trm: 3850 },
    { tipo: 'venta', folio: 'FV-8841', fecha: '2026-12-16', terceroNit: '999000201', lineas: [L('Taladro percutor 500W', 40, 268_000, 19)] },
    { tipo: 'venta', folio: 'FV-8842', fecha: '2026-12-19', terceroNit: '999000202', lineas: [L('Pintura vinilo galón', 85, 62_000, 19)] },
    { tipo: 'nota_credito', sentido: 'emitida', folio: 'NC-0120', fecha: '2026-12-20', terceroNit: '999000202', lineas: [L('Devolución pintura vinilo galón', 10, 62_000, 19)] },
    { tipo: 'nota_credito', sentido: 'recibida', folio: 'NCP-311', fecha: '2026-12-24', terceroNit: '999000102', lineas: [L('Descuento tornillería mercancía averiada', 1, 540_000, 19)] },
  ],
  dental: [
    { tipo: 'compra', folio: 'ID-2210', fecha: '2026-12-11', terceroNit: '999000301', lineas: [L('Resina compuesta y adhesivos', 12, 186_000, 19)], ...ok, municipio: 'Medellín' },
    { tipo: 'compra', folio: 'EA-9914', fecha: '2026-12-22', terceroNit: '999000101', lineas: [L('Energía eléctrica consultorio', 1, 684_200, 0)], ...ok, municipio: 'Medellín' },
    { tipo: 'compra', folio: 'IS-0452', fecha: '2026-12-02', terceroNit: '999000105', lineas: [L('Arrendamiento consultorio diciembre', 1, 3_900_000, 19)], municipio: 'Medellín' },
    { tipo: 'venta', folio: 'CD-1207', fecha: '2026-12-18', terceroNit: '999000302', lineas: [L('Tratamientos odontológicos (excluidos de IVA)', 1, 7_450_000, 0)] },
  ],
  cafe: [
    { tipo: 'compra', folio: 'CC-6610', fecha: '2026-12-14', terceroNit: '999000401', lineas: [L('Café pergamino seco kg', 1800, 24_500, 0)], ...ok, municipio: 'Armenia' },
    { tipo: 'compra', folio: 'LC-0944', fecha: '2026-12-19', terceroNit: '999000103', lineas: [L('Transporte de carga a puerto', 1, 3_650_000, 0)], ...ok, municipio: 'Armenia' },
    { tipo: 'compra', folio: 'EM-0091', fecha: '2026-12-16', terceroNit: '999000108', lineas: [L('Publicidad y pauta digital', 1, 4_200_000, 19)], municipio: 'Armenia' },
    { tipo: 'compra', folio: 'AA-0158', fecha: '2026-12-20', terceroNit: '999000106', lineas: [L('Asesoría jurídica contrato exportación', 1, 5_600_000, 19)], ...ok, municipio: 'Armenia' },
    { tipo: 'venta', folio: 'CQ-3305', fecha: '2026-12-15', terceroNit: '999000402', lineas: [L('Café tostado 500 g', 1200, 32_000, 5)] },
  ],
}

/** Plantillas que llegan al pulsar "Sincronizar DIAN" en modo simulación. */
export const PLANTILLAS_SYNC: Pick<Documento, 'terceroNit' | 'lineas' | 'radian'>[] = [
  { terceroNit: '999000104', lineas: [L('Internet y telefonía sedes', 1, 412_000, 19)], radian: ['030', '032'] },
  { terceroNit: '999000103', lineas: [L('Flete nacional de mercancía', 1, 980_000, 0)], radian: [] },
  { terceroNit: '999000107', lineas: [L('Tóner y papelería', 2, 168_000, 19)], radian: ['030', '032'] },
  { terceroNit: '999000108', lineas: [L('Mantenimiento equipo de cómputo', 1, 640_000, 19)], radian: ['030'] },
]

interface Perfil { ventas: number[]; iva: number; costo: number; proveedor: string; clientes: string[]; bancos: [number, number, number]; capital: number; cartera: number; inventario: number; arriendo: number; ventaDic: number }
const PERFIL: Record<string, Perfil> = {
  andina: { ventas: [118, 126, 134, 122, 141], iva: 19, costo: 0.62, proveedor: '999000102', clientes: ['999000201', '999000202', '999000203'], bancos: [68, 34, 6], capital: 320, cartera: 28, inventario: 84, arriendo: 6.8, ventaDic: 96 },
  dental: { ventas: [48, 51, 47, 53, 56], iva: 0, costo: 0.24, proveedor: '999000301', clientes: ['999000302', '222222222222'], bancos: [21, 12, 0], capital: 70, cartera: 7, inventario: 6, arriendo: 3.9, ventaDic: 44 },
  cafe: { ventas: [286, 304, 341, 322, 365], iva: 5, costo: 0.66, proveedor: '999000401', clientes: ['999000402', '999000201'], bancos: [160, 88, 0], capital: 780, cartera: 96, inventario: 190, arriendo: 0, ventaDic: 268 },
}
const M = 1_000_000

function generar(e: Empresa) {
  const p = PERFIL[e.id], asientos: Asiento[] = [], emps = EMPLEADOS.filter((x) => x.empresaId === e.id)
  const activos = ACTIVOS_INICIO.filter((a) => a.empresaId === e.id).map((a) => ({ ...a }))
  const [b1, b2 = b1, b3] = e.bancos.map((b) => b.cuentaPuc)
  const n: Partial<Record<TipoComprobante, number>> = {}
  const add = (tipo: TipoComprobante, fecha: string, descripcion: string, lineas: LineaAsiento[]) => {
    n[tipo] = (n[tipo] ?? 0) + 1
    const a: Asiento = { id: `${e.id}-${tipo}-${n[tipo]}`, empresaId: e.id, tipo, numero: `${tipo}-${String(n[tipo]).padStart(4, '0')}`, fecha, descripcion, lineas: lineas.filter((l) => l.debito || l.credito), origen: 'DEMO' }
    asientos.push(a)
    return a
  }

  const activo = [D(b1, p.bancos[0] * M, 'Saldo inicial'), D(b2, p.bancos[1] * M, 'Saldo inicial'), ...(b3 ? [D(b3, p.bancos[2] * M, 'Saldo inicial')] : []), D('130505', p.cartera * M, 'Cartera inicial', p.clientes[0]), D('143505', p.inventario * M, 'Inventario inicial'), ...activos.map((a) => D(a.cuentaActivo, a.costo, a.nombre))]
  const dep = activos.map((a) => C(a.cuentaDepreciacion, Math.round((a.costo - a.residual) / a.vidaMeses) * a.mesesDepreciados, a.nombre))
  const falta = activo.reduce((s, l) => s + l.debito, 0) - dep.reduce((s, l) => s + l.credito, 0) - p.capital * M
  add('SI', '2026-07-01', 'Saldos iniciales DEMO', [...activo, ...dep, C('311505', p.capital * M, 'Aportes sociales'), falta >= 0 ? C('370505', falta, 'Utilidades acumuladas') : D('370505', -falta, 'Pérdidas acumuladas')])

  const venta = (fecha: string, base: number, cliente: string, cuentaCobro: string, texto: string) => {
    const iva = Math.round((base * p.iva) / 100), auto = Math.round((base * e.tarifaAutorretencion) / 100)
    add('FV', fecha, texto, [D(cuentaCobro, base + iva, texto, cliente), C(cuentaIngreso(e), base, 'Ventas del periodo', cliente, { centroCosto: 'Comercial' }), C('240801', iva, 'IVA generado', cliente, { base }), D('135515', auto, 'Autorretención de renta'), C('236575', auto, 'Autorretención de renta', '', { base })])
  }
  const meses = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11']
  let ivaGen = 0, ivaDes = 0, retePrev: LineaAsiento[] = []
  meses.forEach((mes, i) => {
    const total = p.ventas[i] * M
    if (retePrev.length) {
      const v = retePrev.reduce((s, l) => s + l.debito, 0)
      add('CE', `${mes}-14`, 'Pago Form. 350 mes anterior DEMO', [...retePrev, C(b1, v, 'Pago retención')])
    }
    const partes = p.clientes.map((c, k) => [c, k === p.clientes.length - 1 ? total - Math.floor(total / p.clientes.length) * k : Math.floor(total / p.clientes.length)] as const)
    partes.forEach(([c, base], k) => venta(`${mes}-${10 + k * 7}`, base, c, k % 2 ? b2 : b1, `Ventas ${mes} DEMO`))
    ivaGen += partes.reduce((s, [, b]) => s + Math.round((b * p.iva) / 100), 0)
    const compra = Math.round(total * p.costo), exenta = e.id === 'cafe', ivaC = exenta ? 0 : Math.round(compra * 0.19)
    const ret = e.agenteRetencion ? Math.round((compra * RETENCIONES.compras.declarante) / 100) : 0
    add('FC', `${mes}-08`, `Compra de mercancía ${mes} DEMO`, [D('143505', compra, 'Mercancía', p.proveedor), D('240810', ivaC, 'IVA descontable', p.proveedor, { base: compra }), C('236540', ret, 'Retefuente compras 2,5%', p.proveedor, { base: compra }), C('220505', compra + ivaC - ret, 'Proveedor', p.proveedor)])
    add('CE', `${mes}-24`, `Pago proveedor ${mes} DEMO`, [D('220505', compra + ivaC - ret, 'Proveedor', p.proveedor), C(b1, Math.ceil((compra + ivaC - ret) / 2), 'Transferencia'), C(b2, Math.floor((compra + ivaC - ret) / 2), 'Transferencia')])
    const cuentaCosto = e.id === 'dental' ? '616505' : e.id === 'cafe' ? '612005' : '613595'
    add('NB', `${mes}-28`, `Costo de ventas ${mes} DEMO`, [D(cuentaCosto, Math.round(total * p.costo), 'Costo de ventas'), C('143505', Math.round(total * p.costo), 'Salida de inventario')])
    let ivaA = 0, retA = 0
    if (p.arriendo) {
      const b = p.arriendo * M
      ivaA = Math.round(b * 0.19); retA = e.agenteRetencion ? Math.round(b * 0.035) : 0
      add('FC', `${mes}-02`, `Arrendamiento ${mes} DEMO`, [D('512010', b, 'Canon mensual', '999000105', { centroCosto: 'Sede Principal' }), D('240810', ivaA, 'IVA descontable', '999000105', { base: b }), C('236530', retA, 'Retefuente arrendamiento 3,5%', '999000105', { base: b }), C('233540', b + ivaA - retA, 'Arrendador', '999000105')])
      add('CE', `${mes}-05`, `Pago arrendamiento ${mes} DEMO`, [D('233540', b + ivaA - retA, 'Arrendador', '999000105'), C(b2, b + ivaA - retA, 'Transferencia')])
    }
    ivaDes += ivaC + ivaA
    add('NM', `${mes}-30`, `Nómina ${mes} DEMO`, asientoNomina(emps, e))
    const nom = resumenNomina(emps, e)
    add('CE', `${mes}-30`, `Pago nómina y PILA ${mes} DEMO`, [
      D('250505', nom.neto, 'Nómina'), D('237005', nom.salud, 'EPS'), D('238030', nom.pension, 'Pensión'), D('237006', nom.arl, 'ARL'), D('237010', nom.caja + nom.parafiscales, 'Caja y parafiscales'), C(b1, nom.neto + nom.pila, 'Dispersión de nómina y PILA')])
    add('DP', finDeMes(mes), `Depreciación ${mes} DEMO`, asientoDepreciacion(activos))
    activos.forEach((a) => { a.mesesDepreciados++; a.ultimoMes = mes })
    const auto = partes.reduce((s, [, b]) => s + Math.round((b * e.tarifaAutorretencion) / 100), 0)
    retePrev = [D('236540', ret, 'Retefuente compras'), D('236530', retA, 'Retefuente arrendamientos'), D('236575', auto, 'Autorretenciones')].filter((l) => l.debito)
    if (e.periodicidadIva === 'Bimestral' && i % 2 === 1) {
      const neto = ivaGen - ivaDes
      add('CE', finDeMes(mes), 'Liquidación y pago Form. 300 DEMO', [D('240801', ivaGen, 'IVA generado'), C('240810', ivaDes, 'IVA descontable'), neto >= 0 ? C(b1, neto, 'Pago IVA') : D('240895', -neto, 'Saldo a favor')])
      ivaGen = 0; ivaDes = 0
    }
  })

  const bancos = e.bancos.map((b) => ({ ...b, saldoInicialExtracto: saldoCuenta(asientos, b.cuentaPuc) }))

  // Diciembre: cada asiento con banco tiene (o no) su espejo en el extracto.
  const movs: MovimientoBanco[] = []
  const mov = (banco: number, fecha: string, descripcion: string, referencia: string, valor: number) => movs.push({ id: `${e.id}-m${movs.length + 1}`, empresaId: e.id, cuentaBancoId: bancos[banco].id, fecha, descripcion, referencia, valor })
  venta('2026-12-12', p.ventaDic * M, p.clientes[0], '130505', 'Ventas a crédito diciembre DEMO')
  add('NB', '2026-12-28', 'Costo de ventas diciembre DEMO', [D(e.id === 'dental' ? '616505' : e.id === 'cafe' ? '612005' : '613595', Math.round(p.ventaDic * M * p.costo), 'Costo de ventas'), C('143505', Math.round(p.ventaDic * M * p.costo), 'Salida de inventario')])
  const nombre = (nit: string) => TERCEROS.find((t) => t.nit === nit)!.nombre
  const k = p.ventaDic / 96
  const recaudo = (banco: number, dia: number, diaBanco: number, cliente: string, valor: number, ref: string) => {
    add('RC', `2026-12-${dia}`, `Recibo de caja ${nombre(cliente)} ref ${ref}`, [D(bancos[banco].cuentaPuc, valor, `Recaudo ${nombre(cliente)}`), C('130505', valor, 'Abono cartera', cliente)])
    mov(banco, `2026-12-${diaBanco}`, `PAGO PSE ${nombre(cliente).toUpperCase()}`, ref, valor)
  }
  const r100 = (v: number) => Math.round(v / 100) * 100
  recaudo(0, 14, 14, p.clientes[0], r100(14_280_000 * k), '904821')
  recaudo(0, 21, 22, p.clientes[0], r100(9_640_000 * k), '905177')
  recaudo(1, 18, 18, p.clientes[0], r100(11_900_000 * k), '330914')
  const flete = r100(1_420_000 * k)
  add('CE', '2026-12-17', 'Comprobante de egreso Logística Cordillera Demo', [D('513550', flete, 'Fletes'), C(bancos[0].cuentaPuc, flete, 'Transferencia ACH')])
  mov(0, '2026-12-18', 'TRANSF ACH LOGISTICA CORDILLERA', '118402', -flete)
  add('CE', '2026-12-28', 'Cheque girado Papelería El Punto Demo', [D('519530', r100(380_000 * k), 'Papelería'), C(bancos[0].cuentaPuc, r100(380_000 * k), 'Cheque 0091')]) // sin cobrar en banco
  mov(0, '2026-12-24', 'COBRO GMF 4X1000', 'ND-GMF', -r100(96_400 * k))
  mov(0, '2026-12-24', 'CUOTA DE MANEJO CUENTA', 'ND-CM', -38_900)
  mov(0, '2026-12-26', 'CONSIGNACION EFECTIVO SIN IDENTIFICAR', '771203', r100(1_250_000 * k))
  mov(1, '2026-12-23', 'COMISION TRANSACCION ACH', 'ND-ACH', -12_600)

  const documentos: Documento[] = []
  for (const { causado, sinSugerencia, ...pl } of DOCS[e.id]) {
    const d = crearDocumento({ ...pl, empresaId: e.id })
    const t = TERCEROS.find((x) => x.nit === d.terceroNit)
    if (!sinSugerencia) {
      const s = sugerirCuenta(d, e, t, REGLAS[e.id], documentos)
      Object.assign(d, s, { estado: s.confianza >= 80 ? 'Sugerido por IA' : 'En revisión' })
    }
    if (causado) {
      const a = add('FC', d.fecha, `${d.folio} ${t!.nombre}`, construirAsiento(d, e, t, d.cuenta!).lineas)
      a.documentoId = d.id
      Object.assign(d, { estado: 'Aprobado / Causado', asientoId: a.id })
    }
    documentos.push(d)
  }
  return { empresa: { ...e, bancos }, asientos, movs, documentos, activos }
}

export function datosDemo() {
  const g = EMPRESAS.map(generar)
  return {
    empresas: g.map((x) => x.empresa), asientos: g.flatMap((x) => x.asientos), movimientos: g.flatMap((x) => x.movs), documentos: g.flatMap((x) => x.documentos), activos: g.flatMap((x) => x.activos),
    terceros: structuredClone(TERCEROS), reglas: structuredClone(REGLAS), empleados: structuredClone(EMPLEADOS), productos: structuredClone(PRODUCTOS), unidadesPH: structuredClone(UNIDADES_PH), instrucciones: INSTRUCCIONES,
  }
}
