import { expect, test } from '@playwright/test';
import { hasLogin, loginAs, resetSample } from './masuk';

// Reset menghapus cerita buatan akun uji, jadi dijalankan setelah semua test lain selesai.
test('reset data contoh hanya aktif untuk akun uji dan mengembalikan tiga cerita', async ({
	page
}) => {
	test.skip(!hasLogin, 'Butuh env Supabase dan DEV_TEST_PASSWORD.');
	await page.goto('/dev?tab=akun');
	await expect(page.getByRole('button', { name: 'Reset data contoh' })).toBeDisabled();

	await loginAs(page, 'kamu_uji');
	await resetSample(page);

	await page.goto('/');
	await expect(page.getByRole('link', { name: /Mercusuar Pulau Garam/ })).toBeVisible();
	await expect(page.getByRole('link', { name: /Pasar Malam Terakhir/ })).toBeVisible();
	await expect(page.getByRole('link', { name: /Kota yang Lupa Hujan/ })).toBeVisible();
	await expect(page.getByRole('link', { name: /Uji Alur/ })).toHaveCount(0);
});
