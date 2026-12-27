import { NextResponse } from 'next/server';
import { createHash, timingSafeEqual } from 'crypto';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { authenticateRequest, isAdmin } from '@/lib/server-auth';

function hashOtp(otp: string): string {
    return createHash('sha256').update(otp).digest('hex');
}

export async function POST(
    request: Request,
    { params }: { params: Promise<{ id: string }> | { id: string } }
) {
    try {
        const auth = await authenticateRequest(request);
        if (!auth || !isAdmin(auth)) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const supabaseAdmin = getSupabaseAdmin();
        const resolvedParams = await Promise.resolve(params);
        const { id: userIdToDelete } = resolvedParams;

        const body = await request.json();
        const adminEmail = typeof body?.adminEmail === 'string' ? body.adminEmail.trim().toLowerCase() : '';
        const otp = typeof body?.otp === 'string' ? body.otp.trim() : '';

        if (!adminEmail || !otp) {
            return NextResponse.json({ error: 'Admin email and OTP are required' }, { status: 400 });
        }

        // Deletion must be confirmed with an OTP sent to the caller's own admin email
        if (adminEmail !== auth.email.toLowerCase()) {
            return NextResponse.json({ error: 'OTP does not belong to the authenticated admin' }, { status: 403 });
        }
        if (userIdToDelete === auth.userId) {
            return NextResponse.json({ error: 'Admins cannot delete their own account this way' }, { status: 400 });
        }

        // Fetch the newest unexpired OTP for this email (never trust count > 0 blindly;
        // .single() would throw if multiple rows exist)
        const { data: otpRows, error: otpError } = await supabaseAdmin
            .from('otps')
            .select('id, otp')
            .eq('email', adminEmail)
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
            p_user_id: userIdToDelete,
        });

        if (deleteError) {
            console.error('Error deleting user:', deleteError);
            return NextResponse.json({ error: 'Failed to delete user' }, { status: 500 });
        }

        return NextResponse.json({ success: true, message: 'User deleted successfully' });
    } catch (error) {
        console.error('API Error:', error);
        const message = error instanceof Error ? error.message : 'Unknown error';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
