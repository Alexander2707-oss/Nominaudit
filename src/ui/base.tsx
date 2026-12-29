import { type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, useEffect, useRef } from 'react'
import { Icono } from './Icono'

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { icono?: string; variante?: 'oro' | 'borde' | 'plano'; chico?: boolean }
export function Boton({ icono, variante = 'borde', chico, className = '', children, ...p }: BtnProps) {
  const v = { oro: 'bg-gold text-on-gold border-gold hover:opacity-90', borde: 'bg-card text-on-surface border-outline hover:border-gold', plano: 'border-transparent text-muted hover:text-on-surface' }[variante]
  return (
    <button type="button" {...p} className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-sm border whitespace-nowrap transition-[border-color,opacity,color] duration-100 ${chico ? 'l-md min-h-8 px-3' : 'l-lg min-h-9 px-4'} ${v} ${className}`}>
      {icono && <Icono n={icono} className="text-[16px]" />}{children}
    </button>
  )
}

export function Insignia({ children, fuerte, neutra, icono, className = '' }: { children: ReactNode; fuerte?: boolean; neutra?: boolean; icono?: string; className?: string }) {
  const c = neutra ? 'border-outline bg-surface text-muted' : fuerte ? 'border-gold/50 bg-gold/15 text-gold' : 'border-transparent bg-gold/15 text-gold'
  return <span className={`l-md inline-flex items-center gap-1 rounded-full border px-2 py-1 font-semibold whitespace-nowrap ${c} ${className}`}>{icono && <Icono n={icono} className="text-[13px]" />}{children}</span>
}

export function Tarjeta({ children, destacada, className = '' }: { children: ReactNode; destacada?: boolean; className?: string }) {
  return <section className={`min-w-0 rounded-md border bg-card p-6 ${destacada ? 'border-gold' : 'border-outline'} ${className}`}>{children}</section>
}

export function Encabezado({ titulo, sub, children }: { titulo: string; sub: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0"><h1 className="h-lg">{titulo}</h1><p className="text-muted">{sub}</p></div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}

export function Campo({ etiqueta, ayuda, mono, ...p }: InputHTMLAttributes<HTMLInputElement> & { etiqueta: string; ayuda?: ReactNode; mono?: boolean }) {
  return <label className="block min-w-0"><span className="l-md mb-1 block text-muted">{etiqueta}</span><input {...p} className={`entrada ${mono ? 'm-md' : 'b-sm'} ${p.className ?? ''}`} />{ayuda && <span className="l-md mt-1 block font-normal text-muted">{ayuda}</span>}</label>
}

export function Selector({ etiqueta, valor, opciones, onCambio, oculta }: { etiqueta: string; valor: string; opciones: (string | [string, string])[]; onCambio: (v: string) => void; oculta?: boolean }) {
  return (
    <label className="block min-w-0"><span className={oculta ? 'sr-only' : 'l-md mb-1 block text-muted'}>{etiqueta}</span>
      <select className="entrada b-sm" value={valor} onChange={(e) => onCambio(e.target.value)}>
        {opciones.map((o) => { const [v, t] = typeof o === 'string' ? [o, o] : o; return <option key={v} value={v} className="bg-card text-on-surface">{t}</option> })}
      </select>
    </label>
  )
}

export function Fila({ children, valor, fuerte, oro }: { children: ReactNode; valor: ReactNode; fuerte?: boolean; oro?: boolean }) {
  return <div className="flex items-baseline justify-between gap-4 py-1"><span className={fuerte ? 't-sm' : 'b-sm text-muted'}>{children}</span><span className={`text-right ${fuerte ? 'm-md font-semibold' : 'm-sm'} ${oro ? 'text-gold' : ''}`}>{valor}</span></div>
}

export function Pestanas({ ids, activa, onCambio, etiqueta }: { ids: [string, string][]; activa: string; onCambio: (id: string) => void; etiqueta: string }) {
  return (
    <div role="tablist" aria-label={etiqueta} className="sin-barra flex overflow-x-auto border-b border-outline">
      {ids.map(([id, t]) => (
        <button key={id} role="tab" type="button" aria-selected={activa === id} onClick={() => onCambio(id)}
          className={`l-lg border-b-2 px-4 py-3 whitespace-nowrap transition-colors duration-100 ${activa === id ? 'border-gold text-gold' : 'border-transparent text-muted hover:text-on-surface'}`}>{t}</button>
      ))}
    </div>
  )
}

export function Vacio({ children, icono = 'check_circle' }: { children: ReactNode; icono?: string }) {
  return <div className="b-sm flex flex-col items-center gap-2 px-4 py-8 text-center text-muted"><Icono n={icono} className="text-[22px] text-gold" />{children}</div>
}

export function Modal({ titulo, onCerrar, children, ancho = 'max-w-2xl', imprimible }: { titulo: string; onCerrar: () => void; children: ReactNode; ancho?: string; imprimible?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal() }, [])
  return (
    <dialog ref={ref} aria-label={titulo} onCancel={(e) => { e.preventDefault(); onCerrar() }} onMouseDown={(e) => { if (e.target === ref.current) onCerrar() }}
      className={`aparece m-auto max-h-[88vh] w-[calc(100%-2rem)] overflow-auto rounded-md border border-outline bg-card p-0 backdrop:bg-surface/80 ${ancho} ${imprimible ? 'imprimible' : ''}`}>
      <div className="p-6">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="h-sm">{titulo}</h2>
          <div className="no-imprimir flex gap-2">
            {imprimible && <Boton chico icono="print" onClick={() => window.print()}>Imprimir o PDF</Boton>}
            <Boton chico variante="plano" onClick={onCerrar} aria-label="Cerrar"><Icono n="close" className="text-[18px]" /></Boton>
          </div>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export const TH = ({ children, der }: { children?: ReactNode; der?: boolean }) => <th scope="col" className={`l-md px-4 py-3 text-muted ${der ? 'text-right' : 'text-left'}`}>{children}</th>
export const TD = ({ children, der, mono, className = '' }: { children?: ReactNode; der?: boolean; mono?: boolean; className?: string }) => <td className={`px-4 py-3 align-middle ${der ? 'text-right' : ''} ${mono ? 'm-sm whitespace-nowrap' : 'b-sm'} ${className}`}>{children}</td>
export function Tabla({ cabeza, children, className = '' }: { cabeza: ReactNode; children: ReactNode; className?: string }) {
  return <div className={`overflow-x-auto rounded-md border border-outline bg-card ${className}`}><table className="w-full border-collapse"><thead><tr className="border-b border-outline">{cabeza}</tr></thead><tbody className="divide-y divide-outline">{children}</tbody></table></div>
}

export function descargar(nombre: string, contenido: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([contenido], { type: `${tipo};charset=utf-8` }))
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
