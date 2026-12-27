import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/server-auth';

const REPO_NAME_PATTERN = /^[A-Za-z0-9_.-]{1,100}$/;

export async function GET(request: NextRequest) {
    const auth = await authenticateRequest(request);
    if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const searchParams = request.nextUrl.searchParams;
    const projectId = searchParams.get('projectId');

    if (!projectId) return NextResponse.json({ error: 'projectId is required' }, { status: 400 });
    const supabase = auth.supabase;
    const { data } = await supabase.from('repo_links').select('*').eq('project_id', projectId);
    return NextResponse.json(data || []);
}

export async function POST(request: NextRequest) {
    try {
        const auth = await authenticateRequest(request);
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const body = await request.json();
        if (!body.project_id || !body.name || !body.url || !body.owner || !body.repo)
            return NextResponse.json({ error: 'project_id, name, url, owner, and repo are required' }, { status: 400 });
        if (!REPO_NAME_PATTERN.test(body.owner) || !REPO_NAME_PATTERN.test(body.repo))
            return NextResponse.json({ error: 'owner and repo must match /^[A-Za-z0-9_.-]{1,100}$/' }, { status: 400 });
        const supabase = auth.supabase;
        const newLink = {
            id: body.id || crypto.randomUUID(),
            project_id: body.project_id,
            name: body.name,
            url: body.url,
            owner: body.owner,
            repo: body.repo,
            description: body.description,
        };
        const { data: repoLink, error } = await supabase.from('repo_links').insert(newLink).select().maybeSingle();
        if (error || !repoLink)
            return NextResponse.json({ error: 'Failed to add repository' }, { status: 500 });
        return NextResponse.json(repoLink, { status: 201 });
    } catch (error) {
        console.error('Error adding repository:', error);
        return NextResponse.json({ error: 'Failed to add repository' }, { status: 500 });
    }
}

export async function DELETE(request: NextRequest) {
    const auth = await authenticateRequest(request);
    if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const searchParams = request.nextUrl.searchParams;
    const id = searchParams.get('id');

    if (!id) return NextResponse.json({ error: 'Repository id is required' }, { status: 400 });
    const supabase = auth.supabase;
    const { error } = await supabase.from('repo_links').delete().eq('id', id);
    if (error) return NextResponse.json({ error: 'Failed to delete repository' }, { status: 500 });
    return NextResponse.json({ success: true });
}
