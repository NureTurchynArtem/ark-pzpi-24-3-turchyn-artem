import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Action } from './action.entity';
import { CommandParameter } from './command-parameter.entity';
import { CommandStatus, ConfirmationMode, RecognitionSource } from './enums';
import { Session } from './session.entity';

/** Значення факторів, з яких обчислено інтегральну оцінку ризику команди */
export interface RiskFactors {
  base: number;
  deviation: number;
  uncertainty: number;
  userErrors: number;
  offHours: number;
}

/** Типізована команда: запит на виконання дозволеної дії в межах сесії */
@Entity({ name: 'commands' })
@Unique('uq_commands_idempotency_key', ['idempotencyKey'])
@Index('idx_commands_session_id', ['sessionId'])
@Index('idx_commands_action_id', ['actionId'])
@Index('idx_commands_status_created_at', ['status', 'createdAt'])
@Check('chk_commands_confidence', '"confidence" BETWEEN 0 AND 1')
@Check(
  'chk_commands_risk_score',
  '"risk_score" IS NULL OR "risk_score" BETWEEN 0 AND 1',
)
export class Command {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'pk_commands' })
  id: number;

  @Column({ name: 'session_id', type: 'int' })
  sessionId: number;

  @Column({ name: 'action_id', type: 'int' })
  actionId: number;

  /**
   * Ключ ідемпотентності: повторний запит із тим самим ключем не створює
   * дубліката
   */
  @Column({ name: 'idempotency_key', type: 'varchar', length: 64 })
  idempotencyKey: string;

  /**
   * Текст запиту користувача з замаскованими персональними даними (аудіо на
   * сервері не зберігається)
   */
  @Column({
    name: 'request_text',
    type: 'varchar',
    length: 500,
    nullable: true,
  })
  requestText: string | null;

  @Column({
    type: 'enum',
    enum: CommandStatus,
    enumName: 'command_status',
    default: CommandStatus.CREATED,
  })
  status: CommandStatus;

  /**
   * Код результату виконання дії у мобільному застосунку (OK, E_TIMEOUT тощо)
   */
  @Column({ name: 'result_code', type: 'varchar', length: 32, nullable: true })
  resultCode: string | null;

  @Column({
    name: 'recognition_source',
    type: 'enum',
    enum: RecognitionSource,
    enumName: 'recognition_source',
    default: RecognitionSource.MANUAL,
  })
  recognitionSource: RecognitionSource;

  /** Впевненість розпізнавання запиту від 0 до 1 (для MANUAL дорівнює 1) */
  @Column({ type: 'double precision', default: 1 })
  confidence: number;

  /** Інтегральна оцінка ризику від 0 до 1 */
  @Column({ name: 'risk_score', type: 'double precision', nullable: true })
  riskScore: number | null;

  /** Значення факторів оцінки ризику на момент створення команди */
  @Column({ name: 'risk_factors', type: 'jsonb', nullable: true })
  riskFactors: RiskFactors | null;

  @Column({
    name: 'confirmation_mode',
    type: 'enum',
    enum: ConfirmationMode,
    enumName: 'confirmation_mode',
    nullable: true,
  })
  confirmationMode: ConfirmationMode | null;

  /** Час, після якого непідтверджена команда переходить у стан EXPIRED */
  @Column({
    name: 'confirmation_expires_at',
    type: 'timestamptz',
    nullable: true,
  })
  confirmationExpiresAt: Date | null;

  /** Час утримання датчика на пристрої (перший крок режиму HOLD_AND_PHONE) */
  @Column({ name: 'device_confirmed_at', type: 'timestamptz', nullable: true })
  deviceConfirmedAt: Date | null;

  @Column({ name: 'confirmed_at', type: 'timestamptz', nullable: true })
  confirmedAt: Date | null;

  /** Час переходу в кінцевий стан EXECUTED або FAILED */
  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @ManyToOne(() => Session, (session) => session.commands, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'session_id',
    foreignKeyConstraintName: 'fk_commands_session',
  })
  session: Session;

  @ManyToOne(() => Action, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'action_id',
    foreignKeyConstraintName: 'fk_commands_action',
  })
  action: Action;

  @OneToMany(() => CommandParameter, (value) => value.command)
  parameters: CommandParameter[];
}
