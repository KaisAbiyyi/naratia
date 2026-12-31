import { expect, test, type Page } from '@playwright/test';
import { hasLogin, loginAs, resetSample } from './masuk';

const paragraph = (mark: string) =>
	`${mark}: ${'Lampu di ujung dermaga padam, lalu menyala lagi dua kali. '.repeat(6)}`.trim();

async function noSideScroll(page: Page) {
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('WP-05: Estafet, constraint & notifikasi', () => {
	test.skip(!hasLogin, 'Butuh env Supabase dan DEV_TEST_PASSWORD.');

	test('menang ronde -> banner & sheet estafet (constraint terkunci 1/3) + notifikasi lonceng', async ({
		page
	}, testInfo) => {
		test.setTimeout(120_000);
		const title = `Uji Estafet ${testInfo.project.name} ${Date.now()}`;
		await loginAs(page, 'kamu_uji');
		// Cerita kolaborasi berbiaya 40 tinta: mulai dari saldo awal, juga saat diulang.
		await resetSample(page);

		await page.goto('/cerita/baru');
		await page.getByLabel('Judul').fill(title);
		await page.getByLabel('Genre').selectOption('Misteri');
		await page.getByRole('radio', { name: /Kolaborasi/ }).check();
		await page.getByLabel('Paragraf pembuka').fill(paragraph('Pembuka'));
		await page.getByRole('button', { name: 'Terbitkan cerita' }).click();
		await expect(page.getByRole('heading', { name: title })).toBeVisible();
		const storyPath = new URL(page.url()).pathname;

		const banner = page.getByRole('button', { name: /Kamu pemegang estafet ronde 1/ });
		await expect(banner).toBeVisible();
		await noSideScroll(page);
		await banner.click();

		const sheet = page.getByRole('dialog', { name: 'Kamu pemegang estafet' });
		await expect(sheet).toBeVisible();
		await expect(sheet.getByText('Terkunci untukmu (1/3)')).toBeVisible();
		await expect(sheet.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');

		await sheet.getByRole('button', { name: /Kilat/ }).click();
		await sheet.getByRole('button', { name: 'Simpan pengaturan ronde 1' }).click();
		await expect(sheet).toBeHidden();
		await expect(banner).toHaveCount(0);

		await page.goto(`${storyPath}?tab=ronde`);
		await expect(page.getByText('Kilat · 1 jam')).toBeVisible();

		await page.getByRole('link', { name: 'Tulis lanjutan' }).click();
		await page.getByLabel('Paragraf lanjutan').fill(paragraph('Lanjutan'));
		await page.getByRole('button', { name: 'Kirim kandidat' }).click();
		await expect(page).toHaveURL(`${storyPath}?tab=ronde`);

		await page.goto('/dev?tab=ronde');
		await page
			.getByRole('region', { name: title, exact: true })
			.getByRole('button', { name: 'Tutup ronde sekarang', exact: true })
			.click();
		await expect(
			page.getByRole('status').filter({ hasText: /Pemenangnya masuk narasi/ })
		).toBeVisible();

		await page.goto(storyPath);
		const bell = page.getByRole('button', { name: /^Notifikasi, [1-9]/ });
		await expect(bell).toBeVisible();
		await bell.click();
		const notifMenu = page.locator('[popover]:popover-open');
		await expect(notifMenu.getByText(`Kamu menang Ronde 1 di ${title}`)).toBeVisible();
		await notifMenu.getByRole('button', { name: 'Tandai semua dibaca' }).click();
		await expect(
			page.getByRole('button', { name: 'Notifikasi, tidak ada yang belum dibaca' })
		).toBeVisible();
	});

	test('penulis dengan 3 paragraf bisa memasang constraint dan editor memberi peringatan sederhana tanpa memblokir', async ({
		page
	}, testInfo) => {
		test.setTimeout(120_000);
		const title = `Uji Constraint ${testInfo.project.name} ${Date.now()}`;
		const user = testInfo.project.name === 'hp' ? 'lentera' : 'ombak';
		await loginAs(page, user);
		await resetSample(page);

		// Buat cerita kolaborasi (¶1) lalu menangkan 2 ronde tunggal -> 3 paragraf diterima.
		await page.goto('/cerita/baru');
		await page.getByLabel('Judul').fill(title);
		await page.getByLabel('Genre').selectOption('Misteri');
		await page.getByRole('radio', { name: /Kolaborasi/ }).check();
		await page.getByLabel('Paragraf pembuka').fill(paragraph('Babak1'));
		await page.getByRole('button', { name: 'Terbitkan cerita' }).click();
		await expect(page.getByRole('heading', { name: title })).toBeVisible();
		const storyPath = new URL(page.url()).pathname;

		for (const mark of ['Babak2', 'Babak3']) {
			await page.goto(`${storyPath}?tab=ronde`);
			await page.getByRole('link', { name: 'Tulis lanjutan' }).click();
			await page.getByLabel('Paragraf lanjutan').fill(paragraph(mark));
			await page.getByRole('button', { name: 'Kirim kandidat' }).click();
			await expect(page).toHaveURL(`${storyPath}?tab=ronde`);

			await page.goto('/dev?tab=ronde');
			await page
				.getByRole('region', { name: title, exact: true })
				.getByRole('button', { name: 'Tutup ronde sekarang', exact: true })
				.click();
			await expect(
				page.getByRole('status').filter({ hasText: /Pemenangnya masuk narasi/ })
			).toBeVisible();
		}

		// Ronde 3: sudah 3 paragraf diterima -> constraint terbuka!
		await page.goto(`${storyPath}?tab=ronde`);
		await page.getByRole('button', { name: /Kamu pemegang estafet ronde 3/ }).click();
		const sheet = page.getByRole('dialog', { name: 'Kamu pemegang estafet' });
		await expect(sheet.getByRole('radio', { name: 'Tanpa dialog' })).toBeVisible();
		await sheet.getByRole('radio', { name: 'Tanpa dialog' }).check();
		await sheet.getByRole('button', { name: 'Simpan pengaturan ronde 3' }).click();
		await expect(sheet).toBeHidden();
		await expect(page.getByText('Constraint: Tanpa dialog')).toBeVisible();

		// Di editor: mengetik tanda kutip dialog memunculkan peringatan tapi tombol kirim tetap aktif.
		await page.getByRole('link', { name: 'Tulis lanjutan' }).click();
		await page.getByLabel('Paragraf lanjutan').fill(`${paragraph('Uji')} "Halo," kata Raka pelan.`);
		await expect(page.getByText(/Ada tanda kutip dialog/)).toBeVisible();
		await expect(page.getByRole('button', { name: 'Kirim kandidat' })).toBeEnabled();
	});
});
