import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // `host: true` equivale a escuchar en 0.0.0.0: además de `Local`, Vite imprime una
  // URL `Network` (p. ej. http://192.168.1.20:5173) que se puede abrir desde el móvil
  // u otro equipo de la LAN. Para volver a escuchar solo en esta máquina:
  // `npm run dev -- --host localhost`.
  server: {
    host: true,
    port: 5173,
  },
  preview: {
    host: true,
    port: 4173,
  },
  build: {
    target: 'es2022',
  },
});
