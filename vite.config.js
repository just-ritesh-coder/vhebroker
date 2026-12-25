import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig(({ command, mode }) => {
  const modeEnv = loadEnv(mode, process.cwd())
  const env = mode === 'android-production'
    ? { ...loadEnv('production', process.cwd()), ...modeEnv }
    : modeEnv
  if (command === 'build') {
    const { VITE_API_BASE_URL } = env
    const api = VITE_API_BASE_URL && URL.canParse(VITE_API_BASE_URL) && new URL(VITE_API_BASE_URL)
    if (mode !== 'android-development' && (!api || api.protocol !== 'https:' || api.username || api.password || api.search || api.hash)) {
      throw new Error('VITE_API_BASE_URL must be an HTTPS URL without credentials, a query, or a fragment.')
    }
    if (mode === 'android-development') {
      if (!env.VITE_ANDROID_API_BASE_URL) throw new Error('VITE_ANDROID_API_BASE_URL is required for Android development builds.')
      if (env.VITE_ANDROID_API_BASE_URL === 'https://vhebroker.onrender.com/api/v1') throw new Error('Android development builds must not target the production API.')
    }
    if (mode === 'android-production' && env.VITE_ANDROID_API_BASE_URL && env.VITE_ANDROID_API_BASE_URL !== 'https://vhebroker.onrender.com/api/v1') {
      throw new Error('Production Android API origin is fixed and cannot be overridden.')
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
