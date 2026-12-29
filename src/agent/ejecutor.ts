/**
 * Ejecuta tareas del agente en el navegador compartido, a ritmo humano.
 * Cualquier espera se corta al pausar o tomar el control. El paso interrumpido se repite completo al reanudar,
 * salvo un clic o un Enter ya pulsados: quedan anotados antes de pulsar y nunca se repiten.
 */
import { type LecturaCufe, leerDetalleDian } from '../domain/entrada'
import { cop } from '../domain/dinero'
import type { Bloque, Paso, Propuesta } from './motor'
import { Interrumpido, type Ritmo, esperar, msTecla, revisar } from './ritmo'
import type { Accion, Elemento, EstadoNav, Foco, Lectura } from './tiposNavegador'
import { type PasoWeb, limpiarUrl, planWeb } from './web'

/** Lo que el ejecutor necesita del navegador. Las pruebas lo sustituyen. */
export interface Puerto {
  orden: <T = unknown>(a: Accion) => Promise<T>
  estado: () => EstadoNav
  mostrar: (p: { barra?: string | null; cursor?: [number, number] | null; actividad?: string }) => void
  cursor: () => [number, number] | null
  ritmo: () => Ritmo
  /** Guarda el paso y el índice por el que se reanuda */
  paso: (p: Paso, siguiente: number) => void
}
export interface FinWeb { estado: 'Completado' | 'Error' | 'Esperando aprobación' | 'Pausado'; resultado: string; propuesta?: Propuesta }
interface TareaWeb { tipo: string; ref?: string; indice?: number; aprobado?: string }

class HayDialogo extends Error {}
const TOPE_CARGA = 45_000
const host = (u: string) => { try { return new URL(u).hostname } catch { return u } }

export async function correrWeb(t: TareaWeb, s: AbortSignal, n: Puerto): Promise<FinWeb> {
  const plan = planWeb(t)
  if (!plan.length) return { estado: 'Error', resultado: 'No entendí los pasos. Ejemplo: abre www.dian.gov.co y luego haz clic en "PQSR".' }
  let ultimo = '', viajando = false
  /** Pausar no espera a que el navegador responda. */
  const orden = <T = unknown>(a: Accion): Promise<T> => {
    const p = n.orden<T>(a)
    return new Promise<T>((ok, mal) => {
      const parar = () => mal(new Interrumpido())
      if (s.aborted) parar()
      s.addEventListener('abort', parar, { once: true })
      p.then(ok, mal).finally(() => s.removeEventListener('abort', parar))
    })
  }
  const anotar = (i: number, accion: string, log: string, bloques: Bloque[] = []) => { ultimo = log; n.paso({ accion, url: limpiarUrl(n.estado().url), log, bloques, cursor: [50, 50] }, i) }
  const pausa = (x = 1) => esperar(n.ritmo().pausa * x, s)
  const humano = (i: number, log: string): FinWeb => { anotar(i, 'Requiere tu intervención', log, [{ titulo: 'Verificación humana', texto: log, destacado: true }]); return { estado: 'Pausado', resultado: log } }

  const sinDialogo = () => { const d = n.estado().dialogo; if (d) throw new HayDialogo(d.mensaje) }
  /** Un clic que abre un diálogo no termina hasta que alguien responda: se vigila en paralelo. */
  const vigilar = async (p: Promise<unknown>) => {
    let fin = false
    const q = p.finally(() => { fin = true })
    q.catch(() => {})
    while (!fin) { await Promise.race([q, esperar(100, s)]); sinDialogo() }
    await q
  }
  const cargar = async () => {
    await esperar(250, s)
    sinDialogo()
    for (let ms = 0; n.estado().cargando; ms += 150) {
      sinDialogo()
      if (ms > TOPE_CARGA) { await orden({ tipo: 'detener' }); throw new Error('La página tardó demasiado en cargar.') }
      if (!n.estado().abierto) throw new Error('El navegador del Mini-PC se cerró.')
      await esperar(150, s)
    }
    await pausa(0.6)
  }
  const mover = async (x: number, y: number) => {
    const [x0, y0] = n.cursor() ?? [n.estado().ancho / 2, n.estado().alto / 2], pasos = Math.max(4, Math.round(n.ritmo().cursor / 45))
    for (let k = 1; k <= pasos; k++) {
      const f = k / pasos, e = f * f * (3 - 2 * f), p: [number, number] = [x0 + (x - x0) * e, y0 + (y - y0) * e]
      n.mostrar({ cursor: p })
      await orden({ tipo: 'raton', evento: 'mover', x: p[0], y: p[1] })
      await esperar(n.ritmo().cursor / pasos, s)
    }
  }
  const desplazar = async (px: number) => {
    const { ancho, alto } = n.estado()
    for (let falta = Math.abs(px); falta > 1;) {
      const { rueda } = n.ritmo(), d = Math.min(falta, rueda.px)
      await orden({ tipo: 'rueda', x: ancho / 2, y: alto / 2, dx: 0, dy: Math.sign(px) * d })
      falta -= d
      await esperar(rueda.ms, s)
    }
  }
  const clic = async (x: number, y: number, alPulsar?: () => void) => {
    await mover(x, y)
    await pausa(0.3)
    // Presionar y soltar no se interrumpen: evita dejar el botón hundido.
    revisar(s)
    alPulsar?.()
    await n.orden({ tipo: 'raton', evento: 'abajo', x, y })
    await vigilar(n.orden({ tipo: 'raton', evento: 'arriba', x, y }))
  }
  /** Busca por texto visible y desplaza de a poco hasta tenerlo a la vista. */
  const ubicar = async (texto: string, campo: boolean): Promise<Elemento> => {
    for (let k = 0; k < 4; k++) {
      const e = await orden<Elemento | null>({ tipo: 'localizar', texto, campo })
      revisar(s)
      if (!e) throw new Error(`No encontré ${campo ? 'el campo' : ''} "${texto}" en la página.`.replace('  ', ' '))
      if (!e.desplazar) { if (e.tapado) throw new Error(`"${e.etiqueta}" está tapado por otro elemento, quizá un aviso. Toma el control y ciérralo.`); return e }
      n.mostrar({ actividad: `Bajando hasta "${e.etiqueta}"` })
      await desplazar(e.desplazar)
      await pausa(0.4)
    }
    throw new Error(`No pude llevar "${texto}" a la vista.`)
  }
  const leer = async () => { const l = await orden<Lectura>({ tipo: 'leer' }); return l }
  const pedirPermiso = (clave: string, que: string): FinWeb | null => t.aprobado === clave ? null
    : { estado: 'Esperando aprobación', resultado: '', propuesta: { accion: 'continuar_web', clave, texto: `${que} en ${host(n.estado().url)}. Puede enviar o cambiar información en ese sitio.` } }

  const hacer = async (p: PasoWeb, i: number): Promise<FinWeb | null> => {
    switch (p.a) {
      case 'ir': {
        const visible = limpiarUrl(p.url)
        n.mostrar({ actividad: 'Escribiendo la dirección', barra: '' })
        for (let k = 1; k <= visible.length; k++) { n.mostrar({ barra: visible.slice(0, k) }); await esperar(msTecla(n.ritmo(), visible.length), s) }
        await pausa(0.4)
        n.mostrar({ actividad: `Abriendo ${host(p.url)}` })
        viajando = true
        await orden({ tipo: 'ir', url: p.url })
        break
      }
      case 'atras': case 'adelante': case 'recargar': n.mostrar({ actividad: { atras: 'Volviendo atrás', adelante: 'Avanzando', recargar: 'Recargando' }[p.a] }); viajando = true; await orden({ tipo: p.a }); break
      case 'clic': {
        n.mostrar({ actividad: `Buscando "${p.texto}"` })
        const e = await ubicar(p.texto, false)
        if (e.envia) { const f = pedirPermiso(`${i}|${n.estado().url}|${e.etiqueta}`, `Pulsar "${e.etiqueta}"`); if (f) return f }
        n.mostrar({ actividad: `Clic en "${e.etiqueta}"` })
        await clic(e.x, e.y, () => anotar(i + 1, 'Clic', `Clic en "${e.etiqueta}"`))
        await cargar()
        if (n.estado().bloqueo) return humano(i + 1, n.estado().bloqueo)
        if (n.estado().error) throw new Error(n.estado().error)
        return null
      }
      case 'escribir': {
        const e = await ubicar(p.campo, true)
        if (e.clave) throw new Error('El agente no escribe contraseñas. Toma el control e ingrésala tú.')
        if (e.lista) throw new Error(`"${e.etiqueta}" es una lista. Toma el control para elegir la opción.`)
        n.mostrar({ actividad: `Escribiendo en "${e.etiqueta}"` })
        await clic(e.x, e.y)
        await pausa(0.3)
        await n.orden({ tipo: 'tecla', evento: 'abajo', key: 'a', code: 'KeyA', codigo: 65, mod: 2 })
        await n.orden({ tipo: 'tecla', evento: 'arriba', key: 'a', code: 'KeyA', codigo: 65, mod: 2 })
        await n.orden({ tipo: 'tecla', evento: 'abajo', key: 'Backspace', code: 'Backspace', codigo: 8 })
        await n.orden({ tipo: 'tecla', evento: 'arriba', key: 'Backspace', code: 'Backspace', codigo: 8 })
        for (const c of p.texto) { revisar(s); await orden({ tipo: 'insertar', texto: c }); await esperar(msTecla(n.ritmo(), p.texto.length), s) }
        anotar(i + 1, 'Texto escrito', `Escribió ${p.texto.length} caracteres en "${e.etiqueta}"`)
        await pausa(0.4)
        return null
      }
      case 'enviar': {
        const f = await orden<Foco>({ tipo: 'foco' })
        if (f.envia || !f.etiqueta) { const x = pedirPermiso(`${i}|${n.estado().url}|${f.etiqueta}`, `Pulsar Enter en "${f.etiqueta || 'la página'}"`); if (x) return x }
        n.mostrar({ actividad: 'Pulsando Enter' })
        anotar(i + 1, 'Enter', `Pulsó Enter en "${f.etiqueta || 'la página'}"`)
        await vigilar(n.orden({ tipo: 'tecla', evento: 'abajo', key: 'Enter', code: 'Enter', codigo: 13 }))
        await vigilar(n.orden({ tipo: 'tecla', evento: 'arriba', key: 'Enter', code: 'Enter', codigo: 13 }))
        await cargar()
        if (n.estado().bloqueo) return humano(i + 1, n.estado().bloqueo)
        if (n.estado().error) throw new Error(n.estado().error)
        return null
      }
      case 'desplazar': n.mostrar({ actividad: p.sentido > 0 ? 'Bajando' : 'Subiendo' }); await desplazar(p.sentido * n.estado().alto * 0.8); anotar(i + 1, 'Desplazamiento', p.sentido > 0 ? 'Bajó en la página' : 'Subió en la página'); return null
      case 'leer': {
        if (n.estado().bloqueo) return humano(i, n.estado().bloqueo)
        if (!n.estado().url) throw new Error('El Mini-PC no tiene ninguna página abierta.')
        n.mostrar({ actividad: 'Leyendo la página' })
        await desplazar(n.estado().alto * 1.2)
        const l = await leer(), titulo = l.titulo || host(l.url)
        anotar(i + 1, 'Página leída', titulo, [{ titulo, texto: l.texto.trim().slice(0, 4000) || 'La página no tiene texto legible.', destacado: true }, ...(l.texto.length > 4000 ? [{ titulo: 'Contenido recortado', texto: 'La bitácora guarda los primeros 4.000 caracteres.' }] : [])])
        return null
      }
      case 'cufe': {
        n.mostrar({ actividad: 'Leyendo la consulta de la DIAN' })
        if (n.estado().error) throw new Error(n.estado().error)
        const l = n.estado().bloqueo ? null : leerDetalleDian((await leer()).texto)
        if (!l || l.cufe !== p.cufe) return humano(i, `${n.estado().bloqueo || 'La página no muestra el detalle de este CUFE.'} Puedes completar la consulta aquí y devolver el control, o abrirla en tu navegador y pegar el detalle o el XML en Causación.`)
        if (l.faltantes.length) return humano(i, `La consulta no muestra: ${l.faltantes.join(', ')}. No se completan datos por suposición. Carga el XML en Causación.`)
        const texto = `${l.folio} del ${l.fecha}, emisor ${l.emisor.nit}, receptor ${l.receptor.nit}, total ${cop(l.total!)}.`
        anotar(i + 1, 'Consulta leída', texto, [{ titulo: `Documento ${l.folio}`, texto, destacado: true }])
        return { estado: 'Esperando aprobación', resultado: '', propuesta: { accion: 'registrar_cufe', lectura: l satisfies LecturaCufe, texto: `Crear borrador en Causación: ${texto} No se podrá contabilizar hasta cargar el XML.` } }
      }
    }
    await cargar()
    viajando = false
    if (n.estado().bloqueo) return humano(i + 1, n.estado().bloqueo)
    if (n.estado().error) throw new Error(n.estado().error)
    anotar(i + 1, p.a === 'ir' ? 'Página abierta' : 'Navegación', n.estado().titulo || host(n.estado().url))
    return null
  }

  revisar(s)
  try {
    for (let i = t.indice ?? 0; i < plan.length; i++) {
      // Se renueva en cada paso: el puente devuelve el control a la persona si la app se desconecta.
      await n.orden({ tipo: 'control', actor: 'IA' })
      revisar(s)
      // Al reanudar, la página del paso anterior puede seguir cargando.
      if (n.estado().cargando) await cargar()
      const f = await hacer(plan[i], i).catch((x: unknown) => { if (x instanceof HayDialogo) return humano(plan[i].a === 'escribir' ? i : i + 1, `La página muestra un mensaje: "${x.message.slice(0, 200)}". Respóndelo en el Mini-PC y devuelve el control.`); throw x })
      if (f) return f
    }
    return { estado: 'Completado', resultado: ultimo || 'Pasos terminados.' }
  } finally {
    n.mostrar({ barra: null, cursor: null, actividad: '' })
    // Solo se corta una navegación. Tras un clic aprobado, el sitio termina de recibir el envío.
    if (s.aborted && viajando) await n.orden({ tipo: 'detener' }).catch(() => {})
    await n.orden({ tipo: 'control', actor: 'Humano' }).catch(() => {})
  }
}
