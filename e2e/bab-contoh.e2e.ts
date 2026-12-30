import { expect, test, type Page } from '@playwright/test';
import { hasLogin, loginAs, resetSample } from './masuk';

async function noSideScroll(page: Page) {
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('WP-05: Ukuran bab cerita contoh & voting akhir bab', () => {
	test.skip(!hasLogin, 'Butuh env Supabase dan DEV_TEST_PASSWORD.');

	test('di /dev set ukuran bab = 5 memicu voting akhir bab, dan voting tamat menandai cerita tamat', async ({
		page
	}) => {
		test.setTimeout(120_000);

		await loginAs(page, 'kamu_uji');
		await resetSample(page);

		// Set ukuran bab Mercusuar Pulau Garam = 5 di /dev.
		await page.goto('/dev?tab=ronde');
		const babBox = page.getByRole('region', { name: 'Bab Mercusuar Pulau Garam' });
		await babBox.getByRole('button', { name: 'Ukuran bab 5' }).click();
		await expect(
			page.getByRole('status').filter({ hasText: 'Ukuran bab diubah menjadi 5' })
		).toBeVisible();

		// Tutup Ronde 7 (perpanjang -> undi) agar ¶7 masuk -> 7 >= 5 -> memicu voting akhir bab!
		const roundBox = page.getByRole('region', { name: 'Mercusuar Pulau Garam', exact: true });
		await roundBox.getByRole('button', { name: 'Tutup ronde sekarang', exact: true }).click();
		await expect(page.getByRole('status').filter({ hasText: /diperpanjang/ })).toBeVisible();
		await roundBox.getByRole('button', { name: 'Tutup ronde sekarang', exact: true }).click();
		await expect(
			page.getByRole('status').filter({ hasText: /Pemenangnya masuk narasi/ })
		).toBeVisible();

		await page.goto('/cerita/mercusuar-pulau-garam?tab=ronde');
		await expect(page.getByRole('tab', { name: 'Voting bab 1' })).toHaveAttribute(
			'aria-selected',
			'true'
		);
		await expect(page.getByRole('heading', { name: 'Bab 1 selesai' })).toBeVisible();
		await noSideScroll(page);

		// Voting Tamat pada Pasar Malam Terakhir -> tutup voting bab di /dev -> label Tamat muncul.
		await loginAs(page, 'ombak');
		await page.goto('/cerita/pasar-malam-terakhir');
		for (const idx of [1, 3]) {
			const p = page.locator(`#p-${idx}`);
			await p.evaluate((el) => el.scrollIntoView({ block: 'center' }));
			await expect(p.getByText('baru', { exact: true })).toHaveCount(0, { timeout: 30_000 });
		}
		await page.goto('/cerita/pasar-malam-terakhir?tab=ronde');
		await page.getByRole('button', { name: 'Tamat', exact: true }).click();
		await expect(page.getByText('Pilihanmu: Tamat di sini')).toBeVisible();

		await page.goto('/dev?tab=ronde');
		await page
			.getByRole('region', { name: 'Bab Pasar Malam Terakhir' })
			.getByRole('button', { name: 'Tutup voting bab sekarang' })
			.click();
		await expect(
			page.getByRole('status').filter({ hasText: /Cerita sekarang tamat/ })
		).toBeVisible();

		await page.goto('/cerita/pasar-malam-terakhir');
		await expect(page.getByLabel('Cerita tamat')).toBeVisible();
		await noSideScroll(page);
		await page.goto('/');
		await expect(page.getByRole('link', { name: /Pasar Malam Terakhir, tamat/ })).toBeVisible();
	});
});
