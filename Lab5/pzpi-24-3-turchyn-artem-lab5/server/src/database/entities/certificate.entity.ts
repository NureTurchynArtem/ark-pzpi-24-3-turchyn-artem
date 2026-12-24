import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

/**
 * Сертифікат X.509 (наприклад, для HTTPS). Закритий ключ зберігається лише в
 * зашифрованому вигляді (AES-256-GCM).
 */
@Entity({ name: 'certificates' })
@Unique('uq_certificates_name', ['name'])
@Unique('uq_certificates_fingerprint', ['fingerprint'])
@Check('chk_certificates_validity', '"valid_to" > "valid_from"')
export class Certificate {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'pk_certificates' })
  id: number;

  @Column({ type: 'varchar', length: 64 })
  name: string;

  @Column({ type: 'varchar', length: 255 })
  subject: string;

  @Column({ type: 'varchar', length: 255 })
  issuer: string;

  @Column({ name: 'serial_number', type: 'varchar', length: 64 })
  serialNumber: string;

  /** Відбиток SHA-256 у форматі AB:CD:… */
  @Column({ type: 'char', length: 95 })
  fingerprint: string;

  @Column({ name: 'valid_from', type: 'timestamptz' })
  validFrom: Date;

  @Column({ name: 'valid_to', type: 'timestamptz' })
  validTo: Date;

  @Column({ name: 'certificate_pem', type: 'text' })
  certificatePem: string;

  @Column({ name: 'private_key_encrypted', type: 'text', nullable: true })
  privateKeyEncrypted: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
