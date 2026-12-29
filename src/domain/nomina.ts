import type { Empleado, Empresa, LineaAsiento } from './tipos'
import { C, D } from './asientos'
import { ARL, P } from './parametros'

export interface Liquidacion {
  empleado: Empleado
  sueldo: number; extras: number; auxilio: number; devengado: number; ibc: number
  saludEmp: number; pensionEmp: number; fsp: number; neto: number
  salud: number; pension: number; arl: number; caja: number; icbf: number; sena: number
  cesantias: number; intereses: number; prima: number; vacaciones: number
  pila: number
}

const r = Math.round

/** Estimación mensual. No incluye retención por salarios, incapacidades ni salario integral. */
export function liquidar(e: Empleado, exonerado: boolean): Liquidacion {
  const sueldo = r((e.salario * e.dias) / 30)
  const extras = r(e.horasExtra)
  const auxilio = e.salario <= 2 * P.smmlv ? r((P.auxTransporte * e.dias) / 30) : 0
  const ibc = Math.min(Math.max(sueldo + extras, r((P.smmlv * e.dias) / 30)), 25 * P.smmlv)
  const libre = exonerado && sueldo + extras < 10 * P.smmlv // art. 114-1 E.T.
  const saludEmp = r(ibc * 0.04), pensionEmp = r(ibc * 0.04), fsp = ibc >= 4 * P.smmlv ? r(ibc * 0.01) : 0
  const salud = libre ? 0 : r(ibc * 0.085), pension = r(ibc * 0.12), arl = r((ibc * ARL[e.riesgo]) / 100), caja = r(ibc * 0.04)
  const icbf = libre ? 0 : r(ibc * 0.03), sena = libre ? 0 : r(ibc * 0.02)
  const devengado = sueldo + extras + auxilio
  const cesantias = r(devengado * 0.0833)
  return {
    empleado: e, sueldo, extras, auxilio, devengado, ibc, saludEmp, pensionEmp, fsp, neto: devengado - saludEmp - pensionEmp - fsp,
    salud, pension, arl, caja, icbf, sena, cesantias, intereses: r(cesantias * 0.12), prima: r(devengado * 0.0833), vacaciones: r(sueldo * 0.0417),
    pila: saludEmp + pensionEmp + fsp + salud + pension + arl + caja + icbf + sena,
  }
}

export function resumenNomina(emps: Empleado[], e: Empresa) {
  const filas = emps.map((x) => liquidar(x, e.exoneradoParafiscales))
  const t = (k: Exclude<keyof Liquidacion, 'empleado'>) => filas.reduce((s, f) => s + f[k], 0)
  return { filas, devengado: t('devengado'), neto: t('neto'), pila: t('pila'), salud: t('salud') + t('saludEmp'), pension: t('pension') + t('pensionEmp') + t('fsp'), arl: t('arl'), caja: t('caja'), parafiscales: t('icbf') + t('sena'), t }
}

export function asientoNomina(emps: Empleado[], e: Empresa): LineaAsiento[] {
  const { t } = resumenNomina(emps, e)
  return [
    D('510506', t('sueldo'), 'Sueldos'), D('510515', t('extras'), 'Horas extras'), D('510527', t('auxilio'), 'Auxilio de transporte'),
    D('510569', t('salud'), 'EPS empleador'), D('510570', t('pension'), 'Pensión empleador'), D('510568', t('arl'), 'ARL'), D('510572', t('caja'), 'Caja de compensación'), D('510575', t('icbf'), 'ICBF'), D('510578', t('sena'), 'SENA'),
    D('510530', t('cesantias'), 'Cesantías'), D('510533', t('intereses'), 'Intereses a cesantías'), D('510536', t('prima'), 'Prima'), D('510539', t('vacaciones'), 'Vacaciones'),
    C('250505', t('neto'), 'Neto a pagar'), C('237005', t('saludEmp') + t('salud'), 'EPS'), C('238030', t('pensionEmp') + t('fsp') + t('pension'), 'Pensión'), C('237006', t('arl'), 'ARL'), C('237010', t('caja') + t('icbf') + t('sena'), 'Caja y parafiscales'),
    C('261005', t('cesantias'), 'Provisión cesantías'), C('261010', t('intereses'), 'Provisión intereses'), C('261020', t('prima'), 'Provisión prima'), C('261015', t('vacaciones'), 'Provisión vacaciones'),
  ].filter((l) => l.debito || l.credito)
}
