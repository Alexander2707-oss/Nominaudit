import type { Asiento, Empresa } from './tipos'
import { type Rango, form300, form350 } from './reportes'
import { MESES, diasEntre, finDeMes, mesDe } from './fechas'

export interface Periodo extends Rango { texto: string }

/** Periodo de IVA que contiene la fecha de corte. */
export function periodoIva(p: Empresa['periodicidadIva'], corte: string): Periodo {
  const [ano, mes] = corte.split('-').map(Number)
  const n = { Bimestral: 2, Cuatrimestral: 4, Anual: 12 }[p]
  const ini = Math.floor((mes - 1) / n) * n + 1, fin = ini + n - 1
  const mm = (m: number) => String(m).padStart(2, '0')
  return { desde: `${ano}-${mm(ini)}-01`, hasta: finDeMes(`${ano}-${mm(fin)}`), texto: n === 12 ? `Año gravable ${ano}` : `${n === 2 ? 'Bimestre' : 'Cuatrimestre'} ${MESES[ini - 1]}–${MESES[fin - 1]} ${ano}` }
}
export function periodoMes(corte: string): Periodo {
  const m = mesDe(corte)
  return { desde: `${m}-01`, hasta: finDeMes(m), texto: `${MESES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}` }
}

/** Enero de 2027, por último dígito del NIT sin DV. Otras fechas no están cargadas y se muestran por confirmar. */
const ENERO_2027: Record<string, string> = { 1: '13', 2: '14', 3: '15', 4: '18', 5: '19', 6: '20', 7: '21', 8: '22', 9: '25', 0: '26' }
export const vencimiento = (nit: string, finPeriodo: string): string | null => (finPeriodo === '2026-12-31' ? `2027-01-${ENERO_2027[nit.slice(-1)]}` : null)

export interface Obligacion { id: 'iva' | 'rete' | 'rst' | 'exogena'; nombre: string; detalle: string; vence: string | null; valor: number | null; dias: number | null }

export function calendario(e: Empresa, asientos: Asiento[], corte: string): Obligacion[] {
  const iva = periodoIva(e.periodicidadIva, corte), mes = periodoMes(corte), bim = periodoIva('Bimestral', corte)
  const con = (v: string | null) => ({ vence: v, dias: v ? diasEntre(corte, v) : null })
  const o: Obligacion[] = []
  if (e.regimen === 'Simple') {
    o.push({ id: 'rst', nombre: 'Anticipo Régimen Simple (Form. 2593)', detalle: `${bim.texto}. Liquídalo en el portal DIAN.`, valor: null, ...con(vencimiento(e.nit, bim.hasta)) })
    o.push({ id: 'iva', nombre: 'IVA anual consolidado (Form. 300)', detalle: `${iva.texto}. Fecha por confirmar.`, valor: form300(asientos, iva).saldoPagar, ...con(null) })
  } else {
    o.push({ id: 'iva', nombre: `IVA ${e.periodicidadIva} (Form. 300)`, detalle: iva.texto, valor: form300(asientos, iva).saldoPagar, ...con(vencimiento(e.nit, iva.hasta)) })
    o.push({ id: 'rete', nombre: 'Retefuente (Form. 350)', detalle: mes.texto, valor: form350(asientos, mes).total, ...con(vencimiento(e.nit, mes.hasta)) })
  }
  o.push({ id: 'exogena', nombre: `Exógena AG ${corte.slice(0, 4)}`, detalle: 'Fecha por confirmar en la resolución DIAN.', valor: null, ...con(null) })
  return o
}
