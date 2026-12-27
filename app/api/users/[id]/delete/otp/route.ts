import { NextResponse } from 'next/server';
import { createHash, randomInt } from 'crypto';
import { sendOTPEmail } from '@/lib/email';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { authenticateRequest, isAdmin } from '@/lib/server-auth';

type RouteParams = { id: string };

const MAX_OTPS_PER_WINDOW = 3;
const WINDOW_MINUTES = 10;

function hashOtp(otp: string): string {
  return createHash('sha256').update(otp).digest('hex');
}

export async function POST(
    request: Request,
    { params }: { params: Promise<RouteParams> | RouteParams }
) {
    try {
        const auth = await authenticateRequest(request);
        if (!auth || !isAdmin(auth)) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const supabaseAdmin = getSupabaseAdmin();
        const resolvedParams = await Promise.resolve(params);
        const { id: userIdToDelete } = resolvedParams;
        const body = await request.json().catch(() => ({}));
        const adminEmail = typeof body?.adminEmail === 'string' ? body.adminEmail.trim().toLowerCase() : '';

        if (!adminEmail) {
            return NextResponse.json({ error: 'Admin email is required' }, { status: 400 });
        }

        // The OTP is only ever sent to the authenticated Admin's own email
        if (adminEmail !== auth.email.toLowerCase()) {
            return NextResponse.json({ error: 'OTP can only be sent to your own admin email' }, { status: 403 });
        }

        // Verify the target user actually exists before sending anything
        const { data: targetUser } = await supabaseAdmin
            .from('users')
            .select('id')
            .eq('id', userIdToDelete)
            .maybeSingle();
        if (!targetUser) {
            return NextResponse.json({ error: 'User not found' }, { status: 404 });
        }

        // Rate limit: max OTPs per email per window
        const windowStart = new Date(Date.now() - WINDOW_MINUTES * 60 * 1000).toISOString();
        const { count } = await supabaseAdmin
            .from('otps')
            .select('id', { count: 'exact', head: true })
            .eq('email', adminEmail)
            .gt('created_at', windowStart);

        if ((count ?? 0) >= MAX_OTPS_PER_WINDOW) {
            return NextResponse.json(
                { error: `Too many OTP requests. Try again in ${WINDOW_MINUTES} minutes.` },
                { status: 429 }
            );
        }

        // Generate a 6-digit OTP; store only its hash
        const otp = randomInt(100000, 1000000).toString();
        const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

        const { error: dbError } = await supabaseAdmin.from('otps').insert({
            email: adminEmail,
            otp: hashOtp(otp),
            expires_at: expiresAt.toISOString(),
        });

        if (dbError) {
            console.error('Error storing OTP:', dbError);
            return NextResponse.json({ error: 'Failed to generate OTP' }, { status: 500 });
        }

        await sendOTPEmail(adminEmail, otp);

        return NextResponse.json({ success: true, message: 'OTP sent successfully' });
    } catch (error) {
        console.error('API Error:', error);
        return NextResponse.json({ error: error instanceof Error ? error.message : 'Unknown error' }, { status: 500 });
    }
}
