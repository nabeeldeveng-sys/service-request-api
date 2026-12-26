import { MigrationInterface, QueryRunner } from 'typeorm';

export class EnforceUserRolesOnRequests1798281658077 implements MigrationInterface {
  name = 'EnforceUserRolesOnRequests1798281658077';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "service_requests" DROP CONSTRAINT "FK_1f899159d1935fa7ff19f06d733"`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_requests" DROP CONSTRAINT "FK_f2bd4166e2e8f5804d7c459bc98"`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_requests" ADD "customer_role" "public"."user_role" NOT NULL DEFAULT 'CUSTOMER'`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_requests" ADD "provider_role" "public"."user_role" NOT NULL DEFAULT 'PROVIDER'`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_requests" ADD CONSTRAINT "chk_service_requests_provider_role" CHECK ("provider_role" = 'PROVIDER')`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_requests" ADD CONSTRAINT "chk_service_requests_customer_role" CHECK ("customer_role" = 'CUSTOMER')`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD CONSTRAINT "uq_users_id_role" UNIQUE ("id", "role")`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_requests" ADD CONSTRAINT "fk_service_requests_customer" FOREIGN KEY ("customer_id", "customer_role") REFERENCES "users"("id","role") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_requests" ADD CONSTRAINT "fk_service_requests_provider" FOREIGN KEY ("provider_id", "provider_role") REFERENCES "users"("id","role") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "service_requests" DROP CONSTRAINT "fk_service_requests_provider"`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_requests" DROP CONSTRAINT "fk_service_requests_customer"`,
    );
    await queryRunner.query(`ALTER TABLE "users" DROP CONSTRAINT "uq_users_id_role"`);
    await queryRunner.query(
      `ALTER TABLE "service_requests" DROP CONSTRAINT "chk_service_requests_customer_role"`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_requests" DROP CONSTRAINT "chk_service_requests_provider_role"`,
    );
    await queryRunner.query(`ALTER TABLE "service_requests" DROP COLUMN "provider_role"`);
    await queryRunner.query(`ALTER TABLE "service_requests" DROP COLUMN "customer_role"`);
    await queryRunner.query(
      `ALTER TABLE "service_requests" ADD CONSTRAINT "FK_f2bd4166e2e8f5804d7c459bc98" FOREIGN KEY ("provider_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_requests" ADD CONSTRAINT "FK_1f899159d1935fa7ff19f06d733" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }
}
