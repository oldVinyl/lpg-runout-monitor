import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Relative base: the same build works on localhost, GitHub Pages or a USB stick server.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { port: 5173 },
  worker: { format: 'es' },
})
