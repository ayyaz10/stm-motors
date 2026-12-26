import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  return {
    root: __dirname,
    plugins: [react()],
    base: '/',
    define: {
      __REPORTS_SUPABASE_URL__: JSON.stringify(env.VITE_REPORTS_SUPABASE_URL ?? ''),
      __REPORTS_SUPABASE_ANON_KEY__: JSON.stringify(env.VITE_REPORTS_SUPABASE_ANON_KEY ?? ''),
    },
    build: { outDir: 'dist', emptyOutDir: true },
  }
})
