import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  build: { chunkSizeWarningLimit: 1000 },
  base: './',
  plugins: [react()],
})
