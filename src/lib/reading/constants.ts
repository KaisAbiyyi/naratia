/**
 * Angka gerbang membaca dan kartu. Harus sama dengan migrasi `reads_cards`
 * (dicek oleh constants.spec.ts). Server yang memutuskan; ini untuk tampilan dan antrean klien.
 */
export const READ_MS_PER_CHAR = 15;
export const READ_MIN_MS = 4000;
/** Maksimum isi satu panggilan record_reads. */
export const READ_BATCH_MAX = 50;
/** Maksimum dwell_ms yang diterima server. */
export const DWELL_MAX_MS = 3_600_000;
/** Kredit kewajaran record_reads di server (ms waktu baca minimum per ledakan). */
export const READ_CREDIT_MAX_MS = 30_000;
/** Panjang kutipan maksimum, dalam satuan UTF-16 (`string.length`). */
export const QUOTE_MAX_UNITS = 1000;
