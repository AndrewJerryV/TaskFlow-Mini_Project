import { NextResponse } from 'next/server';
import { authenticateRequest, isManagerOrAbove } from '@/lib/server-auth';

export async function GET(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const auth = await authenticateRequest(request);
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const { id } = await params;
        const supabase = auth.supabase;
        const { data: task } = await supabase.from('tasks').select('*').eq('id', id).maybeSingle();

        if (!task) {
            return NextResponse.json({ error: 'Task not found' }, { status: 404 });
        }

        // RBAC: Members cannot see private tasks they aren't assigned to
        if (auth.role === 'Member' && task.is_private && task.assignee_id !== auth.userId) {
            return NextResponse.json({ error: 'Task not found' }, { status: 404 });
        }

        // Also get comments for this task
        const { data: comments = [] } = await supabase.from('comments').select('*').eq('task_id', id);

        return NextResponse.json({ ...task, comments });
    } catch (error) {
        console.error('Error fetching task:', error);
        return NextResponse.json({ error: error instanceof Error ? error.message : 'Failed to fetch task' }, { status: 500 });
    }
}

export async function DELETE(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const auth = await authenticateRequest(request);
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        if (!isManagerOrAbove(auth)) {
            return NextResponse.json({ error: 'Only Admins and Managers can delete tasks' }, { status: 403 });
        }

        const { id } = await params;
        const supabase = auth.supabase;

        const { error } = await supabase.from('tasks').delete().eq('id', id);
        const success = !error;

        if (!success) {
            return NextResponse.json({ error: 'Task not found' }, { status: 404 });
        }

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Error deleting task:', error);
        return NextResponse.json({ error: error instanceof Error ? error.message : 'Failed to delete task' }, { status: 500 });
    }
}
