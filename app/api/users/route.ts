import { NextResponse } from 'next/server';
import { getSupabaseForRequest } from '@/lib/server-supabase-helper';
import { authenticateRequest, isAdmin } from '@/lib/server-auth';

// Columns safe to expose to any authenticated user (no password hash / PII beyond basics)
const SAFE_USER_COLUMNS =
  'id, name, email, avatar_url, role, created_at, skills, wellness_score, max_workload';

export async function GET(request: Request) {
    try {
        const auth = await authenticateRequest(request);
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const supabase = getSupabaseForRequest(request);
        const { data: users, error } = await supabase.from('users').select(SAFE_USER_COLUMNS);
        if (error) {
            console.error('Error fetching users:', error);
            return NextResponse.json({ error: 'Failed to fetch users' }, { status: 500 });
        }
        return NextResponse.json(users || []);
    } catch (error) {
        console.error('Error fetching users:', error);
        return NextResponse.json({ error: error instanceof Error ? error.message : 'Failed to fetch users' }, { status: 500 });
    }
}

export async function POST(req: Request) {
    try {
        const auth = await authenticateRequest(req);
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        // Only Admins can create users; new accounts always start as Members.
        // Role changes go through PATCH /api/users/[id]/role.
        if (!isAdmin(auth)) {
            return NextResponse.json({ error: 'Only Admins can create users' }, { status: 403 });
        }

        const body = await req.json();
        if (!body.fullName || !body.email) {
            return NextResponse.json({ error: 'Name and email are required' }, { status: 400 });
        }

        // Use a dedicated client so we never persist credentials in public tables
        const supabase = getSupabaseForRequest(req);
        const newUser = {
            id: crypto.randomUUID(),
            name: body.fullName,
            email: body.email,
            role: 'Member',
            dob: body.dob || null,
            skill_experience: body.skillExperience || {},
            max_workload: body.maxWorkload || 5,
            created_at: new Date().toISOString(),
        };

        const { data, error } = await supabase.from('users').insert(newUser).select(SAFE_USER_COLUMNS).single();
        if (error) {
            console.error('Error creating user:', error);
            return NextResponse.json({ error: 'Failed to create user' }, { status: 500 });
        }

        return NextResponse.json(data);
    } catch (error) {
        console.error('Error creating user:', error);
        return NextResponse.json(
            { error: error instanceof Error ? error.message : 'Failed to create user' },
            { status: 500 }
        );
    }
}
