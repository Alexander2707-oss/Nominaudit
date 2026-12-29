import type { ConceptoRetencion } from './tipos'

/**
 * Parámetros tributarios y laborales 2026, consultados el 29/12/2026.
 * Son la única fuente de cifras normativas de la app: actualízalos aquí al cambiar de vigencia.
 */
export const P = {
  ano: 2026,
  uvt: 52_374, // Resolución DIAN 000238 del 15/12/2025
  smmlv: 1_750_905, // Decretos 1469 de 2025 y 0159 de 2026
  auxTransporte: 249_095, // Decreto 1470 de 2025
  tasaMora: 27.27, // % E.A. diciembre 2026: usura consumo menos 2 puntos (art. 635 E.T.)
  tasaMoraPeriodo: 'diciembre 2026',
  gmf: 0.004,
  sancionMinimaUvt: 10, // art. 639 E.T.
  topePosUvt: 5, // tiquete POS: por encima se exige factura electrónica
  reteIvaTarifa: 0.15, // art. 437-1 E.T.
  cuantiaMenorUvt: 3, // exógena, NIT 222222222
}

export const enUvt = (uvt: number) => Math.round(uvt * P.uvt)
/** La sanción mínima se aproxima al múltiplo de mil más cercano: 10 UVT = $524.000. */
export const sancionMinima = () => Math.round(enUvt(P.sancionMinimaUvt) / 1000) * 1000

export interface TarifaRetencion { nombre: string; baseUvt: number; declarante: number; noDeclarante: number; cuentaPuc: string; concepto1001: string }

/** Bases del Decreto 572 de 2025 (10 UVT compras, 2 UVT servicios): estuvieron suspendidas entre mayo y junio de 2026 y volvieron a regir. */
export const RETENCIONES: Record<Exclude<ConceptoRetencion, 'ninguna'>, TarifaRetencion> = {
  compras: { nombre: 'Compras generales', baseUvt: 10, declarante: 2.5, noDeclarante: 3.5, cuentaPuc: '236540', concepto1001: '5007' },
  servicios: { nombre: 'Servicios generales', baseUvt: 2, declarante: 4, noDeclarante: 6, cuentaPuc: '236525', concepto1001: '5004' },
  honorarios: { nombre: 'Honorarios', baseUvt: 0, declarante: 11, noDeclarante: 10, cuentaPuc: '236515', concepto1001: '5002' },
  arrendamiento_inmueble: { nombre: 'Arrendamiento de inmuebles', baseUvt: 10, declarante: 3.5, noDeclarante: 3.5, cuentaPuc: '236530', concepto1001: '5005' },
  arrendamiento_mueble: { nombre: 'Arrendamiento de muebles', baseUvt: 0, declarante: 4, noDeclarante: 4, cuentaPuc: '236530', concepto1001: '5005' },
  transporte_carga: { nombre: 'Transporte de carga', baseUvt: 2, declarante: 1, noDeclarante: 1, cuentaPuc: '236525', concepto1001: '5004' },
}

/** Tope mínimo para ReteICA por tipo de operación (referencia Bogotá). */
export const BASE_RETEICA_UVT = { servicios: 4, compras: 27 }

export const ARL: Record<number, number> = { 1: 0.522, 2: 1.044, 3: 2.436, 4: 4.35, 5: 6.96 }

export const FUENTES = [
  { dato: 'UVT 2026: $52.374', norma: 'Resolución DIAN 000238 de 2025', url: 'https://normograma.dian.gov.co/dian/compilacion/docs/resolucion_dian_0238_2025.htm' },
  { dato: 'SMMLV 2026: $1.750.905', norma: 'Decreto 0159 de 2026', url: 'https://cancilleria.gov.co/normograma/compilacion/docs/decreto_0159_2026.htm' },
  { dato: 'Auxilio de transporte 2026: $249.095', norma: 'Decreto 1470 de 2025', url: 'https://cancilleria.gov.co/normograma/compilacion/docs/decreto_1470_2025.htm' },
  { dato: 'Interés moratorio dic. 2026: 27,27% E.A.', norma: 'Tabla DIAN de tasas de interés moratorio', url: 'https://www.dian.gov.co/normatividad/TIM/Tasa-de-interes-moratorio-diciembre-2026.pdf' },
  { dato: 'Bases de retención: compras 10 UVT, servicios 2 UVT', norma: 'Decreto 572 de 2025 (fuente secundaria, sin fallo definitivo)', url: 'https://siemprealdia.co/colombia/impuestos/tabla-de-retencion-en-la-fuente-2026/' },
  { dato: 'Vencimientos enero 2027: 13 al 26 de enero', norma: 'Calendario tributario (fuente secundaria)', url: 'https://siemprealdia.co/colombia/impuestos/obligaciones-tributarias-enero-2027/' },
]
