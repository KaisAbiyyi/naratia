import { test } from '@playwright/test';
import { hasLogin, loginAs, resetSample } from './masuk';

// Sekali sebelum semua test: bersihkan cerita akun uji dari run sebelumnya (dan rate limit-nya).
test('siapkan data contoh', async ({ page }) => {
	test.skip(!hasLogin, 'Butuh env Supabase dan DEV_TEST_PASSWORD.');
	await loginAs(page, 'kamu_uji');
	await resetSample(page);
});
