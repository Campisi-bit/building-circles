CREATE TABLE "answers" (
	"meeting_id" uuid NOT NULL,
	"resident_id" uuid NOT NULL,
	"body" text NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "answers_meeting_id_resident_id_pk" PRIMARY KEY("meeting_id","resident_id")
);
--> statement-breakpoint
ALTER TABLE "residents" ADD COLUMN "prompt_id" text;--> statement-breakpoint
ALTER TABLE "residents" ADD COLUMN "prompt_answer" text;--> statement-breakpoint
ALTER TABLE "residents" ADD COLUMN "invite_code" text NOT NULL DEFAULT substr(md5(random()::text || clock_timestamp()::text), 1, 10);--> statement-breakpoint
ALTER TABLE "residents" ALTER COLUMN "invite_code" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "residents" ADD COLUMN "invited_by_id" uuid;--> statement-breakpoint
ALTER TABLE "answers" ADD CONSTRAINT "answers_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "answers" ADD CONSTRAINT "answers_resident_id_residents_id_fk" FOREIGN KEY ("resident_id") REFERENCES "public"."residents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "residents" ADD CONSTRAINT "residents_invited_by_id_residents_id_fk" FOREIGN KEY ("invited_by_id") REFERENCES "public"."residents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "residents" ADD CONSTRAINT "residents_invite_code_unique" UNIQUE("invite_code");