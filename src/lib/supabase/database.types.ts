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
			chapters: {
				Row: { created_at: string; id: string; number: number; status: string; story_id: string };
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
					constraint_key: string | null;
					extended_count: number;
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
				Args: { p_body: string; p_process: Json; p_story_id: string };
				Returns: {
					chapter_number: number;
					paragraph_idx: number;
				}[];
			};
			cast_vote: { Args: { p_candidate_id: string; p_round_id: string }; Returns: undefined };
			claim_username: {
				Args: { p_username: string };
				Returns: { created_at: string; id: string; username: string };
			};
			close_round: { Args: { p_round_id: string }; Returns: string };
			create_story: {
				Args: {
					p_body: string;
					p_genre: string;
					p_mode: string;
					p_process: Json;
					p_share_cc?: boolean;
					p_title: string;
				};
				Returns: string;
			};
			delete_card: { Args: { p_card_id: string }; Returns: boolean };
			dev_add_test_candidate: { Args: { p_story_id: string }; Returns: string };
			dev_advance_time: { Args: { p_story_id: string }; Returns: string };
			dev_close_round: { Args: { p_story_id: string }; Returns: string };
			dev_reset_sample: { Args: never; Returns: undefined };
			get_round_results: {
				Args: { p_round_id: string };
				Returns: {
					author_id: string;
					author_username: string;
					body: string;
					candidate_id: string;
					created_at: string;
					is_winner: boolean;
					process_json: Json;
					status: string;
					vote_count: number;
				}[];
			};
			my_candidate_ids: { Args: { p_round_id: string }; Returns: string[] };
			pick_winner: { Args: { p_candidate_id: string; p_round_id: string }; Returns: undefined };
			reading_gate: {
				Args: { p_story_id: string };
				Returns: { read_count: number; remaining: number; total_count: number }[];
			};
			record_reads: { Args: { p_reads: Json }; Returns: string[] };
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
				Args: { p_body: string; p_process: Json; p_round_id: string };
				Returns: string;
			};
		};
		Enums: { [_ in never]: never };
		CompositeTypes: { [_ in never]: never };
	};
};
