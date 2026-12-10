import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// 관리자 웹과 같은 GitHub Pages에 /app/ 아래로 올린다. 상대 경로로 빌드해 어느 주소에서도 열리게
export default defineConfig({
  base: './',
  plugins: [react()],
})
