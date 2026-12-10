# Chess Dojo

Web estática de ajedrez 3D para aprender y entrenar. Stockfish aporta la verdad táctica y propone candidatas legales; un LLM con tu propia API key (BYOK) elige entre ellas, comenta tus jugadas y explica las suyas. La v1 incluye 20 niveles y Máximo, pistas progresivas, barra de evaluación, flecha de mejor jugada, revisión post-partida con precisión y momentos críticos, chat para preguntar por qué no otra jugada, importación de FEN, modo escalera con estadísticas por nivel, persistencia local en IndexedDB, música y sonido procedurales y exportación PGN/FEN. No usa backend, cuentas, analytics, cookies de terceros ni variables de entorno.

> **Estado: v1 cerrada.** FASE 1 (núcleo y tablero), FASE 2 (rival híbrido y BYOK), FASE 3 (look anime y animaciones), FASE 4 (música y sonido) y FASE 5 (entrenamiento y persistencia) están implementadas y probadas con Vitest. Quedan fuera de la v1 (P2): aperturas, repaso de errores propios, puzzles, personalidades del rival y proxy serverless para las claves.

## Desarrollo

Requisitos: Node 24 LTS y npm. Las versiones están fijadas en `.nvmrc`, `engines.node` y `package-lock.json`.

```bash
nvm use
npm ci
npm run dev
```

`npm ci` ejecuta `postinstall`, que inspecciona `node_modules/stockfish/bin`, copia el build **lite single-threaded** y su WASM a `public/engine/`, y genera `manifest.json`. Ese directorio está ignorado: no hace falta descargar el motor manualmente ni usar CDN, COOP o COEP.

`npm run dev` escucha en `0.0.0.0`, así que además de `Local: http://localhost:5173/` Vite imprime una línea `Network` (por ejemplo `http://192.168.1.20:5173/`) que puedes abrir desde el móvil u otro equipo de la misma red. `npm run preview` hace lo mismo en el puerto 4173. Es una comodidad de desarrollo en una red de confianza: mientras la pestaña esté abierta, cualquier dispositivo de esa red puede usar la aplicación y la key que tengas cargada. Para escuchar solo en esta máquina, `npm run dev -- --host localhost`. Si accedes por un nombre de host en vez de por IP, Vite lo rechaza por defecto; permítelo con `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=mi-equipo.local npm run dev`.

Vite 8 admite **un solo servidor por proyecto**: escribe un bloqueo en `node_modules/.vite/lock/` y un segundo `npm run dev` falla con `Found another Vite dev process for this project`. Si el servidor anterior quedó huérfano (cerraste la terminal que lo lanzó), `npm run dev` ahora lo detecta en `predev` y lo explica:

```bash
npm run dev:status   # muestra los servidores vivos de este proyecto
npm run dev:stop     # los detiene (SIGTERM y SIGKILL si no cede) y limpia el bloqueo
```

Comandos:

```bash
npm run dev:status    # servidores de Vite vivos de este proyecto
npm run dev:stop      # detenerlos y liberar el bloqueo
npm run lint          # ESLint sin warnings
npm run typecheck     # TypeScript strict
npm test              # Vitest, dominio y aplicación
npm run build         # tsc + sitio estático en dist/
npm run preview       # servir el build localmente
npm run format:check  # comprobar Prettier
```

## Cómo jugar

Juegas con blancas. Toca una pieza y luego una casilla marcada; en escritorio también funciona con ratón. Arrastra para orbitar o cambia a vista cenital. El slider ajusta la fuerza desde la siguiente jugada del rival, independientemente de la profundidad de las explicaciones. **Deshacer turno** cancela motor y LLM, invalida respuestas obsoletas y devuelve el turno a las blancas.

Los **ajustes simples** (nivel, modo, calidad, estudio, animaciones, música y efectos) viven en `localStorage`. Las **partidas terminadas, las revisiones y el progreso de la escalera** se guardan en IndexedDB detrás de un puerto de archivo propio (`ArchivePort`), en tu navegador y sin cuentas. La sección **Datos y privacidad** exporta e importa un JSON versionado y borra todo.

El panel se organiza en tres pestañas: **Jugar** (rival, acciones, coach e historial), **Entrenar** (revisión, chat y escalera) y **Ajustes** (resumen y accesos a preferencias, IA y datos). Las acciones de partida quedan fijas al hacer scroll, el historial y la exportación PGN/FEN se despliegan y los ajustes pesados viven en diálogos para no llenar el panel. Los cambios de preferencias se guardan solos con un pequeño retardo.

## Configurar la IA (BYOK)

Abre **Ajustes de IA**, elige proveedor y escribe libremente el modelo. Los presets son una lista editable y vacía por defecto: la aplicación no impone identificadores de modelos. El campo opcional de **modelo de revisión** se usa para el resumen post-partida; si lo dejas vacío se reutiliza el modelo del rival. El chat del coach usa siempre el modelo principal.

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

## Entrenamiento

- **Pistas progresivas.** El botón **Pista** avanza en tres pasos: _idea_ (tema táctico derivado del SAN y de la evaluación), _pieza_ (casilla de origen) y _jugada_ (SAN completo). La tabla de niveles decide cuántos pasos recibe cada nivel: 1–6 solo idea, 7–12 idea y pieza, 13–18 idea, pieza y jugada, 19–Máximo ninguna. Los análisis de ayuda usan siempre el motor al máximo, independientemente de la fuerza del rival, y se ejecutan en un segundo worker para no interrumpir el turno.
- **Barra de evaluación y flecha.** La barra convierte la evaluación en una probabilidad logística de victoria (la misma fórmula que la clasificación) y se muestra con la etiqueta `+1.2`/`-M3`. La flecha 3D marca la mejor jugada de la posición actual. Ambas respetan los interruptores `help.evaluationBar` y `help.bestMoveArrow` del nivel.
- **Revisión post-partida.** Al terminar una partida puedes analizarla: se evalúa cada posición una sola vez (n posiciones para n medias jugadas), se calcula la **precisión** con una curva exponencial sobre la pérdida de probabilidad de ganar, se listan los **momentos críticos** (pérdida ≥ 10 puntos, ordenados y limitados a tres) y se pide un **resumen** al LLM. Si configuras un _modelo de revisión_ se usa ese; si lo dejas vacío se usa el del rival. La navegación por jugadas reconstruye cada posición con `RulesPort.replay` y muestra el tablero sin animar.
- **Chat con el coach.** Elige una jugada legal y pregunta «¿por qué no…?». La aplicación analiza la posición antes y después de esa jugada, clasifica la pérdida y envía al LLM **solo esos hechos**: la respuesta nunca introduce tácticas nuevas. Con proveedores que soportan SSE el texto llega por streaming; si el endpoint rechaza el streaming se reintenta sin él. Sin API key el panel muestra los hechos del motor y no inventa explicaciones.
- **Importar FEN.** Carga finales o posiciones con las blancas en juego; el historial se reinicia y al terminar la posición se archiva como una partida más. Se rechazan FEN inválidos, con negras en juego o ya terminados, con un aviso claro.
- **Escalera.** En modo **Escalera** el nivel queda fijado por el progreso: ganar sube un nivel, perder sugiere bajar uno y las tablas mantienen. Se guardan partidas, victorias, derrotas y tablas por nivel, además del porcentaje de victorias. El modo **Manual** mantiene el slider libre y no toca el progreso.

## Datos y privacidad

- **IndexedDB** (`chess-dojo`, versión 2) guarda partidas, revisiones y progreso tras el puerto `ArchivePort`. Las migraciones son aditivas: v1 crea los almacenes y v2 añade el índice `level` sin borrar datos; los índices se crean con la transacción `versionchange` que IndexedDB entrega al abrir la base, porque `IDBDatabase.transaction()` no se puede usar mientras esa transacción está viva. Si una apertura falla, el error no se cachea: la siguiente operación reintenta. Si el navegador bloquea IndexedDB (modo privado), la aplicación usa un archivo en memoria y lo avisa en el panel.
- **Exportar JSON** genera un paquete versionado (`format: chess-dojo-backup`, `version: 1`) con ajustes, ajustes de IA sin clave, partidas, revisiones y progreso. **Importar JSON** valida con zod, rechaza versiones futuras y sustituye los datos; tras importar se recarga la página para aplicar los ajustes. **Borrar todos mis datos** elimina partidas, revisiones, progreso, ajustes, ajustes de IA y la clave guardada, y recarga la aplicación.
- La exportación no contiene claves: el contrato de ajustes no tiene ese campo y una prueba comprueba que el JSON no menciona `apiKey` ni `authorization`.

## Accesibilidad y móvil

- Objetivos táctiles de 44 px como mínimo, foco visible, `aria-pressed` en interruptores, `role="status"` en avisos y `aria-live` en el chat; la barra de evaluación expone su etiqueta como `img` con texto alternativo y contraste alto. Nada depende de _hover_.
- El tablero 3D se maneja con puntero o toque (selección de origen y destino); el resto de la interfaz —pestañas, paneles, pistas, revisión, chat, escalera y datos— es navegable por teclado con botones, campos y una tabla etiquetada. Las pestañas responden a flechas, Inicio y Fin; los diálogos atrapan el foco, se cierran con **Escape** y devuelven el foco al botón que los abrió. Un límite de error (`ErrorBoundary`) muestra un aviso con la opción de recargar en lugar de dejar la página en blanco.
- Vista responsive: en vertical el tablero va arriba y el panel inferior hace scroll; en horizontal el panel es lateral. `viewport-fit=cover`, safe areas y `touch-action` controlado en el canvas.
- El render se pausa con la pestaña oculta, el DPR está limitado (1,5 móvil / 2 escritorio) y el modo estudio o «reducir animaciones» elimina el bucle continuo. La música arranca apagada y solo se crea el `AudioContext` con un gesto.
- Las nuevas pistas, la flecha y la barra no añaden bucles de render: la flecha se reconstruye solo cuando cambia la mejor jugada y la revisión usa el modo de sincronización instantánea.

## Verificación de la v1

- `npm run lint`, `npm run typecheck`, `npm test` (127 pruebas en 32 archivos) y `npm run build` pasan; Prettier está limpio.
- Pruebas nuevas de la FASE 5: barra y etiquetas, pistas por nivel y temas, precisión y momentos críticos, escalera (subida, bajada, tablas, topes), migraciones de IndexedDB (v0→v2 y v1→v2), exportación/importación/borrado de datos con rechazo de JSON roto, forma inválida y versión futura, revisión (una sola evaluación por posición, resumen con modelo de revisión, cancelación) y chat (streaming, sin streaming, sin proveedor, jugada ilegal y error del proveedor).
- El build estático se sirvió con `vite preview` y respondió 200 con `dist/engine/` completo.
- **GitHub Actions** ejecutó `npm ci`, lint, typecheck, las pruebas y el build en el repositorio: correcto. El workflow hace el checkout con git explícito porque el repositorio usa formato de objeto SHA-256 y `actions/checkout` todavía no lo soporta (ver `docs/DECISIONS.md`).
- **Comprobación en navegador (2026-12-09):** con Chromium 159 headless y el protocolo de depuración se cargó la aplicación, se jugó c2–c4 con clics reales sobre el canvas 3D (respuesta c5 del motor), se confirmó que la base `chess-dojo` queda en versión 2 con el índice `games.level` y que la importación de un paquete JSON escribe partida y progreso en IndexedDB, sin excepciones ni avisos en consola. La partida completa con un LLM real, la revisión visual y el despliegue en Vercel siguen siendo comprobación manual del usuario.
- **Comprobación de interfaz (2026-12-10):** Chromium 159 headless sobre el build de `vite preview` en 1440x900 y 390x844: las tres pestañas aíslan su contenido y responden a flechas; los diálogos atrapan el foco y lo devuelven al cerrar con Escape; historial y exportación se despliegan; el móvil no tiene scroll horizontal; una jugada real c2–c4 recibe e5 del motor en 1,5 s y el cambio de calidad persiste tras recargar. Sin errores de consola (solo avisos de GPU de SwiftShader).

## Estilo visual y animación

- **Cel shading:** cuatro niveles de luz con `NearestFilter`, luz de contorno en bloque, especular recortado por geometría y contorno propio por casco invertido. `OutlineEffect` no se usa porque el casco permite compartir geometría y controlar el coste por calidad. Bloom suave solo en calidad alta.
- **Escenario:** plataforma de piedra flotante, cielo degradado al atardecer, sol, rocas y pétalos instanciados. Blancas marfil con capa coral; negras azul noche con gema violeta.
- **Piezas:** factoría procedural con cuerpo torneado, torre almenada, caballo extruido desde una silueta 2D, mitra, corona y cruz. Los ojos, el brillo, el parpadeo y las expresiones son piezas hijas animables. La interfaz pública es `PieceModelFactory.create(type, color)`; un adaptador `.glb` futuro puede devolver el mismo contrato `PieceModel` sin tocar la escena.
- **Animaciones:** idle con respiración, parpadeo y mirada al puntero; arcos con squash & stretch (salto del caballo, pisada de torre, deslizamiento del alfil); captura con impact frame, estrellitas y salida volando; amenaza, jaque, mate lento, promoción, enroque y captura al paso. Las jugadas normales duran 540–820 ms; el mate dura 1,25 s. El mood del LLM y los eventos del dominio alimentan las expresiones. La cola encadena snapshots, bloquea el canvas solo mientras anima y se salta con el botón o tocando el tablero.
- **Estudio y accesibilidad:** el modo estudio fuerza vista cenital, oculta caras/pétalos y detiene el render continuo. «Reducir animaciones» y `prefers-reduced-motion` resuelven cada estado sin esperas. Toda animación larga es saltable y no se depende de hover.
- **Rendimiento:** DPR limitado a 1,5 en móvil y 2 en escritorio; baja usa DPR 1 y desactiva contornos, sombras, bloom y pétalos. La media reduce pétalos y sombras; la alta añade rim y bloom. El render se pausa con la pestaña oculta y no hay render continuo en estudio/reducción. Cuerpo, acento, contorno y rim se fusionan por material para reducir draw calls; solo ojos y boca quedan como mallas animables. Cada modelo libera sus geometrías fusionadas al desaparecer y la escena dispone materiales, geometrías y texturas una vez.

La selección inicial es automática: móvil con cuatro núcleos o menos empieza en baja, el resto de móviles en media y escritorio en alta. Se puede cambiar en **Calidad gráfica**. Además, un gobernador mide el tiempo de frame y baja o recupera el perfil efectivo con histéresis (1,5 s lento / 6 s holgado), sin superar nunca la calidad elegida ni modificar la preferencia guardada. La meta es 60 fps en escritorio y 30 fps en un móvil de gama media con calidad automática; no se presenta como medida verificada porque el entorno disponible usa Chromium con SwiftShader (software), no un GPU físico.

El tablero se descarga después del primer render con `React.lazy` y un skeleton, y `three` viaja en un chunk propio que solo se pide al montarlo. Eso deja el JS inicial en unos 146 kB gzip (interfaz + React) frente a los 311 kB gzip del bundle único anterior; el chunk diferido de `three` son 157 kB gzip. El encuadre calcula la distancia de cámara con el aspect ratio actual, así que el tablero completo cabe también en vertical.

## Música y sonido

Todo el audio es procedural con Web Audio: no hay archivos `.mp3`, `.ogg` ni peticiones de red. El puerto `AudioEngine` desacopla el dominio del navegador y su único adaptador es `WebAudioEngine`.

- **Apagada por defecto.** El `AudioContext` no se crea al cargar la página: lo crea o lo reanuda el primer toque en el botón ♪ de la cabecera o en **Música**. Si la preferencia quedó guardada como activa, el contexto se reanuda en el primer gesto (`pointerdown`/`keydown`), tal como exigen las políticas de autoplay de iOS y Android. Se envía además un pulso silencioso para desbloquear Safari antiguo.
- **Lo-fi ambiental.** Progresión i–VI–III–VII, melodía en escala pentatónica menor, pads, bajo y percusión de ruido filtrado. El planificador (`MusicPlanner`) es dominio puro: recibe un `Random` con semilla inyectable y consume el flujo siempre en el mismo orden, así que la misma semilla produce la misma música. Tempo, progresión y umbral de percusión están en `src/config/audio.ts`.
- **Intensidad por tensión.** `tensionTarget` combina cambios bruscos de evaluación (pérdida de probabilidad de ganar de la última jugada evaluada), jaque o mate, material en juego y fase de la partida. La tensión sube rápido y baja lento mediante una aproximación exponencial (`smoothTension`, 1,2 s de subida y 3,2 s de bajada), y modula la densidad melódica, el brillo del filtro y la percusión, que solo entra por encima de 0,55. Al terminar la partida la música vuelve a una tensión calmada.
- **Efectos sincronizados.** Mover, capturar, jaque, mate, promoción e interfaz. El sonido de una jugada se dispara al empezar su animación y lleva un pequeño retardo calculado (impacto de captura, destello de promoción, rey amenazado) para coincidir con el fotograma clave. En modo estudio o con animaciones reducidas el efecto sale directamente del evento de la jugada. Los efectos tienen su propio interruptor.
- **Sin clics ni saturación.** Todas las ganancias usan rampas, las notas se sintetizan con envolventes de ataque/relajación, hay fundidos al activar o desactivar la música y el grafo termina en un `DynamicsCompressorNode` que actúa de limitador.
- **Pestaña oculta.** Al ocultarse la pestaña se suspende el `AudioContext` y se detiene el planificador; al volver se reanuda y se recalcula la ventana de anticipación para no acumular notas atrasadas.
- **Persistencia.** Interruptor de música, volumen y interruptor de efectos se guardan con el resto de ajustes simples (`StoragePort`), acotando el volumen entre 0 y 1 y aplicando música apagada por defecto si los datos guardados son antiguos o inválidos.

## Arquitectura

- `src/domain`: tipos, puertos (`LlmProvider`, `AudioEngine`, `StoragePort`, `ArchivePort`, `EnginePort`, `RulesPort`, `BoardRenderer`, `Random`), niveles y ayuda por nivel, candidatas, clasificación logística, evaluación, pistas, revisión, escalera, formato de datos, tensión musical, planificador lo-fi, mapa de SFX y bus de eventos, sin dependencias de plataforma.
- `src/application`: máquina explícita del turno, `GameSession` (turno, pistas, insight de la posición, escalera y archivado), `TurnOrchestrator` (análisis antes/después, prompt, zod, reintentos, timeout, cancelación, fallback y uso), `GameReviewer`, `CoachChat`, `AudioDirector` y la transferencia de datos (`dataTransfer`).
- `src/infrastructure`: chess.js, Stockfish UCI/Worker, adaptadores HTTP OpenAI/Anthropic con streaming SSE, IndexedDB (`idb`) con migraciones, archivo en memoria, almacenamiento separado de ajustes/clave, RNG con semilla y `WebAudioEngine`.
- `src/rendering`: `SceneController` (bucle, cámara, calidad, cola y ciclo de vida), `BoardScene`, `SkyEnvironment`, `PieceModelFactory`/`PieceModel`, materiales toon, efectos de impacto y utilidades de `dispose`.
- `src/presentation`: React, pestañas Jugar/Entrenar/Ajustes, ajustes BYOK, panel del coach, pistas y evaluación, revisión, chat, escalera, datos, diálogos modales con foco gestionado, hook de preferencias y estilos responsive.
- `src/i18n`: diccionarios tipados es/en; SAN se localiza para UI y prompt, mientras el contrato siempre devuelve UCI.
- `src/compositionRoot.ts`: cableado manual de dependencias.
- `config/levels.json`: 20 niveles + Máximo y políticas de candidatas/error.
- `config/classification.json`: escala logística y umbrales de mejor/buena/imprecisión/error/blunder por pérdida de probabilidad de ganar.
- `src/config/review.ts`: umbral de momento crítico (10 puntos) y número máximo de momentos mostrados.
- `config/levels.json` incluye `help` (pistas, barra, flecha): es la tabla que decide qué ayuda recibe cada nivel.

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

No hay router, rewrites ni funciones serverless. La base de Vite es `/`. `vercel.json` solo añade caché larga para `assets/` y `engine/`; no hay redirecciones ni variables.

## Licencias

- **Stockfish / `stockfish` (npm) — GPLv3.** El motor se sirve desde `public/engine/` (build lite de un solo hilo) y el paquete incluye `Copying.txt`. Distribuir la aplicación con el motor implica cumplir la GPLv3: conservar el aviso de licencia, entregar el código fuente correspondiente (o la oferta escrita) y no imponer restricciones adicionales sobre esa parte. Es una obligación real si publicas el sitio o el repositorio.
- **Resto de dependencias:** `chess.js` BSD-2-Clause, `idb` ISC, `react`/`react-dom` MIT, `three` MIT, `zod` MIT, `vite`/`vitest`/`eslint`/`prettier` MIT y `typescript` Apache-2.0. Se verificaron leyendo el campo `license` del paquete instalado.
- **Licencia del proyecto:** el código propio no declara licencia todavía (por defecto, todos los derechos reservados). Antes de publicar el repositorio hay que decidirla; la decisión está registrada en `docs/DECISIONS.md`. Esto no es asesoría legal.

## Fuera de la v1 (P2)

Aperturas por nombre, repaso de errores propios, puzzles generados desde blunders, personalidades del rival editables, PWA instalable y proxy serverless para las claves. El aviso previo de error (`help.blunderWarning`) queda reservado en la tabla de niveles: en la v1 el error se comunica después de la jugada mediante la clasificación.
