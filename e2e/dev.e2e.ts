import { expect, test } from '@playwright/test';
import { WP_MAP, currentWp, doneCount, lastDoneWp, nextWp } from '../src/lib/dev/wp-map.ts';

// Server e2e berjalan dengan PUBLIC_DEV_PANEL=1 (lihat playwright.config.ts).
test.describe('Panel /dev', () => {
	test('Peta WP menampilkan WP terakhir selesai, sekarang, dan berikutnya', async ({ page }) => {
		await page.goto('/dev');
		await expect(page.getByRole('heading', { name: 'Panel dev' })).toBeVisible();
		await expect(page.getByRole('tab', { name: /Peta WP/ })).toHaveAttribute(
			'aria-selected',
			'true'
		);
		await expect(
			page.getByText(`${doneCount(WP_MAP)} dari ${WP_MAP.length} WP selesai.`)
		).toBeVisible();
		// Diambil dari Peta WP supaya tes tidak basi setiap kali status WP berubah.
		for (const wp of [lastDoneWp(WP_MAP), currentWp(WP_MAP), nextWp(WP_MAP)]) {
			if (wp) await expect(page.getByText(`${wp.id} · ${wp.title}`).first()).toBeVisible();
		}
	});

	test('tab bisa dibuka lewat tautan dan keyboard, dan URL ikut berubah', async ({ page }) => {
		await page.goto('/dev?tab=komponen');
		await expect(page.getByRole('tab', { name: 'Komponen' })).toHaveAttribute(
			'aria-selected',
			'true'
		);
		await page.getByRole('button', { name: 'Buka sheet' }).click();
		await expect(page.getByRole('dialog', { name: 'Contoh sheet' })).toBeVisible();
		await page.getByRole('button', { name: 'Mengerti' }).click();

		await page.getByRole('tab', { name: 'Komponen' }).focus();
		await page.keyboard.press('ArrowLeft');
		await expect(page.getByRole('tab', { name: 'Ronde' })).toHaveAttribute('aria-selected', 'true');
		await expect(page).toHaveURL(/tab=ronde/);
		await page.keyboard.press('Home');
		await expect(page.getByRole('tab', { name: /Peta WP/ })).toHaveAttribute(
			'aria-selected',
			'true'
		);
		await expect(page).toHaveURL(/\/dev$/);
	});
});
