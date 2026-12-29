import type { LineaAsiento } from '../domain/tipos'
import { cop } from '../domain/dinero'
import { nombreCuenta } from '../domain/puc'
import { TD, TH, Tabla } from './base'

export function TablaAsiento({ lineas }: { lineas: LineaAsiento[] }) {
  const t = (k: 'debito' | 'credito') => lineas.reduce((s, l) => s + l[k], 0)
  return (
    <Tabla cabeza={<><TH>PUC</TH><TH>Cuenta / Detalle</TH><TH der>Débito</TH><TH der>Crédito</TH></>}>
      {lineas.map((l, i) => <tr key={i}><TD mono className="text-gold">{l.cuenta}</TD><TD>{nombreCuenta(l.cuenta)}<span className="block text-muted">{l.detalle}</span></TD><TD der mono className={l.debito ? '' : 'text-muted'}>{cop(l.debito)}</TD><TD der mono className={l.credito ? '' : 'text-muted'}>{cop(l.credito)}</TD></tr>)}
      <tr><TD /><TD className="font-semibold">Sumas iguales</TD><TD der mono className="text-gold">{cop(t('debito'))}</TD><TD der mono className="text-gold">{cop(t('credito'))}</TD></tr>
    </Tabla>
  )
}
