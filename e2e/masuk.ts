import { expect, type Page } from '@playwright/test';

export const hasLogin = Boolean(
	process.env.PUBLIC_SUPABASE_URL &&
	process.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY &&
	process.env.DEV_TEST_PASSWORD
);

/** Masuk lewat tombol akun uji di panel /dev (sama seperti yang dilakukan pemilik). */
export async function loginAs(page: Page, username: string) {
	await page.goto('/dev?tab=akun');
	await page.getByRole('button', { name: new RegExp(`^${username}`) }).click();
	await expect(page).toHaveURL('/');
	await expect(page.getByRole('button', { name: new RegExp(`^Profil ${username}`) })).toBeVisible();
}

export async function resetSample(page: Page) {
	await page.goto('/dev?tab=akun');
	await page.getByRole('button', { name: 'Reset data contoh' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'sudah direset' })).toBeVisible();
}
