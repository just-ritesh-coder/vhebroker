import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig(({ command, mode }) => {
  if (command === 'build') {
    const { VITE_API_BASE_URL } = loadEnv(mode, process.cwd())
    const api = URL.canParse(VITE_API_BASE_URL) && new URL(VITE_API_BASE_URL)
    if (!api || api.protocol !== 'https:' || api.username || api.password || api.search || api.hash) {
      throw new Error('VITE_API_BASE_URL must be an HTTPS URL without credentials, a query, or a fragment.')
    }
  }

  return {
    plugins: [react()],
    base: './',
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
    },
    server: {
      port: 5173,
      strictPort: true,
      host: true,
    },
  }
})
