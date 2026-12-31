import { expect, test, type Page } from '@playwright/test';
import { hasLogin, loginAs, resetSample } from './masuk';

const STORY = '/cerita/mercusuar-pulau-garam';

async function noSideScroll(page: Page) {
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('WP-09: Continuity Cop', () => {
	test.skip(!hasLogin, 'Butuh env Supabase dan DEV_TEST_PASSWORD.');

	test('Seruni vs Sekar (keberatan sah +25 -> 120), tidak sah (taruhan -> penulis), dan sengketa -> luka kontinuitas', async ({
		page
	}) => {
		test.setTimeout(150_000);
		await loginAs(page, 'kamu_uji');
		await resetSample(page);

		// 1. Cek manual Lembar Keberatan atas Kandidat B (Seruni vs Sekar) & pembelaan.
		await page.goto(`${STORY}?tab=ronde`);
		await noSideScroll(page);
		await page.getByRole('button', { name: 'Ajukan keberatan untuk Kandidat B' }).click();

		const sheet = page.getByRole('dialog', { name: 'Keberatan untuk Kandidat B' });
		await expect(sheet).toBeVisible();
		await sheet.getByRole('button', { name: /Sekar adalah putri tunggal sang penjaga/i }).click();
		await sheet.getByRole('radio', { name: 'Nama tokoh berbeda' }).click();
		await sheet
			.getByLabel(/Alasan satu kalimat/i)
			.fill('Putri tunggal sang penjaga di ¶3 bernama Sekar, bukan Seruni.');
		await sheet.getByRole('button', { name: /Kirim keberatan/i }).click();
		await expect(sheet).toBeHidden();

		const candB = page.getByRole('article', { name: 'Kandidat B' });
		await expect(candB).toContainText('Keberatanmu · Nama tokoh berbeda');
		await expect(candB).toContainText('Sekar adalah putri tunggal');
		// Penulis kandidat tetap disembunyikan selama ronde berjalan.
		await expect(candB).toContainText('penulis disembunyikan');
		await expect(candB).not.toContainText('ombak');
		await expect(page.getByRole('button', { name: 'Tinta 40, lihat riwayat' })).toBeVisible();

		// 2. Skenario /dev #1: Seruni vs Sekar lengkap -> saldo kamu_uji = 120.
		await page.goto('/dev?tab=ronde');
		await page.getByRole('button', { name: /1 · Seruni vs Sekar/ }).click();
		await expect(page.getByRole('status').filter({ hasText: /120 tinta/ })).toBeVisible();
		await noSideScroll(page);

		await page.goto(`${STORY}?tab=ronde`);
		await page.getByRole('button', { name: 'Lihat hasil ronde 7' }).click();
		const resSheet = page.getByRole('dialog', { name: 'Ronde 7 ditutup' });
		await expect(resSheet).toContainText('Keberatan diputus');
		await expect(resSheet).toContainText('+25');
		await expect(resSheet).toContainText('gugur');
		await page.keyboard.press('Escape');

		// 3. Skenario /dev #2: Keberatan tidak sah memindahkan taruhan 10 ke lentera.
		await page.goto('/dev?tab=ronde');
		await page.getByRole('button', { name: /2 · Keberatan tidak sah/ }).click();
		await expect(
			page.getByRole('status').filter({ hasText: /Taruhan 10 pindah ke lentera/ })
		).toBeVisible();

		// 4. Skenario /dev #3: Sengketa di ¶7 -> masuk sebagai lentera -> putus sah -> luka kontinuitas + plot hole (+40).
		await page.getByRole('button', { name: /3 · Sengketa di ¶7/ }).click();
		await expect(page.getByRole('status').filter({ hasText: /Skenario 3/ })).toBeVisible();

		await loginAs(page, 'lentera');
		await page.goto(`${STORY}#p-7`);
		await noSideScroll(page);

		const p7 = page.locator('#p-7');
		await expect(p7).toContainText('Sengketa');
		await p7.getByRole('button', { name: 'Putus: Sah' }).click();

		await expect(p7).toContainText('Luka kontinuitas');
		await page.getByRole('tab', { name: /Threads/ }).click();
		await expect(page.locator('button.tcard.plothole')).toContainText('+40');
		await noSideScroll(page);
	});
});
