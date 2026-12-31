// Dibuat dari database naratia-dev (Supabase MCP generate_typescript_types), lalu dipangkas
// ke tipe Database saja. Buat ulang setiap kali skema berubah.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Rel = {
	foreignKeyName: string;
	columns: string[];
	isOneToOne: boolean;
	referencedRelation: string;
	referencedColumns: string[];
};

export type Database = {
	__InternalSupabase: { PostgrestVersion: '14.18' };
	public: {
		Tables: {
			candidates: {
				Row: {
					author_id: string;
					body: string;
					created_at: string;
					id: string;
					process_json: Json | null;
					round_id: string;
					status: string;
					thread_claims: Json;
				};
				Insert: never;
				Update: never;
				Relationships: Rel[];
			};
			cards: {
				Row: {
					created_at: string;
					end_offset: number;
					id: string;
					paragraph_id: string;
					snapshot: string;
					start_offset: number;
					user_id: string;
					value: number;
				};
				Insert: never;
				Update: never;
				Relationships: [
					{
						foreignKeyName: 'cards_paragraph_id_paragraphs_id_fk';
						columns: ['paragraph_id'];
						isOneToOne: false;
						referencedRelation: 'paragraphs';
						referencedColumns: ['id'];
					}
				];
			};
			chapter_votes: {
				Row: { chapter_id: string; choice: string; created_at: string; voter_id: string };
				Insert: never;
				Update: never;
				Relationships: [
					{
						foreignKeyName: 'chapter_votes_chapter_id_chapters_id_fk';
						columns: ['chapter_id'];
						isOneToOne: false;
						referencedRelation: 'chapters';
						referencedColumns: ['id'];
					}
				];
			};
			chapters: {
				Row: {
					continue_votes: number | null;
					created_at: string;
					end_votes: number | null;
					id: string;
					next_holder_id: string | null;
					number: number;
					status: string;
					story_id: string;
					voting_closes_at: string | null;
					voting_outcome: string | null;
				};
				Insert: never;
				Update: never;
				Relationships: [
					{
						foreignKeyName: 'chapters_story_id_stories_id_fk';
						columns: ['story_id'];
						isOneToOne: false;
						referencedRelation: 'stories';
						referencedColumns: ['id'];
					}
				];
			};
			daily_progress: {
				Row: {
					day: string;
					read_vote_tinta: number;
					tasks_json: Json;
					updated_at: string;
					user_id: string;
				};
				Insert: never;
				Update: never;
				Relationships: Rel[];
			};
			ledger: {
				Row: {
					balance_after: number;
					created_at: string;
					delta: number;
					id: number;
					idempotency_key: string;
					label: string;
					reason: string;
					ref_id: string;
					ref_type: string;
					user_id: string;
				};
				Insert: never;
				Update: never;
				Relationships: Rel[];
			};
			notifications: {
				Row: {
					created_at: string;
					id: string;
					kind: string;
					read_at: string | null;
					round_id: string;
					round_number: number;
					story_id: string;
					story_slug: string;
					story_title: string;
					user_id: string;
				};
				Insert: never;
				Update: never;
				Relationships: Rel[];
			};
			objection_evidences: {
				Row: {
					created_at: string;
					end_offset: number;
					id: string;
					objection_id: string;
					paragraph_id: string;
					paragraph_idx: number;
					side: string;
					snapshot: string;
					start_offset: number;
				};
				Insert: never;
				Update: never;
				Relationships: [
					{
						foreignKeyName: 'objection_evidences_objection_id_objections_id_fk';
						columns: ['objection_id'];
						isOneToOne: false;
						referencedRelation: 'objections';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'objection_evidences_paragraph_id_paragraphs_id_fk';
						columns: ['paragraph_id'];
						isOneToOne: false;
						referencedRelation: 'paragraphs';
						referencedColumns: ['id'];
					}
				];
			};
			objection_rulings: {
				Row: {
					created_at: string;
					objection_id: string;
					user_id: string;
					verdict: string;
				};
				Insert: never;
				Update: never;
				Relationships: [
					{
						foreignKeyName: 'objection_rulings_objection_id_objections_id_fk';
						columns: ['objection_id'];
						isOneToOne: false;
						referencedRelation: 'objections';
						referencedColumns: ['id'];
					}
				];
			};
			objections: {
				Row: {
					candidate_id: string;
					created_at: string;
					defended_at: string | null;
					defense_note: string | null;
					id: string;
					invalid_count: number;
					paragraph_id: string | null;
					reason_key: string;
					reason_text: string;
					reporter_id: string;
					resolved_at: string | null;
					resolved_phase: string | null;
					round_id: string;
					stake: number;
					status: string;
					story_id: string;
					valid_count: number;
					wound_thread_id: string | null;
				};
				Insert: never;
				Update: never;
				Relationships: [
					{
						foreignKeyName: 'objections_candidate_id_candidates_id_fk';
						columns: ['candidate_id'];
						isOneToOne: false;
						referencedRelation: 'candidates';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'objections_paragraph_id_paragraphs_id_fk';
						columns: ['paragraph_id'];
						isOneToOne: false;
						referencedRelation: 'paragraphs';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'objections_reporter_id_profiles_id_fk';
						columns: ['reporter_id'];
						isOneToOne: false;
						referencedRelation: 'profiles';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'objections_round_id_rounds_id_fk';
						columns: ['round_id'];
						isOneToOne: false;
						referencedRelation: 'rounds';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'objections_story_id_stories_id_fk';
						columns: ['story_id'];
						isOneToOne: false;
						referencedRelation: 'stories';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'objections_wound_thread_id_threads_id_fk';
						columns: ['wound_thread_id'];
						isOneToOne: false;
						referencedRelation: 'threads';
						referencedColumns: ['id'];
					}
				];
			};
			paragraphs: {
				Row: {
					author_id: string;
					body: string;
					chapter_id: string;
					created_at: string;
					id: string;
					idx: number;
					process_json: Json | null;
					story_id: string;
					wound: boolean;
				};
				Insert: {
					author_id: string;
					body: string;
					chapter_id: string;
					idx: number;
					story_id: string;
				};
				Update: { body?: string };
				Relationships: [
					{
						foreignKeyName: 'paragraphs_author_id_profiles_id_fk';
						columns: ['author_id'];
						isOneToOne: false;
						referencedRelation: 'profiles';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'paragraphs_chapter_id_chapters_id_fk';
						columns: ['chapter_id'];
						isOneToOne: false;
						referencedRelation: 'chapters';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'paragraphs_story_id_stories_id_fk';
						columns: ['story_id'];
						isOneToOne: false;
						referencedRelation: 'stories';
						referencedColumns: ['id'];
					}
				];
			};
			profiles: {
				Row: { created_at: string; id: string; username: string };
				Insert: never;
				Update: never;
				Relationships: Rel[];
			};
			reads: {
				Row: {
					dwell_ms: number;
					paragraph_id: string;
					read_at: string;
					story_id: string;
					user_id: string;
				};
				Insert: never;
				Update: never;
				Relationships: [
					{
						foreignKeyName: 'reads_paragraph_id_paragraphs_id_fk';
						columns: ['paragraph_id'];
						isOneToOne: false;
						referencedRelation: 'paragraphs';
						referencedColumns: ['id'];
					}
				];
			};
			rounds: {
				Row: {
					candidate_count: number;
					closes_at: string;
					closing_notified_at: string | null;
					constraint_key: string | null;
					extended_count: number;
					holder_configured_at: string | null;
					holder_id: string | null;
					id: string;
					number: number;
					opens_at: string;
					pick_until: string | null;
					preset: string;
					status: string;
					story_id: string;
					vote_extended: boolean;
					winner_candidate_id: string | null;
				};
				Insert: never;
				Update: never;
				Relationships: [
					{
						foreignKeyName: 'rounds_holder_id_profiles_id_fk';
						columns: ['holder_id'];
						isOneToOne: false;
						referencedRelation: 'profiles';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'rounds_story_id_stories_id_fk';
						columns: ['story_id'];
						isOneToOne: false;
						referencedRelation: 'stories';
						referencedColumns: ['id'];
					}
				];
			};
			stories: {
				Row: {
					chapter_size: number;
					created_at: string;
					created_by: string;
					genre: string;
					id: string;
					license: string;
					mode: string;
					paragraph_count: number;
					slug: string;
					status: string;
					title: string;
					updated_at: string;
				};
				Insert: never;
				Update: never;
				Relationships: Rel[];
			};
			thread_bonuses: {
				Row: {
					amount: number;
					created_at: string;
					id: string;
					kind: string;
					paid_at: string | null;
					paragraph_id: string;
					recipient_id: string;
					round_id: string;
					stale_count: number;
					status: string;
					story_id: string;
					thread_id: string;
				};
				Insert: never;
				Update: never;
				Relationships: [
					{
						foreignKeyName: 'thread_bonuses_recipient_id_profiles_id_fk';
						columns: ['recipient_id'];
						isOneToOne: false;
						referencedRelation: 'profiles';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'thread_bonuses_round_id_rounds_id_fk';
						columns: ['round_id'];
						isOneToOne: false;
						referencedRelation: 'rounds';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'thread_bonuses_thread_id_threads_id_fk';
						columns: ['thread_id'];
						isOneToOne: false;
						referencedRelation: 'threads';
						referencedColumns: ['id'];
					}
				];
			};
			thread_mentions: {
				Row: {
					action: string;
					created_at: string;
					end_offset: number;
					id: string;
					paragraph_id: string;
					start_offset: number;
					thread_id: string;
				};
				Insert: never;
				Update: never;
				Relationships: [
					{
						foreignKeyName: 'thread_mentions_paragraph_id_paragraphs_id_fk';
						columns: ['paragraph_id'];
						isOneToOne: false;
						referencedRelation: 'paragraphs';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'thread_mentions_thread_id_threads_id_fk';
						columns: ['thread_id'];
						isOneToOne: false;
						referencedRelation: 'threads';
						referencedColumns: ['id'];
					}
				];
			};
			thread_supports: {
				Row: {
					created_at: string;
					thread_id: string;
					user_id: string;
				};
				Insert: never;
				Update: never;
				Relationships: [
					{
						foreignKeyName: 'thread_supports_thread_id_threads_id_fk';
						columns: ['thread_id'];
						isOneToOne: false;
						referencedRelation: 'threads';
						referencedColumns: ['id'];
					}
				];
			};
			threads: {
				Row: {
					closed_at: string | null;
					closed_by: string | null;
					closed_paragraph_id: string | null;
					created_at: string;
					id: string;
					kind: string;
					last_chapter_number: number;
					last_paragraph_id: string;
					last_paragraph_idx: number;
					name: string;
					opened_by: string;
					opened_chapter_number: number;
					opened_paragraph_id: string;
					opened_paragraph_idx: number;
					origin_end: number;
					origin_quote: string;
					origin_start: number;
					promoted_at: string | null;
					proposed_at_paragraph_count: number;
					proposer_id: string | null;
					proposer_rewarded_at: string | null;
					source: string;
					status: string;
					story_id: string;
					support_count: number;
					updated_at: string;
				};
				Insert: never;
				Update: never;
				Relationships: [
					{
						foreignKeyName: 'threads_closed_by_profiles_id_fk';
						columns: ['closed_by'];
						isOneToOne: false;
						referencedRelation: 'profiles';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'threads_opened_by_profiles_id_fk';
						columns: ['opened_by'];
						isOneToOne: false;
						referencedRelation: 'profiles';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'threads_proposer_id_profiles_id_fk';
						columns: ['proposer_id'];
						isOneToOne: false;
						referencedRelation: 'profiles';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'threads_story_id_stories_id_fk';
						columns: ['story_id'];
						isOneToOne: false;
						referencedRelation: 'stories';
						referencedColumns: ['id'];
					}
				];
			};
			votes: {
				Row: { candidate_id: string; created_at: string; round_id: string; voter_id: string };
				Insert: never;
				Update: never;
				Relationships: Rel[];
			};
		};
		Views: {
			home_stories: {
				Row: {
					chapter_status: string | null;
					genre: string | null;
					id: string | null;
					mode: string | null;
					paragraph_count: number | null;
					round_candidate_count: number | null;
					round_closes_at: string | null;
					round_constraint_key: string | null;
					round_number: number | null;
					slug: string | null;
					status: string | null;
					title: string | null;
					updated_at: string | null;
				};
				Relationships: Rel[];
			};
		};
		Functions: {
			append_solo_paragraph: {
				Args: { p_body: string; p_process: Json; p_story_id: string; p_thread_claims?: Json };
				Returns: {
					chapter_number: number;
					paragraph_idx: number;
				}[];
			};
			cast_chapter_vote: {
				Args: { p_chapter_id: string; p_choice: string };
				Returns: undefined;
			};
			cast_vote: { Args: { p_candidate_id: string; p_round_id: string }; Returns: undefined };
			claim_username: {
				Args: { p_username: string };
				Returns: { created_at: string; id: string; username: string };
			};
			close_chapter_vote: { Args: { p_chapter_id: string }; Returns: string };
			close_round: { Args: { p_round_id: string }; Returns: string };
			configure_round: {
				Args: { p_constraint_key?: string | null; p_preset: string; p_round_id: string };
				Returns: Database['public']['Tables']['rounds']['Row'];
			};
			create_story: {
				Args: {
					p_body: string;
					p_genre: string;
					p_mode: string;
					p_process: Json;
					p_share_cc?: boolean;
					p_thread_marks?: Json;
					p_title: string;
				};
				Returns: string;
			};
			defend_objection: {
				Args: { p_evidences: Json; p_note?: string | null; p_objection_id: string };
				Returns: undefined;
			};
			delete_card: { Args: { p_card_id: string }; Returns: boolean };
			dev_add_test_candidate: { Args: { p_story_id: string }; Returns: string };
			dev_advance_time: { Args: { p_story_id: string }; Returns: string };
			dev_close_chapter_vote: { Args: { p_story_id: string }; Returns: string };
			dev_close_round: { Args: { p_story_id: string }; Returns: string };
			dev_reset_sample: { Args: never; Returns: undefined };
			dev_run_continuity_scenario: { Args: { p_case: string }; Returns: Json };
			dev_run_prototype_scenario: { Args: never; Returns: Json };
			dev_set_chapter_size: { Args: { p_size: number; p_story_id: string }; Returns: number };
			file_objection: {
				Args: {
					p_candidate_id: string;
					p_evidences: Json;
					p_reason_key: string;
					p_reason_text: string;
				};
				Returns: string;
			};
			get_round_results: {
				Args: { p_round_id: string };
				Returns: {
					author_id: string;
					author_username: string;
					body: string;
					candidate_id: string;
					created_at: string;
					ink_paid: number;
					is_winner: boolean;
					process_json: Json;
					status: string;
					vote_count: number;
				}[];
			};
			mark_notifications_read: { Args: { p_ids?: string[] | null }; Returns: number };
			my_candidate_ids: { Args: { p_round_id: string }; Returns: string[] };
			my_ink_balance: { Args: never; Returns: number };
			pick_winner: { Args: { p_candidate_id: string; p_round_id: string }; Returns: undefined };
			propose_thread: {
				Args: { p_card_id: string; p_name: string };
				Returns: {
					merged: boolean;
					status: string;
					support_count: number;
					thread_id: string;
				}[];
			};
			reading_gate: {
				Args: { p_story_id: string };
				Returns: { read_count: number; remaining: number; total_count: number }[];
			};
			record_reads: { Args: { p_reads: Json }; Returns: string[] };
			rule_objection: {
				Args: { p_objection_id: string; p_verdict: string };
				Returns: {
					invalid_count: number;
					status: string;
					valid_count: number;
					wound_thread_id: string | null;
				}[];
			};
			save_card: {
				Args: { p_end: number; p_paragraph_id: string; p_start: number };
				Returns: {
					created_at: string;
					end_offset: number;
					id: string;
					paragraph_id: string;
					snapshot: string;
					start_offset: number;
					user_id: string;
					value: number;
				};
			};
			submit_candidate: {
				Args: { p_body: string; p_process: Json; p_round_id: string; p_thread_claims?: Json };
				Returns: string;
			};
			support_thread: {
				Args: { p_thread_id: string };
				Returns: {
					status: string;
					support_count: number;
					thread_id: string;
				}[];
			};
			unread_notification_count: { Args: never; Returns: number };
		};
		Enums: { [_ in never]: never };
		CompositeTypes: { [_ in never]: never };
	};
};
