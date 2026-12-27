import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { authenticateRequest, isAdmin } from '@/lib/server-auth';

export async function GET(request: Request) {
  const auth = await authenticateRequest(request);
  if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!isAdmin(auth)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const { data, error } = await getSupabaseAdmin().rpc('get_admin_create_user_v2_definition');

    if (error) {
      console.error('rpc-check error:', error);
      return NextResponse.json(
        { ok: false, error: 'Failed to load RPC definition' },
        { status: 500 }
      );
    }

    const definition = typeof data === 'string' ? data : '';
    const usesUsersTable = definition.includes('public.users');

    return NextResponse.json({
      ok: true,
      rpc: 'admin_create_user_v2',
      usesUsersTable,
      hasDefinition: definition.length > 0,
      definitionSnippet: definition.slice(0, 200)
    });
  } catch (error) {
    console.error('rpc-check error:', error);
    return NextResponse.json(
      { ok: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}
