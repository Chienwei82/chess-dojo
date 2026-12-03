# Decisiones de implementación

## FASE 1

- **Sin LLM:** una estrategia local elige entre las candidatas legales de Stockfish. La probabilidad de error usa el RNG inyectado; nunca se inventan jugadas fuera de las reglas.
- **TypeScript 6.0.3:** npm ofrece TypeScript 7.0.2 como `latest`, pero `typescript-eslint@8.74.0` declara compatibilidad `>=4.8.4 <6.1.0`. Se fija la versión estable compatible más reciente para evitar una instalación con peers inválidos.
- **Node 24 LTS:** `.nvmrc` fija 24.23.0 y `engines.node` exige la línea 24, disponible y verificada en el entorno de desarrollo.
- **Persistencia mínima:** solo nivel y calidad se guardan en `localStorage`; las partidas viven en memoria. No se usa IndexedDB en esta fase.
- **Movimiento instantáneo del rival:** la máquina incluye `animating`, pero la FASE 1 no introduce animaciones de piezas; ese estado se atraviesa inmediatamente tras validar la jugada.
- **Cancelación UCI:** `stop` cancela el análisis en curso y el adaptador reinicia el protocolo con `isready` antes del siguiente análisis. Los resultados antiguos se descartan mediante identificadores de petición.
- **Notación:** el historial usa SAN español (`C`, `A`, `T`, `D`, `R`) transformado desde el SAN estándar de chess.js. El PGN conserva el SAN portable de chess.js.
