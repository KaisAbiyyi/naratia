import { expect, test, type Page } from '@playwright/test';
import { hasLogin, loginAs, resetSample } from './masuk';

const STORY = '/cerita/mercusuar-pulau-garam';
const SAMPLE =
	'Raka membawa syal itu pulang dan meletakkannya di meja, tepat di samping kunci kuningan yang belum juga menemukan pintunya. Lama ia memandangi keduanya. Lalu ia teringat lubang kunci yang baru dan mengilap di pintu ruang lampu. Ia belum pernah mencoba kunci itu di sana. Malam itu ia menunggu sampai seluruh pulau gelap, lalu menaiki tangga menara dengan kunci di tangan dan jantung yang berdegup terlalu keras untuk orang yang mengaku tidak percaya hantu.';

async function noSideScroll(page: Page) {
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('WP-07 & WP-08: Threads, Tinta & Ledger', () => {
	test.skip(!hasLogin, 'Butuh env Supabase dan DEV_TEST_PASSWORD.');

	test('alur lengkap: simpan kartu, usul & dukung thread, ambil thread basi, menang ronde, lihat bonus di riwayat tinta', async ({
		page
	}) => {
		test.setTimeout(150_000);
		await loginAs(page, 'kamu_uji');
		await resetSample(page);

		// Saldo awal 50 di header chip tinta.
		await page.goto(STORY);
		await expect(page.getByRole('button', { name: 'Tinta 50, lihat riwayat' })).toBeVisible();
		await noSideScroll(page);

		// Frasa thread "kunci kuningan" menyala pink di ¶1.
		const p1 = page.locator('#p-1 .text');
		await expect(p1.locator('.threaded')).toContainText('kunci kuningan');

		// Baca seluruh 6 paragraf -> gerbang membaca terbuka dan tinta bertambah +12 (50 -> 62).
		for (let idx = 1; idx <= 6; idx++) {
			const para = page.locator(`#p-${idx}`);
			await para.evaluate((el) => el.scrollIntoView({ block: 'center' }));
			await expect(para.getByText('baru', { exact: true })).toHaveCount(0, { timeout: 30_000 });
		}
		await expect(page.getByRole('button', { name: 'Tinta 62, lihat riwayat' })).toBeVisible();

		// Simpan kartu kalimat ¶1 yang memuat "kunci kuningan" (kuning bertumpuk dengan pink!).
		await page.getByRole('button', { name: 'Kutip kalimat dari ¶1' }).focus();
		await page.keyboard.press('Enter');
		await page
			.getByRole('dialog', { name: 'Kutip dari ¶1' })
			.getByRole('button', { name: /kunci kuningan/i })
			.click();
		await expect(p1.locator('.carded.threaded')).toContainText('kunci kuningan');

		// Simpan juga kartu ¶3 (Sekar) untuk mengusulkan thread baru.
		await page.getByRole('button', { name: 'Kutip kalimat dari ¶3' }).focus();
		await page.keyboard.press('Enter');
		await page
			.getByRole('dialog', { name: 'Kutip dari ¶3' })
			.getByRole('button', { name: /foto lama/i })
			.click();
		await expect(page.locator('#p-3 .carded')).toContainText(/foto lama/i);

		// Buka tab Threads: Kunci kuningan (+15) paling atas, punya kartu ¶1.
		await page.getByRole('tab', { name: /Threads/ }).click();
		await expect(page).toHaveURL(`${STORY}?tab=threads`);
		await noSideScroll(page);
		const firstCard = page.locator('button.tcard').first();
		await expect(firstCard).toContainText('Kunci kuningan');
		await expect(firstCard).toContainText('+15');
		await expect(firstCard).toContainText('kamu punya kartu ¶1');

		// Dukung usulan pembaca "Siapa yang mengganti kunci pintu ruang lampu?" -> 3/3 jadi resmi!
		const propCard = page.getByRole('article', {
			name: /Siapa yang mengganti kunci pintu ruang lampu/
		});
		await expect(propCard).toContainText('2 dari 3');
		await propCard.getByRole('button', { name: 'Dukung' }).click();
		await expect(
			page.locator('button.tcard').filter({ hasText: 'Siapa yang mengganti kunci' })
		).toBeVisible();

		// Usulkan thread baru dari kartu ¶3 -> −3 tinta (62 -> 59).
		await page.getByRole('button', { name: 'Usulkan thread' }).click();
		const proposeSheet = page.getByRole('dialog', { name: 'Usulkan thread' });
		await proposeSheet.getByLabel('Nama thread').fill('Foto lama di dapur');
		await proposeSheet.locator('label.card-choice').filter({ hasText: '¶3' }).click();
		await proposeSheet.getByRole('button', { name: /Kirim usulan thread/ }).click();
		await expect(proposeSheet).toBeHidden();
		await expect(page.getByRole('article', { name: /Foto lama di dapur/ })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Tinta 59, lihat riwayat' })).toBeVisible();

		// Tulis kandidat ronde 7: ambil thread basi Kunci kuningan (+15), tulis & kirim (−10 +5 sprint -> 54).
		await page.goto(`${STORY}?tab=ronde`);
		await page.getByRole('link', { name: 'Tulis lanjutan' }).click();
		await noSideScroll(page);
		await page.locator('.take').filter({ hasText: 'Kunci kuningan' }).getByRole('checkbox').check();
		await page.getByLabel('Paragraf lanjutan').fill(SAMPLE);
		await page.getByRole('button', { name: /Kirim kandidat/ }).click();
		await expect(page).toHaveURL(`${STORY}?tab=ronde`);
		await expect(page.getByRole('button', { name: 'Tinta 54, lihat riwayat' })).toBeVisible();

		// Masuk sebagai lentera & ombak untuk memilih Kandidat C (kamu_uji) supaya kamu_uji menang.
		for (const voter of ['lentera', 'ombak'] as const) {
			await loginAs(page, voter);
			await page.goto(STORY);
			for (let idx = 1; idx <= 6; idx++) {
				const para = page.locator(`#p-${idx}`);
				if ((await para.getByText('baru', { exact: true }).count()) > 0) {
					await para.evaluate((el) => el.scrollIntoView({ block: 'center' }));
					await expect(para.getByText('baru', { exact: true })).toHaveCount(0, { timeout: 30_000 });
				}
			}
			await page.goto(`${STORY}?tab=ronde`);
			await page.getByRole('button', { name: 'Pilih Kandidat C' }).click();
			await expect(page.getByRole('article', { name: 'Kandidat C' })).toContainText('Pilihanmu');
		}

		// Tutup ronde 7 lewat /dev.
		await page.goto('/dev?tab=ronde');
		await page
			.getByRole('region', { name: 'Mercusuar Pulau Garam', exact: true })
			.getByRole('button', { name: 'Tutup ronde sekarang', exact: true })
			.click();
		await expect(
			page.getByRole('status').filter({ hasText: /Pemenangnya masuk narasi/ })
		).toBeVisible();

		// Masuk lagi sebagai kamu_uji: saldo 54 + 30 (menang) + 15 (thread basi) = 99!
		await loginAs(page, 'kamu_uji');
		await page.goto(`${STORY}?tab=ronde`);
		await expect(page.getByRole('button', { name: 'Tinta 99, lihat riwayat' })).toBeVisible();

		// Cek rincian bayaran di Hasil ronde 7.
		await page.getByRole('button', { name: 'Lihat hasil ronde 7' }).click();
		const resSheet = page.getByRole('dialog', { name: 'Ronde 7 ditutup' });
		await expect(resSheet).toContainText('+30');
		await expect(resSheet).toContainText('Thread basi disentuh: Kunci kuningan');
		await expect(resSheet).toContainText('+15');
		await page.keyboard.press('Escape');

		// Cek tab Threads: Kunci kuningan sekarang "baru disentuh" (¶7).
		await page.getByRole('tab', { name: /Threads/ }).click();
		await expect(page.locator('button.tcard').filter({ hasText: 'Kunci kuningan' })).toContainText(
			'baru disentuh'
		);

		// Ketuk chip tinta di header -> Riwayat tinta menampilkan bonus thread basi +15!
		await page.getByRole('button', { name: 'Tinta 99, lihat riwayat' }).click();
		const ledgerSheet = page.getByRole('dialog', { name: 'Riwayat tinta · 99' });
		await expect(ledgerSheet).toContainText('Menyentuh thread basi: Kunci kuningan');
		await expect(ledgerSheet).toContainText('Menang ronde 7 (Normal ×1)');
		await expect(ledgerSheet).toContainText('Bonus sprint');
		await page.keyboard.press('Escape');

		// Jalankan skenario prototipe di /dev -> saldo akhir persis 105!
		await page.goto('/dev?tab=ronde');
		await page.getByRole('button', { name: 'Jalankan skenario prototipe' }).click();
		await expect(
			page.getByRole('status').filter({ hasText: /Saldo akhir kamu_uji: 105 tinta/ })
		).toBeVisible();
		await expect(page.getByRole('button', { name: 'Tinta 105, lihat riwayat' })).toBeVisible();
		await noSideScroll(page);
	});
});
