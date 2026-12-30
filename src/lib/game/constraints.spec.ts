import { describe, expect, it } from 'vitest';
import { checkConstraintWarning, constraintLabel, CONSTRAINTS } from './constraints';

describe('constraint ronde', () => {
	it('memetakan semua kunci constraint ke label Bahasa Indonesia', () => {
		expect(CONSTRAINTS).toHaveLength(5);
		expect(constraintLabel('tanpa_dialog')).toBe('Tanpa dialog');
		expect(constraintLabel('tanpa_tiba_tiba')).toBe('Tanpa kata “tiba-tiba”');
		expect(constraintLabel('tidak_ada')).toBeNull();
		expect(constraintLabel(null)).toBeNull();
	});

	it('memberi peringatan sederhana untuk Tanpa dialog saat ada tanda kutip', () => {
		expect(checkConstraintWarning('tanpa_dialog', 'Raka menatap ombak di dermaga.')).toBeNull();
		expect(checkConstraintWarning('tanpa_dialog', 'Raka berkata, "Ayo pergi."')).toContain(
			'Tanpa dialog'
		);
		expect(checkConstraintWarning('tanpa_dialog', '“Jangan naik,” bisiknya.')).toContain(
			'Tanpa dialog'
		);
	});

	it('memberi peringatan sederhana untuk Tanpa kata tiba-tiba', () => {
		expect(checkConstraintWarning('tanpa_tiba_tiba', 'Ia baru saja tiba di pelabuhan.')).toBeNull();
		expect(checkConstraintWarning('tanpa_tiba_tiba', 'Tiba-tiba lampu menara padam.')).toContain(
			'tiba-tiba'
		);
		expect(checkConstraintWarning('tanpa_tiba_tiba', 'Angin tiba tiba berhenti.')).toContain(
			'tiba-tiba'
		);
	});

	it('tidak memberi peringatan untuk constraint yang tidak bisa dideteksi mekanis', () => {
		expect(checkConstraintWarning('pov_lain', '"Tiba-tiba" semua gelap.')).toBeNull();
		expect(checkConstraintWarning(null, '"Tiba-tiba" semua gelap.')).toBeNull();
	});
});
