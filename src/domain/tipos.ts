export type Regimen = 'Común' | 'Simple' | 'Gran Contribuyente'
export type MarcoNiif = 'NIIF Plenas' | 'NIIF Pymes' | 'Microempresas'

export interface Municipio { nombre: string; tarifaIcaPorMil: number; participacion: number }

export interface CuentaBanco { id: string; banco: string; numero: string; cuentaPuc: string; saldoInicialExtracto: number }

export interface Empresa {
  id: string
  nombre: string
  nit: string
  dv: number
  regimen: Regimen
  marco: MarcoNiif
  actividad: string
  estado: 'Al día' | 'Con alertas'
  periodicidadIva: 'Bimestral' | 'Cuatrimestral' | 'Anual'
  /** Practica retención en la fuente a título de renta (los del Simple no, salvo laborales: art. 911 E.T.) */
  agenteRetencion: boolean
  practicaReteIca: boolean
  exoneradoParafiscales: boolean
  /** % autorretención especial de renta. Depende del CIIU: parámetro editable, valor de ejemplo. */
  tarifaAutorretencion: number
  municipios: Municipio[]
  bancos: CuentaBanco[]
  correoFacturas: string
  bloqueadoHasta: string
}

export interface Tercero {
  nit: string
  dv: number | null
  nombre: string
  tipo: 'juridica' | 'natural' | 'exterior'
  regimen: 'Común' | 'Simple' | 'Gran Contribuyente' | 'No responsable'
  declarante: boolean
  autorretenedor: boolean
  servicioPublico: boolean
  actividad: string
}

export type TipoDocumento = 'compra' | 'venta' | 'soporte' | 'nota_credito' | 'nota_debito'
export type EstadoDocumento = 'Pendiente' | 'Sugerido por IA' | 'En revisión' | 'Aprobado / Causado' | 'Rechazado'
export type EventoRadian = '030' | '031' | '032' | '033' | '034'
export type ConceptoRetencion = 'compras' | 'servicios' | 'honorarios' | 'arrendamiento_inmueble' | 'arrendamiento_mueble' | 'transporte_carga' | 'ninguna'

export interface LineaDocumento { descripcion: string; cantidad: number; valorUnitario: number; tarifaIva: number; codigo?: string; unidad?: string }

export interface ParteFiscal { nit: string; dv: string; nombre: string }
export interface TributoLeido { codigo: string; nombre: string; tarifa: number | null; base: number | null; valor: number }
/** Lo que trae el XML, en COP. `null` significa que el campo no viene: nunca se rellena con un supuesto. */
export interface DetalleFiscal {
  prefijo: string; numero: string; hora?: string
  codigoUnico: 'CUFE' | 'CUDE' | 'CUDS'
  /** 1 producción, 2 pruebas (habilitación) */
  ambiente?: string
  emisor: ParteFiscal; receptor: ParteFiscal
  subtotal: number | null; baseGravable: number | null; descuentos: number | null; cargos: number | null; anticipos: number | null
  impuestos: TributoLeido[]; retenciones: TributoLeido[]
  /** Factura que corrige una nota */
  referencia?: string
}

export interface Documento {
  id: string
  empresaId: string
  tipo: TipoDocumento
  /** Para notas crédito y débito: recibida (de proveedor) o emitida (a cliente) */
  sentido?: 'recibida' | 'emitida'
  folio: string
  fecha: string
  vence?: string
  formaPago: 'contado' | 'credito'
  terceroNit: string
  lineas: LineaDocumento[]
  base: number
  iva: number
  total: number
  moneda: 'COP' | 'USD'
  valorUsd?: number
  trm?: number
  cufe: string
  radian: EventoRadian[]
  estado: EstadoDocumento
  cuenta?: string
  confianza?: number
  razon?: string
  centroCosto: string
  municipio?: string
  asientoId?: string
  origen: 'DEMO' | 'XML' | 'POS' | 'VOZ' | 'CUFE'
  detalle?: DetalleFiscal
  /** Campos que el archivo o la consulta no traían */
  faltantes?: string[]
}

export interface LineaAsiento { cuenta: string; detalle: string; nit: string; debito: number; credito: number; centroCosto?: string; base?: number }

export type TipoComprobante = 'SI' | 'FC' | 'FV' | 'DS' | 'NC' | 'ND' | 'RC' | 'CE' | 'NB' | 'NM' | 'DP' | 'DC' | 'IM' | 'RV'

export interface Asiento {
  id: string
  empresaId: string
  tipo: TipoComprobante
  numero: string
  fecha: string
  descripcion: string
  lineas: LineaAsiento[]
  origen: 'DEMO' | 'IA' | 'Humano'
  documentoId?: string
  reversadoPor?: string
  reversaDe?: string
}

export interface MovimientoBanco {
  id: string
  empresaId: string
  cuentaBancoId: string
  fecha: string
  descripcion: string
  referencia: string
  valor: number
  asientoId?: string
  confianza?: number
}

export interface ReglaPuc { id: string; patron: string; cuenta: string; nota: string }

export interface Empleado { id: string; empresaId: string; nombre: string; documento: string; cargo: string; salario: number; dias: number; horasExtra: number; riesgo: 1 | 2 | 3 | 4 | 5 }

export interface Producto { id: string; empresaId: string; sku: string; nombre: string; precio: number; tarifaIva: number; costoPromedio: number; bodegas: Record<string, number> }

export interface ActivoFijo { id: string; empresaId: string; nombre: string; cuentaActivo: string; cuentaDepreciacion: string; cuentaGasto: string; costo: number; residual: number; vidaMeses: number; mesesDepreciados: number; ultimoMes?: string }

export interface UnidadPH { id: string; empresaId: string; unidad: string; propietario: string; coeficiente: number; saldoMora: number; mesesMora: number }

export interface EntradaBitacora { id: string; ts: string; empresaId: string; actor: 'IA' | 'Humano' | 'Sistema'; accion: string; detalle: string }
