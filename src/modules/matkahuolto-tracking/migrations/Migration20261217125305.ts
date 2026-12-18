import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261217125305 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "matkahuolto_tracking_shipment" drop constraint if exists "matkahuolto_tracking_shipment_fulfillment_id_unique";`);
    this.addSql(`alter table if exists "matkahuolto_tracking_event" drop constraint if exists "matkahuolto_tracking_event_shipment_number_event_key_unique";`);
    this.addSql(`create table if not exists "matkahuolto_tracking_event" ("id" text not null, "fulfillment_id" text not null, "shipment_number" text not null, "parcel_number" text null, "event_key" text not null, "code" text not null, "status" text null, "occurred_at" timestamptz not null, "place" text null, "office_code" text null, "stored_until" timestamptz null, "raw" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "matkahuolto_tracking_event_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_matkahuolto_tracking_event_deleted_at" ON "matkahuolto_tracking_event" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_matkahuolto_tracking_event_shipment_number_event_key_unique" ON "matkahuolto_tracking_event" ("shipment_number", "event_key") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_matkahuolto_tracking_event_fulfillment_id" ON "matkahuolto_tracking_event" ("fulfillment_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "matkahuolto_tracking_shipment" ("id" text not null, "fulfillment_id" text not null, "shipment_number" text not null, "announced_status" text null, "stopped_reason" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "matkahuolto_tracking_shipment_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_matkahuolto_tracking_shipment_deleted_at" ON "matkahuolto_tracking_shipment" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_matkahuolto_tracking_shipment_fulfillment_id_unique" ON "matkahuolto_tracking_shipment" ("fulfillment_id") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "matkahuolto_tracking_event" cascade;`);

    this.addSql(`drop table if exists "matkahuolto_tracking_shipment" cascade;`);
  }

}
