import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/server-auth';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { FormResponse } from '@/types';

function sanitizeResponse(row: Record<string, unknown>): Record<string, unknown> {
    return {
        id: row.id,
        formId: row.form_id,
        respondentId: row.respondent_id,
        answers: row.answers || {},
        submittedAt: row.submitted_at,
    };
}

type ProjectMemberRow = {
    user_id: string;
    role: string;
};

// GET /api/forms/responses?formId=... OR /api/forms/responses?projectId=...
export async function GET(request: NextRequest) {
    const auth = await authenticateRequest(request);
    if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const searchParams = request.nextUrl.searchParams;
    const formId = searchParams.get('formId');
    const projectId = searchParams.get('projectId');

    const supabase = auth.supabase;
    if (projectId) {
        const { data: responses } = await supabase
            .from('form_responses')
            .select('*')
            .eq('project_id', projectId)
            .eq('respondent_id', auth.userId);
        return NextResponse.json((responses || []).map(sanitizeResponse));
    }

    if (!formId) {
        return NextResponse.json({ error: 'formId is required' }, { status: 400 });
    }

    const { data: responses } = await supabase.from('form_responses').select('*').eq('form_id', formId);
    return NextResponse.json((responses || []).map(sanitizeResponse));
}

// POST /api/forms/responses - Submit or update a form response
export async function POST(request: NextRequest) {
    try {
        const auth = await authenticateRequest(request);
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const body = await request.json();

        if (!body.formId) {
            return NextResponse.json({ error: 'formId is required' }, { status: 400 });
        }

        const response: FormResponse = {
            id: body.id || crypto.randomUUID(),
            formId: body.formId,
            respondentId: auth.userId,
            answers: body.answers || {},
            submittedAt: new Date().toISOString(),
        };

        const supabase = auth.supabase;
        const { data: upsertData, error: upsertError } = await supabase
            .from('form_responses')
            .upsert({
                id: response.id,
                form_id: response.formId,
                respondent_id: response.respondentId,
                answers: response.answers,
                submitted_at: response.submittedAt,
            })
            .select();

        if (upsertError) {
            console.error('Upsert error', upsertError);
            return NextResponse.json({ error: 'Failed to save response' }, { status: 500 });
        }

        // Trigger notification
        try {
            const { data: form } = await supabase.from('forms').select('*').eq('id', body.formId).maybeSingle();
            if (form) {
                const { data: respondent } = await supabase.from('users').select('id, name').eq('id', auth.userId).maybeSingle();
                const respondentName = respondent ? respondent.name : 'A user';

                const notificationTitle = 'New Form Response';
                const notificationMessage = `${respondentName} submitted a response to "${form.title}"`;
                const notificationLink = `/projects/${form.project_id}?tab=Forms`;

                // Notify form creator
                await supabase.from('notifications').insert({
                    user_id: form.created_by,
                    type: 'new_form',
                    title: notificationTitle,
                    message: notificationMessage,
                    link: notificationLink,
                    entity_id: form.id,
                    project_id: form.project_id,
                });

                // Also notify managers/admins in the project
                const { data: members } = await getSupabaseAdmin()
                    .from('project_members')
                    .select('user_id, role')
                    .eq('project_id', form.project_id);

                const memberRows = (members || []) as ProjectMemberRow[];
                if (memberRows.length > 0) {
                    for (const member of memberRows) {
                        if ((member.role === 'Manager' || member.role === 'Admin') && member.user_id !== form.created_by) {
                            await supabase.from('notifications').insert({
                                user_id: member.user_id,
                                type: 'new_form',
                                title: notificationTitle,
                                message: notificationMessage,
                                link: notificationLink,
                                entity_id: form.id,
                                project_id: form.project_id,
                            });
                        }
                    }
                }
            }
        } catch (notifError) {
            console.error('Error triggering form notification:', notifError);
            // Don't fail the response if notification fails
        }

        const result = (upsertData || []).map(sanitizeResponse);
        return NextResponse.json(result, { status: 201 });
    } catch (error) {
        console.error('Error submitting form response:', error);
        return NextResponse.json({ error: 'Failed to submit response' }, { status: 500 });
    }
}
