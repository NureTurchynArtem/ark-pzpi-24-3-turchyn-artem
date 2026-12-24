import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { DeviceStatus } from './enums';
import { User } from './user.entity';

/** Знімок телеметрії апаратного помічника (зберігається в JSONB) */
export interface DeviceTelemetry {
  batteryPct: number;
  batteryVoltageMv: number;
  rssiDbm: number;
  rssiQuality: number;
  uptimeSec: number;
  freeHeapBytes: number;
  bufferedEvents: number;
  fsmState: string;
  touchBaseline?: number;
  srttMs?: number;
  reportedAt: string;
}

/** Апаратний помічник (IoT-пристрій на ESP32), закріплений за користувачем */
@Entity({ name: 'devices' })
@Unique('uq_devices_serial_number', ['serialNumber'])
@Unique('uq_devices_key_hash', ['keyHash'])
@Index('idx_devices_owner_id', ['ownerId'])
export class Device {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'pk_devices' })
  id: number;

  @Column({ name: 'serial_number', type: 'varchar', length: 32 })
  serialNumber: string;

  @Column({ type: 'varchar', length: 64 })
  name: string;

  @Column({ name: 'owner_id', type: 'int', nullable: true })
  ownerId: number | null;

  /** SHA-256 хеш секретного ключа пристрою; сам ключ видається лише один раз */
  @Column({ name: 'key_hash', type: 'char', length: 64, select: false })
  keyHash: string;

  /**
   * Зашифрований (AES-256-GCM) ключ пристрою для серверної перевірки
   * HMAC-SHA256 підписів запитів IoT-клієнта
   */
  @Column({
    name: 'key_encrypted',
    type: 'text',
    nullable: true,
    select: false,
  })
  keyEncrypted: string | null;

  /**
   * Останній прийнятий монотонний лічильник (nonce) підписаних запитів
   * для захисту від повторного відтворення
   */
  @Column({ name: 'last_nonce', type: 'bigint', default: '0', select: false })
  lastNonce: string;

  @Column({
    type: 'enum',
    enum: DeviceStatus,
    enumName: 'device_status',
    default: DeviceStatus.ACTIVE,
  })
  status: DeviceStatus;

  @Column({
    name: 'firmware_version',
    type: 'varchar',
    length: 16,
    nullable: true,
  })
  firmwareVersion: string | null;

  /** Останній прийнятий знімок телеметрії апаратного помічника */
  @Column({ type: 'jsonb', nullable: true })
  telemetry: DeviceTelemetry | null;

  @Column({ name: 'last_seen_at', type: 'timestamptz', nullable: true })
  lastSeenAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'owner_id',
    foreignKeyConstraintName: 'fk_devices_owner',
  })
  owner: User | null;
}
