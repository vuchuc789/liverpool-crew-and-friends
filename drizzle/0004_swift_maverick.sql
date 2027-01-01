CREATE TABLE "codenames_agreements" (
	"game_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "codenames_agreements_game_id_user_id_pk" PRIMARY KEY("game_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "codenames_cards" (
	"game_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"word" text,
	"color" text,
	"revealed" boolean DEFAULT false NOT NULL,
	CONSTRAINT "codenames_cards_game_id_position_pk" PRIMARY KEY("game_id","position")
);
--> statement-breakpoint
CREATE TABLE "codenames_clues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" uuid NOT NULL,
	"team" text NOT NULL,
	"word" text NOT NULL,
	"number" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "codenames_games" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"room_id" uuid NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"round_number" integer DEFAULT 1 NOT NULL,
	"starting_team" text,
	"active_team" text,
	"clue_word" text,
	"clue_number" integer,
	"guesses_used" integer DEFAULT 0 NOT NULL,
	"selected_position" integer,
	"winner_team" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "codenames_games_room_id_round_number_unique" UNIQUE("room_id","round_number")
);
--> statement-breakpoint
CREATE TABLE "codenames_room_members" (
	"room_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"team" text,
	"is_spymaster" boolean DEFAULT false NOT NULL,
	"is_ready" boolean DEFAULT false NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone,
	CONSTRAINT "codenames_room_members_room_id_user_id_pk" PRIMARY KEY("room_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "codenames_rooms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "codenames_agreements" ADD CONSTRAINT "codenames_agreements_game_id_codenames_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."codenames_games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "codenames_agreements" ADD CONSTRAINT "codenames_agreements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "codenames_cards" ADD CONSTRAINT "codenames_cards_game_id_codenames_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."codenames_games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "codenames_clues" ADD CONSTRAINT "codenames_clues_game_id_codenames_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."codenames_games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "codenames_games" ADD CONSTRAINT "codenames_games_room_id_codenames_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."codenames_rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "codenames_room_members" ADD CONSTRAINT "codenames_room_members_room_id_codenames_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."codenames_rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "codenames_room_members" ADD CONSTRAINT "codenames_room_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "codenames_clues_game_id_idx" ON "codenames_clues" USING btree ("game_id");--> statement-breakpoint
CREATE INDEX "codenames_games_room_id_idx" ON "codenames_games" USING btree ("room_id");--> statement-breakpoint
CREATE INDEX "codenames_room_members_user_id_idx" ON "codenames_room_members" USING btree ("user_id");