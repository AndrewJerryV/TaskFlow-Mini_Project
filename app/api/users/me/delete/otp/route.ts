import { NextResponse } from 'next/server';
import { createHash, randomInt } from 'crypto';
import { sendOTPEmail } from '@/lib/email';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { authenticateRequest } from '@/lib/server-auth';

const MAX_OTPS_PER_WINDOW = 3;
const WINDOW_MINUTES = 10;

function hashOtp(otp: string): string {
    return createHash('sha256').update(otp).digest('hex');
}

export async function POST(request: Request) {
    try {
        const auth = await authenticateRequest(request);
        if (!auth) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const supabaseAdmin = getSupabaseAdmin();
        const userEmail = auth.email.toLowerCase();

        // Rate limit: max OTPs per email per window
        const windowStart = new Date(Date.now() - WINDOW_MINUTES * 60 * 1000).toISOString();
        const { count } = await supabaseAdmin
            .from('otps')
            .select('id', { count: 'exact', head: true })
            .eq('email', userEmail)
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
            email: userEmail,
            otp: hashOtp(otp),
            expires_at: expiresAt.toISOString(),
        });

        if (dbError) {
            console.error('Error storing OTP:', dbError);
            return NextResponse.json({ error: 'Failed to generate OTP' }, { status: 500 });
        }

        await sendOTPEmail(userEmail, otp);

        return NextResponse.json({ success: true, message: 'OTP sent successfully' });
    } catch (error) {
        console.error('API Error:', error);
        return NextResponse.json({ error: error instanceof Error ? error.message : 'Unknown error' }, { status: 500 });
    }
}
