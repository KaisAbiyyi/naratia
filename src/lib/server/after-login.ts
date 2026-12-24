import type { Supabase } from '#lib/server/supabase.ts';

/** Tujuan setelah sesi terbentuk: `next`, atau onboarding dulu kalau profilnya belum ada. */
export async function afterLoginPath(
	supabase: Supabase,
	userId: string,
	next: string
): Promise<string> {
	const { data: profile, error } = await supabase
		.from('profiles')
		.select('username')
		.eq('id', userId)
		.maybeSingle();

	// Onboarding hanya kalau profil memang tidak ada. Kalau query gagal, hooks akan memeriksa lagi.
	return profile || error ? next : `/mulai?next=${encodeURIComponent(next)}`;
}
