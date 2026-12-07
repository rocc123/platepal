import { publicSupabaseEnvAliases, resolveSupabaseBrowserEnv } from '../src/lib/env.ts'

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message)
}

const marketplace = resolveSupabaseBrowserEnv({
  NEXT_PUBLIC_SUPABASE_URL: 'https://abc.supabase.co',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  SUPABASE_SECRET_KEY: 'should-not-be-used',
})
assert(marketplace.url === 'https://abc.supabase.co', 'maps Marketplace URL')
assert(marketplace.anonKey === 'sb_publishable_test', 'maps Marketplace publishable key')

const vitePrefersOwn = resolveSupabaseBrowserEnv({
  VITE_SUPABASE_URL: 'https://vite.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'vite-anon',
  NEXT_PUBLIC_SUPABASE_URL: 'https://other.supabase.co',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'other',
})
assert(vitePrefersOwn.url === 'https://vite.supabase.co', 'prefers VITE_ URL')
assert(vitePrefersOwn.anonKey === 'vite-anon', 'prefers VITE_ key')

const empty = resolveSupabaseBrowserEnv({})
assert(empty.url === '' && empty.anonKey === '', 'empty stays empty for local mode')

console.log('supabase env mapping: ok')

// --- publicSupabaseEnvAliases: unprefixed names must reach the browser safely ---

const aliased = publicSupabaseEnvAliases({
  SUPABASE_URL: 'https://unprefixed.supabase.co',
  SUPABASE_ANON_KEY: 'unprefixed-anon',
})
assert(aliased.VITE_SUPABASE_URL === 'https://unprefixed.supabase.co', 'aliases unprefixed URL')
assert(aliased.VITE_SUPABASE_ANON_KEY === 'unprefixed-anon', 'aliases unprefixed anon key')

const secretsStayServerSide = publicSupabaseEnvAliases({
  SUPABASE_URL: 'https://unprefixed.supabase.co',
  SUPABASE_ANON_KEY: 'unprefixed-anon',
  SUPABASE_SERVICE_ROLE_KEY: 'super-secret-service-role',
  SUPABASE_JWT_SECRET: 'super-secret-jwt',
  SUPABASE_SECRET_KEY: 'super-secret-key',
})
const aliasedValues = Object.values(secretsStayServerSide)
assert(!aliasedValues.some((value) => value.startsWith('super-secret')), 'never aliases a secret')
assert(Object.keys(secretsStayServerSide).length === 2, 'aliases only the URL and anon key')

const viteWins = publicSupabaseEnvAliases({
  VITE_SUPABASE_URL: 'https://vite.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'vite-anon',
  SUPABASE_URL: 'https://unprefixed.supabase.co',
  SUPABASE_ANON_KEY: 'unprefixed-anon',
})
assert(Object.keys(viteWins).length === 0, 'existing VITE_ values are left alone')

const publishableAliased = publicSupabaseEnvAliases({ SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x' })
assert(publishableAliased.VITE_SUPABASE_ANON_KEY === 'sb_publishable_x', 'aliases publishable key')

assert(Object.keys(publicSupabaseEnvAliases({})).length === 0, 'no env means no aliases')

console.log('supabase env aliases: ok')
