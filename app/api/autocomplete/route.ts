import { NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/server-auth';

export async function GET(request: Request) {
    try {
        const auth = await authenticateRequest(request);
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const supabase = auth.supabase;
        const { data, error } = await supabase.rpc('get_autocomplete_data');
        if (!error && data && typeof data === 'object') {
            return NextResponse.json(data);
        }

        const [users, tasks] = await Promise.all([
            supabase.from('users').select('skills'),
            supabase.from('tasks').select('tags, title'),
        ]);
        if (users.error || tasks.error) {
            console.error('Autocomplete DB error:', users.error || tasks.error);
            return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
        }
        const skills = Array.from(new Set((users.data || []).flatMap((u: any) => u.skills || [])));
        const tags = Array.from(new Set((tasks.data || []).flatMap((t: any) => t.tags || [])));
        const titles = (tasks.data || []).map((t: any) => t.title);
        return NextResponse.json({ skills, tags, titles });
    } catch (error) {
        console.error('Autocomplete fetch error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
