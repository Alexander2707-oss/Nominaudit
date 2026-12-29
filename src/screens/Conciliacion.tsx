import { useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { ALTA_CONFIANZA, cruzar, registrosDeCuenta } from '../domain/conciliacion'
import { cuantos, cop, copSigno } from '../domain/dinero'
import { fechaCO } from '../domain/fechas'
import { saldoCuenta } from '../domain/reportes'
import { inicioDe, useApp, useAsientos, useEmpresa, useMovimientos } from '../store/app'
import { confirmar, reportar } from '../store/sesion'
import { Boton, Encabezado, Fila, Insignia, Tarjeta, Vacio } from '../ui/base'
import { Icono } from '../ui/Icono'

export function Conciliacion() {
  const e = useEmpresa(), todos = useMovimientos(), asientos = useAsientos(), [bancoId, setBanco] = useState(e.bancos[0].id), archivo = useRef<HTMLInputElement>(null)
  const s = useApp(useShallow((x) => ({ conciliar: x.conciliar, desconciliar: x.desconciliar, confirmarAltas: x.confirmarAltas, causarGasto: x.causarGasto, importarExtracto: x.importarExtracto })))
  const b = e.bancos.find((x) => x.id === bancoId)!
  const { cruces, sinBanco, movs } = useMemo(() => { const movs = todos.filter((m) => m.cuentaBancoId === b.id).sort((x, y) => y.fecha.localeCompare(x.fecha)); return { movs, ...cruzar(movs, registrosDeCuenta(asientos, b, inicioDe(movs))) } }, [todos, asientos, b])
  const altos = cruces.filter((c) => c.registro && !c.movimiento.asientoId && c.confianza >= ALTA_CONFIANZA)
  const gastos = cruces.filter((c) => c.gasto), sin = cruces.filter((c) => !c.registro && !c.gasto)
  const extracto = b.saldoInicialExtracto + movs.reduce((t, m) => t + m.valor, 0), libros = saldoCuenta(asientos, b.cuentaPuc)
  const enTransito = sinBanco.reduce((t, r) => t + r.valor, 0), porRegistrar = cruces.filter((c) => !c.registro).reduce((t, c) => t + c.movimiento.valor, 0)
  const residuo = libros - enTransito + porRegistrar - extracto

  return (
    <>
      <Encabezado titulo="Conciliación Bancaria y Tesorería con IA" sub="Extractos y billeteras frente al libro auxiliar de bancos">
        <input ref={archivo} type="file" accept=".csv,text/csv" hidden onChange={async (x) => { const f = x.target.files?.[0]; if (f) reportar(s.importarExtracto(b.id, await f.text())); x.target.value = '' }} />
        <Boton icono="upload_file" title="Columnas: fecha, descripción, referencia, valor" onClick={() => archivo.current?.click()}>Importar extracto CSV</Boton>
        <Boton variante="oro" icono="done_all" disabled={!altos.length} onClick={() => confirmar({ titulo: `Confirmar ${cuantos(altos.length, 'cruce', 'cruces')}`, texto: altos.map((c) => `${c.movimiento.descripcion} ↔ ${c.registro!.numero} (${c.confianza}%)`).join('\n'), boton: 'Confirmar', ok: () => reportar(s.confirmarAltas(b.id)) })}>Confirmar Cruces de Alta Confianza ({altos.length})</Boton>
      </Encabezado>
      <div className="flex flex-wrap gap-2">{e.bancos.map((x) => <button key={x.id} type="button" aria-pressed={x.id === b.id} onClick={() => setBanco(x.id)} className={`l-md rounded-sm border px-3 py-2.5 ${x.id === b.id ? 'border-gold bg-gold text-on-gold' : 'border-outline bg-card text-muted hover:text-on-surface'}`}>{x.banco} {x.numero}</button>)}</div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[['Emparejados', `${cruces.filter((c) => c.registro).length} de ${movs.length}`, 'check_circle', true], ['Comisiones y GMF por causar', cop(gastos.reduce((t, c) => t + Math.abs(c.movimiento.valor), 0)), 'payments'], ['Partidas por aclarar', `${sin.length + sinBanco.length} partidas`, 'warning']].map(([t, v, i, o]) => (
          <div key={t as string} className={`flex items-center justify-between rounded-md border p-4 ${o ? 'border-gold bg-gold/15' : 'border-outline bg-card'}`}><div><p className={`l-md ${o ? 'text-gold' : 'text-muted'}`}>{t}</p><p className="m-lg">{v}</p></div><Icono n={i as string} className="text-[24px] text-gold" /></div>
        ))}
      </div>
      <section className="overflow-hidden rounded-md border border-outline bg-card">
        <div className="hidden grid-cols-2 border-b border-outline lg:grid">
          <div className="flex justify-between gap-2 border-r border-outline px-4 py-3"><h2 className="t-md">Extracto ({b.banco})</h2><span className="m-sm text-gold">Saldo: {cop(extracto)}</span></div>
          <div className="flex justify-between gap-2 px-4 py-3"><h2 className="t-md">Registros Contables (NIIF)</h2><span className="m-sm text-gold">PUC {b.cuentaPuc} · {cop(libros)}</span></div>
        </div>
        {!movs.length && <Vacio icono="account_balance">Este banco no tiene movimientos. Importa un extracto CSV.</Vacio>}
        <ul className="divide-y divide-outline">
          {cruces.map(({ movimiento: m, registro: r, confianza, gasto }) => {
            const hecho = !!m.asientoId
            return (
              <li key={m.id} className={`grid grid-cols-1 lg:grid-cols-2 ${r && !hecho ? 'bg-gold/15' : ''}`}>
                <div className="flex items-center justify-between gap-3 border-outline px-4 py-4 lg:border-r"><div className="min-w-0"><p className="t-sm">{m.descripcion}</p><p className="m-sm text-muted">{fechaCO(m.fecha)} · Ref {m.referencia}</p></div><span className="m-md shrink-0">{copSigno(m.valor)}</span></div>
                <div className="flex items-center justify-between gap-3 px-4 py-4">
                  {r ? <><div className="min-w-0"><p className="t-sm">{r.numero} · {r.descripcion}</p><p className="m-sm text-gold">{fechaCO(r.fecha)} · {hecho ? 'Conciliado' : `${confianza}% de coincidencia`} · {copSigno(r.valor)}</p></div>
                    {hecho ? <Boton chico variante="plano" icono="undo" onClick={() => s.desconciliar(m.id)}>Deshacer</Boton> : <Boton chico variante="oro" onClick={() => reportar(s.conciliar(m.id, r.asientoId, confianza))}>Confirmar</Boton>}</>
                    : gasto ? <><div className="min-w-0"><p className="t-sm">Sin registro. Sugerencia: PUC {gasto.cuenta}</p><p className="b-sm text-muted">{gasto.nombre}: crea la nota contable y la concilia</p></div><Boton chico variante="oro" onClick={() => reportar(s.causarGasto(m.id))}>Causar gasto</Boton></>
                      : <div><p className="t-sm">Sin registro contable</p><p className="b-sm text-muted">Identifica el tercero y registra el comprobante antes de conciliar</p></div>}
                </div>
              </li>
            )
          })}
        </ul>
      </section>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Tarjeta><h2 className="h-sm mb-3">Registros sin movimiento bancario</h2>{sinBanco.length ? sinBanco.map((r) => <Fila key={r.asientoId} valor={copSigno(r.valor)}>{r.numero} · {r.descripcion} · {fechaCO(r.fecha)}</Fila>) : <Vacio>Todo el libro tiene su espejo en el banco.</Vacio>}</Tarjeta>
        <Tarjeta destacada={residuo !== 0}><div className="mb-3 flex items-center justify-between"><h2 className="h-sm">Partidas conciliatorias</h2><Insignia fuerte={residuo !== 0}>{residuo === 0 ? 'Explicada al 100%' : 'Diferencia sin explicar'}</Insignia></div>
          <Fila valor={cop(libros)}>Saldo en libros</Fila><Fila valor={copSigno(-enTransito)}>Menos registros en tránsito</Fila><Fila valor={copSigno(porRegistrar)}>Más movimientos por registrar</Fila><Fila valor={cop(extracto)} fuerte oro>Saldo según extracto</Fila>{residuo !== 0 && <Fila valor={cop(residuo)} fuerte>Diferencia</Fila>}</Tarjeta>
      </div>
    </>
  )
}
