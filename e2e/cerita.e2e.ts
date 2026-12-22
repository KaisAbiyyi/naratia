import { expect, test, type Page } from '@playwright/test';
import { hasLogin, loginAs } from './masuk';

const paragraph = (mark: string) =>
	`${mark}: ${'Hujan turun pelan di atas atap seng, dan Laras menunggu. '.repeat(6)}`.trim();

async function noSideScroll(page: Page) {
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('Baca & tulis cerita', () => {
	test.skip(!hasLogin, 'Butuh env Supabase dan DEV_TEST_PASSWORD.');

	test('buat cerita solo, tulis dua lanjutan, tempel dan seret ditolak', async ({
		page,
		context,
		browser
	}, testInfo) => {
		// Akun berbeda per proyek supaya daftar "Ceritaku" keduanya tidak tercampur.
		const user = testInfo.project.name === 'hp' ? 'lentera' : 'ombak';
		const title = `Uji Alur ${testInfo.project.name} ${Date.now()}`;
		await context.grantPermissions(['clipboard-read', 'clipboard-write']);
		await loginAs(page, user);

		await page.getByRole('link', { name: 'Tulis cerita baru' }).click();
		await expect(page).toHaveURL('/cerita/baru');
		await page.getByLabel('Judul').fill(title);
		await page.getByLabel('Genre').selectOption('Fantasi');

		const editor = page.getByLabel('Paragraf pembuka');
		const submit = page.getByRole('button', { name: 'Terbitkan cerita' });
		await expect(submit).toBeDisabled();

		await page.evaluate(() => navigator.clipboard.writeText('teks tempelan '.repeat(30)));
		await editor.focus();
		await page.keyboard.press('ControlOrMeta+V');
		await expect(page.getByText('Tempel (paste) dimatikan.')).toBeVisible();
		await expect(editor).toHaveValue('');

		const dropAllowed = await editor.evaluate((el) =>
			el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true }))
		);
		expect(dropAllowed).toBe(false);
		await expect(page.getByText('Seret dan lepas teks dimatikan.')).toBeVisible();

		await editor.fill(paragraph('Satu'));
		await noSideScroll(page);
		await submit.click();

		await expect(page.getByRole('heading', { name: title })).toBeVisible();
		await expect(page.getByRole('tab', { name: 'Narasi' })).toBeVisible();
		const storyUrl = new URL(page.url()).pathname;

		for (const [index, mark] of ['Dua', 'Tiga'].entries()) {
			await page.getByRole('link', { name: `Tulis ¶${index + 2}` }).click();
			await page.getByLabel('Paragraf lanjutan').fill(paragraph(mark));
			await page.getByRole('button', { name: 'Tambahkan ke cerita' }).click();
			await expect(page).toHaveURL(new RegExp(`${storyUrl}\\?bab=1#p-${index + 2}$`));
		}

		const articles = page.getByRole('article');
		await expect(articles).toHaveCount(3);
		for (const [index, article] of (await articles.all()).entries()) {
			await expect(article).toContainText(`¶${index + 1}`);
			await expect(article).toContainText(user);
			await expect(article.locator('time')).toHaveText(/lalu|baru saja/);
			await expect(article).toContainText('diketik langsung');
		}
		await noSideScroll(page);

		await page.goto('/profil');
		await expect(page.getByRole('link', { name: title })).toContainText('Solo · 3 ¶');

		// Tamu boleh membaca, tidak boleh menulis.
		const guest = await browser.newPage({ baseURL: testInfo.project.use.baseURL });
		await guest.goto(storyUrl);
		await expect(guest.getByRole('article')).toHaveCount(3);
		await expect(guest.getByRole('link', { name: /^Tulis ¶/ })).toHaveCount(0);
		await guest.goto(`${storyUrl}/tulis`);
		await expect(guest).toHaveURL(/\/masuk/);
		await guest.close();
	});

	test('cerita yang tidak ada menampilkan halaman 404', async ({ page }) => {
		const response = await page.goto('/cerita/tidak-ada-sama-sekali');
		expect(response?.status()).toBe(404);
		await expect(page.getByRole('heading', { name: 'Halaman ini tidak ada' })).toBeVisible();
	});
});
