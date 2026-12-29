# Supabase: migrasi, data contoh, dan akun uji

Database dev: project **naratia-dev** (`mpufaqbuirilrhrhbcmo`, Singapura). Saat ini satu database ini
dipakai lokal, Preview, dan Production. Database Production terpisah dibuat sebelum ada pengguna lain.

## Prinsip

- **Klien hanya membaca.** RLS menyala di semua tabel, tidak ada policy tulis, dan hak INSERT/UPDATE/DELETE
  dicabut dari `anon` dan `authenticated`. Semua tulis lewat fungsi `security definer` yang memeriksa
  `auth.uid()` dan aturan game. Dibuktikan oleh `src/lib/server/db/rls.integration.spec.ts`.
- **Penulis kandidat anonim.** `candidates.author_id` tidak bisa dibaca klien. Suara (`votes`) hanya terlihat
  oleh pemiliknya sendiri.
- **Skema `private`** tidak diekspos API. Isinya flag dev dan fungsi seed.
- Aplikasi tidak punya koneksi Postgres langsung (tidak ada `DATABASE_URL`). Semuanya lewat `supabase-js`
  dengan kunci publishable, sebagai pengguna yang sedang masuk.

## Alur migrasi

1. Ubah skema di `src/lib/server/db/schema.ts`, lalu `pnpm db:generate`. Drizzle menulis SQL ke `supabase/migrations`.
2. Aturan game (fungsi, view, grant) ditulis sebagai migrasi custom:
   `pnpm exec drizzle-kit generate --custom --name <nama>`, lalu isi file SQL-nya.
3. Terapkan ke database lewat Supabase MCP (`apply_migration`) atau SQL Editor di dashboard.
4. Server mencatat versi sendiri. **Ganti nama file migrasi** (dan `meta/_journal.json` + snapshot-nya)
   supaya awalannya sama dengan versi yang tercatat di server (`list_migrations`).
5. Perbarui `src/lib/supabase/database.types.ts` (Supabase MCP `generate_typescript_types`).
6. Jalankan `get_advisors` (security) dan pastikan tidak ada temuan baru.

## Tautan email (diatur pemilik di dashboard)

Template bawaan memakai `{{ .ConfirmationURL }}` (PKCE), yang hanya berhasil di browser tempat tautan
diminta. Supaya tautan bisa dibuka di browser lain, ubah dua template di **Authentication > Emails**,
yaitu **Magic Link** dan **Confirm signup** (dipakai untuk email yang belum terdaftar). Ganti `href`
tautannya persis menjadi:

```html
<a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email">Masuk ke Naratia</a>
```

- `{{ .RedirectTo }}` adalah `<origin>/auth/callback?next=<tujuan>` yang dikirim aplikasi, jadi `next`
  ikut terbawa dan tautan tetap menunjuk ke lingkungan asalnya (lokal, Preview, Production). Karena
  sudah berisi `?`, sambungannya memakai `&`.
- Setiap origin wajib ada di **Authentication > URL Configuration > Redirect URLs** dengan akhiran `**`,
  misalnya `http://localhost:5173/auth/callback**`. Kalau tidak terdaftar, Supabase mengganti
  `{{ .RedirectTo }}` dengan Site URL dan tautannya rusak.
- Tautan membuka `/auth/konfirmasi`. Token baru dipakai setelah tombol **Lanjutkan masuk** diketuk,
  supaya pemindai email yang ikut membuka tautan tidak menghanguskannya.
- Matikan pelacakan klik di penyedia SMTP, karena itu menulis ulang tautan.
- Kalau dashboard tidak mengizinkan mengubah template (paket gratis dengan email bawaan), pasang SMTP
  sendiri dulu. Selama template belum diubah, login tetap jalan lewat alur lama (browser yang sama).

## Akun uji dan data contoh

Tiga akun uji (`kamu_uji`, `lentera`, `ombak`, email `<nama>@naratia.test`) memakai satu password acak yang
disimpan sebagai `DEV_TEST_PASSWORD` (`.env`, Vercel Preview, GitHub secret). Tidak pernah di-commit.

```sql
-- Buat atau perbarui akun uji, lalu isi data contoh (idempoten).
insert into private.app_flags (key, value) values ('dev_tools', true)
  on conflict (key) do update set value = true;
select private.seed_test_users('<DEV_TEST_PASSWORD>');
select private.seed_sample();
```

Panel `/dev` (tab **Akun uji**) berisi tombol masuk sebagai akun uji dan **Reset data contoh**. Reset hanya
berjalan kalau `dev_tools` menyala di database dan pemanggilnya akun uji (`app_metadata.test_account`).
Reset juga menghapus cerita buatan akun uji (kecuali yang sudah diisi akun lain) dan rate limit mereka.

## Fungsi tulis yang bisa dipakai ulang

`private.clean_paragraph(text)` (300–1000 karakter), `private.clean_process(jsonb)`, dan
`private.hit_rate_limit(aksi, maks, jendela)` dipakai dari dalam fungsi `security definer`.

## Test fungsi SQL (lokal)

`bash supabase/tests/local-db.sh up` membuat Postgres sekali pakai di Docker (port 55404), menerapkan
semua migrasi, lalu `pnpm run test:unit --run` ikut menjalankan test ronde dan test membaca/kartu. Tanpa container itu test
tersebut dilewati. Bersihkan dengan `bash supabase/tests/local-db.sh down`.
