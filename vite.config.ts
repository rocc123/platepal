import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { publicSupabaseEnvAliases, resolveSupabaseBrowserEnv } from './src/lib/env.ts'

// Supabase's dashboard and the Vercel integration also expose the unprefixed
// SUPABASE_URL / SUPABASE_ANON_KEY names. Vite's envPrefix cannot pick those up
// without also publishing SUPABASE_SERVICE_ROLE_KEY and SUPABASE_JWT_SECRET to
// the browser, so copy only the two public values into the VITE_ namespace.
Object.assign(process.env, publicSupabaseEnvAliases(process.env))

/** A production build with no Supabase keys still works, but only in local mode. */
function warnIfLocalMode(command: string) {
  if (command !== 'build') return
  const { url, anonKey } = resolveSupabaseBrowserEnv(process.env)
  if (url && anonKey) return

  const missing = [!url && 'URL', !anonKey && 'anon/publishable key'].filter(Boolean).join(' and ')
  console.warn(
    [
      '',
      '  ⚠  Building WITHOUT Supabase — the app will run in local mode.',
      `     Missing: Supabase ${missing}.`,
      '     Meals stay in each browser and nothing is written to Supabase.',
      '',
      '     To fix, set these in the Vercel project (Settings → Environment',
      '     Variables), for every environment you deploy, then redeploy:',
      '       VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY',
      '     NEXT_PUBLIC_SUPABASE_* and unprefixed SUPABASE_URL /',
      '     SUPABASE_ANON_KEY work too. These are baked in at build time, so a',
      '     redeploy is required after changing them.',
      '',
    ].join('\n'),
  )
}

export default defineConfig(({ command }) => {
  warnIfLocalMode(command)

  return {
    // Marketplace syncs NEXT_PUBLIC_SUPABASE_*; Vite needs this prefix to expose them.
    envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
    plugins: [react()],
    server: {
      host: '0.0.0.0',
      port: 4521,
      strictPort: true,
      proxy: {
        '/api/usda': {
          target: 'https://api.nal.usda.gov',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/usda/, '/fdc/v1'),
        },
      },
    },
    preview: {
      host: '0.0.0.0',
      port: 4521,
      strictPort: true,
    },
  }
})
