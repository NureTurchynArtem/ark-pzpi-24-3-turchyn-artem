import { Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Action } from './action.entity';

/**
 * Ключове слово або синонім дії (зв'язок «один до багатьох» з дією, складений
 * первинний ключ)
 */
@Entity({ name: 'action_keywords' })
export class ActionKeyword {
  @PrimaryColumn({
    name: 'action_id',
    type: 'int',
    primaryKeyConstraintName: 'pk_action_keywords',
  })
  actionId: number;

  /** Слово в нижньому регістрі, наприклад «доставлено» або «delivered» */
  @PrimaryColumn({
    type: 'varchar',
    length: 64,
    primaryKeyConstraintName: 'pk_action_keywords',
  })
  keyword: string;

  @ManyToOne(() => Action, (action) => action.keywords, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'action_id',
    foreignKeyConstraintName: 'fk_action_keywords_action',
  })
  action: Action;
}
