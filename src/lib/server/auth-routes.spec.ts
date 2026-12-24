import { describe, expect, it, vi } from 'vitest';
import { emailOtpType } from '../auth/validate';
import { GET } from '../../routes/auth/callback/+server';
import { actions as confirm } from '../../routes/auth/konfirmasi/+page.server';
import { actions as onboarding } from '../../routes/mulai/+page.server';

/** Supabase tiruan: login berhasil, dengan atau tanpa profil. */
function fakeSupabase({ profile = true, error = null as object | null } = {}) {
	const result = { data: { user: error ? null : { id: 'u1' } }, error };
	const query = {
		select: () => query,
		eq: () => query,
		maybeSingle: () =>
			Promise.resolve({ data: profile ? { username: 'lentera' } : null, error: null })
	};
	return {
		auth: {
			verifyOtp: vi.fn(() => Promise.resolve(result)),
			exchangeCodeForSession: vi.fn(() => Promise.resolve(result))
		},
		from: () => query,
		rpc: vi.fn()
	};
}

/** Jalankan handler dan kembalikan tujuan redirect-nya. */
async function location(handler: unknown, event: object): Promise<string> {
	try {
		await (handler as (e: object) => unknown)(event);
	} catch (thrown) {
		return (thrown as { location: string }).location;
	}
	throw new Error('tidak ada redirect');
}

const callback = (query: string, supabase = fakeSupabase()) =>
	location(GET, {
		url: new URL(`http://localhost/auth/callback?${query}`),
		locals: { supabase }
	});

const post = (fields: Record<string, string>, locals: object) => ({
	request: new Request('http://localhost/', {
		method: 'POST',
		body: new URLSearchParams(fields)
	}),
	locals
});

describe('callback login', () => {
	it('hanya menerima jenis token untuk masuk atau mendaftar', () => {
		expect(emailOtpType('email')).toBe('email');
		expect(emailOtpType('signup')).toBe('signup');
		expect(emailOtpType('recovery')).toBeNull();
		expect(emailOtpType(null)).toBeNull();
	});

	it('GET dengan token_hash tidak memakai token, hanya meneruskan ke konfirmasi', async () => {
		const supabase = fakeSupabase();
		const to = await callback('token_hash=abc&type=email&next=%2Fprofil', supabase);
		expect(to).toBe('/auth/konfirmasi?token_hash=abc&type=email&next=%2Fprofil');
		expect(supabase.auth.verifyOtp).not.toHaveBeenCalled();
	});

	it('jenis token lain ditolak, dan next ke situs lain dibuang', async () => {
		expect(await callback('token_hash=abc&type=recovery&next=//jahat.example')).toBe(
			'/masuk?galat=tautan&next=%2F'
		);
	});

	it('code tetap ditukar jadi sesi, dengan onboarding kalau belum punya profil', async () => {
		expect(await callback('code=x&next=%2Fprofil')).toBe('/profil');
		expect(await callback('code=x&next=%2Fprofil', fakeSupabase({ profile: false }))).toBe(
			'/mulai?next=%2Fprofil'
		);
	});

	it('POST konfirmasi memverifikasi token lalu menuju next', async () => {
		const supabase = fakeSupabase();
		const fields = { token_hash: 'abc', type: 'email', next: '/profil' };
		expect(await location(confirm.default, post(fields, { supabase }))).toBe('/profil');
		expect(supabase.auth.verifyOtp).toHaveBeenCalledWith({ token_hash: 'abc', type: 'email' });
	});

	it('token yang ditolak kembali ke /masuk', async () => {
		const supabase = fakeSupabase({ error: { message: 'expired' } });
		const fields = { token_hash: 'abc', type: 'email', next: 'https://jahat.example' };
		expect(await location(confirm.default, post(fields, { supabase }))).toBe(
			'/masuk?galat=tautan&next=%2F'
		);
	});
});

describe('onboarding', () => {
	it('tidak menimpa nama yang sudah ada', async () => {
		const supabase = fakeSupabase();
		const locals = { supabase, viewer: { id: 'u1', username: 'lentera' } };
		const event = post({ username: 'nama_baru', next: '//jahat.example' }, locals);
		expect(await location(onboarding.default, event)).toBe('/');
		expect(supabase.rpc).not.toHaveBeenCalled();
	});
});
