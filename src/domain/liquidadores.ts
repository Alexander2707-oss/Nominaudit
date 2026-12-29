import { P, sancionMinima } from './parametros'
import { diasEntre } from './fechas'
import { aMiles } from './dinero'

export interface Extemporaneidad { meses: number; tarifa: number; plena: number; reducida: number; valor: number; aplicaMinima: boolean }

/** Meses o fracción de mes calendario de retardo. */
export function mesesFraccion(vence: string, presenta: string): number {
  if (presenta <= vence) return 0
  const [a1, m1, d1] = vence.split('-').map(Number), [a2, m2, d2] = presenta.split('-').map(Number)
  const enteros = (a2 - a1) * 12 + (m2 - m1)
  return Math.max(1, d2 > d1 ? enteros + 1 : enteros)
}

/**
 * Art. 641 E.T.: 5% por mes o fracción (tope 100%). Art. 642, con emplazamiento: 10% (tope 200%).
 * Art. 640: reducción al 50% o 75%. La sanción mínima (art. 639) no se reduce.
 * Sin impuesto a cargo: 0,5% (1% emplazado) de los ingresos brutos por mes, tope 5% (10%).
 * No modela los topes en UVT ni el cálculo sobre patrimonio cuando no hay ingresos.
 */
export function sancionExtemporaneidad(o: { impuesto: number; ingresos?: number; meses: number; emplazado?: boolean; reduccion?: 1 | 0.75 | 0.5 }): Extemporaneidad {
  const f = o.emplazado ? 2 : 1
  if (o.meses <= 0) return { meses: 0, tarifa: 0, plena: 0, reducida: 0, valor: 0, aplicaMinima: false }
  const porImpuesto = o.impuesto > 0
  const tarifa = porImpuesto ? Math.min(5 * f * o.meses, 100 * f) : Math.min(0.5 * f * o.meses, 5 * f)
  const plena = Math.round(((porImpuesto ? o.impuesto : (o.ingresos ?? 0)) * tarifa) / 100)
  const reducida = Math.round(plena * (o.reduccion ?? 1))
  const min = sancionMinima()
  return { meses: o.meses, tarifa, plena, reducida, valor: Math.max(min, aMiles(reducida)), aplicaMinima: reducida < min }
}

/** Interés simple diario sobre la tasa certificada (art. 635 E.T.): K × (tasa / 365) × días. */
export function interesMora(capital: number, dias: number, tasaEA: number = P.tasaMora): number {
  if (capital <= 0 || dias <= 0) return 0
  return Math.round((capital * (tasaEA / 100) * dias) / 365)
}

export function liquidarMora(o: { impuesto: number; vence: string; pago: string; emplazado?: boolean; reduccion?: 1 | 0.75 | 0.5; tasa?: number; ingresos?: number }) {
  const dias = Math.max(0, diasEntre(o.vence, o.pago))
  const sancion = sancionExtemporaneidad({ impuesto: o.impuesto, ingresos: o.ingresos, meses: mesesFraccion(o.vence, o.pago), emplazado: o.emplazado, reduccion: o.reduccion })
  const interes = aMiles(interesMora(o.impuesto, dias, o.tasa))
  return { dias, sancion, interes, total: o.impuesto + sancion.valor + interes }
}
