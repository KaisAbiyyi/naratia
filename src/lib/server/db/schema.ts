/**
 * Skema inti Naratia (WP-02). Sumber: docs/tech-plan.md §4.
 *
 * Aturan keamanan: RLS menyala di semua tabel. Semua orang (anon dan login) boleh membaca,
 * kecuali `votes` (hanya suara sendiri). Tidak ada policy insert/update/delete, jadi klien
 * tidak bisa menulis langsung. Semua tulis lewat fungsi `security definer` di migrasi custom.
 * Kolom `candidates.author_id` juga ditutup dengan grant per kolom di migrasi custom,
 * supaya penulis kandidat tetap anonim selama ronde berjalan.
 */
import { sql } from 'drizzle-orm';
import {
	bigint,
	boolean,
	check,
	date,
	index,
	integer,
	jsonb,
	pgPolicy,
	pgSchema,
	pgTable,
	primaryKey,
	text,
	timestamp,
	uniqueIndex,
	uuid
} from 'drizzle-orm/pg-core';
import { anonRole, authenticatedRole } from 'drizzle-orm/supabase';

/** Referensi ke auth.users milik Supabase. Tidak dikelola Drizzle (schemaFilter = public). */
const auth = pgSchema('auth');
export const authUsers = auth.table('users', { id: uuid('id').primaryKey() });

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

/** Semua orang boleh membaca. Tulis hanya lewat fungsi. */
const readableByAll = (table: string) =>
	pgPolicy(`${table}_select_all`, {
		for: 'select',
		to: [anonRole, authenticatedRole],
		using: sql`true`
	});

export const profiles = pgTable(
	'profiles',
	{
		id: uuid('id')
			.primaryKey()
			.references(() => authUsers.id, { onDelete: 'cascade' }),
		username: text('username').notNull(),
		createdAt: createdAt()
	},
	(t) => [
		uniqueIndex('profiles_username_key').on(t.username),
		check('profiles_username_format', sql`${t.username} ~ '^[a-z0-9_]{3,20}$'`),
		readableByAll('profiles')
	]
).enableRLS();

export const stories = pgTable(
	'stories',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		slug: text('slug').notNull(),
		title: text('title').notNull(),
		genre: text('genre').notNull(),
		mode: text('mode', { enum: ['solo', 'collab'] }).notNull(),
		license: text('license').notNull(),
		status: text('status', { enum: ['active', 'sleeping', 'ended'] })
			.notNull()
			.default('active'),
		chapterSize: integer('chapter_size').notNull().default(20),
		/** Penghitung, diperbarui oleh fungsi tulis. Supaya Beranda tidak menghitung ulang paragraf. */
		paragraphCount: integer('paragraph_count').notNull().default(0),
		createdBy: uuid('created_by')
			.notNull()
			.references(() => profiles.id),
		createdAt: createdAt(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => [
		uniqueIndex('stories_slug_key').on(t.slug),
		// "Ceritaku" di profil.
		index('stories_creator_updated_idx').on(t.createdBy, t.updatedAt.desc().nullsFirst()),
		index('stories_status_updated_idx').on(t.status, t.updatedAt.desc()),
		// Beranda: semua status, terbaru dulu. Urutan null harus sama dengan `updated_at DESC` di query.
		index('stories_updated_idx').on(t.updatedAt.desc().nullsFirst()),
		check('stories_mode_check', sql`${t.mode} in ('solo', 'collab')`),
		check('stories_status_check', sql`${t.status} in ('active', 'sleeping', 'ended')`),
		check('stories_chapter_size_check', sql`${t.chapterSize} between 3 and 100`),
		readableByAll('stories')
	]
).enableRLS();

export const chapters = pgTable(
	'chapters',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		storyId: uuid('story_id')
			.notNull()
			.references(() => stories.id, { onDelete: 'cascade' }),
		number: integer('number').notNull(),
		status: text('status', { enum: ['open', 'voting', 'closed'] })
			.notNull()
			.default('open'),
		// WP-05: tenggat & hasil voting akhir bab, serta pemegang estafet untuk bab berikutnya.
		votingClosesAt: timestamp('voting_closes_at', { withTimezone: true }),
		nextHolderId: uuid('next_holder_id').references(() => profiles.id),
		votingOutcome: text('voting_outcome', { enum: ['continue', 'end'] }),
		continueVotes: integer('continue_votes'),
		endVotes: integer('end_votes'),
		createdAt: createdAt()
	},
	(t) => [
		uniqueIndex('chapters_story_number_key').on(t.storyId, t.number),
		index('chapters_voting_closes_idx')
			.on(t.votingClosesAt)
			.where(sql`${t.status} = 'voting'`),
		check('chapters_status_check', sql`${t.status} in ('open', 'voting', 'closed')`),
		check(
			'chapters_voting_outcome_check',
			sql`${t.votingOutcome} is null or ${t.votingOutcome} in ('continue', 'end')`
		),
		readableByAll('chapters')
	]
).enableRLS();

export const paragraphs = pgTable(
	'paragraphs',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		storyId: uuid('story_id')
			.notNull()
			.references(() => stories.id, { onDelete: 'cascade' }),
		chapterId: uuid('chapter_id')
			.notNull()
			.references(() => chapters.id, { onDelete: 'cascade' }),
		/** Nomor ¶ dalam cerita, mulai dari 1. */
		idx: integer('idx').notNull(),
		authorId: uuid('author_id')
			.notNull()
			.references(() => profiles.id),
		body: text('body').notNull(),
		/** Catatan proses dari editor (durasi, revisi). Hanya untuk ditampilkan. */
		process: jsonb('process_json'),
		wound: boolean('wound').notNull().default(false),
		createdAt: createdAt()
	},
	(t) => [
		uniqueIndex('paragraphs_story_idx_key').on(t.storyId, t.idx),
		index('paragraphs_chapter_idx').on(t.chapterId, t.idx),
		index('paragraphs_author_idx').on(t.authorId),
		// WP-05: cek syarat >= 3 paragraf per cerita dan penerima notifikasi ronde hampir ditutup.
		index('paragraphs_story_author_idx').on(t.storyId, t.authorId),
		check('paragraphs_body_length', sql`char_length(${t.body}) between 1 and 2000`),
		readableByAll('paragraphs')
	]
).enableRLS();

export const rounds = pgTable(
	'rounds',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		storyId: uuid('story_id')
			.notNull()
			.references(() => stories.id, { onDelete: 'cascade' }),
		number: integer('number').notNull(),
		holderId: uuid('holder_id').references(() => profiles.id),
		preset: text('preset', { enum: ['kilat', 'normal', 'panjang'] })
			.notNull()
			.default('normal'),
		constraintKey: text('constraint_key'),
		opensAt: timestamp('opens_at', { withTimezone: true }).notNull().defaultNow(),
		closesAt: timestamp('closes_at', { withTimezone: true }).notNull(),
		extendedCount: integer('extended_count').notNull().default(0),
		status: text('status', { enum: ['open', 'closed'] })
			.notNull()
			.default('open'),
		/** Penghitung kandidat aktif, diperbarui oleh fungsi tulis. */
		candidateCount: integer('candidate_count').notNull().default(0),
		winnerCandidateId: uuid('winner_candidate_id'),
		// WP-04: ronde sudah diperpanjang karena tanpa suara; batas waktu pemegang estafet memilih.
		voteExtended: boolean('vote_extended').notNull().default(false),
		pickUntil: timestamp('pick_until', { withTimezone: true }),
		// WP-05: waktu pemegang estafet mengatur ronde (1x saja) dan waktu kirim notif hampir tutup.
		holderConfiguredAt: timestamp('holder_configured_at', { withTimezone: true }),
		closingNotifiedAt: timestamp('closing_notified_at', { withTimezone: true })
	},
	(t) => [
		uniqueIndex('rounds_story_number_key').on(t.storyId, t.number),
		// Satu cerita hanya punya satu ronde terbuka.
		uniqueIndex('rounds_one_open_per_story')
			.on(t.storyId)
			.where(sql`${t.status} = 'open'`),
		index('rounds_open_closes_idx')
			.on(t.closesAt)
			.where(sql`${t.status} = 'open'`),
		index('rounds_open_closing_notif_idx')
			.on(t.closesAt)
			.where(
				sql`${t.status} = 'open' and ${t.closingNotifiedAt} is null and ${t.pickUntil} is null`
			),
		check('rounds_preset_check', sql`${t.preset} in ('kilat', 'normal', 'panjang')`),
		check('rounds_status_check', sql`${t.status} in ('open', 'closed')`),
		readableByAll('rounds')
	]
).enableRLS();

export const candidates = pgTable(
	'candidates',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		roundId: uuid('round_id')
			.notNull()
			.references(() => rounds.id, { onDelete: 'cascade' }),
		authorId: uuid('author_id')
			.notNull()
			.references(() => profiles.id),
		body: text('body').notNull(),
		process: jsonb('process_json'),
		threadClaims: jsonb('thread_claims')
			.notNull()
			.default(sql`'[]'::jsonb`),
		status: text('status', { enum: ['active', 'disqualified', 'won', 'lost'] })
			.notNull()
			.default('active'),
		createdAt: createdAt()
	},
	(t) => [
		index('candidates_round_created_idx').on(t.roundId, t.createdAt),
		index('candidates_author_idx').on(t.authorId),
		// Satu kandidat aktif per penulis per ronde.
		uniqueIndex('candidates_one_active_per_author')
			.on(t.roundId, t.authorId)
			.where(sql`${t.status} = 'active'`),
		check('candidates_body_length', sql`char_length(${t.body}) between 1 and 2000`),
		check('candidates_status_check', sql`${t.status} in ('active', 'disqualified', 'won', 'lost')`),
		readableByAll('candidates')
	]
).enableRLS();

export const votes = pgTable(
	'votes',
	{
		roundId: uuid('round_id')
			.notNull()
			.references(() => rounds.id, { onDelete: 'cascade' }),
		voterId: uuid('voter_id')
			.notNull()
			.references(() => profiles.id),
		candidateId: uuid('candidate_id')
			.notNull()
			.references(() => candidates.id, { onDelete: 'cascade' }),
		createdAt: createdAt()
	},
	(t) => [
		// Satu suara per orang per ronde.
		primaryKey({ name: 'votes_pkey', columns: [t.roundId, t.voterId] }),
		index('votes_candidate_idx').on(t.candidateId),
		index('votes_voter_idx').on(t.voterId),
		// Suara rahasia: orang hanya bisa melihat suaranya sendiri. Jumlah suara dibuka lewat fungsi.
		pgPolicy('votes_select_own', {
			for: 'select',
			to: authenticatedRole,
			using: sql`${t.voterId} = (select auth.uid())`
		})
	]
).enableRLS();

// --- WP-06 · Gerbang membaca & kartu kutipan ---------------------------------
// Penghitung baca per cerita dan "jam baca" ada di skema `private` (migrasi reads_cards).

/** Hanya pemiliknya yang bisa membaca barisnya. Tulis hanya lewat fungsi. */
const readableByOwner = (table: string) =>
	pgPolicy(`${table}_select_own`, {
		for: 'select',
		to: authenticatedRole,
		using: sql`"user_id" = (select auth.uid())`
	});

export const reads = pgTable(
	'reads',
	{
		userId: uuid('user_id')
			.notNull()
			.references(() => profiles.id, { onDelete: 'cascade' }),
		paragraphId: uuid('paragraph_id')
			.notNull()
			.references(() => paragraphs.id, { onDelete: 'cascade' }),
		/** Salinan paragraphs.story_id, dipakai penghitung baca per cerita. */
		storyId: uuid('story_id').notNull(),
		/** 0 untuk paragraf tulisan sendiri (ditandai otomatis). */
		dwellMs: integer('dwell_ms').notNull(),
		readAt: timestamp('read_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => [
		primaryKey({ name: 'reads_pkey', columns: [t.userId, t.paragraphId] }),
		index('reads_paragraph_idx').on(t.paragraphId, t.userId),
		check('reads_dwell_range', sql`${t.dwellMs} between 0 and 3600000`),
		readableByOwner('reads')
	]
).enableRLS();

export const cards = pgTable(
	'cards',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		userId: uuid('user_id')
			.notNull()
			.references(() => profiles.id, { onDelete: 'cascade' }),
		paragraphId: uuid('paragraph_id')
			.notNull()
			.references(() => paragraphs.id, { onDelete: 'cascade' }),
		/** Offset dalam satuan UTF-16 (sama dengan indeks string JavaScript), [start, end). */
		startOffset: integer('start_offset').notNull(),
		endOffset: integer('end_offset').notNull(),
		/** Diambil server dari isi paragraf, tidak pernah dari klien. */
		snapshot: text('snapshot').notNull(),
		value: integer('value').notNull(),
		createdAt: createdAt()
	},
	(t) => [
		uniqueIndex('cards_user_range_key').on(t.userId, t.paragraphId, t.startOffset, t.endOffset),
		index('cards_user_created_idx').on(t.userId, t.createdAt),
		index('cards_paragraph_user_idx').on(t.paragraphId, t.userId),
		check('cards_offsets_check', sql`${t.startOffset} >= 0 and ${t.endOffset} > ${t.startOffset}`),
		check('cards_snapshot_length', sql`char_length(${t.snapshot}) between 1 and 1000`),
		check('cards_value_check', sql`${t.value} >= 1`),
		readableByOwner('cards')
	]
).enableRLS();

// --- WP-05 · Pemegang estafet, bab & notifikasi ------------------------------
// Penghitung notifikasi belum dibaca ada di private.notification_counters (dijaga trigger).

export const chapterVotes = pgTable(
	'chapter_votes',
	{
		chapterId: uuid('chapter_id')
			.notNull()
			.references(() => chapters.id, { onDelete: 'cascade' }),
		voterId: uuid('voter_id')
			.notNull()
			.references(() => profiles.id, { onDelete: 'cascade' }),
		choice: text('choice', { enum: ['continue', 'end'] }).notNull(),
		createdAt: createdAt()
	},
	(t) => [
		primaryKey({ name: 'chapter_votes_pkey', columns: [t.chapterId, t.voterId] }),
		index('chapter_votes_voter_idx').on(t.voterId),
		check('chapter_votes_choice_check', sql`${t.choice} in ('continue', 'end')`),
		// Suara akhir bab rahasia sampai voting ditutup; orang hanya melihat suaranya sendiri.
		pgPolicy('chapter_votes_select_own', {
			for: 'select',
			to: authenticatedRole,
			using: sql`${t.voterId} = (select auth.uid())`
		})
	]
).enableRLS();

export const notifications = pgTable(
	'notifications',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		userId: uuid('user_id')
			.notNull()
			.references(() => profiles.id, { onDelete: 'cascade' }),
		kind: text('kind', { enum: ['round_won', 'round_closing_soon'] }).notNull(),
		storyId: uuid('story_id')
			.notNull()
			.references(() => stories.id, { onDelete: 'cascade' }),
		roundId: uuid('round_id')
			.notNull()
			.references(() => rounds.id, { onDelete: 'cascade' }),
		storySlug: text('story_slug').notNull(),
		storyTitle: text('story_title').notNull(),
		roundNumber: integer('round_number').notNull(),
		readAt: timestamp('read_at', { withTimezone: true }),
		createdAt: createdAt()
	},
	(t) => [
		uniqueIndex('notifications_unique_event_key').on(t.userId, t.kind, t.roundId),
		index('notifications_user_created_idx').on(t.userId, t.createdAt.desc(), t.id.desc()),
		index('notifications_user_unread_idx')
			.on(t.userId)
			.where(sql`${t.readAt} is null`),
		index('notifications_story_idx').on(t.storyId),
		index('notifications_round_idx').on(t.roundId),
		check('notifications_kind_check', sql`${t.kind} in ('round_won', 'round_closing_soon')`),
		readableByOwner('notifications')
	]
).enableRLS();

// --- WP-07 · Threads ---------------------------------------------------------
// Siklus hidup: proposed -> open -> closed (atau expired setelah 20 paragraf).
// Author-marked thread langsung 'open' saat paragraf masuk narasi; reader proposal butuh 3 dukungan.

export const threads = pgTable(
	'threads',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		storyId: uuid('story_id')
			.notNull()
			.references(() => stories.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		kind: text('kind', { enum: ['normal', 'plot_hole'] })
			.notNull()
			.default('normal'),
		status: text('status', { enum: ['proposed', 'open', 'closed', 'expired'] }).notNull(),
		source: text('source', { enum: ['author', 'reader'] }).notNull(),
		openedBy: uuid('opened_by')
			.notNull()
			.references(() => profiles.id),
		/** Non-null untuk usulan pembaca; dipakai membayar bonus pengusul +10 saat pertama diambil orang lain. */
		proposerId: uuid('proposer_id').references(() => profiles.id),
		proposerRewardedAt: timestamp('proposer_rewarded_at', { withTimezone: true }),
		openedParagraphId: uuid('opened_paragraph_id')
			.notNull()
			.references(() => paragraphs.id, { onDelete: 'cascade' }),
		openedParagraphIdx: integer('opened_paragraph_idx').notNull(),
		openedChapterNumber: integer('opened_chapter_number').notNull(),
		/** Offset UTF-16 [origin_start, origin_end) pada opened_paragraph_id. */
		originStart: integer('origin_start').notNull(),
		originEnd: integer('origin_end').notNull(),
		originQuote: text('origin_quote').notNull(),
		lastParagraphId: uuid('last_paragraph_id')
			.notNull()
			.references(() => paragraphs.id, { onDelete: 'cascade' }),
		lastParagraphIdx: integer('last_paragraph_idx').notNull(),
		lastChapterNumber: integer('last_chapter_number').notNull(),
		/** Jumlah paragraf cerita saat usulan dibuat, untuk kedaluwarsa setelah 20 paragraf. */
		proposedAtParagraphCount: integer('proposed_at_paragraph_count').notNull().default(0),
		supportCount: integer('support_count').notNull().default(0),
		promotedAt: timestamp('promoted_at', { withTimezone: true }),
		closedParagraphId: uuid('closed_paragraph_id').references(() => paragraphs.id, {
			onDelete: 'set null'
		}),
		closedBy: uuid('closed_by').references(() => profiles.id),
		closedAt: timestamp('closed_at', { withTimezone: true }),
		createdAt: createdAt(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => [
		// Papan thread: urut tingkat basi (last_paragraph_idx ASC), lalu dukungan DESC.
		index('threads_story_board_idx').on(
			t.storyId,
			t.status,
			t.lastParagraphIdx,
			t.supportCount.desc(),
			t.createdAt,
			t.id
		),
		index('threads_opened_paragraph_idx').on(t.openedParagraphId, t.status),
		index('threads_story_proposed_idx')
			.on(t.storyId, t.proposedAtParagraphCount)
			.where(sql`${t.status} = 'proposed'`),
		check('threads_kind_check', sql`${t.kind} in ('normal', 'plot_hole')`),
		check('threads_status_check', sql`${t.status} in ('proposed', 'open', 'closed', 'expired')`),
		check('threads_source_check', sql`${t.source} in ('author', 'reader')`),
		check('threads_name_length', sql`char_length(${t.name}) between 2 and 80`),
		check(
			'threads_origin_offsets',
			sql`${t.originStart} >= 0 and ${t.originEnd} > ${t.originStart}`
		),
		check('threads_origin_quote_length', sql`char_length(${t.originQuote}) between 1 and 1000`),
		check('threads_support_count_check', sql`${t.supportCount} >= 0`),
		readableByAll('threads')
	]
).enableRLS();

export const threadSupports = pgTable(
	'thread_supports',
	{
		threadId: uuid('thread_id')
			.notNull()
			.references(() => threads.id, { onDelete: 'cascade' }),
		userId: uuid('user_id')
			.notNull()
			.references(() => profiles.id, { onDelete: 'cascade' }),
		createdAt: createdAt()
	},
	(t) => [
		primaryKey({ name: 'thread_supports_pkey', columns: [t.threadId, t.userId] }),
		index('thread_supports_user_idx').on(t.userId, t.threadId),
		readableByOwner('thread_supports')
	]
).enableRLS();

export const threadMentions = pgTable(
	'thread_mentions',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		threadId: uuid('thread_id')
			.notNull()
			.references(() => threads.id, { onDelete: 'cascade' }),
		paragraphId: uuid('paragraph_id')
			.notNull()
			.references(() => paragraphs.id, { onDelete: 'cascade' }),
		startOffset: integer('start_offset').notNull(),
		endOffset: integer('end_offset').notNull(),
		action: text('action', { enum: ['open', 'touch', 'close'] }).notNull(),
		createdAt: createdAt()
	},
	(t) => [
		uniqueIndex('thread_mentions_thread_para_key').on(t.threadId, t.paragraphId),
		index('thread_mentions_paragraph_idx').on(t.paragraphId, t.startOffset),
		check(
			'thread_mentions_offsets',
			sql`${t.startOffset} >= 0 and ${t.endOffset} > ${t.startOffset}`
		),
		check('thread_mentions_action_check', sql`${t.action} in ('open', 'touch', 'close')`),
		readableByAll('thread_mentions')
	]
).enableRLS();

export const threadBonuses = pgTable(
	'thread_bonuses',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		storyId: uuid('story_id')
			.notNull()
			.references(() => stories.id, { onDelete: 'cascade' }),
		roundId: uuid('round_id')
			.notNull()
			.references(() => rounds.id, { onDelete: 'cascade' }),
		paragraphId: uuid('paragraph_id')
			.notNull()
			.references(() => paragraphs.id, { onDelete: 'cascade' }),
		threadId: uuid('thread_id')
			.notNull()
			.references(() => threads.id, { onDelete: 'cascade' }),
		recipientId: uuid('recipient_id')
			.notNull()
			.references(() => profiles.id, { onDelete: 'cascade' }),
		kind: text('kind', {
			enum: [
				'touch_normal',
				'touch_stale',
				'touch_cross_chapter',
				'close',
				'close_plot_hole',
				'proposer_reward'
			]
		}).notNull(),
		amount: integer('amount').notNull(),
		staleCount: integer('stale_count').notNull().default(0),
		status: text('status', { enum: ['pending', 'paid'] })
			.notNull()
			.default('pending'),
		paidAt: timestamp('paid_at', { withTimezone: true }),
		createdAt: createdAt()
	},
	(t) => [
		uniqueIndex('thread_bonuses_unique_key').on(t.roundId, t.threadId, t.recipientId, t.kind),
		index('thread_bonuses_round_idx').on(t.roundId),
		index('thread_bonuses_recipient_idx').on(t.recipientId, t.createdAt.desc()),
		check(
			'thread_bonuses_kind_check',
			sql`${t.kind} in ('touch_normal', 'touch_stale', 'touch_cross_chapter', 'close', 'close_plot_hole', 'proposer_reward')`
		),
		check('thread_bonuses_amount_check', sql`${t.amount} > 0`),
		check('thread_bonuses_status_check', sql`${t.status} in ('pending', 'paid')`),
		readableByAll('thread_bonuses')
	]
).enableRLS();

// --- WP-08 · Tinta & ledger --------------------------------------------------
// Ledger hanya boleh di-insert (append-only). balance_after + index (user_id, id desc)
// membuat pembacaan saldo O(1) tanpa SUM. Pembayaran idempoten lewat unique (user_id, idempotency_key).

export const ledger = pgTable(
	'ledger',
	{
		id: bigint('id', { mode: 'number' }).generatedAlwaysAsIdentity().primaryKey(),
		userId: uuid('user_id')
			.notNull()
			.references(() => profiles.id, { onDelete: 'cascade' }),
		delta: integer('delta').notNull(),
		balanceAfter: integer('balance_after').notNull(),
		reason: text('reason').notNull(),
		label: text('label').notNull(),
		refType: text('ref_type').notNull(),
		refId: uuid('ref_id').notNull(),
		idempotencyKey: text('idempotency_key').notNull(),
		createdAt: createdAt()
	},
	(t) => [
		// Jalur panas: baca saldo (LIMIT 1) & riwayat bertahap (keyset pagination).
		index('ledger_user_id_desc_idx').on(t.userId, t.id.desc()),
		uniqueIndex('ledger_user_idempotency_key').on(t.userId, t.idempotencyKey),
		check('ledger_delta_nonzero', sql`${t.delta} <> 0`),
		check('ledger_balance_nonneg', sql`${t.balanceAfter} >= 0`),
		check(
			'ledger_reason_check',
			sql`${t.reason} in (
				'initial_balance',
				'read_paragraph',
				'cast_vote',
				'candidate_submit',
				'sprint_bonus',
				'round_win',
				'candidate_refund',
				'thread_propose',
				'thread_touch_normal',
				'thread_touch_stale',
				'thread_touch_cross_chapter',
				'thread_close',
				'thread_close_plot_hole',
				'thread_proposer_reward',
				'story_create',
				'objection_stake',
				'objection_valid',
				'objection_invalid_award',
				'objection_refund'
			)`
		),
		readableByOwner('ledger')
	]
).enableRLS();

export const dailyProgress = pgTable(
	'daily_progress',
	{
		userId: uuid('user_id')
			.notNull()
			.references(() => profiles.id, { onDelete: 'cascade' }),
		/** Hari kalender WIB (Asia/Jakarta). */
		day: date('day').notNull(),
		/** Gabungan tinta baca + suara hari ini, maksimal 25. */
		readVoteTinta: integer('read_vote_tinta').notNull().default(0),
		tasksJson: jsonb('tasks_json')
			.notNull()
			.default(sql`'{}'::jsonb`),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => [
		primaryKey({ name: 'daily_progress_pkey', columns: [t.userId, t.day] }),
		check('daily_progress_read_vote_nonneg', sql`${t.readVoteTinta} >= 0`),
		readableByOwner('daily_progress')
	]
).enableRLS();

// --- WP-09 · Continuity Cop --------------------------------------------------
// Tidak ada kolom author_id kandidat pada objections / objection_evidences sehingga
// anonimitas penulis kandidat selama ronde berjalan tidak pernah bocor.
// Putusan per pengguna (objection_rulings) bersifat privat (select_own); hitungan
// agregat valid_count / invalid_count disimpan langsung di objections (O(1)).

export const objections = pgTable(
	'objections',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		storyId: uuid('story_id')
			.notNull()
			.references(() => stories.id, { onDelete: 'cascade' }),
		roundId: uuid('round_id')
			.notNull()
			.references(() => rounds.id, { onDelete: 'cascade' }),
		candidateId: uuid('candidate_id')
			.notNull()
			.references(() => candidates.id, { onDelete: 'cascade' }),
		/** Diisi bila kandidat bersengketa menang ronde dan masuk ke narasi. */
		paragraphId: uuid('paragraph_id').references(() => paragraphs.id, { onDelete: 'cascade' }),
		reporterId: uuid('reporter_id')
			.notNull()
			.references(() => profiles.id),
		reasonKey: text('reason_key', {
			enum: [
				'nama_tokoh',
				'waktu_tidak_cocok',
				'tokoh_dua_tempat',
				'langgar_constraint',
				'klaim_thread_palsu',
				'kontinuitas_lain'
			]
		}).notNull(),
		reasonText: text('reason_text').notNull(),
		stake: integer('stake').notNull().default(10),
		status: text('status', { enum: ['open', 'valid', 'invalid', 'dispute', 'dismissed'] })
			.notNull()
			.default('open'),
		validCount: integer('valid_count').notNull().default(0),
		invalidCount: integer('invalid_count').notNull().default(0),
		/** Catatan pembelaan opsional penulis kandidat. Tanpa user_id agar anonimitas terjaga. */
		defenseNote: text('defense_note'),
		defendedAt: timestamp('defended_at', { withTimezone: true }),
		resolvedAt: timestamp('resolved_at', { withTimezone: true }),
		resolvedPhase: text('resolved_phase', { enum: ['in_round', 'close_round', 'post_round'] }),
		woundThreadId: uuid('wound_thread_id').references(() => threads.id, { onDelete: 'set null' }),
		createdAt: createdAt()
	},
	(t) => [
		uniqueIndex('objections_one_open_per_candidate')
			.on(t.candidateId)
			.where(sql`${t.status} = 'open'`),
		uniqueIndex('objections_candidate_reporter_key').on(t.candidateId, t.reporterId),
		index('objections_round_idx').on(t.roundId, t.createdAt),
		index('objections_paragraph_idx')
			.on(t.paragraphId, t.createdAt)
			.where(sql`${t.paragraphId} is not null`),
		index('objections_story_status_idx').on(t.storyId, t.status, t.createdAt),
		index('objections_reporter_idx').on(t.reporterId, t.createdAt.desc()),
		check(
			'objections_reason_key_check',
			sql`${t.reasonKey} in ('nama_tokoh', 'waktu_tidak_cocok', 'tokoh_dua_tempat', 'langgar_constraint', 'klaim_thread_palsu', 'kontinuitas_lain')`
		),
		check('objections_reason_text_length', sql`char_length(${t.reasonText}) between 10 and 200`),
		check('objections_stake_check', sql`${t.stake} > 0`),
		check(
			'objections_status_check',
			sql`${t.status} in ('open', 'valid', 'invalid', 'dispute', 'dismissed')`
		),
		check('objections_valid_count_check', sql`${t.validCount} >= 0`),
		check('objections_invalid_count_check', sql`${t.invalidCount} >= 0`),
		check(
			'objections_defense_note_length',
			sql`${t.defenseNote} is null or char_length(${t.defenseNote}) between 5 and 200`
		),
		check(
			'objections_resolved_phase_check',
			sql`${t.resolvedPhase} is null or ${t.resolvedPhase} in ('in_round', 'close_round', 'post_round')`
		),
		readableByAll('objections')
	]
).enableRLS();

export const objectionEvidences = pgTable(
	'objection_evidences',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		objectionId: uuid('objection_id')
			.notNull()
			.references(() => objections.id, { onDelete: 'cascade' }),
		/** reporter = bukti keberatan; defense = kartu tandingan penulis kandidat. */
		side: text('side', { enum: ['reporter', 'defense'] }).notNull(),
		paragraphId: uuid('paragraph_id')
			.notNull()
			.references(() => paragraphs.id, { onDelete: 'cascade' }),
		paragraphIdx: integer('paragraph_idx').notNull(),
		startOffset: integer('start_offset').notNull(),
		endOffset: integer('end_offset').notNull(),
		/** Snapshot selalu dipotong server dari paragraphs.body. */
		snapshot: text('snapshot').notNull(),
		createdAt: createdAt()
	},
	(t) => [
		uniqueIndex('objection_evidences_unique_span').on(
			t.objectionId,
			t.side,
			t.paragraphId,
			t.startOffset,
			t.endOffset
		),
		index('objection_evidences_objection_idx').on(t.objectionId, t.side, t.createdAt),
		index('objection_evidences_paragraph_idx').on(t.paragraphId),
		check('objection_evidences_side_check', sql`${t.side} in ('reporter', 'defense')`),
		check('objection_evidences_para_idx_check', sql`${t.paragraphIdx} >= 1`),
		check(
			'objection_evidences_offsets_check',
			sql`${t.startOffset} >= 0 and ${t.endOffset} > ${t.startOffset}`
		),
		check(
			'objection_evidences_snapshot_length',
			sql`char_length(${t.snapshot}) between 1 and 1000`
		),
		readableByAll('objection_evidences')
	]
).enableRLS();

export const objectionRulings = pgTable(
	'objection_rulings',
	{
		objectionId: uuid('objection_id')
			.notNull()
			.references(() => objections.id, { onDelete: 'cascade' }),
		userId: uuid('user_id')
			.notNull()
			.references(() => profiles.id, { onDelete: 'cascade' }),
		verdict: text('verdict', { enum: ['valid', 'invalid'] }).notNull(),
		createdAt: createdAt()
	},
	(t) => [
		primaryKey({ name: 'objection_rulings_pkey', columns: [t.objectionId, t.userId] }),
		index('objection_rulings_user_idx').on(t.userId, t.objectionId),
		check('objection_rulings_verdict_check', sql`${t.verdict} in ('valid', 'invalid')`),
		readableByOwner('objection_rulings')
	]
).enableRLS();
