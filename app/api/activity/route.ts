import { NextResponse } from 'next/server';
import { authenticateRequest, isManagerOrAbove } from '@/lib/server-auth';

export async function GET(request: Request) {
    try {
        const auth = await authenticateRequest(request);
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const { searchParams } = new URL(request.url);
        const userId = searchParams.get('userId');

        // A userId filter means "whose activity to view": callers may only
        // target themselves unless they are Manager/Admin.
        if (userId && userId !== auth.userId && !isManagerOrAbove(auth)) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        const supabase = auth.supabase;
        const effectiveUserId = isManagerOrAbove(auth) ? userId : auth.userId;
        const { data: logs } = effectiveUserId ? await supabase.from('activity_logs').select('*').eq('user_id', effectiveUserId) : await supabase.from('activity_logs').select('*');
        return NextResponse.json(logs || []);
    } catch (error) {
        console.error('Error fetching activity logs:', error);
        return NextResponse.json({ error: error instanceof Error ? error.message : 'Failed to fetch activity' }, { status: 500 });
    }
}
