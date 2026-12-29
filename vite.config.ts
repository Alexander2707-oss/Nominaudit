import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { puenteNomiaudit } from './server/bridge.ts'

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), puenteNomiaudit(loadEnv(mode, process.cwd(), ''))],
  server: { host: '127.0.0.1', port: 5173 },
  preview: { host: '127.0.0.1', port: 4173 },
}))
