import { expect, test, type Page } from '@playwright/test';
import { hasLogin, loginAs, resetSample } from './masuk';

const paragraph = (mark: string) =>
	`${mark}: ${'Lampu di ujung dermaga padam, lalu menyala lagi dua kali. '.repeat(6)}`.trim();

async function tool(page: Page, title: string, name: string, message: RegExp) {
	await page.goto('/dev?tab=ronde');
	await page
		.getByRole('region', { name: title })
		.getByRole('button', { name, exact: true })
		.click();
	await expect(page.getByRole('status').filter({ hasText: message })).toBeVisible();
}

test.describe('Ronde', () => {
	test.skip(!hasLogin, 'Butuh env Supabase dan DEV_TEST_PASSWORD.');

	test('empat ronde: suara, kandidat tunggal, pilihan estafet, dan undian', async ({
		page,
		browser
	}, testInfo) => {
		test.setTimeout(120_000);
		const title = `Uji Ronde ${testInfo.project.name} ${Date.now()}`;
		const close = (message: RegExp) => tool(page, title, 'Tutup ronde sekarang', message);
		const addCandidate = () =>
			tool(page, title, 'Tambah kandidat dari akun uji', /Kandidat uji ditambahkan/);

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
		const story = new URL(page.url()).pathname;
		const round = `${story}?tab=ronde`;

		await page.getByRole('tab', { name: 'Ronde 1' }).click();
		await expect(page).toHaveURL(round);
		await expect(page.getByText('Belum ada kandidat.')).toBeVisible();

		// Ronde 1: suara menentukan. Penulis dan jumlah suara tertutup sampai ronde selesai.
		await addCandidate();
		await addCandidate();
		await page.goto(round);
		const second = page.getByRole('article', { name: 'Kandidat B' });
		await expect(page.getByRole('article')).toHaveCount(2);
		await expect(second).toContainText('penulis disembunyikan');
		await second.getByRole('button', { name: 'Pilih Kandidat B' }).click();
		await expect(second).toContainText('Pilihanmu');
		await expect(page.getByRole('button', { name: /^Pilih / })).toHaveCount(0);
		await expect(page.getByRole('article').getByText(/\d suara/)).toHaveCount(0);

		await close(/Pemenangnya masuk narasi/);
		await page.goto(round);
		await expect(page.getByRole('region', { name: 'Hasil ronde 1' })).toContainText(/jadi ¶2/);
		await page.getByRole('button', { name: 'Lihat hasil ronde 1' }).click();
		const sheet = page.getByRole('dialog', { name: 'Ronde 1 ditutup' });
		await expect(sheet).toContainText('Mendapat suara terbanyak.');
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow).toBeLessThanOrEqual(0);
		await sheet.getByRole('link', { name: 'Lihat di narasi' }).click();
		await expect(page.getByRole('article')).toHaveCount(2);

		// Ronde 2: satu kandidat (tulisan sendiri) tanpa suara, otomatis diterima.
		// Gerbang membaca: ¶2 (tulisan orang lain) harus terbaca dulu.
		const fresh = page.locator('#p-2').getByText('baru', { exact: true });
		await expect(fresh).toBeVisible();
		await expect(fresh).toHaveCount(0, { timeout: 40_000 });
		await page.goto(round);
		await page.getByRole('link', { name: 'Tulis lanjutan' }).click();
		await page.getByLabel('Paragraf lanjutan').fill(paragraph('Kandidatku'));
		await page.getByRole('button', { name: 'Kirim kandidat' }).click();
		await expect(page).toHaveURL(round);
		await expect(page.getByRole('article', { name: 'Kandidat A' })).toContainText('tulisanmu');
		await expect(page.getByRole('button', { name: /^Pilih / })).toHaveCount(0);
		await page.goto(`${story}/tulis`);
		await expect(page).toHaveURL(round);

		const guest = await browser.newPage({ baseURL: testInfo.project.use.baseURL });
		await guest.goto(round);
		await expect(guest.getByRole('article', { name: 'Kandidat A' })).toContainText(
			'penulis disembunyikan'
		);
		await expect(guest.getByRole('button', { name: /^Pilih / })).toHaveCount(0);
		await expect(guest.getByRole('link', { name: 'Masuk untuk ikut ronde' })).toBeVisible();
		await guest.close();
		await close(/Pemenangnya masuk narasi/);

		// Ronde 3: dua kandidat tanpa suara, pemegang estafet (kamu_uji) yang memilih.
		await addCandidate();
		await addCandidate();
		await close(/menunggu pemegang estafet/);
		await page.goto(round);
		await expect(page.getByRole('link', { name: 'Tulis lanjutan' })).toHaveCount(0);
		await page.getByRole('button', { name: 'Jadikan pemenang Kandidat A' }).click();
		await expect(page.getByRole('region', { name: 'Hasil ronde 3' })).toContainText(/jadi ¶4/);

		// Ronde 4: pemegang estafet ikut menulis. Diperpanjang sekali, lalu diundi.
		await addCandidate();
		await addCandidate();
		await close(/Ronde diperpanjang/);
		await page.goto(round);
		await expect(page.getByText(/Diperpanjang sekali karena belum ada suara/)).toBeVisible();
		await close(/Pemenangnya masuk narasi/);
		await page.goto(round);
		await page.getByRole('button', { name: 'Lihat hasil ronde 4' }).click();
		await expect(page.getByRole('dialog')).toContainText('pemenangnya diundi');
	});

	test('cerita contoh: tab Ronde bisa dibuka lewat tautan', async ({ page }) => {
		await page.goto('/cerita/mercusuar-pulau-garam?tab=ronde');
		await expect(page.getByRole('tab', { name: 'Ronde 7' })).toHaveAttribute(
			'aria-selected',
			'true'
		);
		await expect(page.getByText('Constraint: Tanpa dialog')).toBeVisible();
		await expect(page.getByRole('article')).toHaveCount(2);
	});
});
