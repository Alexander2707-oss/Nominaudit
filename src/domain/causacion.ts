import type { ConceptoRetencion, Documento, Empresa, LineaAsiento, ReglaPuc, Tercero } from './tipos'
import { C, D, validarPartidaDoble } from './asientos'
import { BASE_RETEICA_UVT, P, RETENCIONES, enUvt } from './parametros'
import { calcularDV } from './nit'
import { existeCuenta, nombreCuenta } from './puc'
import { cop, pct } from './dinero'

export interface Sugerencia { cuenta: string; confianza: number; razon: string }

const DICCIONARIO: [RegExp, string, number][] = [
  [/energ[ií]a|electricidad|kwh/i, '513530', 96],
  [/acueducto|alcantarillado/i, '513525', 96],
  [/gas natural|gas domiciliario/i, '513555', 95],
  [/internet|telefon[ií]a|fibra|datos m[oó]viles/i, '513535', 95],
  [/nube|cloud|hosting|servidor|saas|software/i, '513520', 93],
  [/arriendo|arrendamiento|canon/i, '512010', 95],
  [/flete|transporte de carga|acarreo|env[ií]o/i, '513550', 94],
  [/aseo|vigilancia/i, '513505', 93],
  [/revisor[ií]a|contable|auditor[ií]a/i, '511030', 94],
  [/jur[ií]dic|abogad|legal/i, '511025', 94],
  [/papeler[ií]a|[uú]tiles|t[oó]ner/i, '519530', 92],
  [/publicidad|pauta|marketing/i, '523560', 92],
  [/p[oó]liza|seguro/i, '513005', 91],
  [/mantenimiento.*(c[oó]mputo|equipo)/i, '514525', 88],
  [/mercanc[ií]a|insumo|materia prima|grano|resina|tornillo|cemento/i, '143505', 95],
  [/consultor[ií]a|asesor[ií]a|honorario/i, '511095', 86],
]

export function sugerirCuenta(doc: Documento, empresa: Empresa, tercero: Tercero | undefined, reglas: ReglaPuc[], historial: Documento[]): Sugerencia {
  const texto = doc.lineas.map((l) => l.descripcion).join(' ')
  if (esIngreso(doc)) {
    const c = cuentaIngreso(empresa)
    return { cuenta: c, confianza: 99, razon: `Ingreso operacional de la actividad: ${empresa.actividad}` }
  }
  if (doc.tipo === 'nota_credito' && doc.sentido === 'emitida') return { cuenta: '417505', confianza: 98, razon: 'Nota crédito emitida: devolución en ventas' }
  const busca = `${texto} ${tercero?.nombre ?? ''}`.toLowerCase()
  const regla = reglas.find((r) => r.patron.trim() && busca.includes(r.patron.trim().toLowerCase()) && existeCuenta(r.cuenta))
  if (regla) return { cuenta: regla.cuenta, confianza: 99, razon: `Regla de la empresa: "${regla.patron}"` }
  const previo = historial.find((h) => h.id !== doc.id && h.empresaId === doc.empresaId && h.terceroNit === doc.terceroNit && h.tipo === doc.tipo && h.estado === 'Aprobado / Causado' && h.cuenta)
  if (previo) return { cuenta: previo.cuenta!, confianza: 97, razon: `Mismo tercero causado antes en ${previo.folio}` }
  const hit = DICCIONARIO.find(([re]) => re.test(texto))
  if (hit) return { cuenta: hit[1], confianza: hit[2], razon: 'Coincidencia por concepto de la factura' }
  return { cuenta: '519595', confianza: 48, razon: 'Sin patrón conocido: requiere criterio del contador' }
}

/** Aumenta el ingreso: factura de venta o nota débito emitida al cliente. */
export const esIngreso = (d: Documento) => d.tipo === 'venta' || (d.tipo === 'nota_debito' && d.sentido === 'emitida')

export function cuentaIngreso(e: Empresa): string {
  if (/salud|cl[ií]nica|dental/i.test(e.actividad)) return '416505'
  if (/caf[eé]/i.test(e.actividad)) return '412005'
  return '413595'
}

export function conceptoRetencion(cuenta: string): ConceptoRetencion {
  if (/^(14|15|5195)/.test(cuenta)) return 'compras'
  if (/^5110/.test(cuenta)) return 'honorarios'
  if (cuenta.startsWith('512010')) return 'arrendamiento_inmueble'
  if (/^5120/.test(cuenta)) return 'arrendamiento_mueble'
  if (cuenta.startsWith('513550')) return 'transporte_carga'
  if (/^(5135|5145|5235)/.test(cuenta)) return 'servicios'
  return 'ninguna'
}

export interface Impuestos {
  base: number; iva: number
  reteFuente: number; reteIva: number; reteIca: number
  cuentaReteFuente: string
  tarifaRenta: number
  /** Neto a pagar (compras) o a cobrar (ventas) */
  neto: number
  notas: string[]
}

export function calcularImpuestos(doc: Documento, empresa: Empresa, tercero: Tercero | undefined, cuenta: string): Impuestos {
  const r: Impuestos = { base: doc.base, iva: doc.iva, reteFuente: 0, reteIva: 0, reteIca: 0, cuentaReteFuente: '', tarifaRenta: 0, neto: doc.total, notas: [] }
  if (doc.tipo === 'nota_credito') {
    r.notas.push('Nota crédito: revierte base e IVA. Ajusta la retención original en la declaración del periodo si aplica.')
    return r
  }
  if (doc.tipo === 'nota_debito') r.notas.push('Nota débito: suma a la factura original. Verifica la base mínima de retención sobre el total de la operación.')
  if (!tercero) { r.notas.push('Tercero sin datos de RUT: no se calculan retenciones.'); return r }

  // Quién retiene a quién: en compras la empresa retiene al proveedor; en ventas el cliente retiene a la empresa.
  const compra = !esIngreso(doc)
  const retiene = compra
    ? { agente: empresa.agenteRetencion, gc: empresa.regimen === 'Gran Contribuyente', ica: empresa.practicaReteIca }
    : { agente: tercero.tipo === 'juridica' && tercero.regimen !== 'Simple' && tercero.regimen !== 'No responsable', gc: tercero.regimen === 'Gran Contribuyente', ica: false }
  const sujeto = compra
    ? { simple: tercero.regimen === 'Simple', gc: tercero.regimen === 'Gran Contribuyente', auto: tercero.autorretenedor, declarante: tercero.declarante }
    : { simple: empresa.regimen === 'Simple', gc: empresa.regimen === 'Gran Contribuyente', auto: false, declarante: true }

  if (tercero.tipo === 'exterior') {
    r.notas.push('Pago al exterior: revisa retención de los arts. 406 a 408 E.T. y convenio de doble imposición. No se calcula automáticamente.')
    return r
  }
  if (compra && tercero.servicioPublico) {
    r.notas.push('Servicio público domiciliario: no se practica retención en la fuente al prestador autorretenedor.')
    return r
  }

  const concepto = compra ? conceptoRetencion(cuenta) : /^(4165|4140)/.test(cuenta) ? 'servicios' : 'compras'
  const uvtMin = concepto === 'ninguna' ? 0 : RETENCIONES[concepto].baseUvt
  const superaBase = doc.base >= enUvt(uvtMin)

  if (concepto === 'ninguna') r.notas.push(`${nombreCuenta(cuenta)}: concepto sin tarifa automática de retención.`)
  else if (!retiene.agente) r.notas.push(compra ? 'La empresa no es agente de retención de renta (Régimen Simple, art. 911 E.T.).' : 'El cliente no es agente de retención.')
  else if (sujeto.simple) r.notas.push('Beneficiario del Régimen Simple: no sujeto a retención de renta (art. 911 E.T.).')
  else if (sujeto.auto) r.notas.push('El proveedor es autorretenedor: no se practica retención de renta.')
  else if (!superaBase) r.notas.push(`Base inferior a ${uvtMin} UVT (${cop(enUvt(uvtMin))}): sin retención de renta.`)
  else {
    const t = RETENCIONES[concepto]
    r.tarifaRenta = compra && tercero.tipo === 'juridica' ? t.declarante : sujeto.declarante ? t.declarante : t.noDeclarante
    r.reteFuente = Math.round((doc.base * r.tarifaRenta) / 100)
    r.cuentaReteFuente = t.cuentaPuc
    r.notas.push(`${t.nombre}: ${pct(r.tarifaRenta)} sobre ${cop(doc.base)}.`)
  }

  if (doc.iva > 0 && retiene.gc && !sujeto.gc && superaBase) {
    r.reteIva = Math.round(doc.iva * P.reteIvaTarifa)
    r.notas.push('ReteIVA 15%: el adquirente es Gran Contribuyente.')
  }

  if (retiene.ica && !sujeto.simple && concepto !== 'ninguna') {
    const mun = empresa.municipios.find((m) => m.nombre === doc.municipio)
    const min = concepto === 'compras' ? BASE_RETEICA_UVT.compras : BASE_RETEICA_UVT.servicios
    if (mun && doc.base >= enUvt(min)) {
      r.reteIca = Math.round((doc.base * mun.tarifaIcaPorMil) / 1000)
      r.notas.push(`ReteICA ${mun.nombre}: ${mun.tarifaIcaPorMil} x 1000.`)
    }
  }
  r.neto = doc.total - r.reteFuente - r.reteIva - r.reteIca
  return r
}

export function cuentaPorPagar(doc: Documento, cuenta: string): string {
  if (doc.moneda === 'USD') return '221005'
  if (/^1[45]/.test(cuenta)) return '220505'
  if (/^5110/.test(cuenta)) return '233525'
  if (/^5120/.test(cuenta)) return '233540'
  if (cuenta.startsWith('513550')) return '233545'
  if (/^(513520|514)/.test(cuenta)) return '233530'
  if (/^5135(25|30|35|55)/.test(cuenta)) return '233550'
  if (/^5130/.test(cuenta)) return '233555'
  return '233595'
}

/** Construye el asiento propuesto. El resultado siempre se valida de nuevo antes de contabilizar. */
export function construirAsiento(doc: Documento, empresa: Empresa, tercero: Tercero | undefined, cuenta: string): { lineas: LineaAsiento[]; impuestos: Impuestos } {
  const i = calcularImpuestos(doc, empresa, tercero, cuenta)
  const nit = doc.terceroNit
  const nombre = tercero?.nombre ?? nit
  const cc = { centroCosto: doc.centroCosto }
  let l: LineaAsiento[]
  if (esIngreso(doc)) {
    l = [
      D(doc.formaPago === 'contado' ? '110505' : '130505', i.neto, `${doc.folio} · ${nombre}`, nit),
      D('135515', i.reteFuente, 'Retefuente practicada por el cliente', nit, { base: doc.base }),
      D('135517', i.reteIva, 'ReteIVA practicado por el cliente', nit, { base: doc.iva }),
      C(cuenta, doc.base, doc.lineas[0]?.descripcion ?? 'Venta', nit, cc),
      C('240801', doc.iva, 'IVA generado', nit, { base: doc.base }),
    ]
  } else if (doc.tipo === 'nota_credito') {
    l = doc.sentido === 'emitida'
      ? [D(cuenta, doc.base, `Devolución ${doc.folio}`, nit, cc), D('240801', doc.iva, 'Reversión IVA generado', nit, { base: -doc.base }), C('130505', doc.total, nombre, nit)]
      : [D(cuentaPorPagar(doc, cuenta), doc.total, nombre, nit), C(cuenta, doc.base, `Nota crédito ${doc.folio}`, nit, cc), C('240810', doc.iva, 'Reversión IVA descontable', nit, { base: -doc.base })]
  } else {
    l = [
      D(cuenta, doc.base, `${doc.lineas[0]?.descripcion ?? nombreCuenta(cuenta)} · ${doc.centroCosto}`, nit, cc),
      D('240810', doc.iva, 'IVA descontable', nit, { base: doc.base }),
      C(i.cuentaReteFuente || '236525', i.reteFuente, `Retefuente ${pct(i.tarifaRenta)}`, nit, { base: doc.base }),
      C('236701', i.reteIva, 'ReteIVA 15%', nit, { base: doc.iva }),
      C('236801', i.reteIca, `ReteICA ${doc.municipio ?? ''}`, nit, { base: doc.base }),
      C(cuentaPorPagar(doc, cuenta), i.neto, nombre, nit),
    ]
  }
  return { lineas: l.filter((x) => x.debito || x.credito), impuestos: i }
}

export interface Hallazgo { nivel: 'critico' | 'aviso'; codigo: 'NIT' | 'TOTAL' | 'CUFE' | 'DUPLICADO' | 'RADIAN' | 'FECHA' | 'IVA' | 'PUC' | 'PERIODO' | 'XML'; mensaje: string }

/** Auditoría preventiva. Un hallazgo crítico impide contabilizar. */
export function auditarDocumento(doc: Documento, empresa: Empresa, tercero: Tercero | undefined, todos: Documento[], fechaCorte: string): Hallazgo[] {
  const h: Hallazgo[] = []
  const crit = (codigo: Hallazgo['codigo'], mensaje: string) => h.push({ nivel: 'critico', codigo, mensaje })
  const aviso = (codigo: Hallazgo['codigo'], mensaje: string) => h.push({ nivel: 'aviso', codigo, mensaje })

  if (!tercero) crit('NIT', 'El tercero no está creado. Valida su RUT antes de causar.')
  else if (tercero.tipo !== 'exterior') {
    if (tercero.dv === null) aviso('NIT', 'El tercero no tiene dígito de verificación registrado.')
    else if (tercero.dv !== calcularDV(tercero.nit)) crit('NIT', `DV del NIT incorrecto: debería ser ${calcularDV(tercero.nit)}.`)
  }
  if (doc.origen === 'CUFE') crit('XML', `Borrador leído por CUFE${doc.faltantes?.length ? `: falta ${doc.faltantes.join(', ')}` : ''}. Carga el XML para poder contabilizar.`)
  if (doc.detalle?.ambiente === '2') crit('XML', 'Documento del ambiente de pruebas (habilitación): no tiene validez fiscal.')
  if (doc.base + doc.iva !== doc.total) crit('TOTAL', `Base + IVA (${cop(doc.base + doc.iva)}) no coincide con el total (${cop(doc.total)}).`)
  const suma = doc.lineas.reduce((s, l) => s + Math.round(l.cantidad * l.valorUnitario), 0)
  if (Math.abs(suma - doc.base) > Math.max(1, doc.lineas.length)) aviso('TOTAL', `La suma de las líneas (${cop(suma)}) difiere de la base (${cop(doc.base)}). Puede haber descuentos globales.`)
  if (!/^[0-9a-f]{96}$/i.test(doc.cufe)) crit('CUFE', 'El CUFE/CUDE no tiene la estructura SHA-384 (96 caracteres hexadecimales).')
  if (todos.some((o) => o.id !== doc.id && o.empresaId === doc.empresaId && o.terceroNit === doc.terceroNit && o.folio === doc.folio && o.tipo === doc.tipo && o.estado !== 'Rechazado')) crit('DUPLICADO', `Ya existe otro documento ${doc.folio} de este tercero.`)
  if (doc.lineas.some((l) => ![0, 5, 19].includes(l.tarifaIva))) aviso('IVA', 'Hay una tarifa de IVA distinta de 0%, 5% o 19%.')
  if (doc.fecha > fechaCorte) aviso('FECHA', 'La fecha del documento es posterior al corte.')
  if (empresa.bloqueadoHasta && doc.fecha <= empresa.bloqueadoHasta) crit('PERIODO', 'El documento pertenece a un periodo contable cerrado.')
  if (requiereAcuse(doc)) crit('RADIAN', 'Compra a crédito sin acuse: faltan los eventos 030 y 032 en RADIAN.')
  if ((doc.confianza ?? 100) < 80) aviso('PUC', 'Confianza baja en la cuenta sugerida: confirma el PUC.')
  return h
}

export const requiereAcuse = (d: Documento) => d.tipo === 'compra' && d.formaPago === 'credito' && !(d.radian.includes('030') && d.radian.includes('032'))
export const tieneCriticos = (h: Hallazgo[]) => h.some((x) => x.nivel === 'critico')

export interface AjusteCambio { diferencia: number; lineas: LineaAsiento[]; texto: string }

/** Ajuste por diferencia en cambio de una cuenta por pagar en moneda extranjera. */
export function ajusteDiferenciaCambio(usd: number, saldoLibros: number, trmCierre: number, nit: string): AjusteCambio {
  const nuevo = Math.round(usd * trmCierre)
  const dif = nuevo - saldoLibros
  const v = Math.abs(dif)
  const lineas = dif > 0
    ? [D('530525', v, 'Pérdida por diferencia en cambio', nit), C('221005', v, 'Ajuste pasivo USD', nit)]
    : dif < 0
      ? [D('221005', v, 'Ajuste pasivo USD', nit), C('421020', v, 'Ingreso por diferencia en cambio', nit)]
      : []
  return { diferencia: dif, lineas, texto: dif === 0 ? 'Sin diferencia' : dif > 0 ? 'Pérdida' : 'Ganancia' }
}

export const asientoCuadra = (l: LineaAsiento[]) => validarPartidaDoble(l).ok
