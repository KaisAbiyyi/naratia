import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/env/private', () => ({
	PUBLIC_SUPABASE_URL: 'http://supabase.test',
	PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test'
}));

const settings = (status = 200) =>
	new Response(JSON.stringify({ external: { google: true } }), { status });

describe('enabledProviders', () => {
	beforeEach(() => vi.resetModules());

	it('tidak menyimpan kegagalan, dan menyimpan jawaban yang berhasil', async () => {
		const { enabledProviders } = await import('./supabase');
		const fetchFn = vi
			.fn<typeof fetch>()
			.mockRejectedValueOnce(new Error('timeout'))
			.mockResolvedValueOnce(settings(500))
			.mockResolvedValueOnce(settings());

		expect((await enabledProviders(fetchFn)).google).toBe(false);
		expect((await enabledProviders(fetchFn)).google).toBe(false);
		expect((await enabledProviders(fetchFn)).google).toBe(true);
		expect((await enabledProviders(fetchFn)).google).toBe(true);
		expect(fetchFn).toHaveBeenCalledTimes(3);
		expect(fetchFn.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
	});
});
