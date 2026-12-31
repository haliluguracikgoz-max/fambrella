ALTER TABLE "alarms" DROP CONSTRAINT "alarms_circle_check";
--> statement-breakpoint
ALTER TABLE "action_uses" ADD COLUMN "outcome" jsonb;
--> statement-breakpoint
ALTER TABLE "emergencies" ADD COLUMN "acted_at" timestamp (3) with time zone;
--> statement-breakpoint
ALTER TABLE "timers" ADD COLUMN "close_ids" uuid[];
--> statement-breakpoint
ALTER TABLE "timers" ADD COLUMN "family_ids" uuid[];
--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "missed_start" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "missed_end" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "alarms" ADD CONSTRAINT "alarms_circle_check" CHECK ("alarms"."circle" in ('first', 'close', 'carers', 'family'));
