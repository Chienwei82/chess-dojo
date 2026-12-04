# Chess Dojo

Web estática de ajedrez 3D con rival híbrido: Stockfish analiza y propone candidatas legales, y un LLM con tu propia API key elige entre ellas, comenta tus jugadas y explica las suyas. Incluye 20 niveles y Máximo, reglas completas mediante chess.js, entrada táctil, cámara 3D/cenital, deshacer, historial SAN español/inglés, promoción y exportación PGN/FEN. No usa backend, cuentas, analytics ni variables de entorno.

> Las piezas son placeholders procedurales con `MeshToonMaterial`. Música, arte anime final, persistencia de partidas, pistas, chat libre y revisión pertenecen a fases posteriores.

## Desarrollo

Requisitos: Node 24 LTS y npm. Las versiones están fijadas en `.nvmrc`, `engines.node` y `package-lock.json`.

```bash
nvm use
npm ci
npm run dev
```

`npm ci` ejecuta `postinstall`, que inspecciona `node_modules/stockfish/bin`, copia el build **lite single-threaded** y su WASM a `public/engine/`, y genera `manifest.json`. Ese directorio está ignorado: no hace falta descargar el motor manualmente ni usar CDN, COOP o COEP.

Comandos:

```bash
npm run lint          # ESLint sin warnings
npm run typecheck     # TypeScript strict
npm test              # Vitest, dominio y aplicación
npm run build         # tsc + sitio estático en dist/
npm run preview       # servir el build localmente
npm run format:check  # comprobar Prettier
```

## Cómo jugar

Juegas con blancas. Toca una pieza y luego una casilla marcada; en escritorio también funciona con ratón. Arrastra para orbitar o cambia a vista cenital. El slider ajusta la fuerza desde la siguiente jugada del rival, independientemente de la profundidad de las explicaciones. **Deshacer turno** cancela motor y LLM, invalida respuestas obsoletas y devuelve el turno a las blancas. Nivel, calidad y ajustes no secretos de IA se guardan en `localStorage`; la partida no se persiste.

## Configurar la IA (BYOK)

Abre **Ajustes de IA**, elige proveedor y escribe libremente el modelo. Los presets son una lista editable y vacía por defecto: la aplicación no impone identificadores de modelos. El campo opcional de modelo de revisión solo se guarda para la fase 5.

- **Compatible con OpenAI:** `POST {baseUrl}/chat/completions`, `Authorization: Bearer …`, `max_completion_tokens` y `response_format: {"type":"json_object"}`. La base URL predeterminada es `https://api.openai.com/v1`. Si un servidor rechaza explícitamente `response_format`, el siguiente intento lo omite. Referencia: [Chat Completions](https://platform.openai.com/docs/api-reference/chat/create).
- **Anthropic:** `POST https://api.anthropic.com/v1/messages`, `x-api-key`, `anthropic-version: 2026-10-21` y `anthropic-dangerous-direct-browser-access: true`. Referencias: [Messages API](https://platform.claude.com/docs/en/api/messages) y [SDK de TypeScript/navegador](https://platform.claude.com/docs/en/cli-sdks-libraries/sdks/typescript).

**Probar conexión** hace una llamada pequeña con los valores del formulario, antes de guardarlos. Durante la partida se hace una llamada por turno y hasta dos reintentos ante JSON/contrato/jugada inválidos, timeout, red, servidor o 429. Los errores 401/403 y parámetros inválidos no se reintentan. Tras agotar los intentos, se juega la mejor candidata legal del motor y aparece un aviso; una respuesta defectuosa no interrumpe la partida.

La frecuencia del coach puede ser **siempre**, **solo imprecisión o peor** o **a demanda**. En el último caso, el botón del panel solicita aparte el comentario de la última jugada, sin volver a mover. El panel acumula tokens de todos los intentos y calcula el costo por partida con los precios USD por millón de tokens que introduzcas; ambos precios empiezan en cero.

### Riesgos y almacenamiento de la clave

- La clave se envía directamente del navegador al proveedor, nunca a un backend de Chess Dojo. Se usa `sessionStorage` por defecto y solo se copia a `localStorage` si marcas **recordar**. **Olvidar clave** la elimina de ambos almacenes.
- El campo está enmascarado. La clave no se incluye en prompts, URLs, logs, PGN/FEN, exportaciones ni ajustes serializados. No hay analytics ni scripts de terceros.
- **Riesgo inherente de BYOK en navegador:** cualquier script que se ejecute en el origen, una extensión con acceso a la página o alguien con acceso al navegador podría leer la clave. `localStorage` además sobrevive al cierre del navegador. Usa una clave con permisos y gasto limitados, revócala si sospechas exposición y evita «recordar» en equipos compartidos.
- No pongas claves en el repositorio ni en variables de entorno de Vite: cualquier valor `VITE_*` terminaría en el bundle público.

### Servidores locales y CORS

Un endpoint compatible alojado en otro origen debe aceptar `POST`, el header `Authorization` y `Content-Type`, y permitir explícitamente el origen desde el que sirves Chess Dojo (por ejemplo, el origen exacto de Vite, no `*` si el servidor combina credenciales). También debe responder correctamente al `OPTIONS` de preflight. Un fallo de red puede ser CORS aunque el servidor funcione con `curl`; revisa su consola y la pestaña Network. No uses una URL con la clave como query param. Anthropic requiere el header explícito de acceso directo indicado arriba.

## Arquitectura

- `src/domain`: tipos, puertos (incluido `LlmProvider`), niveles, candidatas, clasificación logística y bus de eventos, sin dependencias de plataforma.
- `src/application`: máquina explícita del turno, `GameSession` y `TurnOrchestrator` (análisis antes/después, prompt, zod, reintentos, timeout, cancelación, fallback y uso).
- `src/infrastructure`: chess.js, Stockfish UCI/Worker, adaptadores HTTP OpenAI/Anthropic, almacenamiento separado de ajustes/clave y RNG.
- `src/rendering`: `SceneController` y `PieceModelFactory` con Three.js.
- `src/presentation`: React, ajustes BYOK, panel del coach y estilos responsive.
- `src/i18n`: diccionarios tipados es/en; SAN se localiza para UI y prompt, mientras el contrato siempre devuelve UCI.
- `src/compositionRoot.ts`: cableado manual de dependencias.
- `config/levels.json`: 20 niveles + Máximo y políticas de candidatas/error.
- `config/classification.json`: escala logística y umbrales de mejor/buena/imprecisión/error/blunder por pérdida de probabilidad de ganar.

Las decisiones mínimas y compatibilidades de versiones están en `docs/DECISIONS.md`; las reglas de trabajo para agentes, en `AGENTS.md`.

## Despliegue: GitHub → Vercel

1. Crea un repositorio en GitHub y sube esta rama:

   ```bash
   git remote add origin https://github.com/TU_USUARIO/chess-dojo.git
   git push -u origin main
   ```

   Si `origin` ya existe, solo ejecuta `git push -u origin main`.

2. En Vercel, elige **Add New → Project** e importa ese repositorio de GitHub.
3. Selecciona el preset **Vite**. La configuración debe quedar así:
   - Install Command: `npm ci`
   - Build Command: `npm run build`
   - Output Directory: `dist`
4. **No añadas variables de entorno ni secretos.** Vercel ejecuta `postinstall`, por lo que Stockfish se regenera durante la instalación.
5. Despliega. Cada push a `main` actualiza producción; ramas y pull requests obtienen previews automáticos mediante la integración de GitHub.

No hay router, rewrites ni funciones serverless. La base de Vite es `/`.

## Licencia de Stockfish

Stockfish y el paquete npm `stockfish` se distribuyen bajo **GPLv3**; el paquete incluye `Copying.txt`. El motor se sirve localmente como parte de la aplicación. Antes de publicar el sitio o el repositorio, revisa las obligaciones de distribución y la licencia del proyecto (esto no es asesoría legal). El código no incorpora trackers ni scripts de terceros.
