# Chess Dojo

Web estática de ajedrez 3D contra Stockfish. La FASE 1 incluye el núcleo jugable: 20 niveles y Máximo, reglas completas mediante chess.js, entrada táctil, cámara 3D/cenital, deshacer, historial SAN español, promoción y exportación PGN/FEN. No usa backend, cuentas, analytics ni variables de entorno.

> Las piezas son placeholders procedurales con `MeshToonMaterial`. LLM/coach, música, arte anime final, persistencia de partidas, pistas y revisión pertenecen a fases posteriores.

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

Juegas con blancas. Toca una pieza y luego una casilla marcada; en escritorio también funciona con ratón. Arrastra para orbitar o cambia a vista cenital. El slider ajusta la fuerza desde la siguiente jugada del rival. **Deshacer turno** cancela cualquier análisis pendiente y devuelve el turno a las blancas. Nivel y calidad se guardan en `localStorage`; la partida no se persiste.

## Arquitectura

- `src/domain`: tipos, puertos, niveles, candidatas y bus de eventos, sin dependencias de plataforma.
- `src/application`: máquina explícita del turno y `GameSession`.
- `src/infrastructure`: chess.js, Stockfish UCI/Worker, almacenamiento y RNG.
- `src/rendering`: `SceneController` y `PieceModelFactory` con Three.js.
- `src/presentation`: React y estilos responsive.
- `src/compositionRoot.ts`: cableado manual de dependencias.
- `config/levels.json`: 20 niveles + Máximo y políticas de candidatas/error.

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
