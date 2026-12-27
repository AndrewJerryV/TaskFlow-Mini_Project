import { NextResponse } from 'next/server';
import { Attachment, Message, MessageReaction } from '@/types';
import { authenticateRequest, isManagerOrAbove } from '@/lib/server-auth';

const LEGACY_PREFIX = '[[TFMETA:';

type LegacyMeta = { reactions?: unknown; [key: string]: unknown };

function parseLegacyContent(rawContent: string): { content: string; metadata: LegacyMeta } {
    if (!rawContent.startsWith(LEGACY_PREFIX)) {
        return { content: rawContent, metadata: {} as LegacyMeta };
    }
    const closing = rawContent.indexOf(']]');
    if (closing === -1) return { content: rawContent, metadata: {} as LegacyMeta };
    try {
        const json = rawContent.slice(LEGACY_PREFIX.length, closing);
        return { content: rawContent.slice(closing + 2), metadata: JSON.parse(json) };
    } catch {
        return { content: rawContent, metadata: {} as LegacyMeta };
    }
}

function parseReactions(reactions: unknown): MessageReaction[] {
    if (Array.isArray(reactions)) return reactions;
    if (typeof reactions === 'string') {
        try { return JSON.parse(reactions); } catch { return []; }
    }
    return [];
}

function parseAttachment(attachment: unknown): Attachment | undefined {
    if (!attachment) return undefined;
    if (typeof attachment === 'string') {
        try { return JSON.parse(attachment); } catch { return undefined; }
    }
    return attachment as Attachment;
}

function sanitizeMessage(row: Record<string, unknown>): Record<string, unknown> {
    const parsed = typeof row.content === 'string' ? parseLegacyContent(row.content) : { content: row.content, metadata: {} as LegacyMeta };
    const metaReactions = parseReactions(parsed.metadata.reactions);
    const dbReactions = parseReactions(row.reactions);
    return {
        id: row.id,
        projectId: row.project_id || undefined,
        userId: row.user_id,
        content: parsed.content,
        timestamp: row.timestamp,
        attachment: parseAttachment(row.attachment),
        conversationType: row.conversation_type || 'project',
        recipientId: row.recipient_id || undefined,
        threadRootId: row.thread_root_id || null,
        reactions: dbReactions.length > 0 ? dbReactions : metaReactions,
        isPinned: !!row.is_pinned,
    };
}

function toggleReaction(reactions: MessageReaction[] = [], emoji: string, userId: string): MessageReaction[] {
    const next = [...reactions];
    const index = next.findIndex(reaction => reaction.emoji === emoji);

    if (index === -1) {
        next.push({ emoji, userIds: [userId] });
        return next;
    }

    const current = next[index];
    const alreadyReacted = current.userIds.includes(userId);
    const userIds = alreadyReacted
        ? current.userIds.filter(id => id !== userId)
        : [...current.userIds, userId];

    if (userIds.length === 0) {
        next.splice(index, 1);
        return next;
    }

    next[index] = { ...current, userIds };
    return next;
}

export async function GET(request: Request) {
    try {
        const auth = await authenticateRequest(request);
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const { searchParams } = new URL(request.url);
        const projectId = searchParams.get('projectId');
        const recipientId = searchParams.get('recipientId');
        const threadRootId = searchParams.get('threadRootId');
        const conversationType = searchParams.get('conversationType') || 'project';

        const supabase = auth.supabase;
        if (threadRootId) {
            const { data: threadMessages } = await supabase.from('messages').select('*').eq('thread_root_id', threadRootId).order('timestamp', { ascending: true });
            return NextResponse.json((threadMessages || []).map(sanitizeMessage));
        }

        if (conversationType === 'dm') {
            if (!recipientId || !projectId) {
                return NextResponse.json({ error: 'recipientId, and projectId are required for DMs' }, { status: 400 });
            }

            const { data: messages } = await supabase.from('messages').select('*').or(
                `and(user_id.eq.${auth.userId},recipient_id.eq.${recipientId}),and(user_id.eq.${recipientId},recipient_id.eq.${auth.userId})`
            ).eq('project_id', projectId).order('timestamp', { ascending: true });
            return NextResponse.json((messages || []).map(sanitizeMessage));
        }

        if (!projectId) {
            return NextResponse.json({ error: 'ProjectId required' }, { status: 400 });
        }

        const { data: messages } = await supabase.from('messages').select('*').eq('project_id', projectId).order('timestamp', { ascending: true });
        return NextResponse.json((messages || []).map(sanitizeMessage));
    } catch (error) {
        console.error('Error fetching messages:', error);
        return NextResponse.json({ error: error instanceof Error ? error.message : 'Failed to fetch messages' }, { status: 500 });
    }
}

export async function POST(request: Request) {
    try {
        const auth = await authenticateRequest(request);
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const body = await request.json();

        let attachment: Attachment | undefined;
        if (body.attachment) {
            attachment = body.attachment as Attachment;
        }

        const conversationType: Message['conversationType'] = body.conversationType === 'dm' ? 'dm' : 'project';

        if (!body.content && !attachment) {
            return NextResponse.json({ error: 'Missing fields: need either content or attachment' }, { status: 400 });
        }

        if (conversationType === 'project' && !body.projectId) {
            return NextResponse.json({ error: 'projectId is required for project chat' }, { status: 400 });
        }

        if (conversationType === 'dm' && (!body.recipientId || !body.projectId)) {
            return NextResponse.json({ error: 'recipientId and projectId are required for direct messages' }, { status: 400 });
        }

        const newMessage: Message = {
            id: crypto.randomUUID(),
            projectId: body.projectId || undefined,
            userId: auth.userId,
            content: body.content || '',
            timestamp: new Date().toISOString(),
            attachment,
            conversationType,
            recipientId: body.recipientId || undefined,
            threadRootId: body.threadRootId || null,
            reactions: [],
        };

        const supabase2 = auth.supabase;
        const { error: insertErr } = await supabase2.from('messages').insert({
            id: newMessage.id,
            project_id: newMessage.projectId || null,
            user_id: newMessage.userId,
            content: newMessage.content,
            timestamp: newMessage.timestamp,
            attachment: newMessage.attachment || null,
            conversation_type: newMessage.conversationType,
            recipient_id: newMessage.recipientId || null,
            thread_root_id: newMessage.threadRootId || null,
            reactions: newMessage.reactions || []
        });

        if (insertErr) {
            console.error('Error inserting message:', insertErr);
            return NextResponse.json({ error: 'Failed to create message' }, { status: 500 });
        }

        const { data: sender } = await supabase2.from('users').select('id, name').eq('id', newMessage.userId).maybeSingle();

        if (newMessage.conversationType === 'dm' && newMessage.recipientId) {
            await supabase2.from('notifications').insert({
                user_id: newMessage.recipientId,
                type: 'new_message',
                title: 'New Direct Message',
                message: `${sender?.name || 'Someone'} sent you a direct message`,
                link: body.projectId ? `/projects/${body.projectId}?tab=Chat` : '/dashboard',
                entity_id: newMessage.id,
                project_id: body.projectId || null,
                is_read: false,
                created_at: new Date().toISOString()
            });
        } else if (newMessage.projectId) {
            const { data: projectMembers } = await supabase2.from('project_members').select('user_id').eq('project_id', newMessage.projectId);
            const membersToNotify = (projectMembers || []).map((m: any) => m.user_id).filter((memberId: string) => memberId !== newMessage.userId);
            const { data: project } = await supabase2.from('projects').select('*').eq('id', newMessage.projectId).maybeSingle();

            for (const memberId of membersToNotify) {
                await supabase2.from('notifications').insert({
                    user_id: memberId,
                    type: 'new_message',
                    title: newMessage.threadRootId ? 'New Thread Reply' : 'New Chat Message',
                    message: `${sender?.name || 'Someone'} sent a message in ${project?.name || 'a project'}`,
                    link: `/projects/${newMessage.projectId}?tab=Chat`,
                    entity_id: newMessage.id,
                    project_id: newMessage.projectId,
                    is_read: false,
                    created_at: new Date().toISOString()
                });
            }
        }

        return NextResponse.json(newMessage);
    } catch (error) {
        console.error('Error creating message:', error);
        return NextResponse.json({ error: error instanceof Error ? error.message : 'Failed to create message' }, { status: 500 });
    }
}

export async function PATCH(request: Request) {
    try {
        const auth = await authenticateRequest(request);
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const body = await request.json();
        const { messageId, emoji, content, isPinned } = body;
        const supabase = auth.supabase;

        if (!messageId) {
            return NextResponse.json({ error: 'messageId is required' }, { status: 400 });
        }

        // Handle content update (author only)
        if (content !== undefined) {
            const { data: existing } = await supabase.from('messages').select('user_id').eq('id', messageId).maybeSingle();
            if (!existing) return NextResponse.json({ error: 'Message not found' }, { status: 404 });
            if (existing.user_id !== auth.userId) {
                return NextResponse.json({ error: 'Only the message author can edit content' }, { status: 403 });
            }
            const { data: updatedMessage, error } = await supabase.from('messages').update({ content }).eq('id', messageId).select().maybeSingle();
            if (error || !updatedMessage) {
                return NextResponse.json({ error: 'Failed to update content' }, { status: 500 });
            }
            return NextResponse.json(sanitizeMessage(updatedMessage));
        }

        // Handle pin toggle
        if (isPinned !== undefined) {
            const { data: updatedMessage, error } = await supabase.from('messages').update({ is_pinned: isPinned }).eq('id', messageId).select().maybeSingle();
            if (error) return NextResponse.json({ error: 'Failed to update pin' }, { status: 500 });
            return NextResponse.json(sanitizeMessage(updatedMessage));
        }

        // Handle reaction toggle
        if (emoji) {
            const { data: message } = await supabase.from('messages').select('reactions').eq('id', messageId).maybeSingle();
            if (!message) return NextResponse.json({ error: 'Message not found' }, { status: 404 });

            // Re-read the latest reactions immediately before the update so concurrent
            // reactors don't clobber each other's toggles (best-effort).
            const { data: latest } = await supabase.from('messages').select('reactions').eq('id', messageId).maybeSingle();
            const updatedReactions = toggleReaction(parseReactions(latest?.reactions ?? message.reactions), emoji, auth.userId);
            const { data: updatedMessage, error } = await supabase.from('messages').update({ reactions: updatedReactions }).eq('id', messageId).select().maybeSingle();
            if (error || !updatedMessage) return NextResponse.json({ error: 'Failed to update reactions' }, { status: 500 });
            return NextResponse.json(sanitizeMessage(updatedMessage));
        }

        return NextResponse.json({ error: 'Invalid update payload' }, { status: 400 });
    } catch (error) {
        console.error('Error updating message:', error);
        return NextResponse.json({ error: error instanceof Error ? error.message : 'Failed to update message' }, { status: 500 });
    }
}

export async function DELETE(request: Request) {
    try {
        const auth = await authenticateRequest(request);
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const { searchParams } = new URL(request.url);
        const messageId = searchParams.get('messageId');

        if (!messageId) {
            return NextResponse.json({ error: 'messageId is required' }, { status: 400 });
        }

        const supabase = auth.supabase;

        if (!isManagerOrAbove(auth)) {
            const { data: existing } = await supabase.from('messages').select('user_id').eq('id', messageId).maybeSingle();
            if (!existing) return NextResponse.json({ error: 'Message not found' }, { status: 404 });
            if (existing.user_id !== auth.userId) {
                return NextResponse.json({ error: 'Only the message author or a Manager can delete this message' }, { status: 403 });
            }
        }

        const { error } = await supabase.from('messages').delete().eq('id', messageId);
        if (error) return NextResponse.json({ error: 'Failed to delete message' }, { status: 500 });
        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Error deleting message:', error);
        return NextResponse.json({ error: error instanceof Error ? error.message : 'Failed to delete message' }, { status: 500 });
    }
}
