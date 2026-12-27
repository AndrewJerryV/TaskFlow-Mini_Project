import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest, isAdmin } from '@/lib/server-auth';

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const auth = await authenticateRequest(request);
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const { id } = await params;
        if (id !== auth.userId && !isAdmin(auth)) {
            return NextResponse.json({ error: 'You can only update your own skills' }, { status: 403 });
        }

        const body = await request.json();
        const { skills, skillExperience } = body;

        if (!Array.isArray(skills) || !skillExperience) {
            return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
        }

        const supabase = auth.supabase;
        const { error } = await supabase
            .from('users')
            .update({ skills, skill_experience: skillExperience })
            .eq('id', id);

        if (error) {
            console.error(`Error updating skills for user ${id}:`, error);
            return NextResponse.json({ error: 'Failed to update skills' }, { status: 500 });
        }

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Error updating skills:', error);
        return NextResponse.json({ error: 'Failed to update skills' }, { status: 500 });
    }
}
