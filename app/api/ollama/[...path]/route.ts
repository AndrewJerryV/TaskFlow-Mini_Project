import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/server-auth';

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';

function isValidPath(path: string[]): boolean {
    return path.length > 0 && path.every(segment => segment.length > 0 && !segment.includes('..'));
}

export async function GET(
    request: NextRequest,
    context: { params: Promise<{ path: string[] }> }
) {
    try {
        const auth = await authenticateRequest(request);
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const params = await context.params;
        if (!isValidPath(params.path)) {
            return NextResponse.json({ error: 'Invalid path' }, { status: 400 });
        }
        const url = `${OLLAMA_BASE_URL}/api/${params.path.join('/')}`;
        const response = await fetch(url, {
            headers: {
                'Accept': 'application/json'
            }
        });

        if (!response.ok) {
            return new Response(JSON.stringify({ error: `Ollama error: ${response.statusText}` }), {
                status: response.status,
                headers: { 'Content-Type': 'application/json' }
            });
        }

        const data = await response.text();
        return new Response(data, {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
        });
    } catch (error) {
        console.error('Ollama proxy error:', error);
        return new Response(JSON.stringify({ error: 'Failed to connect to Ollama' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' }
        });
    }
}

export async function POST(
    request: NextRequest,
    context: { params: Promise<{ path: string[] }> }
) {
    try {
        const auth = await authenticateRequest(request);
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const params = await context.params;
        if (!isValidPath(params.path)) {
            return NextResponse.json({ error: 'Invalid path' }, { status: 400 });
        }
        const body = await request.text();
        const url = `${OLLAMA_BASE_URL}/api/${params.path.join('/')}`;

        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json, application/x-ndjson'
            },
            body
        });

        if (!response.ok) {
            return new Response(JSON.stringify({ error: `Ollama error: ${response.statusText}` }), {
                status: response.status,
                headers: { 'Content-Type': 'application/json' }
            });
        }

        // Pass the response body stream directly back to the client!
        // This is beautiful for Server-Sent Events / ndjson streaming
        return new Response(response.body, {
            status: 200,
            headers: {
                'Content-Type': response.headers.get('Content-Type') || 'application/json',
            }
        });
    } catch (error) {
        console.error('Ollama proxy error:', error);
        return new Response(JSON.stringify({ error: 'Failed to connect to Ollama' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' }
        });
    }
}
