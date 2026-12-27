import { NextResponse } from 'next/server';
import { createHash, timingSafeEqual } from 'crypto';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { authenticateRequest, isAdmin } from '@/lib/server-auth';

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

        const body = await request.json().catch(() => ({}));
        const otp = typeof body?.otp === 'string' ? body.otp.trim() : '';

        if (!otp) {
            return NextResponse.json({ error: 'OTP is required' }, { status: 400 });
        }

        // Safety: never allow deleting the last remaining Admin account
        if (isAdmin(auth)) {
            const { count: adminCount } = await supabaseAdmin
                .from('users')
                .select('id', { count: 'exact', head: true })
                .eq('role', 'Admin');

            if ((adminCount ?? 0) <= 1) {
                return NextResponse.json(
                    { error: 'You are the only Admin. Transfer the Admin role to another member before deleting your account.' },
                    { status: 403 }
                );
            }
        }

        // Fetch the newest unexpired OTP for this email (never trust count > 0 blindly;
        // .single() would throw if multiple rows exist)
        const { data: otpRows, error: otpError } = await supabaseAdmin
            .from('otps')
            .select('id, otp')
            .eq('email', userEmail)
            .gt('expires_at', new Date().toISOString())
            .order('created_at', { ascending: false })
            .limit(1);

        const otpRow = otpRows?.[0];

        // Single-use: consume the OTP regardless of whether it matched,
        // so a wrong guess forces requesting a fresh code (kills brute force).
        if (otpRow?.id) {
            await supabaseAdmin.from('otps').delete().eq('id', otpRow.id);
        }

        let matches = false;
        if (!otpError && otpRow && /^\d{6}$/.test(otp)) {
            try {
                matches = timingSafeEqual(Buffer.from(hashOtp(otp), 'hex'), Buffer.from(otpRow.otp, 'hex'));
            } catch {
                matches = false;
            }
        }

        if (!matches) {
            return NextResponse.json({ error: 'Invalid or expired OTP' }, { status: 400 });
        }

        // Perform deletion via RPC — admin_delete_user handles deleting from auth.users
        const { error: deleteError } = await supabaseAdmin.rpc('admin_delete_user', {
            p_user_id: auth.userId,
        });

        if (deleteError) {
            console.error('Error deleting user:', deleteError);
            return NextResponse.json({ error: 'Failed to delete your account' }, { status: 500 });
        }

        return NextResponse.json({ success: true, message: 'Account deleted successfully' });
    } catch (error) {
        console.error('API Error:', error);
        return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
    }
}
