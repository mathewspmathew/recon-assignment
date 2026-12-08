ALTER TABLE "members" ADD COLUMN "sort" serial NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "sort" serial NOT NULL;--> statement-breakpoint
ALTER TABLE "topics" ADD COLUMN "sort" serial NOT NULL;