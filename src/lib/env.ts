/** First non-empty trimmed string. Marketplace and Vite use different names for the same values. */
export function firstNonEmpty(...values: Array<string | undefined | null>): string {
  for (const value of values) {
    const trimmed = value?.trim()
    if (trimmed) return trimmed
  }
  return ''
}

export type SupabaseBrowserEnv = {
  url: string
  anonKey: string
}

/**
 * Resolve the public Supabase URL and anon/publishable key.
 *
 * Vercel Marketplace injects NEXT_PUBLIC_SUPABASE_* (and unprefixed SUPABASE_*).
 * Vite only exposes VITE_* unless we also allow NEXT_PUBLIC_. Never use the
 * secret / service-role key here — that must stay on the server.
 */
export function resolveSupabaseBrowserEnv(
  env: Record<string, string | undefined>,
): SupabaseBrowserEnv {
  return {
    url: firstNonEmpty(env.VITE_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_URL),
    anonKey: firstNonEmpty(
      env.VITE_SUPABASE_ANON_KEY,
      env.VITE_SUPABASE_PUBLISHABLE_KEY,
      env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      env.SUPABASE_PUBLISHABLE_KEY,
      env.SUPABASE_ANON_KEY,
    ),
  }
}

/** Env names that are safe to publish to the browser, lowest priority last. */
const PUBLIC_URL_ALIASES = ['SUPABASE_URL'] as const
const PUBLIC_KEY_ALIASES = ['SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY'] as const

/**
 * Copy the unprefixed public Supabase values into the VITE_ namespace.
 *
 * Vite only exposes prefixed variables, and widening envPrefix to `SUPABASE_`
 * would also publish SUPABASE_SERVICE_ROLE_KEY and SUPABASE_JWT_SECRET to the
 * browser. Only the URL and the anon/publishable key are ever copied, and an
 * existing VITE_ value always wins. Returns only the keys that need setting.
 */
export function publicSupabaseEnvAliases(
  env: Record<string, string | undefined>,
): Record<string, string> {
  const aliases: Record<string, string> = {}

  const url = firstNonEmpty(...PUBLIC_URL_ALIASES.map((name) => env[name]))
  if (url && !firstNonEmpty(env.VITE_SUPABASE_URL)) aliases.VITE_SUPABASE_URL = url

  const anonKey = firstNonEmpty(...PUBLIC_KEY_ALIASES.map((name) => env[name]))
  if (anonKey && !firstNonEmpty(env.VITE_SUPABASE_ANON_KEY, env.VITE_SUPABASE_PUBLISHABLE_KEY)) {
    aliases.VITE_SUPABASE_ANON_KEY = anonKey
  }

  return aliases
}
