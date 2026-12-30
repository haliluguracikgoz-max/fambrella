ALTER TABLE "reports" DROP CONSTRAINT "reports_outcome_check";
--> statement-breakpoint
ALTER TABLE "licence_years" ADD COLUMN "is_test" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "licences" ADD COLUMN "free_until" timestamp (3) with time zone;
--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "removed" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "removed_at" timestamp (3) with time zone;
--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_outcome_check" CHECK ("reports"."outcome" in ('nothing', 'suspended', 'closed'));
