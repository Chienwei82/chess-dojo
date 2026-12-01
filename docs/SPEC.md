Chess Dojo — SPEC v1
Diseño cerrado el 30 de noviembre de 2026. «Chess Dojo» es un nombre de trabajo y se puede cambiar. Guardar en el repositorio como docs/SPEC.md: es la fuente de verdad que leen los agentes de código en cada fase.
1. Visión y alcance
Juego de ajedrez 3D para aprender y entrenar. El usuario juega contra un rival controlado por un LLM al que conecta con su propia API key (estilo OpenAI o Anthropic). El LLM comenta las jugadas del usuario y explica por qué elige las suyas. Un motor de ajedrez aporta la verdad táctica.
La v1 incluye lo marcado P0 y P1 en la sección 7. Quedan fuera de la v1 (P2): nombre de aperturas, repaso de errores propios, puzzles generados desde blunders, personalidades del rival editables, PWA instalable y proxy serverless para las claves.
2. Decisiones cerradas
• Modo híbrido: chess.js aporta las reglas; Stockfish (WASM) evalúa y propone candidatas; el LLM elige entre las candidatas, comenta y explica. El LLM nunca valida legalidad ni se usa como calculador táctico.
• Piezas: siluetas clásicas reconocibles con proporciones chibi, cara y expresiones; cel shading estilo anime; «modo estudio» sin caras y con animación mínima.
• Plataforma: web estática sin backend, pensada para escritorio y móvil desde la primera fase. Repositorio en GitHub, desplegado en Vercel.
• Claves: cada usuario pone la suya (BYOK) y viaja del navegador directo al proveedor.
• Música: procedural, apagada por defecto.
• Idioma: español por defecto con notación española (C, A, T, D, R) y opción en inglés.
• Persistencia: local (IndexedDB), sin cuentas.
• Uso: personal, pero diseñado para poder publicarse.
3. Stack
• Node LTS vigente y npm con package-lock.json. Vite + React + TypeScript en modo strict + three.js.
• Usar las versiones estables más recientes al crear el proyecto, verificadas en npm (no de memoria), y fijarlas con el lockfile.
• Dependencias previstas: chess.js, stockfish (paquete npm de Stockfish.js), zod, idb, una store ligera (Zustand) o useReducer, Vitest, ESLint y Prettier. No añadir otras sin justificarlo en docs/DECISIONS.md.
• three.js se usa de forma imperativa dentro de una clase SceneController montada desde un componente React (sin react-three-fiber). React se limita a la UI: paneles, ajustes, comentarios.
4. Arquitectura (Clean Code, puertos y adaptadores)
• Capas: domain (TypeScript puro, sin React, three.js ni window), application (casos de uso y orquestadores), infrastructure (adaptadores), presentation (React), rendering (three.js), más audio, i18n y config (JSON de niveles y clasificación).
• Puertos: RulesPort, EnginePort, LlmProvider, StoragePort, AudioEngine, BoardRenderer, Clock y Random (RNG con semilla inyectable).
• Patrones: Strategy (proveedores LLM, política de nivel), Factory (PieceModelFactory, LlmProviderFactory), Observer o bus de eventos (los eventos del dominio mueven render, audio y UI), máquina de estados explícita del turno (idle → userMoving → analyzing → opponentThinking → animating → idle, más gameOver) y Command para deshacer.
• Reglas: el dominio no conoce la infraestructura. Inyección de dependencias manual en un composition root. Los efectos (render, audio) reaccionan a eventos, nunca al revés.
5. Reglas, motor y niveles
Reglas (RulesPort sobre chess.js): jugadas legales, jaque, mate, ahogado, tablas (repetición triple, regla de 50 jugadas, material insuficiente), FEN, PGN y deshacer.
Motor (EnginePort):
• Stockfish en un Web Worker con el build lite de un solo hilo. El paquete stockfish incluye varios builds; los nombres de archivo cambian entre versiones y pueden llevar hash, así que hay que inspeccionar el paquete instalado en vez de asumirlos.
• Ese build funciona en cualquier hosting estático sin cabeceras especiales (COOP/COEP); setoption name Threads no tiene efecto en él. Los assets se sirven localmente, no desde un CDN.
• Wrapper UCI propio: uci e isready, setoption (MultiPV, UCI_LimitStrength, UCI_Elo, Skill Level), position fen … moves …, go depth o go movetime, stop. Parseo de info (score cp o mate, multipv, pv) y de bestmove. Cola de comandos, un solo análisis activo, cancelación y terminate() al desmontar.
Niveles (config/levels.json): 20 niveles más «Máximo».
• Elo objetivo aproximado de 400 a 2400, por interpolación lineal redondeada a 50 (nivel 1 = 400, nivel 10 = 1350, nivel 20 = 2400). El Elo es referencial: no equivale al de Chess.com o Lichess y se podrá calibrar.
• UCI_Elo admite de 1320 a 3190 y está calibrado para controles de tiempo largos, así que con tiempos cortos la fuerza real puede variar. Con la interpolación anterior, los niveles 1 a 9 quedan por debajo del piso y se simulan: Skill Level 0, profundidad 1 a 3, ventana de evaluación amplia y error intencional. Los niveles 10 a 20 usan UCI_LimitStrength + UCI_Elo. «Máximo» no limita el motor.
• Cada nivel define: targetElo, parámetros del motor (limitStrength, uciElo, skill, depth o movetimeMs), candidates.count, candidates.evalWindowCp, blunderProbability y help (pistas, barra de evaluación, flecha de mejor jugada, aviso previo de error).
Turno híbrido:
1.  Analizar la posición con MultiPV.
2.  Filtrar candidatas dentro de evalWindowCp del mejor valor y limitarlas a count.
3.  Con probabilidad blunderProbability, añadir una jugada claramente peor dentro del margen del nivel.
4.  El LLM elige una de la lista y la explica.
5.  La app valida que sea legal y pertenezca a la lista; si no, reintenta o usa el fallback.
Modos: manual (slider libre) y escalera (ganar sube un nivel, perder sugiere bajar uno, tablas mantienen; progreso persistente). La profundidad de las explicaciones (principiante, intermedio, avanzado) es un ajuste independiente de la fuerza del rival. Sin reloj por defecto; reloj opcional con tiempo base e incremento.
6. Contrato con el LLM
Proveedores (LlmProvider): complete(request, { signal }) devuelve texto y uso de tokens. Dos adaptadores:
• Compatible con OpenAI: Chat Completions con baseUrl configurable (sirve para servidores locales). Pedir JSON con response_format cuando el endpoint lo soporte y tolerar texto alrededor del JSON.
• Anthropic: Messages API desde el navegador con x-api-key, anthropic-version y el header de acceso directo desde navegador (anthropic-dangerous-direct-browser-access: true).
• El modelo es un campo libre con presets editables; no cablear nombres de modelos. Verificar endpoints, headers y parámetros contra la documentación vigente de cada proveedor al implementar.
Claves: sessionStorage por defecto; localStorage solo si el usuario marca «recordar». Nunca en logs, URLs, exportaciones ni commits. Campo enmascarado y botón «olvidar clave». Cero analytics y cero scripts de terceros, porque la clave vive en el navegador.
Una llamada por turno: el LLM responde un objeto JSON validado con zod con cuatro campos: userMoveComment (texto o null), move (jugada en UCI, una de la lista recibida), explanation (texto) y mood (uno de neutral, happy, worried, confident, surprised).
Contexto por turno (compacto): FEN; últimas N jugadas en SAN localizado; bando que mueve; descripción del nivel del rival; idioma y profundidad de explicación; hechos del motor (evaluación antes y después de la jugada del usuario, su clasificación, mejor alternativa); y candidatas con evaluación (UCI + SAN localizado). La instrucción es comentar solo hechos recibidos y no inventar tácticas. El LLM siempre devuelve UCI; la app localiza SAN para mostrar y para el prompt.
Robustez: parseo tolerante (quitar bloques de código), validación con esquema, hasta 2 reintentos informando el error concreto y fallback a la candidata del motor con aviso visible. AbortController al deshacer o reiniciar y tokens de turno para ignorar respuestas obsoletas.
Frecuencia del coach: siempre, solo si hay imprecisión o peor, o a demanda (el comentario sobre la jugada del usuario se pide aparte con un botón).
Costo: acumular el uso de tokens por partida y mostrar tokens y costo estimado con precios por millón de tokens editables por el usuario (sin precios cableados). Modelo opcional distinto para la revisión post-partida.
Errores: mensajes claros para 401/403, 429 (con backoff), timeout y fallo de red o CORS (algunos proveedores o servidores locales exigen permitir CORS).
7. Entrenamiento
Clasificación de jugadas: por pérdida de probabilidad de ganar, calculada con una fórmula logística desde centipeones (el mate se mapea a un valor extremo). Categorías: mejor, buena, imprecisión, error, blunder. Umbrales iniciales en config/classification.json: imprecisión desde 5 puntos porcentuales de pérdida, error desde 10, blunder desde 20; todos ajustables.
• P0: jugadas legales resaltadas, deshacer, comentario por jugada, explicación del rival, nivel ajustable, export PGN y FEN.
• P1: pistas progresivas (idea, pieza, jugada), barra de evaluación, revisión post-partida (precisión, momentos críticos, resumen del LLM), chat para preguntar por qué no otra jugada (con hechos del motor sobre esa jugada), importar FEN para practicar finales, modo escalera con estadísticas por nivel.
• P2 (fuera de la v1): aperturas, repaso de errores propios, puzzles desde blunders, personalidades del rival editables.
8. Estilo visual y animación
• Escenario: plataforma flotante en el cielo al atardecer, con pétalos. Blancas marfil, negras azul noche y un acento de color por equipo (capa o gema).
• Cel shading: MeshToonMaterial con gradientMap de 3 a 4 tonos (NearestFilter), sombras con tinte de color, rim light, brillo especular en bloque. Contorno por casco invertido propio (alternativa: OutlineEffect de three/addons). Bloom suave opcional.
• Piezas: geometría procedural (LatheGeometry, primitivas, extrusión para el caballo) detrás de PieceModelFactory, de modo que se pueda pasar a modelos .glb sin tocar el resto. Proporciones chibi con silueta clásica inconfundible, ojos con brillo y parpadeo.
• Animaciones (menos de 1 s en jugadas normales): idle (respiración, parpadeo, mirada que sigue el cursor); movimiento en arco con squash & stretch (el caballo salta, la torre pisa, el alfil se desliza); captura con impact frame (destello, líneas de velocidad, micro pausa) y la pieza capturada sale volando entre estrellitas; la pieza amenazada se asusta; el jaque hace temblar al rey; el mate lo deja KO en cámara lenta; promoción con destello; enroque y captura al paso con animación propia. Las expresiones responden a eventos del dominio y al mood del LLM. Toda animación larga se puede saltar con un toque.
• Cámara: órbita limitada y vista cenital 2D, con coordenadas a-h y 1-8 visibles.
• Modo estudio: animación mínima, sin caras, vista cenital y sin render continuo en reposo.
• Ajustes: calidad baja, media o alta (automática según dispositivo) y reducir animaciones (respeta prefers-reduced-motion).
9. Música y sonido
• Procedural con Web Audio, sin archivos de audio.
• Apagada por defecto. El primer toque en el botón de música crea o reanuda el AudioContext (política de autoplay). Interruptor y volumen persistidos.
• Lo-fi ambiente en escala pentatónica con RNG con semilla. Percusión suave solo con tensión alta.
• La tensión (0 a 1) se calcula en el dominio desde cambios bruscos de evaluación, jaque, material en juego y fase de la partida, con transiciones suaves.
• SFX procedurales (mover, capturar, jaque, mate, promoción, UI) con interruptor propio, sincronizados con las animaciones.
• Pausar al ocultar la pestaña. La lógica de tensión y el planificador se prueban sin Web Audio.
10. Móvil y accesibilidad
• Responsive desde la primera fase: en vertical, tablero arriba y panel inferior desplegable; en horizontal, panel lateral.
• Entrada con pointer events: tocar origen y luego destino (arrastre opcional); touch-action controlado en el canvas; objetivos táctiles de al menos 44 px; nada que dependa de hover.
• viewport con viewport-fit=cover y safe areas; devicePixelRatio limitado (hasta 2 en escritorio, 1.5 en móvil); ResizeObserver y cambios de orientación; pausa del render con la pestaña oculta.
• Vibración háptica opcional, contraste suficiente, foco visible y tamaño de texto del coach ajustable.
11. Persistencia e i18n
• IndexedDB (idb): partidas, estadísticas por nivel, revisiones y ajustes. Exportar e importar JSON versionado (sin claves) y botón «borrar todos mis datos» que incluye la clave.
• i18n: diccionarios tipados es y en sin librerías pesadas; notación española o inglesa conmutable.
12. Calidad y pruebas
• TypeScript strict, ESLint, Prettier y commits convencionales.
• Vitest sobre dominio y aplicación: reglas, clasificación, tabla de niveles, filtrado de candidatas, contrato y validación del LLM con un proveedor falso, tensión y planificador de música. Sin pruebas del render 3D.
• CI en GitHub Actions: npm ci, lint, typecheck, test y build.
13. Despliegue: GitHub y Vercel
• Sitio estático de Vite: npm run build genera dist. Vercel detecta Vite sin configuración especial. Sin variables de entorno ni secretos (BYOK). base de Vite por defecto (/).
• Motor: el script scripts/sync-engine.mjs copia a public/engine/ los archivos del build lite de un solo hilo del paquete stockfish. Se ejecuta en postinstall y public/engine/ va en .gitignore, de modo que un npm ci limpio en Vercel lo regenera. Si se comprueba que eso falla, comitear los archivos.
• vercel.json solo si hace falta: cache largo para assets con hash y para public/engine/. Sin rewrites (no hay router).
• README: crear el repo en GitHub, subir, importar el repo en Vercel (preset Vite), previews automáticos por rama y PR, sin variables de entorno.
• Licencia: Stockfish es GPLv3 (el paquete npm publicado también). Para uso personal no hay problema; antes de hacer público el sitio o el repo conviene revisar la licencia del proyecto (esto no es asesoría legal) y documentarla en el README.
• BYOK en producción: la clave va del navegador al proveedor; documentar que cualquier script de la página podría verla y mantener cero scripts de terceros. Un proxy serverless en Vercel queda como mejora futura, no v1.
14. Convenciones para agentes
• Leer este SPEC antes de cada fase y no salirse del alcance de esa fase.
• Escribir pruebas junto con cada pieza de dominio. No añadir dependencias no listadas sin justificarlo.
• Al terminar: ejecutar lint, typecheck, test y build; actualizar el README; commits pequeños y legibles; sin TODOs sueltos.
• Si algo del SPEC es ambiguo o inviable, elegir la alternativa mínima y registrarla en docs/DECISIONS.md en lugar de detenerse a preguntar.
