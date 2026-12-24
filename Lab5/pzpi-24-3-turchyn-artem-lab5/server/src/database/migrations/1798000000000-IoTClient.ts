import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Додає до таблиці devices поля для перевірки HMAC-SHA256 підписів запитів
 * (зашифрований ключ і монотонний лічильник) та збереження телеметрії
 */
export class IoTClient1798000000000 implements MigrationInterface {
  name = 'IoTClient1798000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "devices" ADD "key_encrypted" text`);
    await queryRunner.query(
      `ALTER TABLE "devices" ADD "last_nonce" bigint NOT NULL DEFAULT '0'`,
    );
    await queryRunner.query(`ALTER TABLE "devices" ADD "telemetry" jsonb`);
    await queryRunner.query(
      `ALTER TABLE "devices" ADD CONSTRAINT "chk_devices_last_nonce" CHECK ("last_nonce" >= 0)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "devices" DROP CONSTRAINT "chk_devices_last_nonce"`,
    );
    await queryRunner.query(`ALTER TABLE "devices" DROP COLUMN "telemetry"`);
    await queryRunner.query(`ALTER TABLE "devices" DROP COLUMN "last_nonce"`);
    await queryRunner.query(
      `ALTER TABLE "devices" DROP COLUMN "key_encrypted"`,
    );
  }
}
