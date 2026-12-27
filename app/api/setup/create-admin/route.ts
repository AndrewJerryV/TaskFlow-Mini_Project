import { NextResponse } from 'next/server';
import {
  guardSetupRequest,
  sanitizeSqlLiteral,
  getErrorMessage,
  runManagementQuery,
} from '@/lib/setup-guard';

export async function POST(request: Request) {
  try {
    const body = await request.json() as {
      supabaseUrl?: string;
      accessToken?: string;
      name?: string;
      email?: string;
      password?: string;
      setupSecret?: string;
    };

    const guard = guardSetupRequest(request, body);
    if (!guard.ok) return guard.response;

    const name = body.name?.trim() ?? '';
    const email = body.email?.trim().toLowerCase() ?? '';
    const password = body.password ?? '';

    if (!name || !email || password.length < 6) {
      return NextResponse.json(
        { ok: false, error: 'Enter admin name, email, and a password with at least 6 characters.' },
        { status: 400 }
      );
    }

    let safeName: string;
    let safeEmail: string;
    try {
      safeName = sanitizeSqlLiteral(name);
      safeEmail = sanitizeSqlLiteral(email, 254);
      // Password only needs quote doubling + control-char rejection (handled by sanitizer)
      if (/[\u0000-\u001f\u007f\\]/.test(password) || password.length > 200) {
        throw new Error('Password contains unsupported characters.');
      }
    } catch (err) {
      return NextResponse.json(
        { ok: false, error: err instanceof Error ? err.message : 'Invalid input.' },
        { status: 400 }
      );
    }
    const safePassword = password.replaceAll("'", "''");

    // Bootstrap lockout: refuse to create another admin once one exists,
    // unless SETUP_BOOTSTRAP_SECRET is configured (admin recovery path).
    if (!guard.hasBootstrapSecret) {
      const check = await runManagementQuery(
        guard.projectRef,
        guard.accessToken,
        `select count(*)::int as admin_count from public.users where role = 'Admin';`,
        true
      );
      if (check.ok) {
        const adminCount = Number(check.result?.result?.[0]?.admin_count ?? 0);
        if (adminCount > 0) {
          return NextResponse.json(
            { ok: false, error: 'Setup already completed. Set SETUP_BOOTSTRAP_SECRET to re-run admin creation.' },
            { status: 403 }
          );
        }
      } else if (check.status !== 404) {
        return NextResponse.json({ ok: false, error: check.message }, { status: check.status });
      }
    }

    const sql = `
      -- Temporarily bypass the first-user trigger so this guarded bootstrap
      -- endpoint can explicitly (re)create an Admin account.
      do $$ begin
        execute 'alter table public.users disable trigger trg_assign_first_user_admin';
      exception when others then null; end $$;

      with upsert_auth_user as (
        insert into auth.users (
          id,
          instance_id,
          aud,
          role,
          email,
          encrypted_password,
          email_confirmed_at,
          raw_app_meta_data,
          raw_user_meta_data,
          created_at,
          updated_at
        )
        values (
          gen_random_uuid(),
          '00000000-0000-0000-0000-000000000000',
          'authenticated',
          'authenticated',
          '${safeEmail}',
          crypt('${safePassword}', gen_salt('bf')),
          now(),
          '{"provider":"email","providers":["email"]}'::jsonb,
          jsonb_build_object('name', '${safeName}'),
          now(),
          now()
        )
        on conflict (email) do update set
          encrypted_password = excluded.encrypted_password,
          email_confirmed_at = coalesce(auth.users.email_confirmed_at, now()),
          raw_app_meta_data = excluded.raw_app_meta_data,
          raw_user_meta_data = excluded.raw_user_meta_data,
          updated_at = now()
        returning id, email
      ),
      upsert_identity as (
        insert into auth.identities (
          id,
          user_id,
          provider_id,
          identity_data,
          provider,
          last_sign_in_at,
          created_at,
          updated_at
        )
        select
          gen_random_uuid(),
          id,
          id::text,
          jsonb_build_object(
            'sub', id::text,
            'email', email,
            'email_verified', true,
            'phone_verified', false
          ),
          'email',
          now(),
          now(),
          now()
        from upsert_auth_user
        where not exists (
          select 1
          from auth.identities existing_identity
          where existing_identity.user_id = upsert_auth_user.id
            and existing_identity.provider = 'email'
        )
        returning user_id
      )
      insert into public.users (
        id,
        email,
        name,
        role,
        skills,
        wellness_score,
        max_workload
      )
      select
        id,
        email,
        '${safeName}',
        'Admin',
        '{}'::text[],
        85,
        5
      from upsert_auth_user
      on conflict (id) do update set
        email = excluded.email,
        name = excluded.name,
        role = 'Admin',
        wellness_score = 85,
        max_workload = 5;

      do $$ begin
        execute 'alter table public.users enable trigger trg_assign_first_user_admin';
      exception when others then null; end $$;
    `;

    const result = await runManagementQuery(guard.projectRef, guard.accessToken, sql, false);

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.message || 'Supabase could not create the admin login.' },
        { status: result.status }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: getErrorMessage(error) },
      { status: 500 }
    );
  }
}
