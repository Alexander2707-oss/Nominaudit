# CLAUDE.md — Memoria y Especificación Maestra del Proyecto: Nomiaudit

## 1. Visión General del Proyecto
**Nomiaudit** es una plataforma y agente autónomo de contabilidad, auditoría y operación financiera moldeado exclusivamente para la normativa, operación bancaria y ecosistema tributario de **Colombia**.

A diferencia de un software contable tradicional, Nomiaudit actúa como un **contador virtual con "manos y ojos en el PC"** y una ventana de **Mini-PC / Navegador en vivo**, capaz de:
- Investigar normativa, validar NITs/RUT y extraer datos de portales o documentos.
- Automatizar la descarga, lectura, auditoría y causación de documentos electrónicos (al estilo **Kontalid**).
- Integrar módulos completos de contabilidad NIIF, impuestos, tesorería, nómina y operación comercial (inspirados en **Siigo, Alegra, World Office y Loggro**).
- Operar siempre con **trazabilidad auditable** y **control humano** antes de confirmar asientos o transmisiones críticas.

---

## 2. Arquitectura y Pantallas del Proyecto (Export de Stitch)
Respeta fielmente la estructura modular y las 7 vistas exportadas bajo `stitch_autonomous_ai_accountant_platform/`:
1. `1._command_center_espacio_contador` — **Centro de Comando (Espacio Contador):** panel multi-empresa por NIT, KPIs financieros en COP $, cola de acciones priorizadas por IA y calendario tributario con alertas.
2. `2._ai_agent_hands_eyes_live_browser` — **Agente IA & Mini-PC / Navegador en vivo:** vista dividida con viewport de navegador/PC simulado (barra de búsqueda/URL, cursor/actividad en vivo), log de ejecución paso a paso, chat y controles humanos (**Pausar**, **Tomar control**, **Aprobar**, **Rechazar**).
3. `3._causaci_n_inteligente_dian` — **Causación Inteligente DIAN:** tabla de documentos electrónicos (ventas, compras, notas crédito, documento soporte, acuses RADIAN), sugerencia de cuenta PUC con porcentaje de confianza, desglose de impuestos (IVA, Retefuente, ICA) y panel lateral con vista previa PDF/XML vs. asiento contable NIIF (Débito/Crédito).
4. `4._conciliaci_n_bancaria_con_ia` — **Conciliación Bancaria con IA:** cruce en doble columna entre extractos de bancos colombianos/billeteras y registros contables, coincidencias automáticas con botón de confirmación masiva, diferencias, comisiones y cartera pendiente.
5. `5._impuestos_niif_e_informes` — **Impuestos, NIIF e Informes:** pre-armado de Formulario 300 (IVA), Retención en la Fuente, ICA, generador XML de información exógena, certificados de retención, Balance General, Estado de Resultados (NIIF Pymes/Plenas) y liquidadores de intereses moratorios y sanción de extemporaneidad.
6. `6._operaciones_n_mina_e_industria` — **Operaciones, Nómina e Industria:** pestañas para facturación electrónica y POS (incluyendo flujos por WhatsApp/voz), nómina electrónica y planilla PILA, inventarios multibodega/importaciones y módulos sectoriales (restobar, alojamientos, propiedad horizontal).
7. `7._cerebro_ia_e_integraciones` — **Cerebro IA e Integraciones:** configuración de API Keys (Claude, modelos gratuitos/abiertos como Gemini Free, Groq, Ollama local), reglas contables/PUC personalizadas por empresa y conectores (DIAN, bancos colombianos, WhatsApp Bot, e-commerce y Buzón Inteligente).

---

## 3. Sistema de Diseño Obligatorio (Dual Theme)
### Navegación y Layout
- **Barra superior dinámica y sticky** (NO usar barra lateral izquierda).
- Elementos en la fila de utilidad: logo **Nomiaudit**, selector multi-empresa por NIT (**Espacio Contador**), buscador rápido (`⌘K`), selector de modelo IA activo, campana de notificaciones/alertas fiscales, toggle **Modo Oscuro / Modo Claro** y perfil del contador.
- Fila inferior de pestañas dinámicas con acceso a las 7 pantallas y botón de **mega-menú** desplegable.
- Canvas principal a ancho fluido con espaciado limpio y jerarquía financiera clara.

### Paleta de Colores (Estricto — sin colores extra)
- **Modo Oscuro (por defecto):**
  - `dark-surface`: `#0F172A` (fondo completo de página, body y barra superior; nunca fondo blanco)
  - `dark-surface-card`: `#131C2E` (tarjetas, paneles y menús desplegables)
  - `dark-outline`: `#1E293B` (bordes y divisores)
  - `dark-on-surface`: `#CBD5E1` (texto principal)
  - `dark-muted`: `#94A3B8` (etiquetas, textos secundarios, iconos inactivos)
  - `dark-gold`: `#D4AF37` (acentos, estado activo, botones principales, highlights IA y cifras clave)
  - `dark-on-gold`: `#0F172A` (texto sobre botones dorados)
- **Modo Claro:**
  - `light-surface`: `#F8FAFC` (fondo de página)
  - `light-surface-card`: `#FFFFFF` (tarjetas y paneles)
  - `light-outline`: `#E2E8F0` (bordes)
  - `light-on-surface`: `#0F172A` (texto principal)
  - `light-muted`: `#64748B` (textos secundarios)
  - `light-gold`: `#B8922A` (acentos y botones principales)
  - `light-on-gold`: `#303030` (texto sobre botones dorados)

### Tipografía
- Títulos y encabezados: `Plus Jakarta Sans`
- Cuerpo, tablas y controles: `Inter`
- Cifras en COP $, NITs, códigos PUC, consecutivos y atajos: `JetBrains Mono` con `tabular-nums`.

---

## 4. Alcance Funcional Detallado (Lógica de Negocio)
1. **Multi-empresa ("Espacio Contador"):**
   - Cambiar de NIT activo actualiza dinámicamente KPIs, facturas, extractos, impuestos, nómina, reglas IA y calendario fiscal.
   - Soporte de metadatos por empresa: razón social, NIT con dígito de verificación, régimen tributario (Común, Simple, Gran Contribuyente, etc.) y estado de cumplimiento.
2. **Contabilidad y NIIF:**
   - Validación obligatoria de **partida doble** (`SUM(Débito) === SUM(Crédito)`) antes de aprobar o contabilizar cualquier comprobante.
   - Soporte conceptual para NIIF Plenas, NIIF para Pymes y microempresas, centros de costos, plantillas de comprobantes, bloqueo por fechas, depreciaciones, amortizaciones y ajuste por diferencia en cambio.
3. **DIAN y Causación Inteligente:**
   - Flujo completo para facturas de venta, compra, notas crédito, documento soporte y acuses de recibo RADIAN.
   - Cálculo de base gravable, IVA, Retención en la Fuente, ReteICA/ICA y sugerencia de cuenta PUC con porcentaje de confianza.
   - Estados del documento: `Pendiente`, `Sugerido por IA`, `En revisión`, `Aprobado / Causado`, `Rechazado`.
4. **Conciliación Bancaria y Tesorería:**
   - Cruce de movimientos bancarios/billeteras (Bancolombia, Davivienda, BBVA, Banco de Bogotá, Occidente, Agrario, Caja Social, AV Villas, Popular, Nequi, etc.) frente a asientos contables.
   - Detección de coincidencias exactas/probables, partidas pendientes, comisiones/GMF y confirmación masiva de coincidencias de alta confianza.
5. **Impuestos, Reportes y Liquidadores:**
   - Pre-cálculo de IVA (Formulario 300), Retención en la Fuente, ICA, estructura XML de medios magnéticos (Exógena) y certificados de retención.
   - Estados financieros reactivos a partir de los movimientos de la empresa activa.
   - Liquidadores de intereses moratorios y sanción de extemporaneidad.
6. **Operaciones, Nómina e Industria:**
   - Módulo de facturación electrónica / POS (con flujo asistido por WhatsApp/voz).
   - Nómina electrónica y estimación de planilla PILA.
   - Inventarios multibodega, importaciones y vistas sectoriales (Restobar, Alojamientos, Propiedad Horizontal).
7. **Agente IA y "Mini-PC / Navegador en vivo":**
   - Cola de tareas del agente con estados (`En espera`, `Ejecutando`, `Esperando aprobación`, `Pausado`, `Completado`, `Error`).
   - Registro auditable en tiempo real de cada paso (búsqueda web, validación RUT/NIT, lectura XML/PDF, propuesta de asiento).
   - Proveedor de IA intercambiable mediante adaptadores desacoplados (Claude API, Gemini Free, Groq, Ollama local).
   - Todo acceso real a navegador, sistema de archivos o portales externos debe ir **aislado detrás de interfaces claras, permisos explícitos y modo simulación/demo por defecto**.

---

## 5. Plan de Implementación por Bloques
Trabaja estrictamente en este orden:
1. **Bloque 1 — Estado global, tema dual y navegación:** store/contexto para empresa activa (NIT), tema oscuro/claro persistente, modelo IA seleccionado, mega-menú, buscador `⌘K` y enrutamiento/navegación entre las 7 pantallas.
2. **Bloque 2 — Causación DIAN y motor NIIF:** modelos de datos, utilidades de cálculo de impuestos y validador de partida doble, conectados a la pantalla de Causación Inteligente.
3. **Bloque 3 — Conciliación, impuestos, reportes y operaciones:** lógica de cruce bancario, pre-cálculos tributarios, liquidadores, estados financieros y módulos de nómina/operación.
4. **Bloque 4 — Agente IA y Mini-PC:** máquina de estados del agente, cola de tareas, simulador interactivo de búsqueda web/navegador, log en tiempo real y controles humanos.
5. **Bloque 5 — Integración total y verificación:** reemplazar datos estáticos sueltos en las 7 pantallas por el estado reactivo y servicios modulares; verificar que no haya errores en consola, que el cambio de tema y de NIT funcionen en todas las vistas y que las validaciones contables respondan correctamente.

---

## 6. Reglas de Trabajo y Calidad para Claude Code
- **Empieza ejecutando:** inspecciona el repositorio, define la estructura de carpetas/módulos y avanza por bloques sin pedir confirmaciones innecesarias para pasos evidentes.
- **Reporte al cerrar cada bloque:** indica brevemente (1) qué archivos creaste o modificaste, (2) cómo probarlo y (3) cuál es el siguiente bloque.
- **Integridad contable:** nunca inventes saldos, NITs, resoluciones ni estados DIAN reales; etiqueta claramente todos los datos de ejemplo como `DEMO / MOCK`.
- **Seguridad:** no hardcodees API keys ni credenciales; usa variables de entorno o almacenamiento local seguro solo para pruebas, y mantén cualquier automatización de navegador/PC acotada y reversible.
- **Consistencia visual:** no introduzcas colores fuera de la paleta dual de Nomiaudit (`surface`, `surface-card`, `outline`, `on-surface`, `muted`, `gold`, `on-gold`).
