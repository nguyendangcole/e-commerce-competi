import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Server-side Supabase client, created only when the database is configured.
 * Uses the service-role key: it never reaches the browser (server-only import)
 * and RLS stays closed to the anon key (supabase/schema.sql).
 */
let client: SupabaseClient | null | undefined;

export function isDatabaseConfigured(): boolean {
  return !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function supabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  client = isDatabaseConfigured()
    ? createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;
  return client;
}

/** Throw on a Supabase error so callers never render half-loaded data silently. */
export function must<T>(res: { data: T | null; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`Supabase ${what}: ${res.error.message}`);
  return res.data as T;
}
