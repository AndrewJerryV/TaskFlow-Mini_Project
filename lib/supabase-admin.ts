import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export function getSupabaseAdmin(): SupabaseClient {
  const supabaseUrl =
    process.env.SUPABASE_URL ??
    process.env.NEXT_PUBLIC_SUPABASE_URL ??
    '';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';

  if (!supabaseUrl) {
    throw new Error(
      'Missing required server environment variable: SUPABASE_URL or NEXT_PUBLIC_SUPABASE_URL'
    );
  }

  if (!serviceRoleKey) {
    throw new Error(
      'Missing required server environment variable: SUPABASE_SERVICE_ROLE_KEY. Refusing to run privileged operations with a non-service-role key.'
    );
  }

  return createClient(supabaseUrl, serviceRoleKey);
}
