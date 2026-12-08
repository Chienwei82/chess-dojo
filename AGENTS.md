# Reglas para agentes — Chess Dojo

La fuente de verdad es `docs/SPEC.md`. Estas reglas operativas implementan su §14.

1. Lee `docs/SPEC.md` completo antes de cada fase y limita los cambios al alcance solicitado. La v1 está cerrada con las fases 1–5 implementadas (`memory-bank/phase-1.md` a `phase-5.md`). Quedan fuera de la v1 (P2): aperturas, repaso de errores, puzzles, personalidades del rival, proxy serverless, arte final en `.glb` y el aviso previo de error (`help.blunderWarning`).
2. Escribe pruebas Vitest junto con cada pieza de dominio o aplicación. El dominio debe permanecer en TypeScript puro, sin React, Three.js ni APIs del navegador.
3. No añadas dependencias fuera de las previstas en el SPEC sin justificarlas antes en `docs/DECISIONS.md`.
4. Respeta los puertos y la inyección manual del composition root. chess.js valida todas las reglas; Stockfish solo analiza. Ninguna interfaz visual ni rival puede introducir jugadas ilegales.
5. Conserva TypeScript strict, los commits convencionales y los archivos formateados con Prettier. No dejes TODOs sueltos.
6. Si una ambigüedad o inviabilidad exige decidir, adopta la alternativa mínima y regístrala en `docs/DECISIONS.md`; no detengas el trabajo para preguntar por detalles menores.
7. Al terminar ejecuta, como mínimo: `npm run lint`, `npm run typecheck`, `npm test` y `npm run build`. Actualiza README y documentación afectada.
8. Verifica que `npm ci` regenera `public/engine/`; no edites ni commits esos artefactos. Los nombres reales se resuelven mediante `scripts/sync-engine.mjs` y su manifiesto.
9. Haz commits pequeños y legibles. No incluyas secretos, claves, variables de entorno, partidas persistidas ni salidas de build.
