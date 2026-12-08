# Decisiones de implementación

## FASE 1

- **Sin LLM:** una estrategia local elige entre las candidatas legales de Stockfish. La probabilidad de error usa el RNG inyectado; nunca se inventan jugadas fuera de las reglas.
- **TypeScript 6.0.3:** npm ofrece TypeScript 7.0.2 como `latest`, pero `typescript-eslint@8.74.0` declara compatibilidad `>=4.8.4 <6.1.0`. Se fija la versión estable compatible más reciente para evitar una instalación con peers inválidos.
- **Node 24 LTS:** `.nvmrc` fija 24.23.0 y `engines.node` exige la línea 24, disponible y verificada en el entorno de desarrollo.
- **Persistencia mínima:** solo nivel y calidad se guardan en `localStorage`; las partidas viven en memoria. No se usa IndexedDB en esta fase.
- **Movimiento instantáneo del rival:** la máquina incluye `animating`, pero la FASE 1 no introduce animaciones de piezas; ese estado se atraviesa inmediatamente tras validar la jugada.
- **Cancelación UCI:** `stop` cancela el análisis en curso y el adaptador reinicia el protocolo con `isready` antes del siguiente análisis. Los resultados antiguos se descartan mediante identificadores de petición.

- **Notación:** el historial usa SAN español (`C`, `A`, `T`, `D`, `R`) transformado desde el SAN estándar de chess.js. El PGN conserva el SAN portable de chess.js.

## FASE 2

- **HTTP verificado el 2026-12-04:** OpenAI usa `POST {baseUrl}/chat/completions`, Bearer, `max_completion_tokens` y `response_format: json_object`; Anthropic usa `POST /v1/messages`, `max_tokens`, `x-api-key`, `anthropic-version: 2026-10-21` y `anthropic-dangerous-direct-browser-access: true`. Fuentes oficiales: [OpenAI Chat](https://platform.openai.com/docs/api-reference/chat/create), [Anthropic Messages](https://platform.claude.com/docs/en/api/messages) y [SDK TypeScript](https://platform.claude.com/docs/en/cli-sdks-libraries/sdks/typescript). No se añaden SDKs: `fetch` y `zod` bastan para los dos contratos pequeños.
- **Compatibilidad JSON:** un 400 que menciona `response_format`/JSON marca ese modelo en la instancia del adaptador y produce un reintento sin el campo. No se hace una llamada oculta adicional: cuenta como uno de los dos reintentos del turno.
- **Modelos y precios no cableados:** modelo, presets y precios comienzan vacíos/cero y son editables. El adaptador no interpreta nombres de modelos. El modelo de revisión solo se almacena; no hay revisión en esta fase.
- **Clave separada del estado:** `BrowserKeyStorage` usa `sessionStorage` salvo «recordar», migra entre almacenes al guardar y borra ambos al olvidar. La clave vive solo en memoria de UI/sesión/adaptador y en ese almacenamiento; nunca en `GameSessionState`, prompts ni exportaciones.
- **Evaluación y clasificación:** se analizan secuencialmente el FEN previo y posterior con las opciones del nivel. Cada score UCI se normaliza desde el bando al que evalúa Stockfish hacia el usuario antes de aplicar `1 / (1 + exp(-cp/400))`; mate usa el valor extremo existente de `scoreInCentipawns`. «Mejor» admite como máximo 0,5 puntos porcentuales de pérdida; buena queda por debajo de 5, imprecisión desde 5, error desde 10 y blunder desde 20. Todo está en `config/classification.json`.
- **Reintentos mínimos:** tres llamadas como máximo (inicial + dos reintentos). Autenticación y parámetros inválidos no se reintentan; JSON/contrato/jugada, red, servidor, timeout, formato no soportado y 429 sí. 429 respeta `Retry-After` acotado o usa backoff exponencial. Cada reintento informa a UI y añade el tipo de error al prompt.
- **Fallback y demanda:** el fallback es la mejor candidata filtrada y legal, no una respuesta del LLM. La petición a demanda reutiliza los hechos del último turno, valida el mismo contrato y solo actualiza el comentario; nunca aplica la jugada devuelta.
- **i18n:** el historial conserva SAN portable y SAN español de Fase 1. UI y prompt eligen una u otra forma según el ajuste; el esquema admite únicamente UCI para `move`.

## FASE 3

- **Sin dependencias nuevas:** se usan `three`, sus addons oficiales (`EffectComposer`, `UnrealBloomPass`, `OutputPass`, `mergeGeometries`) y utilidades del DOM. El contorno es un casco invertido propio (`BackSide`, escala 1,055), no `OutlineEffect`, para compartir geometría y poder desactivarlo por calidad.
- **Toon:** `MeshToonMaterial` con `gradientMap` de cuatro tonos, `NearestFilter`, sin mipmaps y sin espacio de color. El rim es un shader de borde en bloque activo solo en alta; el brillo especular se resuelve con una geometría recortada y el bloom queda limitado a alta.
- **Identidad y `.glb`:** `PieceModelFactory.create()` devuelve `PieceModel` (raíz, visual, cara, expresión y poses), no una jerarquía concreta. Un futuro adaptador GLB puede construir ese contrato sin cambiar `SceneController`. El caballo actual usa `ExtrudeGeometry` con bisel sobre una silueta 2D.
- **Geometría por material:** cuerpo, acento, contorno y rim se fusionan en una malla por material; ojos, brillo, boca y cejas permanecen separados para parpadear y expresar. Cada pieza queda por debajo de 15 mallas. Las geometrías fusionadas pertenecen al modelo y se destruyen en `release()`; las fuentes y materiales compartidos se liberan solo en `factory.dispose()`.
- **Plan de animación:** `planMoveAnimation(before, after)` es dominio puro y deriva captura normal, captura al paso, enroque, promoción, jaque, mate y amenazas desde dos snapshots legales. No decide legalidad ni mueve piezas: solo describe el efecto visual del movimiento ya validado.
- **Cola:** `AnimationQueue` serializa planes y conserva el snapshot final de cada uno. Si el rival responde antes de que acabe la animación del jugador, la segunda animación empieza desde el estado de la primera, no desde el último snapshot global. `skip()` resuelve el plan actual; tocar el canvas o el botón lo salta. Las jugadas normales quedan por debajo de 1 s; solo el mate usa 1,25 s por ser cámara lenta y siempre es saltable.
- **Entrada:** la aplicación conserva su máquina de estados y legalidad. El `SceneController` ignora selecciones mientras la cola está activa y el primer toque la salta; así el bloqueo afecta solo al tablero y no a reiniciar/deshacer desde el panel.
- **Expresiones:** los eventos del plan mandan (confianza al mover, sorpresa al ser capturado, miedo al estar amenazado/jaque, KO al mate) y el mood del último comentario del LLM se aplica a las negras en reposo. En estudio las caras se ocultan.
- **Calidad:** perfiles centralizados en `qualityProfile`. Baja: DPR 1, sin contorno/sombras/bloom/pétalos. Media: hasta DPR 1,5, sombras 512 y 20 pétalos. Alta: hasta DPR 2 en escritorio, rim, bloom, sombras 1024 y 36 pétalos. La detección automática baja a `low` en móvil con cuatro núcleos o menos.
- **Render bajo demanda:** estudio y reducción no mantienen un `requestAnimationFrame` continuo; la cámara/estado invalidan un frame cuando cambia algo. En modo normal el idle anima pétalos y respiración. La pestaña oculta cancela el frame y pausa la cola sin acumular tiempo.
- **Layout:** en escritorio el shell ocupa `100dvh` para que el tablero completo quepa y el panel lateral haga scroll; en vertical móvil vuelve a flujo normal para conservar el panel inferior desplazable.
- **Verificación visual:** Chromium 159 con WebGL 2 (SwiftShader) validó alta, baja móvil 390×844, estudio sin render continuo, captura de e2–e4 y respuesta, sin excepciones ni errores WebGL. La medición de fps en SwiftShader no es representativa de hardware y no se usa para afirmar las metas de 60/30 fps.
