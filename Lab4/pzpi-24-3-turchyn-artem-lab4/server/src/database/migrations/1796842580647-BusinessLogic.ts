import { MigrationInterface, QueryRunner } from 'typeorm';

export class BusinessLogic1796842580647 implements MigrationInterface {
  name = 'BusinessLogic1796842580647';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "action_keywords" ("action_id" integer NOT NULL, "keyword" character varying(64) NOT NULL, CONSTRAINT "pk_action_keywords" PRIMARY KEY ("action_id", "keyword"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "certificates" ("id" SERIAL NOT NULL, "name" character varying(64) NOT NULL, "subject" character varying(255) NOT NULL, "issuer" character varying(255) NOT NULL, "serial_number" character varying(64) NOT NULL, "fingerprint" character(95) NOT NULL, "valid_from" TIMESTAMP WITH TIME ZONE NOT NULL, "valid_to" TIMESTAMP WITH TIME ZONE NOT NULL, "certificate_pem" text NOT NULL, "private_key_encrypted" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "uq_certificates_fingerprint" UNIQUE ("fingerprint"), CONSTRAINT "uq_certificates_name" UNIQUE ("name"), CONSTRAINT "chk_certificates_validity" CHECK ("valid_to" > "valid_from"), CONSTRAINT "pk_certificates" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "system_settings" ("key" character varying(64) NOT NULL, "value" jsonb NOT NULL, "updated_by" integer, "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "pk_system_settings" PRIMARY KEY ("key"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."measurement_system" AS ENUM('METRIC', 'US', 'IMPERIAL')`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "measurement_system" "public"."measurement_system" NOT NULL DEFAULT 'METRIC'`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "anonymized_at" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."recognition_source" AS ENUM('MANUAL', 'LLM', 'KEYWORDS')`,
    );
    await queryRunner.query(
      `ALTER TABLE "commands" ADD "recognition_source" "public"."recognition_source" NOT NULL DEFAULT 'MANUAL'`,
    );
    await queryRunner.query(
      `ALTER TABLE "commands" ADD "confidence" double precision NOT NULL DEFAULT '1'`,
    );
    await queryRunner.query(
      `ALTER TABLE "commands" ADD "risk_score" double precision`,
    );
    await queryRunner.query(`ALTER TABLE "commands" ADD "risk_factors" jsonb`);
    await queryRunner.query(
      `CREATE TYPE "public"."confirmation_mode" AS ENUM('AUTO', 'TAP', 'HOLD_AND_PHONE')`,
    );
    await queryRunner.query(
      `ALTER TABLE "commands" ADD "confirmation_mode" "public"."confirmation_mode"`,
    );
    await queryRunner.query(
      `ALTER TABLE "commands" ADD "confirmation_expires_at" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "commands" ADD "device_confirmed_at" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "commands" ADD "confirmed_at" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "commands" ADD "completed_at" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "commands" ADD CONSTRAINT "chk_commands_risk_score" CHECK ("risk_score" IS NULL OR "risk_score" BETWEEN 0 AND 1)`,
    );
    await queryRunner.query(
      `ALTER TABLE "commands" ADD CONSTRAINT "chk_commands_confidence" CHECK ("confidence" BETWEEN 0 AND 1)`,
    );
    await queryRunner.query(
      `ALTER TABLE "action_keywords" ADD CONSTRAINT "fk_action_keywords_action" FOREIGN KEY ("action_id") REFERENCES "actions"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "system_settings" ADD CONSTRAINT "fk_system_settings_user" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "system_settings" DROP CONSTRAINT "fk_system_settings_user"`,
    );
    await queryRunner.query(
      `ALTER TABLE "action_keywords" DROP CONSTRAINT "fk_action_keywords_action"`,
    );
    await queryRunner.query(
      `ALTER TABLE "commands" DROP CONSTRAINT "chk_commands_confidence"`,
    );
    await queryRunner.query(
      `ALTER TABLE "commands" DROP CONSTRAINT "chk_commands_risk_score"`,
    );
    await queryRunner.query(
      `ALTER TABLE "commands" DROP COLUMN "completed_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "commands" DROP COLUMN "confirmed_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "commands" DROP COLUMN "device_confirmed_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "commands" DROP COLUMN "confirmation_expires_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "commands" DROP COLUMN "confirmation_mode"`,
    );
    await queryRunner.query(`DROP TYPE "public"."confirmation_mode"`);
    await queryRunner.query(
      `ALTER TABLE "commands" DROP COLUMN "risk_factors"`,
    );
    await queryRunner.query(`ALTER TABLE "commands" DROP COLUMN "risk_score"`);
    await queryRunner.query(`ALTER TABLE "commands" DROP COLUMN "confidence"`);
    await queryRunner.query(
      `ALTER TABLE "commands" DROP COLUMN "recognition_source"`,
    );
    await queryRunner.query(`DROP TYPE "public"."recognition_source"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "anonymized_at"`);
    await queryRunner.query(
      `ALTER TABLE "users" DROP COLUMN "measurement_system"`,
    );
    await queryRunner.query(`DROP TYPE "public"."measurement_system"`);
    await queryRunner.query(`DROP TABLE "system_settings"`);
    await queryRunner.query(`DROP TABLE "certificates"`);
    await queryRunner.query(`DROP TABLE "action_keywords"`);
  }
}
