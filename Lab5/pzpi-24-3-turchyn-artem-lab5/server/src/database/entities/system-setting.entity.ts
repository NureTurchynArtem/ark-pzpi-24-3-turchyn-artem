import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { User } from './user.entity';

/**
 * Системне налаштування, змінене адміністратором. Значення за замовчуванням
 * описано в коді, тому в таблиці зберігаються лише змінені налаштування.
 */
@Entity({ name: 'system_settings' })
export class SystemSetting {
  /** Ключ налаштування, наприклад risk.thresholds */
  @PrimaryColumn({
    type: 'varchar',
    length: 64,
    primaryKeyConstraintName: 'pk_system_settings',
  })
  key: string;

  /** Значення у форматі JSON: число або об'єкт залежно від ключа */
  @Column({ type: 'jsonb' })
  value: number | boolean | string | object;

  @Column({ name: 'updated_by', type: 'int', nullable: true })
  updatedBy: number | null;

  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' })
  updatedAt: Date;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'updated_by',
    foreignKeyConstraintName: 'fk_system_settings_user',
  })
  updatedByUser: User | null;
}
