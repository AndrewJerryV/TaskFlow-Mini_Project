import { NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/server-auth';

// Columns safe to expose to any authenticated user
const SAFE_USER_COLUMNS = 'id, name, email, avatar_url, role, skills';

// GET /api/project-members?projectId=...
export async function GET(request: Request) {
    try {
        const auth = await authenticateRequest(request);
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const { searchParams } = new URL(request.url);
        const projectId = searchParams.get('projectId');
        if (!projectId) {
            return NextResponse.json({ error: 'Missing projectId' }, { status: 400 });
        }

        const supabase = auth.supabase;
        const { data: membershipData, error: memErr } = await supabase
            .from('project_members')
            .select('user_id')
            .eq('project_id', projectId);

        if (memErr) {
            console.error('project-members: membership query error', memErr);
            return NextResponse.json({ error: 'Failed to fetch project members' }, { status: 500 });
        }

        const userIds = (membershipData || []).map((m: any) => m.user_id);
        if (userIds.length === 0) return NextResponse.json([]);

        const { data: users, error: usersErr } = await supabase
            .from('users')
            .select(SAFE_USER_COLUMNS)
            .in('id', userIds);

        if (usersErr) {
            console.error('project-members: users query error', usersErr);
            return NextResponse.json({ error: 'Failed to fetch project members' }, { status: 500 });
        }
        return NextResponse.json(users || []);
    } catch (err) {
        console.error('project-members: unexpected error', err);
        return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to fetch project members' }, { status: 500 });
    }
}
