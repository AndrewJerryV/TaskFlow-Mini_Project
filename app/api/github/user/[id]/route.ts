import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/server-auth';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

const REPO_NAME_PATTERN = /^[A-Za-z0-9_.-]{1,100}$/;

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const { id: userId } = await params;

    const auth = await authenticateRequest(request);
    if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    // Email is only ever exposed for the caller's own record or managers/admins;
    // this endpoint's response contains only aggregate counts (never email).
    if (!userId) return NextResponse.json({ error: 'userId is required' }, { status: 400 });

    const supabase = auth.supabase;

    const { data: user, error: userError } = await supabase
        .from('users')
        .select('id, name, email, role')
        .eq('id', userId)
        .maybeSingle();

    if (userError || !user) return NextResponse.json({ error: 'User not found' }, { status: 404 });

    // Get all projects the user has access to
    let projectQuery = supabase.from('projects').select('id');
    if (userId && user.role !== 'Admin') {
        const { data: membershipData } = await supabase
            .from('project_members')
            .select('project_id')
            .eq('user_id', userId);

        const projectIdsFromMembership = (membershipData || []).map((m: any) => m.project_id);
        const ownerFilter = `owner_id.eq.${userId}`;
        const membershipFilter = projectIdsFromMembership.length > 0 ? `,id.in.(${projectIdsFromMembership.join(',')})` : '';
        projectQuery = projectQuery.or(`${ownerFilter}${membershipFilter}`);
    }

    const { data: projects } = await projectQuery;
    const projectIds = (projects || []).map((p: any) => p.id);

    if (projectIds.length === 0) {
        return NextResponse.json({ issues: 0, prs: 0, actions: 0, reposAnalyzed: 0 });
    }

    const { data: repos, error } = await getSupabaseAdmin()
        .from('repo_links')
        .select('*')
        .in('project_id', projectIds);

    if (error || !repos || repos.length === 0) {
        return NextResponse.json({ issues: 0, prs: 0, actions: 0, reposAnalyzed: 0 });
    }

    const token = process.env.GITHUB_ACCESS_TOKEN;
    if (!token) {
        return NextResponse.json({ error: 'GITHUB_ACCESS_TOKEN not configured' }, { status: 500 });
    }
    
    // Deduplicate repos by owner/repo string
    const uniqueRepos = Array.from(new Map(repos.map(r => [`${r.owner}/${r.repo}`, r])).values());

    let totalIssues = 0;
    let totalPrs = 0;

    const emailPrefix = user.email ? user.email.split('@')[0].toLowerCase() : '';
    const firstName = user.name.toLowerCase().split(' ')[0];

    const fetchPromises = uniqueRepos.map(async (repo) => {
        try {
            // owner/repo are interpolated into the GraphQL query string below;
            // skip any repo link whose values could break out of it.
            if (!REPO_NAME_PATTERN.test(repo.owner) || !REPO_NAME_PATTERN.test(repo.repo)) return;

            const query = `
                query {
                    repository(owner: "${repo.owner}", name: "${repo.repo}") {
                        issues(states: OPEN, first: 100) {
                            nodes {
                                assignees(first: 5) {
                                    nodes { login }
                                }
                            }
                        }
                        pullRequests(states: OPEN, first: 100) {
                            nodes {
                                author { login }
                            }
                        }
                    }
                }
            `;

            const res = await fetch('https://api.github.com/graphql', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ query }),
                next: { revalidate: 60 } // Cache for 60 seconds
            });

            if (!res.ok) return;

            const json = await res.json();
            if (json.errors || !json.data || !json.data.repository) return;

            const issues = json.data.repository.issues.nodes || [];
            const prs = json.data.repository.pullRequests.nodes || [];

            // Count issues assigned to this user
            const userIssues = issues.filter((issue: any) => {
                const assignees = issue.assignees?.nodes || [];
                return assignees.some((a: any) => {
                    if (!a || !a.login) return false;
                    const login = a.login.toLowerCase();
                    return user.name.toLowerCase().includes(login) || 
                           login.includes(firstName) ||
                           (emailPrefix && login.includes(emailPrefix));
                });
            });

            // Count PRs created by this user
            const userPrs = prs.filter((pr: any) => {
                if (!pr.author || !pr.author.login) return false;
                const login = pr.author.login.toLowerCase();
                return user.name.toLowerCase().includes(login) || 
                       login.includes(firstName) ||
                       (emailPrefix && login.includes(emailPrefix));
            });

            totalIssues += userIssues.length;
            totalPrs += userPrs.length;
        } catch (e) {
            console.error(`Error fetching stats for ${repo.owner}/${repo.repo}`, e);
        }
    });

    await Promise.all(fetchPromises);

    return NextResponse.json({
        issues: totalIssues,
        prs: totalPrs,
        actions: totalIssues + totalPrs,
        reposAnalyzed: uniqueRepos.length
    });
}
