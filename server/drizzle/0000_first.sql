CREATE TABLE "action_uses" (
	"key" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"message" text,
	"used_at" timestamp (3) with time zone NOT NULL
);

--> statement-breakpoint
CREATE TABLE "alarms" (
	"kind" text NOT NULL,
	"key" text NOT NULL,
	"family_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"payload" jsonb NOT NULL,
	"first_ids" uuid[],
	"during_silent_sos" text NOT NULL,
	"circle" text,
	"told_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"tag" text,
	"created_at" timestamp (3) with time zone NOT NULL,
	"stopped_at" timestamp (3) with time zone,
	CONSTRAINT "alarms_kind_key_pk" PRIMARY KEY("kind","key"),
	CONSTRAINT "alarms_circle_check" CHECK ("alarms"."circle" in ('first', 'close', 'family')),
	CONSTRAINT "alarms_during_silent_sos_check" CHECK ("alarms"."during_silent_sos" in ('known', 'leftOut'))
);

--> statement-breakpoint
CREATE TABLE "approximate_positions" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"grid_row" integer NOT NULL,
	"grid_column" integer NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"point_at" timestamp (3) with time zone NOT NULL
);

--> statement-breakpoint
CREATE TABLE "checkin_asks" (
	"asker_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"to_id" uuid NOT NULL,
	"checkin_id" uuid NOT NULL,
	"at" timestamp (3) with time zone NOT NULL,
	"note" text,
	"taken_back_at" timestamp (3) with time zone,
	CONSTRAINT "checkin_asks_asker_id_request_id_to_id_pk" PRIMARY KEY("asker_id","request_id","to_id")
);

--> statement-breakpoint
CREATE TABLE "checkin_told" (
	"checkin_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"at" timestamp (3) with time zone NOT NULL,
	"reached_at" timestamp (3) with time zone,
	CONSTRAINT "checkin_told_checkin_id_member_id_pk" PRIMARY KEY("checkin_id","member_id")
);

--> statement-breakpoint
CREATE TABLE "checkins" (
	"id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"to_id" uuid NOT NULL,
	"cause" text,
	"quiet_since" timestamp (3) with time zone,
	"trip_id" uuid,
	"follower_ids" uuid[],
	"asked_at" timestamp (3) with time zone NOT NULL,
	"step" smallint DEFAULT 1 NOT NULL,
	"next_step_at" timestamp (3) with time zone,
	"louder_at" timestamp (3) with time zone,
	"loud" boolean DEFAULT false NOT NULL,
	"close_at" timestamp (3) with time zone,
	"family_at" timestamp (3) with time zone,
	"shown_at" timestamp (3) with time zone,
	"state" text DEFAULT 'open' NOT NULL,
	"ended_at" timestamp (3) with time zone,
	"ended_by" text,
	"closed_by" uuid,
	"answer_note" text,
	"helps" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "checkins_cause_check" CHECK ("checkins"."cause" in ('inactivity', 'trip_late')),
	CONSTRAINT "checkins_state_check" CHECK ("checkins"."state" in ('open', 'ok', 'help', 'cancelled', 'expired')),
	CONSTRAINT "checkins_ended_by_check" CHECK ("checkins"."ended_by" in ('answer', 'activity', 'arrival', 'sos', 'withdrawn', 'settled')),
	CONSTRAINT "checkins_step_check" CHECK ("checkins"."step" between 1 and 4),
	CONSTRAINT "checkins_ended_check" CHECK (("checkins"."state" = 'open') = ("checkins"."ended_at" is null))
);

--> statement-breakpoint
CREATE TABLE "close_contacts" (
	"member_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	CONSTRAINT "close_contacts_member_id_contact_id_pk" PRIMARY KEY("member_id","contact_id"),
	CONSTRAINT "close_contacts_other_check" CHECK ("close_contacts"."member_id" <> "close_contacts"."contact_id")
);

--> statement-breakpoint
CREATE TABLE "consents" (
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"version" text NOT NULL,
	"at" timestamp (3) with time zone NOT NULL,
	CONSTRAINT "consents_user_id_kind_pk" PRIMARY KEY("user_id","kind"),
	CONSTRAINT "consents_kind_check" CHECK ("consents"."kind" in ('terms', 'health'))
);

--> statement-breakpoint
CREATE TABLE "conversation_members" (
	"conversation_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"delivered_up_to" timestamp (3) with time zone,
	"read_up_to" timestamp (3) with time zone,
	"held_at" timestamp (3) with time zone,
	"held_delivered_up_to" timestamp (3) with time zone,
	"held_read_up_to" timestamp (3) with time zone,
	"muted" boolean DEFAULT false NOT NULL,
	"blocked_at" timestamp (3) with time zone,
	CONSTRAINT "conversation_members_conversation_id_member_id_pk" PRIMARY KEY("conversation_id","member_id")
);

--> statement-breakpoint
CREATE TABLE "conversations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"member_a" uuid,
	"member_b" uuid,
	"created_at" timestamp (3) with time zone NOT NULL,
	"last_message_at" timestamp (3) with time zone,
	CONSTRAINT "conversations_kind_check" CHECK ("conversations"."kind" in ('family', 'direct')),
	CONSTRAINT "conversations_pair_check" CHECK (("conversations"."kind" = 'family' and "conversations"."id" = "conversations"."family_id" and num_nonnulls("conversations"."member_a", "conversations"."member_b") = 0) or ("conversations"."kind" = 'direct' and "conversations"."member_a" < "conversations"."member_b"))
);

--> statement-breakpoint
CREATE TABLE "database_age" (
	"id" integer PRIMARY KEY NOT NULL,
	"step" integer NOT NULL,
	"at" timestamp (3) with time zone NOT NULL,
	CONSTRAINT "database_age_one_check" CHECK ("database_age"."id" = 1)
);

--> statement-breakpoint
CREATE TABLE "device_calls" (
	"device_id" uuid NOT NULL,
	"key" text NOT NULL,
	"handled_at" timestamp (3) with time zone NOT NULL,
	CONSTRAINT "device_calls_device_id_key_pk" PRIMARY KEY("device_id","key")
);

--> statement-breakpoint
CREATE TABLE "device_state" (
	"device_id" uuid PRIMARY KEY NOT NULL,
	"last_seen_at" timestamp (3) with time zone NOT NULL,
	"battery_pct" smallint,
	"battery_charging" boolean,
	"ringer" text,
	"protection" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"protection_at" timestamp (3) with time zone,
	"last_activity_at" timestamp (3) with time zone,
	"powered_off_at" timestamp (3) with time zone,
	"unreachable_since" timestamp (3) with time zone,
	"paused" boolean DEFAULT false NOT NULL,
	"pause_changed_at" timestamp (3) with time zone,
	"config_version" integer,
	"config_fetched_at" timestamp (3) with time zone,
	CONSTRAINT "device_state_ringer_check" CHECK ("device_state"."ringer" in ('normal', 'vibrate', 'silent', 'total_silence'))
);

--> statement-breakpoint
CREATE TABLE "devices" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"install_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"platform" text NOT NULL,
	"model" text NOT NULL,
	"os_version" text NOT NULL,
	"app_version" text NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"signed_in_at" timestamp (3) with time zone NOT NULL,
	"chosen_at" timestamp (3) with time zone,
	"ending_at" timestamp (3) with time zone,
	"revoked_at" timestamp (3) with time zone,
	CONSTRAINT "devices_kind_check" CHECK ("devices"."kind" in ('phone', 'tablet')),
	CONSTRAINT "devices_platform_check" CHECK ("devices"."platform" in ('android', 'ios'))
);

--> statement-breakpoint
CREATE TABLE "doses" (
	"id" uuid PRIMARY KEY NOT NULL,
	"med_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"day" date NOT NULL,
	"time" text NOT NULL,
	"due_at" timestamp (3) with time zone NOT NULL,
	"state" text NOT NULL,
	"at" timestamp (3) with time zone,
	"by_id" uuid,
	"stock_used" double precision DEFAULT 0 NOT NULL,
	"missed_told_to" uuid[] DEFAULT '{}' NOT NULL,
	"held" jsonb,
	CONSTRAINT "doses_state_check" CHECK ("doses"."state" in ('open', 'taken', 'late', 'skipped', 'missed'))
);

--> statement-breakpoint
CREATE TABLE "emergencies" (
	"family_id" uuid NOT NULL,
	"sos_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"device_id" uuid,
	"kind" text NOT NULL,
	"started_at" timestamp (3) with time zone NOT NULL,
	"reported_at" timestamp (3) with time zone NOT NULL,
	"loud_at" timestamp (3) with time zone,
	"ended_at" timestamp (3) with time zone,
	"snapshot" jsonb,
	"unreachable_at" timestamp (3) with time zone,
	CONSTRAINT "emergencies_family_id_sos_id_pk" PRIMARY KEY("family_id","sos_id"),
	CONSTRAINT "emergencies_kind_check" CHECK ("emergencies"."kind" in ('sos', 'silent', 'crash'))
);

--> statement-breakpoint
CREATE TABLE "emergency_contacts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"member_id" uuid NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"relation" text,
	"position" smallint NOT NULL
);

--> statement-breakpoint
CREATE TABLE "emergency_viewers" (
	"sos_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"since" timestamp (3) with time zone NOT NULL,
	CONSTRAINT "emergency_viewers_sos_id_member_id_pk" PRIMARY KEY("sos_id","member_id")
);

--> statement-breakpoint
CREATE TABLE "envelopes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"number" bigint GENERATED ALWAYS AS IDENTITY (sequence name "envelopes_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"device_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"family_id" uuid,
	"member_id" uuid,
	"subject_id" uuid,
	"type" text NOT NULL,
	"replace_key" text,
	"priority" text NOT NULL,
	"body" jsonb NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"expires_at" timestamp (3) with time zone NOT NULL,
	"delivered_at" timestamp (3) with time zone,
	"shown_at" timestamp (3) with time zone,
	"ringing_at" timestamp (3) with time zone,
	"answered_at" timestamp (3) with time zone,
	"failed_at" timestamp (3) with time zone,
	CONSTRAINT "envelopes_priority_check" CHECK ("envelopes"."priority" in ('low', 'normal', 'high', 'critical'))
);

--> statement-breakpoint
CREATE TABLE "event_changes" (
	"event_id" uuid NOT NULL,
	"day" date NOT NULL,
	"cancelled" boolean NOT NULL,
	"own" jsonb NOT NULL,
	CONSTRAINT "event_changes_event_id_day_pk" PRIMARY KEY("event_id","day")
);

--> statement-breakpoint
CREATE TABLE "event_members" (
	"event_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	CONSTRAINT "event_members_event_id_member_id_pk" PRIMARY KEY("event_id","member_id")
);

--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"title" text NOT NULL,
	"kind" text NOT NULL,
	"all_day" boolean NOT NULL,
	"starts_at" timestamp (3) with time zone NOT NULL,
	"ends_at" timestamp (3) with time zone,
	"start_day" date NOT NULL,
	"end_day" date NOT NULL,
	"timezone" text NOT NULL,
	"place" text,
	"notes" text,
	"remind_min" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"tell_close" boolean DEFAULT false NOT NULL,
	"repeat_every" text DEFAULT 'none' NOT NULL,
	"repeat_since" date NOT NULL,
	"repeat_until" date,
	"created_by" uuid,
	"created_at" timestamp (3) with time zone NOT NULL,
	"planned_at" timestamp (3) with time zone NOT NULL,
	"last_change_id" uuid,
	"deleted_at" timestamp (3) with time zone,
	CONSTRAINT "events_kind_check" CHECK ("events"."kind" in ('appointment', 'birthday', 'other')),
	CONSTRAINT "events_repeat_check" CHECK ("events"."repeat_every" in ('none', 'day', 'week', 'month', 'year')),
	CONSTRAINT "events_order_check" CHECK ("events"."end_day" >= "events"."start_day" and ("events"."ends_at" is null or "events"."ends_at" >= "events"."starts_at"))
);

--> statement-breakpoint
CREATE TABLE "families" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"review" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"created_at" timestamp (3) with time zone NOT NULL,
	"deleted_at" timestamp (3) with time zone
);

--> statement-breakpoint
CREATE TABLE "feed_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"at" timestamp (3) with time zone NOT NULL,
	"type" text NOT NULL,
	"actor_id" uuid,
	"subject_id" uuid,
	"data" jsonb NOT NULL,
	"visible_to" uuid[] NOT NULL,
	"once_key" text,
	"kept_of" text
);

--> statement-breakpoint
CREATE TABLE "grants" (
	"subject_id" uuid NOT NULL,
	"viewer_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"family_id" uuid NOT NULL,
	"from_at" timestamp (3) with time zone NOT NULL,
	"until_at" timestamp (3) with time zone NOT NULL,
	"secret" boolean DEFAULT false NOT NULL,
	CONSTRAINT "grants_subject_id_viewer_id_reason_pk" PRIMARY KEY("subject_id","viewer_id","reason")
);

--> statement-breakpoint
CREATE TABLE "health_cards" (
	"member_id" uuid PRIMARY KEY NOT NULL,
	"blood_type" text,
	"allergies" text[] DEFAULT '{}'::text[] NOT NULL,
	"conditions" text[] DEFAULT '{}'::text[] NOT NULL,
	"notes" text,
	"birth_date" date,
	"include_meds" boolean DEFAULT true NOT NULL,
	"show_on_lock_screen" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "health_cards_blood_check" CHECK ("health_cards"."blood_type" in ('0+', '0-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'))
);

--> statement-breakpoint
CREATE TABLE "health_drafts" (
	"member_id" uuid NOT NULL,
	"author_id" uuid NOT NULL,
	"facts" jsonb NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	CONSTRAINT "health_drafts_member_id_author_id_pk" PRIMARY KEY("member_id","author_id")
);

--> statement-breakpoint
CREATE TABLE "invites" (
	"id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"code" text NOT NULL,
	"role" text NOT NULL,
	"member_id" uuid,
	"email" text,
	"mailed_at" timestamp (3) with time zone,
	"created_by" uuid,
	"created_at" timestamp (3) with time zone NOT NULL,
	"expires_at" timestamp (3) with time zone NOT NULL,
	"used_at" timestamp (3) with time zone,
	"used_by" uuid,
	CONSTRAINT "invites_role_check" CHECK ("invites"."role" in ('owner', 'admin', 'adult', 'elder', 'child', 'caregiver'))
);

--> statement-breakpoint
CREATE TABLE "jobs" (
	"key" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"payload" jsonb NOT NULL,
	"run_at" timestamp (3) with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"claim" uuid,
	"claimed_until" timestamp (3) with time zone,
	"last_error" text,
	"failed_at" timestamp (3) with time zone
);

--> statement-breakpoint
CREATE TABLE "licence_years" (
	"licence_id" uuid NOT NULL,
	"purchase_id" text NOT NULL,
	"bought_at" timestamp (3) with time zone NOT NULL,
	"counts" boolean NOT NULL,
	CONSTRAINT "licence_years_licence_id_purchase_id_pk" PRIMARY KEY("licence_id","purchase_id")
);

--> statement-breakpoint
CREATE TABLE "licences" (
	"id" uuid PRIMARY KEY NOT NULL,
	"trial_started_at" timestamp (3) with time zone NOT NULL,
	"paid_until" timestamp (3) with time zone,
	"renews" boolean DEFAULT false NOT NULL,
	"gives_access" boolean DEFAULT false NOT NULL,
	"years_until" timestamp (3) with time zone,
	"store" text,
	"checked_at" timestamp (3) with time zone,
	"off_since" timestamp (3) with time zone,
	CONSTRAINT "licences_store_check" CHECK ("licences"."store" in ('play', 'app'))
);

--> statement-breakpoint
CREATE TABLE "list_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"list_id" uuid NOT NULL,
	"text" text NOT NULL,
	"amount" text,
	"assignee_id" uuid,
	"due_at" date,
	"done_at" timestamp (3) with time zone,
	"done_by" uuid,
	"position" double precision NOT NULL,
	"stamps" jsonb NOT NULL,
	"off_at" timestamp (3) with time zone,
	"same_as" uuid,
	"untold_since" timestamp (3) with time zone,
	"created_by" uuid,
	"created_at" timestamp (3) with time zone NOT NULL
);

--> statement-breakpoint
CREATE TABLE "lists" (
	"id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"titled_at" timestamp (3) with time zone NOT NULL,
	"created_by" uuid,
	"created_at" timestamp (3) with time zone NOT NULL,
	"deleted_at" timestamp (3) with time zone,
	CONSTRAINT "lists_kind_check" CHECK ("lists"."kind" in ('shopping', 'tasks'))
);

--> statement-breakpoint
CREATE TABLE "live_requests" (
	"user_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"until_at" timestamp (3) with time zone NOT NULL,
	"interval_sec" integer NOT NULL,
	CONSTRAINT "live_requests_user_id_reason_pk" PRIMARY KEY("user_id","reason"),
	CONSTRAINT "live_requests_interval_check" CHECK ("live_requests"."interval_sec" between 1 and 300)
);

--> statement-breakpoint
CREATE TABLE "mail_sends" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"sent_at" timestamp (3) with time zone NOT NULL
);

--> statement-breakpoint
CREATE TABLE "media" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"owner_id" uuid,
	"family_id" uuid,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"expires_at" timestamp (3) with time zone
);

--> statement-breakpoint
CREATE TABLE "meds" (
	"id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"name" text NOT NULL,
	"dose" text NOT NULL,
	"times" text[] NOT NULL,
	"days" jsonb NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date,
	"note" text,
	"stock" jsonb,
	"stock_warned_at" timestamp (3) with time zone,
	"stock_last_day_warned_at" timestamp (3) with time zone,
	"stock_refill_id" uuid,
	"active" boolean DEFAULT true NOT NULL,
	"planned_until" date,
	"created_by" uuid,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"deleted_at" timestamp (3) with time zone
);

--> statement-breakpoint
CREATE TABLE "members" (
	"id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"user_id" uuid,
	"status" text NOT NULL,
	"display_name" text NOT NULL,
	"relation" text,
	"role" text NOT NULL,
	"color_index" smallint NOT NULL,
	"phone" text,
	"simple_mode" boolean DEFAULT false NOT NULL,
	"share_default" text,
	"guardian_id" uuid,
	"guardian_at" timestamp (3) with time zone,
	"created_at" timestamp (3) with time zone NOT NULL,
	"joined_at" timestamp (3) with time zone,
	"left_at" timestamp (3) with time zone,
	CONSTRAINT "members_status_check" CHECK ("members"."status" in ('active', 'invited', 'left')),
	CONSTRAINT "members_role_check" CHECK ("members"."role" in ('owner', 'admin', 'adult', 'elder', 'child', 'caregiver')),
	CONSTRAINT "members_share_default_check" CHECK ("members"."share_default" in ('precise', 'approximate', 'off')),
	CONSTRAINT "members_color_check" CHECK ("members"."color_index" between 0 and 7),
	CONSTRAINT "members_active_check" CHECK ("members"."status" <> 'active' or ("members"."user_id" is not null and "members"."joined_at" is not null))
);

--> statement-breakpoint
CREATE TABLE "messages" (
	"id" uuid PRIMARY KEY NOT NULL,
	"conversation_id" uuid NOT NULL,
	"from_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"body" text,
	"media_id" uuid,
	"voice_ms" integer,
	"voice_wave" smallint[],
	"sent_at" timestamp (3) with time zone NOT NULL,
	"deleted_at" timestamp (3) with time zone,
	CONSTRAINT "messages_kind_check" CHECK ("messages"."kind" in ('text', 'quick', 'voice'))
);

--> statement-breakpoint
CREATE TABLE "mood_reminders" (
	"member_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean NOT NULL,
	"at" text NOT NULL
);

--> statement-breakpoint
CREATE TABLE "moods" (
	"id" uuid PRIMARY KEY NOT NULL,
	"member_id" uuid NOT NULL,
	"day" date NOT NULL,
	"level" smallint NOT NULL,
	"note" text,
	"at" timestamp (3) with time zone NOT NULL,
	"visible_to" uuid[] NOT NULL,
	CONSTRAINT "moods_level_check" CHECK ("moods"."level" between 1 and 5)
);

--> statement-breakpoint
CREATE TABLE "notification_prefs" (
	"member_id" uuid PRIMARY KEY NOT NULL,
	"arrivals" boolean DEFAULT true NOT NULL,
	"battery" boolean DEFAULT true NOT NULL,
	"moods" boolean DEFAULT true NOT NULL,
	"chat" boolean DEFAULT true NOT NULL,
	"calendar" boolean DEFAULT true NOT NULL,
	"lists" boolean DEFAULT true NOT NULL,
	"meds" boolean DEFAULT true NOT NULL,
	"family" boolean DEFAULT true NOT NULL
);

--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"member_id" uuid,
	"family_id" uuid,
	"subject_id" uuid,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"link" text,
	"once_key" text,
	"created_at" timestamp (3) with time zone NOT NULL,
	"read_at" timestamp (3) with time zone
);

--> statement-breakpoint
CREATE TABLE "otp_codes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email_hash" text NOT NULL,
	"code_hash" text NOT NULL,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"expires_at" timestamp (3) with time zone NOT NULL,
	"used_at" timestamp (3) with time zone
);

--> statement-breakpoint
CREATE TABLE "place_alerts" (
	"place_id" uuid NOT NULL,
	"listener_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"on_arrive" boolean NOT NULL,
	"on_leave" boolean NOT NULL,
	CONSTRAINT "place_alerts_place_id_listener_id_member_id_pk" PRIMARY KEY("place_id","listener_id","member_id")
);

--> statement-breakpoint
CREATE TABLE "place_beliefs" (
	"member_id" uuid NOT NULL,
	"viewer_id" uuid NOT NULL,
	"stays" jsonb NOT NULL,
	CONSTRAINT "place_beliefs_member_id_viewer_id_pk" PRIMARY KEY("member_id","viewer_id")
);

--> statement-breakpoint
CREATE TABLE "place_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"place_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"at" timestamp (3) with time zone NOT NULL,
	"visible_to" uuid[] NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	CONSTRAINT "place_events_kind_check" CHECK ("place_events"."kind" in ('arrive', 'leave'))
);

--> statement-breakpoint
CREATE TABLE "place_progress" (
	"member_id" uuid PRIMARY KEY NOT NULL,
	"seen_at" timestamp (3) with time zone NOT NULL
);

--> statement-breakpoint
CREATE TABLE "place_visits" (
	"id" uuid PRIMARY KEY NOT NULL,
	"place_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"entered_at" timestamp (3) with time zone NOT NULL,
	"confirmed_at" timestamp (3) with time zone,
	"left_at" timestamp (3) with time zone,
	"away_at" timestamp (3) with time zone,
	"inside_at" timestamp (3) with time zone NOT NULL,
	"pace" text NOT NULL,
	"rest_at" timestamp (3) with time zone NOT NULL,
	"outside_at" timestamp (3) with time zone,
	"outside_weight" integer NOT NULL,
	CONSTRAINT "place_visits_pace_check" CHECK ("place_visits"."pace" in ('still', 'on_foot', 'unknown', 'parked', 'driving'))
);

--> statement-breakpoint
CREATE TABLE "places" (
	"id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"radius_m" integer DEFAULT 150 NOT NULL,
	"created_by" uuid,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"moved_at" timestamp (3) with time zone,
	CONSTRAINT "places_kind_check" CHECK ("places"."kind" in ('home', 'school', 'work', 'other')),
	CONSTRAINT "places_radius_check" CHECK ("places"."radius_m" between 100 and 1000),
	CONSTRAINT "places_point_check" CHECK ("places"."lat" between -90 and 90 and "places"."lng" between -180 and 180)
);

--> statement-breakpoint
CREATE TABLE "positions" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "positions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"user_id" uuid NOT NULL,
	"device_id" uuid NOT NULL,
	"at" timestamp (3) with time zone NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"accuracy" real NOT NULL,
	"speed" real,
	"heading" real,
	"altitude" real,
	"motion" text NOT NULL,
	"source" text NOT NULL,
	"mock" boolean DEFAULT false NOT NULL,
	"visible_to" uuid[] NOT NULL,
	"received_at" timestamp (3) with time zone NOT NULL,
	CONSTRAINT "positions_motion_check" CHECK ("positions"."motion" in ('still', 'walking', 'vehicle', 'unknown')),
	CONSTRAINT "positions_source_check" CHECK ("positions"."source" in ('live', 'moving', 'still', 'geofence', 'sos', 'manual')),
	CONSTRAINT "positions_point_check" CHECK ("positions"."lat" between -90 and 90 and "positions"."lng" between -180 and 180 and "positions"."accuracy" >= 0)
);

--> statement-breakpoint
CREATE TABLE "quick_replies" (
	"member_id" uuid PRIMARY KEY NOT NULL,
	"items" text[] NOT NULL
);

--> statement-breakpoint
CREATE TABLE "reached" (
	"tag" text NOT NULL,
	"member_id" uuid NOT NULL,
	"at" timestamp (3) with time zone NOT NULL,
	CONSTRAINT "reached_tag_member_id_pk" PRIMARY KEY("tag","member_id")
);

--> statement-breakpoint
CREATE TABLE "refresh_tokens" (
	"id" uuid PRIMARY KEY NOT NULL,
	"session_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"number" integer NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"used_at" timestamp (3) with time zone
);

--> statement-breakpoint
CREATE TABLE "reports" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"reason" text NOT NULL,
	"note" text,
	"reporter_id" uuid,
	"user_id" uuid,
	"content" jsonb NOT NULL,
	"file" "bytea",
	"file_type" text,
	"created_at" timestamp (3) with time zone NOT NULL,
	"closed_at" timestamp (3) with time zone,
	"outcome" text,
	CONSTRAINT "reports_kind_check" CHECK ("reports"."kind" in ('message', 'photo', 'member')),
	CONSTRAINT "reports_reason_check" CHECK ("reports"."reason" in ('harassment', 'sexual', 'child', 'danger', 'other')),
	CONSTRAINT "reports_outcome_check" CHECK ("reports"."outcome" in ('nothing', 'suspended'))
);

--> statement-breakpoint
CREATE TABLE "review_contacts" (
	"device_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"relation" text,
	"position" smallint NOT NULL,
	"used_at" timestamp (3) with time zone NOT NULL,
	CONSTRAINT "review_contacts_device_id_id_pk" PRIMARY KEY("device_id","id")
);

--> statement-breakpoint
CREATE TABLE "safety_notices" (
	"member_id" uuid PRIMARY KEY NOT NULL,
	"low_battery_at" timestamp (3) with time zone,
	"off_at" timestamp (3) with time zone
);

--> statement-breakpoint
CREATE TABLE "safety_settings" (
	"member_id" uuid PRIMARY KEY NOT NULL,
	"inactivity_enabled" boolean DEFAULT false NOT NULL,
	"inactivity_since" timestamp (3) with time zone,
	"inactivity_paused_until" date,
	"inactivity_hours" smallint DEFAULT 4 NOT NULL,
	"inactivity_from" text DEFAULT '09:00' NOT NULL,
	"inactivity_to" text DEFAULT '22:00' NOT NULL,
	"louder_min" smallint DEFAULT 5 NOT NULL,
	"close_min" smallint DEFAULT 10 NOT NULL,
	"family_min" smallint DEFAULT 20 NOT NULL,
	"battery_alert_pct" smallint DEFAULT 15 NOT NULL,
	"unreachable_tell_close" boolean DEFAULT false NOT NULL,
	"crash_enabled" boolean DEFAULT false NOT NULL,
	"crash_sensitivity" text DEFAULT 'normal' NOT NULL,
	"siren_allow" text DEFAULT 'family' NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "safety_settings_sensitivity_check" CHECK ("safety_settings"."crash_sensitivity" in ('low', 'normal', 'high')),
	CONSTRAINT "safety_settings_siren_check" CHECK ("safety_settings"."siren_allow" in ('family', 'close', 'nobody')),
	CONSTRAINT "safety_settings_hours_check" CHECK ("safety_settings"."inactivity_hours" between 1 and 24),
	CONSTRAINT "safety_settings_steps_check" CHECK (0 < "safety_settings"."louder_min" and "safety_settings"."louder_min" < "safety_settings"."close_min" and "safety_settings"."close_min" < "safety_settings"."family_min"),
	CONSTRAINT "safety_settings_battery_check" CHECK ("safety_settings"."battery_alert_pct" between 5 and 50)
);

--> statement-breakpoint
CREATE TABLE "safety_told" (
	"member_id" uuid NOT NULL,
	"receiver_id" uuid NOT NULL,
	"news" text NOT NULL,
	"at" timestamp (3) with time zone NOT NULL,
	CONSTRAINT "safety_told_member_id_receiver_id_pk" PRIMARY KEY("member_id","receiver_id"),
	CONSTRAINT "safety_told_news_check" CHECK ("safety_told"."news" in ('off', 'unreachable', 'paused'))
);

--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"device_id" uuid NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"last_used_at" timestamp (3) with time zone NOT NULL,
	"renewals" integer DEFAULT 0 NOT NULL,
	"revoked_at" timestamp (3) with time zone
);

--> statement-breakpoint
CREATE TABLE "shares" (
	"owner_id" uuid NOT NULL,
	"viewer_id" uuid NOT NULL,
	"family_id" uuid NOT NULL,
	"mode" text NOT NULL,
	"mode_since" timestamp (3) with time zone NOT NULL,
	"mode_chosen" boolean DEFAULT false NOT NULL,
	"temp_mode" text,
	"temp_from" timestamp (3) with time zone,
	"temp_until" timestamp (3) with time zone,
	CONSTRAINT "shares_owner_id_viewer_id_pk" PRIMARY KEY("owner_id","viewer_id"),
	CONSTRAINT "shares_mode_check" CHECK ("shares"."mode" in ('precise', 'approximate', 'off')),
	CONSTRAINT "shares_temp_check" CHECK (num_nulls("shares"."temp_mode", "shares"."temp_from", "shares"."temp_until") in (0, 3) and ("shares"."temp_until" is null or "shares"."temp_until" > "shares"."temp_from")),
	CONSTRAINT "shares_other_check" CHECK ("shares"."owner_id" <> "shares"."viewer_id")
);

--> statement-breakpoint
CREATE TABLE "silent_sos_choices" (
	"member_id" uuid PRIMARY KEY NOT NULL,
	"to_family" boolean NOT NULL,
	"people" jsonb,
	"all_contacts" boolean NOT NULL,
	"contacts" jsonb NOT NULL
);

--> statement-breakpoint
CREATE TABLE "silent_sos_left_out" (
	"user_id" uuid NOT NULL,
	"other_id" uuid NOT NULL,
	CONSTRAINT "silent_sos_left_out_user_id_other_id_pk" PRIMARY KEY("user_id","other_id")
);

--> statement-breakpoint
CREATE TABLE "siren_targets" (
	"siren_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"state" text NOT NULL,
	"at" timestamp (3) with time zone NOT NULL,
	"rounds" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "siren_targets_siren_id_member_id_pk" PRIMARY KEY("siren_id","member_id"),
	CONSTRAINT "siren_targets_state_check" CHECK ("siren_targets"."state" in ('sent', 'delivered', 'ringing', 'answered', 'failed', 'unreachable', 'not_allowed', 'limited'))
);

--> statement-breakpoint
CREATE TABLE "sirens" (
	"id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"from_id" uuid NOT NULL,
	"message" text,
	"at" timestamp (3) with time zone NOT NULL,
	"stopped_at" timestamp (3) with time zone
);

--> statement-breakpoint
CREATE TABLE "sos_alerts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"other_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"started_at" timestamp (3) with time zone NOT NULL,
	"loud_at" timestamp (3) with time zone,
	"alerted_at" timestamp (3) with time zone NOT NULL,
	"point" jsonb,
	"note" text,
	"sms_sent_to" text[] DEFAULT '{}'::text[] NOT NULL,
	"note_while_silent" text,
	"sms_while_silent" text[] DEFAULT '{}'::text[] NOT NULL,
	CONSTRAINT "sos_alerts_kind_check" CHECK ("sos_alerts"."kind" in ('sos', 'silent', 'crash'))
);

--> statement-breakpoint
CREATE TABLE "sos_families" (
	"sos_id" uuid NOT NULL,
	"family_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"place" text,
	"ended_at" timestamp (3) with time zone,
	"ended_by" uuid,
	"reason" text,
	CONSTRAINT "sos_families_sos_id_family_id_pk" PRIMARY KEY("sos_id","family_id"),
	CONSTRAINT "sos_families_reason_check" CHECK ("sos_families"."reason" in ('safe', 'mistake', 'helped', 'expired'))
);

--> statement-breakpoint
CREATE TABLE "sos_responses" (
	"sos_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"reached_at" timestamp (3) with time zone,
	"seen_at" timestamp (3) with time zone,
	"coming_at" timestamp (3) with time zone,
	"mailed_at" timestamp (3) with time zone,
	CONSTRAINT "sos_responses_sos_id_member_id_pk" PRIMARY KEY("sos_id","member_id")
);

--> statement-breakpoint
CREATE TABLE "sos_track" (
	"sos_id" uuid NOT NULL,
	"at" timestamp (3) with time zone NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"accuracy" real NOT NULL,
	CONSTRAINT "sos_track_sos_id_at_pk" PRIMARY KEY("sos_id","at")
);

--> statement-breakpoint
CREATE TABLE "store_events" (
	"id" text PRIMARY KEY NOT NULL,
	"at" timestamp (3) with time zone NOT NULL
);

--> statement-breakpoint
CREATE TABLE "timer_alerts" (
	"timer_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"position" smallint,
	"told_at" timestamp (3) with time zone,
	"reached_at" timestamp (3) with time zone,
	CONSTRAINT "timer_alerts_timer_id_member_id_pk" PRIMARY KEY("timer_id","member_id")
);

--> statement-breakpoint
CREATE TABLE "timers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"note" text,
	"started_at" timestamp (3) with time zone NOT NULL,
	"ends_at" timestamp (3) with time zone NOT NULL,
	"grace_sec" integer DEFAULT 120 NOT NULL,
	"status" text NOT NULL,
	"alerted_at" timestamp (3) with time zone,
	"alerts" smallint DEFAULT 0 NOT NULL,
	"finished_at" timestamp (3) with time zone,
	CONSTRAINT "timers_status_check" CHECK ("timers"."status" in ('running', 'due', 'done', 'cancelled', 'alerted')),
	CONSTRAINT "timers_order_check" CHECK ("timers"."ends_at" > "timers"."started_at"),
	CONSTRAINT "timers_finished_check" CHECK (case when "timers"."status" in ('done', 'cancelled') then "timers"."finished_at" is not null
               when "timers"."status" in ('running', 'due') then "timers"."finished_at" is null
               else true end)
);

--> statement-breakpoint
CREATE TABLE "trip_followers" (
	"trip_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"missed_start" boolean DEFAULT false NOT NULL,
	"missed_end" boolean DEFAULT false NOT NULL,
	CONSTRAINT "trip_followers_trip_id_member_id_pk" PRIMARY KEY("trip_id","member_id")
);

--> statement-breakpoint
CREATE TABLE "trips" (
	"id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"dest_place_id" uuid,
	"dest_name" text,
	"dest_kind" text NOT NULL,
	"dest_lat" double precision NOT NULL,
	"dest_lng" double precision NOT NULL,
	"dest_radius_m" integer NOT NULL,
	"status" text NOT NULL,
	"started_at" timestamp (3) with time zone NOT NULL,
	"due_at" timestamp (3) with time zone,
	"eta_at" timestamp (3) with time zone,
	"remaining_m" integer,
	"expected_at" timestamp (3) with time zone,
	"length_m" integer,
	"told_eta_at" timestamp (3) with time zone,
	"heard_at" timestamp (3) with time zone,
	"awaited_at" timestamp (3) with time zone,
	"away_at" timestamp (3) with time zone,
	"is_silent" boolean DEFAULT false NOT NULL,
	"checkin_id" uuid,
	"answered_at" timestamp (3) with time zone,
	"ended_at" timestamp (3) with time zone,
	"ended_by" text,
	CONSTRAINT "trips_status_check" CHECK ("trips"."status" in ('active', 'late', 'arrived', 'ended')),
	CONSTRAINT "trips_kind_check" CHECK ("trips"."dest_kind" in ('home', 'school', 'work', 'other')),
	CONSTRAINT "trips_ended_by_check" CHECK ("trips"."ended_by" in ('traveller', 'nobody', 'time'))
);

--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"licence_id" uuid NOT NULL,
	"display_name" text,
	"phone" text,
	"lang" text NOT NULL,
	"timezone" text NOT NULL,
	"photo_id" uuid,
	"grid_secret" text NOT NULL,
	"config_version" integer DEFAULT 1 NOT NULL,
	"config_raised_at" timestamp (3) with time zone,
	"summary_changed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"review" boolean DEFAULT false NOT NULL,
	"suspended_at" timestamp (3) with time zone,
	"restored_at" timestamp (3) with time zone,
	"deleted_at" timestamp (3) with time zone,
	CONSTRAINT "users_lang_check" CHECK ("users"."lang" in ('tr', 'en', 'fr', 'de', 'es', 'pt', 'ar'))
);

--> statement-breakpoint
ALTER TABLE "action_uses" ADD CONSTRAINT "action_uses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "alarms" ADD CONSTRAINT "alarms_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "alarms" ADD CONSTRAINT "alarms_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "approximate_positions" ADD CONSTRAINT "approximate_positions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "checkin_asks" ADD CONSTRAINT "checkin_asks_asker_id_members_id_fk" FOREIGN KEY ("asker_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "checkin_asks" ADD CONSTRAINT "checkin_asks_to_id_members_id_fk" FOREIGN KEY ("to_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "checkin_asks" ADD CONSTRAINT "checkin_asks_checkin_id_checkins_id_fk" FOREIGN KEY ("checkin_id") REFERENCES "public"."checkins"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "checkin_told" ADD CONSTRAINT "checkin_told_checkin_id_checkins_id_fk" FOREIGN KEY ("checkin_id") REFERENCES "public"."checkins"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "checkin_told" ADD CONSTRAINT "checkin_told_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "checkins" ADD CONSTRAINT "checkins_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "checkins" ADD CONSTRAINT "checkins_to_id_members_id_fk" FOREIGN KEY ("to_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "checkins" ADD CONSTRAINT "checkins_closed_by_members_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "close_contacts" ADD CONSTRAINT "close_contacts_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "close_contacts" ADD CONSTRAINT "close_contacts_contact_id_members_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "conversation_members" ADD CONSTRAINT "conversation_members_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "conversation_members" ADD CONSTRAINT "conversation_members_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_member_a_members_id_fk" FOREIGN KEY ("member_a") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_member_b_members_id_fk" FOREIGN KEY ("member_b") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "device_calls" ADD CONSTRAINT "device_calls_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "device_state" ADD CONSTRAINT "device_state_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "devices" ADD CONSTRAINT "devices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "doses" ADD CONSTRAINT "doses_med_id_meds_id_fk" FOREIGN KEY ("med_id") REFERENCES "public"."meds"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "doses" ADD CONSTRAINT "doses_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "doses" ADD CONSTRAINT "doses_by_id_members_id_fk" FOREIGN KEY ("by_id") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "emergencies" ADD CONSTRAINT "emergencies_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "emergencies" ADD CONSTRAINT "emergencies_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "emergencies" ADD CONSTRAINT "emergencies_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "emergencies" ADD CONSTRAINT "emergencies_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "emergency_contacts" ADD CONSTRAINT "emergency_contacts_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "emergency_viewers" ADD CONSTRAINT "emergency_viewers_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "envelopes" ADD CONSTRAINT "envelopes_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "envelopes" ADD CONSTRAINT "envelopes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "envelopes" ADD CONSTRAINT "envelopes_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "envelopes" ADD CONSTRAINT "envelopes_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "event_changes" ADD CONSTRAINT "event_changes_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "event_members" ADD CONSTRAINT "event_members_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "event_members" ADD CONSTRAINT "event_members_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_created_by_members_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "families" ADD CONSTRAINT "families_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "feed_entries" ADD CONSTRAINT "feed_entries_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "feed_entries" ADD CONSTRAINT "feed_entries_actor_id_members_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "feed_entries" ADD CONSTRAINT "feed_entries_subject_id_members_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "grants" ADD CONSTRAINT "grants_subject_id_members_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "grants" ADD CONSTRAINT "grants_viewer_id_members_id_fk" FOREIGN KEY ("viewer_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "grants" ADD CONSTRAINT "grants_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "health_cards" ADD CONSTRAINT "health_cards_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "health_cards" ADD CONSTRAINT "health_cards_updated_by_members_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "health_drafts" ADD CONSTRAINT "health_drafts_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "health_drafts" ADD CONSTRAINT "health_drafts_author_id_members_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_created_by_members_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_used_by_members_id_fk" FOREIGN KEY ("used_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "licence_years" ADD CONSTRAINT "licence_years_licence_id_licences_id_fk" FOREIGN KEY ("licence_id") REFERENCES "public"."licences"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "list_items" ADD CONSTRAINT "list_items_list_id_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."lists"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "list_items" ADD CONSTRAINT "list_items_assignee_id_members_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "list_items" ADD CONSTRAINT "list_items_done_by_members_id_fk" FOREIGN KEY ("done_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "list_items" ADD CONSTRAINT "list_items_same_as_list_items_id_fk" FOREIGN KEY ("same_as") REFERENCES "public"."list_items"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "list_items" ADD CONSTRAINT "list_items_created_by_members_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "lists" ADD CONSTRAINT "lists_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "lists" ADD CONSTRAINT "lists_created_by_members_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "live_requests" ADD CONSTRAINT "live_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "meds" ADD CONSTRAINT "meds_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "meds" ADD CONSTRAINT "meds_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "meds" ADD CONSTRAINT "meds_created_by_members_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_guardian_id_members_id_fk" FOREIGN KEY ("guardian_id") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_from_id_members_id_fk" FOREIGN KEY ("from_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "mood_reminders" ADD CONSTRAINT "mood_reminders_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "moods" ADD CONSTRAINT "moods_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "notification_prefs" ADD CONSTRAINT "notification_prefs_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_subject_id_members_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "place_alerts" ADD CONSTRAINT "place_alerts_place_id_places_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."places"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "place_alerts" ADD CONSTRAINT "place_alerts_listener_id_members_id_fk" FOREIGN KEY ("listener_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "place_alerts" ADD CONSTRAINT "place_alerts_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "place_beliefs" ADD CONSTRAINT "place_beliefs_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "place_beliefs" ADD CONSTRAINT "place_beliefs_viewer_id_members_id_fk" FOREIGN KEY ("viewer_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "place_events" ADD CONSTRAINT "place_events_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "place_events" ADD CONSTRAINT "place_events_place_id_places_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."places"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "place_events" ADD CONSTRAINT "place_events_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "place_progress" ADD CONSTRAINT "place_progress_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "place_visits" ADD CONSTRAINT "place_visits_place_id_places_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."places"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "place_visits" ADD CONSTRAINT "place_visits_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_created_by_members_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "positions" ADD CONSTRAINT "positions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "positions" ADD CONSTRAINT "positions_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "quick_replies" ADD CONSTRAINT "quick_replies_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "reached" ADD CONSTRAINT "reached_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_reporter_id_users_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "review_contacts" ADD CONSTRAINT "review_contacts_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "review_contacts" ADD CONSTRAINT "review_contacts_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "safety_notices" ADD CONSTRAINT "safety_notices_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "safety_settings" ADD CONSTRAINT "safety_settings_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "safety_settings" ADD CONSTRAINT "safety_settings_updated_by_members_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "safety_told" ADD CONSTRAINT "safety_told_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "safety_told" ADD CONSTRAINT "safety_told_receiver_id_members_id_fk" FOREIGN KEY ("receiver_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "shares" ADD CONSTRAINT "shares_owner_id_members_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "shares" ADD CONSTRAINT "shares_viewer_id_members_id_fk" FOREIGN KEY ("viewer_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "shares" ADD CONSTRAINT "shares_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "silent_sos_choices" ADD CONSTRAINT "silent_sos_choices_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "silent_sos_left_out" ADD CONSTRAINT "silent_sos_left_out_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "silent_sos_left_out" ADD CONSTRAINT "silent_sos_left_out_other_id_users_id_fk" FOREIGN KEY ("other_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "siren_targets" ADD CONSTRAINT "siren_targets_siren_id_sirens_id_fk" FOREIGN KEY ("siren_id") REFERENCES "public"."sirens"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "siren_targets" ADD CONSTRAINT "siren_targets_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sirens" ADD CONSTRAINT "sirens_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sirens" ADD CONSTRAINT "sirens_from_id_members_id_fk" FOREIGN KEY ("from_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sos_alerts" ADD CONSTRAINT "sos_alerts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sos_families" ADD CONSTRAINT "sos_families_sos_id_sos_alerts_id_fk" FOREIGN KEY ("sos_id") REFERENCES "public"."sos_alerts"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sos_families" ADD CONSTRAINT "sos_families_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sos_families" ADD CONSTRAINT "sos_families_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sos_families" ADD CONSTRAINT "sos_families_ended_by_members_id_fk" FOREIGN KEY ("ended_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sos_responses" ADD CONSTRAINT "sos_responses_sos_id_sos_alerts_id_fk" FOREIGN KEY ("sos_id") REFERENCES "public"."sos_alerts"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sos_responses" ADD CONSTRAINT "sos_responses_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sos_track" ADD CONSTRAINT "sos_track_sos_id_sos_alerts_id_fk" FOREIGN KEY ("sos_id") REFERENCES "public"."sos_alerts"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "timer_alerts" ADD CONSTRAINT "timer_alerts_timer_id_timers_id_fk" FOREIGN KEY ("timer_id") REFERENCES "public"."timers"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "timer_alerts" ADD CONSTRAINT "timer_alerts_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "timers" ADD CONSTRAINT "timers_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "timers" ADD CONSTRAINT "timers_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "trip_followers" ADD CONSTRAINT "trip_followers_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "trip_followers" ADD CONSTRAINT "trip_followers_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_dest_place_id_places_id_fk" FOREIGN KEY ("dest_place_id") REFERENCES "public"."places"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_licence_id_licences_id_fk" FOREIGN KEY ("licence_id") REFERENCES "public"."licences"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_photo_id_media_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "action_uses_user_idx" ON "action_uses" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX "action_uses_used_idx" ON "action_uses" USING btree ("used_at");
--> statement-breakpoint
CREATE INDEX "alarms_family_idx" ON "alarms" USING btree ("family_id");
--> statement-breakpoint
CREATE INDEX "alarms_member_idx" ON "alarms" USING btree ("member_id");
--> statement-breakpoint
CREATE INDEX "alarms_created_idx" ON "alarms" USING btree ("created_at");
--> statement-breakpoint
CREATE INDEX "checkin_asks_checkin_idx" ON "checkin_asks" USING btree ("checkin_id");
--> statement-breakpoint
CREATE INDEX "checkin_asks_pair_idx" ON "checkin_asks" USING btree ("asker_id","to_id","at");
--> statement-breakpoint
CREATE INDEX "checkin_told_member_idx" ON "checkin_told" USING btree ("member_id");
--> statement-breakpoint
CREATE INDEX "checkins_family_idx" ON "checkins" USING btree ("family_id","asked_at" DESC NULLS LAST);
--> statement-breakpoint
CREATE INDEX "checkins_to_idx" ON "checkins" USING btree ("to_id","asked_at" DESC NULLS LAST);
--> statement-breakpoint
CREATE INDEX "checkins_trip_idx" ON "checkins" USING btree ("trip_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "checkins_open_key" ON "checkins" USING btree ("to_id") WHERE "checkins"."state" = 'open';
--> statement-breakpoint
CREATE INDEX "close_contacts_contact_idx" ON "close_contacts" USING btree ("contact_id");
--> statement-breakpoint
CREATE INDEX "conversation_members_member_idx" ON "conversation_members" USING btree ("member_id");
--> statement-breakpoint
CREATE INDEX "conversations_family_idx" ON "conversations" USING btree ("family_id");
--> statement-breakpoint
CREATE INDEX "conversations_member_a_idx" ON "conversations" USING btree ("member_a");
--> statement-breakpoint
CREATE INDEX "conversations_member_b_idx" ON "conversations" USING btree ("member_b");
--> statement-breakpoint
CREATE INDEX "device_calls_handled_idx" ON "device_calls" USING btree ("handled_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "devices_user_install_key" ON "devices" USING btree ("user_id","install_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "devices_token_key" ON "devices" USING btree ("token_hash");
--> statement-breakpoint
CREATE INDEX "devices_install_idx" ON "devices" USING btree ("install_id");
--> statement-breakpoint
CREATE INDEX "devices_ending_idx" ON "devices" USING btree ("id") WHERE "devices"."ending_at" is not null;
--> statement-breakpoint
CREATE UNIQUE INDEX "doses_plan_key" ON "doses" USING btree ("med_id","day","time");
--> statement-breakpoint
CREATE INDEX "doses_member_idx" ON "doses" USING btree ("member_id","due_at");
--> statement-breakpoint
CREATE INDEX "emergencies_sos_idx" ON "emergencies" USING btree ("sos_id");
--> statement-breakpoint
CREATE INDEX "emergencies_user_idx" ON "emergencies" USING btree ("user_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "emergencies_running_key" ON "emergencies" USING btree ("member_id") WHERE "emergencies"."ended_at" is null;
--> statement-breakpoint
CREATE INDEX "emergency_contacts_member_idx" ON "emergency_contacts" USING btree ("member_id","position");
--> statement-breakpoint
CREATE INDEX "emergency_viewers_member_idx" ON "emergency_viewers" USING btree ("member_id");
--> statement-breakpoint
CREATE INDEX "envelopes_waiting_idx" ON "envelopes" USING btree ("device_id","number") WHERE "envelopes"."delivered_at" is null;
--> statement-breakpoint
CREATE INDEX "envelopes_replace_idx" ON "envelopes" USING btree ("device_id","replace_key");
--> statement-breakpoint
CREATE INDEX "envelopes_member_idx" ON "envelopes" USING btree ("member_id","replace_key");
--> statement-breakpoint
CREATE INDEX "envelopes_expires_idx" ON "envelopes" USING btree ("expires_at");
--> statement-breakpoint
CREATE INDEX "event_members_member_idx" ON "event_members" USING btree ("member_id");
--> statement-breakpoint
CREATE INDEX "events_family_idx" ON "events" USING btree ("family_id","start_day");
--> statement-breakpoint
CREATE INDEX "events_repeating_idx" ON "events" USING btree ("family_id") WHERE "events"."repeat_every" <> 'none';
--> statement-breakpoint
CREATE INDEX "events_deleted_idx" ON "events" USING btree ("deleted_at") WHERE "events"."deleted_at" is not null;
--> statement-breakpoint
CREATE INDEX "families_deleted_idx" ON "families" USING btree ("id") WHERE "families"."deleted_at" is not null;
--> statement-breakpoint
CREATE INDEX "feed_entries_family_idx" ON "feed_entries" USING btree ("family_id","at" DESC NULLS LAST,"id" DESC NULLS LAST);
--> statement-breakpoint
CREATE UNIQUE INDEX "feed_entries_once_key" ON "feed_entries" USING btree ("family_id","once_key");
--> statement-breakpoint
CREATE INDEX "feed_entries_at_idx" ON "feed_entries" USING btree ("at");
--> statement-breakpoint
CREATE INDEX "feed_entries_kept_idx" ON "feed_entries" USING btree ("family_id","kept_of") WHERE "feed_entries"."kept_of" is not null;
--> statement-breakpoint
CREATE INDEX "grants_viewer_idx" ON "grants" USING btree ("viewer_id");
--> statement-breakpoint
CREATE INDEX "grants_until_idx" ON "grants" USING btree ("until_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "invites_code_key" ON "invites" USING btree ("code");
--> statement-breakpoint
CREATE INDEX "invites_family_idx" ON "invites" USING btree ("family_id","created_at" DESC NULLS LAST);
--> statement-breakpoint
CREATE INDEX "invites_member_idx" ON "invites" USING btree ("member_id");
--> statement-breakpoint
CREATE INDEX "jobs_run_idx" ON "jobs" USING btree ("run_at") WHERE "jobs"."failed_at" is null;
--> statement-breakpoint
CREATE INDEX "jobs_key_prefix_idx" ON "jobs" USING btree ("key" text_pattern_ops);
--> statement-breakpoint
CREATE INDEX "licences_paid_until_idx" ON "licences" USING btree ("paid_until");
--> statement-breakpoint
CREATE INDEX "list_items_list_idx" ON "list_items" USING btree ("list_id","position");
--> statement-breakpoint
CREATE INDEX "list_items_assignee_idx" ON "list_items" USING btree ("assignee_id") WHERE "list_items"."untold_since" is not null;
--> statement-breakpoint
CREATE INDEX "list_items_due_idx" ON "list_items" USING btree ("list_id","due_at") WHERE "list_items"."due_at" is not null;
--> statement-breakpoint
CREATE INDEX "list_items_off_idx" ON "list_items" USING btree ("off_at") WHERE "list_items"."off_at" is not null;
--> statement-breakpoint
CREATE INDEX "lists_family_idx" ON "lists" USING btree ("family_id");
--> statement-breakpoint
CREATE INDEX "live_requests_until_idx" ON "live_requests" USING btree ("until_at");
--> statement-breakpoint
CREATE INDEX "mail_sends_at_idx" ON "mail_sends" USING btree ("sent_at");
--> statement-breakpoint
CREATE INDEX "media_owner_idx" ON "media" USING btree ("owner_id");
--> statement-breakpoint
CREATE INDEX "media_family_idx" ON "media" USING btree ("family_id");
--> statement-breakpoint
CREATE INDEX "media_expires_idx" ON "media" USING btree ("expires_at");
--> statement-breakpoint
CREATE INDEX "meds_member_idx" ON "meds" USING btree ("member_id") WHERE "meds"."deleted_at" is null;
--> statement-breakpoint
CREATE INDEX "meds_family_idx" ON "meds" USING btree ("family_id");
--> statement-breakpoint
CREATE INDEX "members_family_idx" ON "members" USING btree ("family_id");
--> statement-breakpoint
CREATE INDEX "members_user_idx" ON "members" USING btree ("user_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "members_active_key" ON "members" USING btree ("family_id","user_id") WHERE "members"."status" = 'active';
--> statement-breakpoint
CREATE UNIQUE INDEX "members_one_owner_key" ON "members" USING btree ("family_id") WHERE "members"."role" = 'owner' and "members"."status" = 'active';
--> statement-breakpoint
CREATE UNIQUE INDEX "messages_order_key" ON "messages" USING btree ("conversation_id","sent_at" DESC NULLS LAST);
--> statement-breakpoint
CREATE INDEX "messages_from_idx" ON "messages" USING btree ("from_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "messages_media_key" ON "messages" USING btree ("media_id");
--> statement-breakpoint
CREATE INDEX "moods_member_day_idx" ON "moods" USING btree ("member_id","day");
--> statement-breakpoint
CREATE INDEX "notifications_user_idx" ON "notifications" USING btree ("user_id","created_at" DESC NULLS LAST);
--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_once_key" ON "notifications" USING btree ("member_id","once_key");
--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_personal_once_key" ON "notifications" USING btree ("user_id","once_key") WHERE "notifications"."member_id" is null;
--> statement-breakpoint
CREATE INDEX "notifications_created_idx" ON "notifications" USING btree ("created_at");
--> statement-breakpoint
CREATE INDEX "otp_codes_email_idx" ON "otp_codes" USING btree ("email_hash","created_at" DESC NULLS LAST);
--> statement-breakpoint
CREATE INDEX "otp_codes_expires_idx" ON "otp_codes" USING btree ("expires_at");
--> statement-breakpoint
CREATE INDEX "place_alerts_member_idx" ON "place_alerts" USING btree ("member_id","place_id");
--> statement-breakpoint
CREATE INDEX "place_alerts_listener_idx" ON "place_alerts" USING btree ("listener_id");
--> statement-breakpoint
CREATE INDEX "place_beliefs_viewer_idx" ON "place_beliefs" USING btree ("viewer_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "place_events_once_key" ON "place_events" USING btree ("member_id","place_id","kind","at");
--> statement-breakpoint
CREATE INDEX "place_events_family_idx" ON "place_events" USING btree ("family_id","at" DESC NULLS LAST);
--> statement-breakpoint
CREATE INDEX "place_events_member_idx" ON "place_events" USING btree ("member_id","at" DESC NULLS LAST);
--> statement-breakpoint
CREATE INDEX "place_events_place_idx" ON "place_events" USING btree ("place_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "place_visits_open_key" ON "place_visits" USING btree ("member_id","place_id") WHERE "place_visits"."left_at" is null;
--> statement-breakpoint
CREATE INDEX "place_visits_member_idx" ON "place_visits" USING btree ("member_id","entered_at" DESC NULLS LAST);
--> statement-breakpoint
CREATE INDEX "place_visits_place_idx" ON "place_visits" USING btree ("place_id");
--> statement-breakpoint
CREATE INDEX "place_visits_left_idx" ON "place_visits" USING btree ("left_at");
--> statement-breakpoint
CREATE INDEX "places_family_idx" ON "places" USING btree ("family_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "positions_device_at_key" ON "positions" USING btree ("device_id","at");
--> statement-breakpoint
CREATE INDEX "positions_user_at_idx" ON "positions" USING btree ("user_id","at" DESC NULLS LAST);
--> statement-breakpoint
CREATE INDEX "reached_member_idx" ON "reached" USING btree ("member_id");
--> statement-breakpoint
CREATE INDEX "reached_at_idx" ON "reached" USING btree ("at");
--> statement-breakpoint
CREATE UNIQUE INDEX "refresh_tokens_hash_key" ON "refresh_tokens" USING btree ("token_hash");
--> statement-breakpoint
CREATE INDEX "refresh_tokens_session_idx" ON "refresh_tokens" USING btree ("session_id");
--> statement-breakpoint
CREATE INDEX "reports_created_idx" ON "reports" USING btree ("created_at");
--> statement-breakpoint
CREATE INDEX "reports_reporter_idx" ON "reports" USING btree ("reporter_id");
--> statement-breakpoint
CREATE INDEX "reports_user_idx" ON "reports" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX "review_contacts_member_idx" ON "review_contacts" USING btree ("member_id");
--> statement-breakpoint
CREATE INDEX "review_contacts_used_idx" ON "review_contacts" USING btree ("used_at");
--> statement-breakpoint
CREATE INDEX "safety_told_receiver_idx" ON "safety_told" USING btree ("receiver_id");
--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX "sessions_device_idx" ON "sessions" USING btree ("device_id");
--> statement-breakpoint
CREATE INDEX "shares_viewer_idx" ON "shares" USING btree ("viewer_id");
--> statement-breakpoint
CREATE INDEX "shares_family_idx" ON "shares" USING btree ("family_id");
--> statement-breakpoint
CREATE INDEX "silent_sos_left_out_other_idx" ON "silent_sos_left_out" USING btree ("other_id");
--> statement-breakpoint
CREATE INDEX "siren_targets_member_idx" ON "siren_targets" USING btree ("member_id");
--> statement-breakpoint
CREATE INDEX "sirens_family_idx" ON "sirens" USING btree ("family_id","at" DESC NULLS LAST);
--> statement-breakpoint
CREATE INDEX "sirens_from_idx" ON "sirens" USING btree ("from_id","at" DESC NULLS LAST);
--> statement-breakpoint
CREATE INDEX "sirens_at_idx" ON "sirens" USING btree ("at");
--> statement-breakpoint
CREATE INDEX "sos_alerts_user_idx" ON "sos_alerts" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX "sos_alerts_started_idx" ON "sos_alerts" USING btree ("started_at");
--> statement-breakpoint
CREATE INDEX "sos_families_family_idx" ON "sos_families" USING btree ("family_id");
--> statement-breakpoint
CREATE INDEX "sos_families_member_idx" ON "sos_families" USING btree ("member_id");
--> statement-breakpoint
CREATE INDEX "sos_responses_member_idx" ON "sos_responses" USING btree ("member_id");
--> statement-breakpoint
CREATE INDEX "store_events_at_idx" ON "store_events" USING btree ("at");
--> statement-breakpoint
CREATE INDEX "timer_alerts_member_idx" ON "timer_alerts" USING btree ("member_id");
--> statement-breakpoint
CREATE INDEX "timers_member_idx" ON "timers" USING btree ("member_id","started_at" DESC NULLS LAST);
--> statement-breakpoint
CREATE INDEX "timers_started_idx" ON "timers" USING btree ("started_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "timers_open_key" ON "timers" USING btree ("member_id") WHERE "timers"."finished_at" is null;
--> statement-breakpoint
CREATE INDEX "trip_followers_member_idx" ON "trip_followers" USING btree ("member_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "trips_running_key" ON "trips" USING btree ("member_id") WHERE "trips"."status" in ('active', 'late');
--> statement-breakpoint
CREATE INDEX "trips_family_idx" ON "trips" USING btree ("family_id","started_at" DESC NULLS LAST);
--> statement-breakpoint
CREATE INDEX "trips_place_idx" ON "trips" USING btree ("dest_place_id");
--> statement-breakpoint
CREATE INDEX "trips_ended_idx" ON "trips" USING btree ("ended_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_key" ON "users" USING btree ("email");
--> statement-breakpoint
CREATE INDEX "users_licence_idx" ON "users" USING btree ("licence_id");
--> statement-breakpoint
CREATE INDEX "users_photo_idx" ON "users" USING btree ("photo_id");
--> statement-breakpoint
CREATE INDEX "users_deleted_idx" ON "users" USING btree ("id") WHERE "users"."deleted_at" is not null;
