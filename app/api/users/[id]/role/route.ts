import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest, isAdmin } from '@/lib/server-auth';

export async function PATCH(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const auth = await authenticateRequest(request);
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        if (!isAdmin(auth)) {
            return NextResponse.json({ error: 'Forbidden. Only Admins can change roles.' }, { status: 403 });
        }

        const body = await request.json();
        const { role } = body;

        if (!role || !['Admin', 'Manager', 'Member'].includes(role)) {
            return NextResponse.json({ error: 'Invalid role' }, { status: 400 });
        }

        const resolvedParams = await params;
        if (resolvedParams.id === auth.userId) {
            return NextResponse.json({ error: 'Cannot change your own role' }, { status: 403 });
        }

        const supabase = auth.supabase;
        const { data: targetUser } = await supabase.from('users').select('id, role').eq('id', resolvedParams.id).maybeSingle();
        if (!targetUser) {
            return NextResponse.json({ error: 'User not found' }, { status: 404 });
        }

        const { error: updateError } = await supabase.from('users').update({ role }).eq('id', resolvedParams.id);
        if (updateError) {
            return NextResponse.json({ error: 'Database update failed' }, { status: 500 });
        }

        return NextResponse.json({ success: true, newRole: role });
    } catch (error) {
        console.error('Error in PATCH /api/users/[id]/role:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
