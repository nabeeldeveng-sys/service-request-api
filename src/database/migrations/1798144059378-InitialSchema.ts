import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1798144059378 implements MigrationInterface {
  name = 'InitialSchema1798144059378';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE "public"."user_role" AS ENUM('CUSTOMER', 'PROVIDER')`);
    await queryRunner.query(
      `CREATE TYPE "public"."provider_availability" AS ENUM('AVAILABLE', 'UNAVAILABLE')`,
    );
    await queryRunner.query(
      `CREATE TABLE "users" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "email" character varying(255) NOT NULL, "name" character varying(120) NOT NULL, "password_hash" character varying(255) NOT NULL, "role" "public"."user_role" NOT NULL, "availability" "public"."provider_availability", "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"), CONSTRAINT "chk_users_availability_only_for_providers" CHECK (("role" = 'PROVIDER') = ("availability" IS NOT NULL)), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."request_status" AS ENUM('PENDING', 'ACCEPTED', 'COMPLETED', 'CANCELLED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "service_requests" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "customer_id" uuid NOT NULL, "provider_id" uuid, "pickup_lat" double precision NOT NULL, "pickup_lng" double precision NOT NULL, "destination_lat" double precision NOT NULL, "destination_lng" double precision NOT NULL, "status" "public"."request_status" NOT NULL DEFAULT 'PENDING', "accepted_at" TIMESTAMP WITH TIME ZONE, "completed_at" TIMESTAMP WITH TIME ZONE, "cancelled_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "chk_service_requests_destination_lng" CHECK ("destination_lng" BETWEEN -180 AND 180), CONSTRAINT "chk_service_requests_destination_lat" CHECK ("destination_lat" BETWEEN -90 AND 90), CONSTRAINT "chk_service_requests_pickup_lng" CHECK ("pickup_lng" BETWEEN -180 AND 180), CONSTRAINT "chk_service_requests_pickup_lat" CHECK ("pickup_lat" BETWEEN -90 AND 90), CONSTRAINT "chk_service_requests_provider_matches_status" CHECK (("status" IN ('PENDING', 'CANCELLED') AND "provider_id" IS NULL) OR ("status" IN ('ACCEPTED', 'COMPLETED') AND "provider_id" IS NOT NULL)), CONSTRAINT "PK_ee60bcd826b7e130bfbd97daf66" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_service_requests_provider_id" ON "service_requests" ("provider_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_service_requests_customer_id" ON "service_requests" ("customer_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_service_requests_status_created_at" ON "service_requests" ("status", "created_at") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_active_request_per_provider" ON "service_requests" ("provider_id") WHERE "status" = 'ACCEPTED'`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_requests" ADD CONSTRAINT "FK_1f899159d1935fa7ff19f06d733" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_requests" ADD CONSTRAINT "FK_f2bd4166e2e8f5804d7c459bc98" FOREIGN KEY ("provider_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "service_requests" DROP CONSTRAINT "FK_f2bd4166e2e8f5804d7c459bc98"`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_requests" DROP CONSTRAINT "FK_1f899159d1935fa7ff19f06d733"`,
    );
    await queryRunner.query(`DROP INDEX "public"."uq_active_request_per_provider"`);
    await queryRunner.query(`DROP INDEX "public"."idx_service_requests_status_created_at"`);
    await queryRunner.query(`DROP INDEX "public"."idx_service_requests_customer_id"`);
    await queryRunner.query(`DROP INDEX "public"."idx_service_requests_provider_id"`);
    await queryRunner.query(`DROP TABLE "service_requests"`);
    await queryRunner.query(`DROP TYPE "public"."request_status"`);
    await queryRunner.query(`DROP TABLE "users"`);
    await queryRunner.query(`DROP TYPE "public"."provider_availability"`);
    await queryRunner.query(`DROP TYPE "public"."user_role"`);
  }
}
