import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as c from './constants';

const dir = join(process.cwd(), 'supabase', 'migrations');
const file = readdirSync(dir).find((f) => f.endsWith('_reads_cards.sql'))!;
const sql = readFileSync(join(dir, file), 'utf8');

const constant = (name: string) =>
	Number(new RegExp(`${name} constant \\w+ := (\\d+)`).exec(sql)?.[1]);

describe('angka klien sama dengan migrasi SQL', () => {
	it('waktu baca minimum', () => {
		expect(sql).toContain(
			`greatest(${c.READ_MIN_MS} /* READ_MIN_MS */, p_chars * ${c.READ_MS_PER_CHAR} /* READ_MS_PER_CHAR */)`
		);
	});

	it('batas batch, dwell, kredit, dan kutipan', () => {
		expect(constant('c_max_batch')).toBe(c.READ_BATCH_MAX);
		expect(constant('c_max_dwell')).toBe(c.DWELL_MAX_MS);
		expect(constant('c_max_credit')).toBe(c.READ_CREDIT_MAX_MS);
		expect(constant('c_max_units')).toBe(c.QUOTE_MAX_UNITS);
	});
});
