import { defineConfig, devices } from '@playwright/test';
import { loadEnv } from 'vite';

// Muat .env lokal supaya test (dan server preview yang dijalankan Playwright) melihat env yang sama
// dengan `pnpm dev`. Nilai yang sudah ada di environment (misalnya dari CI) tidak ditimpa.
for (const [key, value] of Object.entries(loadEnv('', process.cwd(), ''))) {
	process.env[key] ??= value;
}

export default defineConfig({
	testDir: 'e2e',
	testMatch: '**/*.e2e.{ts,js}',
	// Semua tes berbagi satu database dev & 3 akun uji dengan saldo tinta asli: jalankan berurutan.
	workers: 1,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 1 : 0,
	// Runner CI jauh dari database Singapura: satu POST + muat ulang __data.json bisa > 5 detik.
	expect: { timeout: process.env.CI ? 15_000 : 5_000 },
	reporter: process.env.CI ? [['github'], ['list']] : 'list',
	use: { baseURL: 'http://localhost:4173', trace: 'retain-on-failure' },
	projects: [
		// "siap" berjalan sebelum hp, "siap-desktop" sebelum desktop, "bersih" di paling akhir.
		{ name: 'siap', testMatch: '**/*.setup.ts', teardown: 'bersih' },
		{ name: 'bersih', testMatch: '**/*.teardown.ts' },
		{
			name: 'hp',
			dependencies: ['siap'],
			testIgnore: ['**/bab-contoh.e2e.ts', '**/threads-tinta.e2e.ts'],
			use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 } }
		},
		{
			name: 'siap-desktop',
			dependencies: ['hp'],
			testMatch: '**/*.setup.ts'
		},
		{
			name: 'desktop',
			dependencies: ['siap-desktop'],
			testIgnore: ['**/bab-contoh.e2e.ts', '**/threads-tinta.e2e.ts'],
			use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } }
		},
		// Tes yang mengubah cerita contoh lewat /dev berjalan berurutan sesudah hp/desktop.
		{
			name: 'hp-bab',
			dependencies: ['desktop'],
			testMatch: ['**/bab-contoh.e2e.ts', '**/threads-tinta.e2e.ts'],
			use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 } }
		},
		{
			name: 'desktop-bab',
			dependencies: ['hp-bab'],
			testMatch: ['**/bab-contoh.e2e.ts', '**/threads-tinta.e2e.ts'],
			use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } }
		}
	],
	webServer: {
		command: 'pnpm run build && pnpm run preview --port 4173 --strictPort',
		port: 4173,
		reuseExistingServer: !process.env.CI,
		env: { ...(process.env as Record<string, string>), PUBLIC_DEV_PANEL: '1' }
	}
});
