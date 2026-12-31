import { expect, test } from '@playwright/test';
import { hasLogin, loginAs, resetSample } from './masuk';

const STORY = '/cerita/mercusuar-pulau-garam';

test.describe('Membaca dan kartu kutipan', () => {
	test.skip(!hasLogin, 'Butuh env Supabase dan DEV_TEST_PASSWORD.');

	test('gerbang terkunci, terbuka setelah dibaca, lalu kartu disimpan dan dihapus', async ({
		page
	}, testInfo) => {
		test.setTimeout(120_000);
		// Akun berbeda per project supaya bacaan mereka tidak bercampur. lentera menulis 3 dari 6.
		const phone = testInfo.project.name === 'hp';
		const start = phone ? 0 : 3;
		await loginAs(page, phone ? 'kamu_uji' : 'lentera');
		// Jika percobaan pertama gagal setelah membaca/menyimpan kartu, reset dulu agar retry bersih.
		if (testInfo.retry > 0) await resetSample(page);

		await page.goto(`${STORY}?tab=ronde`);
		const vote = page.getByRole('button', { name: 'Pilih Kandidat B' });
		await expect(vote).toBeDisabled();
		await expect(vote).toContainText(`${start}/6`);
		await page.getByRole('link', { name: 'Lanjut membaca' }).click();

		const fresh = page.getByText('baru', { exact: true });
		await expect(page.getByText(`${start}/6 paragraf terbaca`)).toBeVisible();
		await expect(fresh).toHaveCount(6 - start);

		// Lewat cepat: tidak ada paragraf yang sempat terlihat cukup lama.
		await page.locator('#p-6').scrollIntoViewIfNeeded();
		await page.locator('#p-1').scrollIntoViewIfNeeded();
		await expect(fresh).toHaveCount(6 - start);

		for (let idx = 1; idx <= 6; idx++) {
			const paragraph = page.locator(`#p-${idx}`);
			await paragraph.evaluate((el) => el.scrollIntoView({ block: 'center' }));
			await expect(paragraph.getByText('baru', { exact: true })).toHaveCount(0, {
				timeout: 30_000
			});
		}
		await expect(page.getByText(/paragraf terbaca/)).toHaveCount(0);

		// Kartu: ketuk kalimat di HP (¶1), blok teks di desktop (¶3) supaya nilai kartu
		// tidak saling memengaruhi saat proyek hp dan desktop berjalan paralel.
		const quoteIdx = phone ? 1 : 3;
		const quoteValue = 3 + (6 - quoteIdx);
		const cards = (n: number) => page.getByRole('button', { name: `${n} kartu kutipan` });
		await expect(cards(0)).toBeVisible();
		const text = page.locator(`#p-${quoteIdx} .text`);
		await text.scrollIntoViewIfNeeded();
		if (phone) {
			await text.getByText('Raka tiba di Pulau Garam').click();
		} else {
			const box = (await text.boundingBox())!;
			await page.mouse.move(box.x + 60, box.y + 14);
			await page.mouse.down();
			await page.mouse.move(box.x + 300, box.y + 14, { steps: 5 });
			await page.mouse.up();
			await page.keyboard.press('ControlOrMeta+c');
			await expect(page.getByText(/tidak bisa disalin/)).toBeVisible();
			await page.getByRole('button', { name: 'Simpan kutipan' }).click();
		}
		await expect(
			page.getByText(new RegExp(`Kartu tersimpan dari ¶${quoteIdx} · nilai ${quoteValue}`))
		).toBeVisible();
		await expect(text.locator('.carded')).toHaveCount(1);

		await cards(1).click();
		const sheet = page.getByRole('dialog', { name: 'Kartu kutipan' });
		await expect(
			sheet.getByRole('link', { name: `Mercusuar Pulau Garam ¶${quoteIdx}` })
		).toBeVisible();
		await sheet.getByRole('button', { name: /^Hapus kartu/ }).click();
		await expect(sheet.getByText('Belum ada kartu.')).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(cards(0)).toBeVisible();
		await expect(text.locator('.carded')).toHaveCount(0);

		// Jalur keyboard: tombol per paragraf membuka daftar kalimat.
		await page.getByRole('button', { name: 'Kutip kalimat dari ¶2' }).focus();
		await page.keyboard.press('Enter');
		await page
			.getByRole('dialog')
			.getByRole('button', { name: /^Warga pulau/ })
			.click();
		await expect(cards(1)).toBeVisible();

		await page.goto(`${STORY}?tab=ronde`);
		await vote.click();
		await expect(page.getByRole('article', { name: 'Kandidat B' })).toContainText('Pilihanmu');
	});
});
