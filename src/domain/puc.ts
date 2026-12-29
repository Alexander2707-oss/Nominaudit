/** Subconjunto del PUC para comerciantes (Decreto 2650 de 1993) usado por la app. */
export const PUC: Record<string, string> = {
  '110505': 'Caja general', '111005': 'Bancos moneda nacional', '130505': 'Clientes nacionales',
  '133005': 'Anticipos a proveedores', '135515': 'Retención en la fuente a favor', '135517': 'IVA retenido a favor', '135518': 'ICA retenido a favor',
  '143505': 'Mercancías no fabricadas por la empresa', '146505': 'Inventarios en tránsito',
  '151605': 'Edificios', '152005': 'Maquinaria y equipo', '152405': 'Muebles y enseres', '152805': 'Equipo de cómputo', '153205': 'Equipo médico', '154005': 'Flota y equipo de transporte',
  '159205': 'Dep. acum. construcciones', '159210': 'Dep. acum. maquinaria', '159215': 'Dep. acum. equipo de oficina', '159220': 'Dep. acum. equipo de cómputo', '159225': 'Dep. acum. equipo médico', '159235': 'Dep. acum. flota y equipo',
  '210510': 'Pagarés bancarios', '220505': 'Proveedores nacionales', '221005': 'Proveedores del exterior',
  '233525': 'CxP honorarios', '233530': 'CxP servicios técnicos', '233535': 'CxP mantenimiento', '233540': 'CxP arrendamientos', '233545': 'CxP transporte', '233550': 'CxP servicios públicos', '233555': 'CxP seguros', '233595': 'CxP otros costos y gastos',
  '236505': 'Retefuente salarios', '236515': 'Retefuente honorarios', '236525': 'Retefuente servicios', '236530': 'Retefuente arrendamientos', '236540': 'Retefuente compras', '236575': 'Autorretenciones',
  '236701': 'ReteIVA por pagar', '236801': 'ReteICA por pagar', '237005': 'Aportes EPS', '237006': 'Aportes ARL', '237010': 'Aportes caja de compensación, ICBF y SENA', '238030': 'Fondos de pensiones',
  '240405': 'Renta vigencia corriente', '240801': 'IVA generado', '240810': 'IVA descontable', '240895': 'IVA por pagar liquidado', '241205': 'ICA vigencia corriente',
  '250505': 'Salarios por pagar', '261005': 'Provisión cesantías', '261010': 'Provisión intereses a cesantías', '261015': 'Provisión vacaciones', '261020': 'Provisión prima de servicios',
  '311505': 'Aportes sociales', '330505': 'Reserva legal', '370505': 'Utilidades acumuladas',
  '412005': 'Ingresos agroindustria del café', '413595': 'Ventas al por mayor y al detal', '414005': 'Ingresos hoteles y restaurantes', '416505': 'Servicios de salud', '417005': 'Cuotas de administración P.H.', '417505': 'Devoluciones en ventas (DB)',
  '421005': 'Intereses ganados', '421020': 'Ingreso por diferencia en cambio', '429595': 'Aprovechamientos',
  '510506': 'Sueldos', '510515': 'Horas extras y recargos', '510527': 'Auxilio de transporte', '510530': 'Cesantías', '510533': 'Intereses a cesantías', '510536': 'Prima de servicios', '510539': 'Vacaciones',
  '510568': 'Aportes ARL', '510569': 'Aportes EPS', '510570': 'Aportes pensión', '510572': 'Aportes caja de compensación', '510575': 'Aportes ICBF', '510578': 'Aportes SENA',
  '511025': 'Asesoría jurídica', '511030': 'Asesoría financiera y contable', '511095': 'Otros honorarios', '511505': 'Gasto ICA', '511595': 'Otros impuestos (GMF)', '512010': 'Arrendamiento de construcciones', '512095': 'Otros arrendamientos',
  '513005': 'Seguros', '513505': 'Aseo y vigilancia', '513520': 'Procesamiento de datos y nube', '513525': 'Acueducto y alcantarillado', '513530': 'Energía eléctrica', '513535': 'Teléfono e internet', '513550': 'Transportes, fletes y acarreos', '513555': 'Gas', '513595': 'Otros servicios',
  '514510': 'Mantenimiento de edificaciones', '514525': 'Mantenimiento equipo de cómputo', '516005': 'Dep. construcciones', '516010': 'Dep. maquinaria', '516015': 'Dep. equipo de oficina', '516020': 'Dep. equipo de cómputo', '516025': 'Dep. equipo médico', '516035': 'Dep. flota y equipo',
  '519525': 'Elementos de aseo y cafetería', '519530': 'Útiles, papelería y fotocopias', '519545': 'Taxis y buses', '519560': 'Casino y restaurante', '519595': 'Otros gastos diversos',
  '523560': 'Publicidad y propaganda', '530505': 'Gastos bancarios', '530515': 'Comisiones bancarias', '530520': 'Intereses', '530525': 'Pérdida por diferencia en cambio', '539520': 'Multas y sanciones',
  '613595': 'Costo de ventas comercio', '614005': 'Costo hoteles y restaurantes', '616505': 'Costo servicios de salud', '612005': 'Costo industria del café',
}

const claves = Object.keys(PUC)

/** Acepta auxiliares (8+ dígitos) cuya subcuenta de 6 dígitos exista en el catálogo. */
export const existeCuenta = (c: string) => /^\d{6,10}$/.test(c) && c.slice(0, 6) in PUC
export const nombreCuenta = (c: string) => PUC[c.slice(0, 6)] ?? 'Cuenta fuera de catálogo'
export const clase = (c: string) => Number(c[0])
/** Activos, gastos y costos aumentan por el débito. */
export const naturalezaDebito = (c: string) => [1, 5, 6, 7].includes(clase(c))
export const buscarCuentas = (q: string) => {
  const t = q.toLowerCase()
  return claves.filter((c) => c.startsWith(t) || PUC[c].toLowerCase().includes(t))
}
