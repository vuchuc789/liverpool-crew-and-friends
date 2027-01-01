CREATE TABLE "bill_split_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"split_id" uuid NOT NULL,
	"paid_by_id" text NOT NULL,
	"created_by_id" text NOT NULL,
	"amount_pence" integer NOT NULL,
	"note" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bill_split_entry_participants" (
	"entry_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	CONSTRAINT "bill_split_entry_participants_entry_id_user_id_pk" PRIMARY KEY("entry_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "bill_split_participants" (
	"split_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bill_split_participants_split_id_user_id_pk" PRIMARY KEY("split_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "bill_splits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"owner_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bill_split_entries" ADD CONSTRAINT "bill_split_entries_split_id_bill_splits_id_fk" FOREIGN KEY ("split_id") REFERENCES "public"."bill_splits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill_split_entries" ADD CONSTRAINT "bill_split_entries_paid_by_id_users_id_fk" FOREIGN KEY ("paid_by_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill_split_entries" ADD CONSTRAINT "bill_split_entries_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill_split_entry_participants" ADD CONSTRAINT "bill_split_entry_participants_entry_id_bill_split_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."bill_split_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill_split_entry_participants" ADD CONSTRAINT "bill_split_entry_participants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill_split_participants" ADD CONSTRAINT "bill_split_participants_split_id_bill_splits_id_fk" FOREIGN KEY ("split_id") REFERENCES "public"."bill_splits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill_split_participants" ADD CONSTRAINT "bill_split_participants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill_splits" ADD CONSTRAINT "bill_splits_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bill_split_entries_split_id_idx" ON "bill_split_entries" USING btree ("split_id");--> statement-breakpoint
CREATE INDEX "bill_split_entries_paid_by_id_idx" ON "bill_split_entries" USING btree ("paid_by_id");--> statement-breakpoint
CREATE INDEX "bill_split_entries_created_by_id_idx" ON "bill_split_entries" USING btree ("created_by_id");--> statement-breakpoint
CREATE INDEX "bill_split_entry_participants_user_id_idx" ON "bill_split_entry_participants" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "bill_split_participants_user_id_idx" ON "bill_split_participants" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "bill_splits_owner_id_idx" ON "bill_splits" USING btree ("owner_id");