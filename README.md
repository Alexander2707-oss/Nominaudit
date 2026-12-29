# Nomiaudit

Plataforma de contabilidad, auditoría y operación financiera para Colombia, con un agente que propone y un contador que aprueba.

**Todos los datos incluidos son DEMO / MOCK.** Empresas, NIT, saldos, CUFE y documentos son ficticios. La app no transmite a la DIAN, a bancos ni a operadores PILA.

## Arrancar

Requiere Node 22.19 o superior. El puente confía en los certificados del sistema, así que funciona detrás de antivirus o proxies que inspeccionan HTTPS.

```bash
npm install
npm run dev        # http://127.0.0.1:5173
```

| Comando | Qué hace |
|---|---|
| `npm test` | Pruebas del motor contable, el lector UBL, el puente y el estado |
| `npm run typecheck` | Revisión de tipos |
| `npm run build` | Compilación en `dist/` |
| `npm run preview` | Sirve la compilación, con el puente local, en el puerto 4173 |

## Modelos de IA (opcional)

Sin configurar nada, el agente usa reglas locales. Para usar un modelo, copia `.env.example` como `.env.local` y reinicia el servidor. Las llaves las lee solo el proceso de Node.

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

También funcionan `GEMINI_API_KEY`, `GROQ_API_KEY` y Ollama local. La llave que escribas en Ajustes IA vive en memoria y se pierde al recargar.

## Estructura

| Ruta | Contenido |
|---|---|
| `src/domain/` | Reglas contables y tributarias puras, sin interfaz ni red |
| `src/store/app.ts` | Estado por empresa. Todo asiento pasa por `asentarEn`, que valida partida doble y bloqueo por fecha |
| `src/agent/` | Máquina de estados del agente y adaptadores de modelos |
| `src/screens/` | Las 7 pantallas |
| `server/bridge.ts` | Puente local: modelos de IA y lectura de sitios oficiales permitidos |
| `src/data/demo.ts` | Datos ficticios |

## Antes de usarlo con datos reales

- **Parámetros:** `src/domain/parametros.ts` contiene UVT, tarifas, tasa de mora y topes de 2026 con su fuente. Actualízalos cada año y cada mes de mora.
- **Persistencia:** los datos se guardan en `localStorage`, sin usuarios, cifrado ni respaldo. Sirve para demostrar, no para llevar la contabilidad de un cliente.
- **Exógena:** el XML es un borrador interno, no el esquema oficial. Usa el prevalidador de la DIAN.
- **Puente:** funciona en `dev` y `preview`. Publicar solo `dist/` deja la app sin modelos ni navegación real.

## Seguridad del agente

- La navegación es simulada por defecto. El modo real solo lee páginas públicas de una lista de dominios oficiales, sin sesión, formularios ni descargas.
- Ninguna tarea contabiliza sin que pulses Aprobar.
- El modelo no recibe datos de la empresa salvo que actives "Compartir contexto con la IA".
