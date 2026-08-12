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

import { FlightPlanTemplate } from './flight-plan-template.entity';

@Entity({ name: 'flight_plan_template_media' })
@Unique('uq_template_media_id_template_id', ['id', 'templateId'])
@Unique('uq_template_media_template_sort_order', ['templateId', 'sortOrder'])
@Index('idx_template_media_template_created_id', ['templateId', 'createdAt', 'id'])
export class FlightPlanTemplateMedia {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'template_id', type: 'bigint', unsigned: true })
  public templateId!: string;

  @Column({ name: 'card_storage_key', type: 'varchar', length: 512, unique: true })
  public cardStorageKey!: string;

  @Column({ name: 'full_storage_key', type: 'varchar', length: 512, unique: true })
  public fullStorageKey!: string;

  @Column({ name: 'mime_type', type: 'varchar', length: 80 })
  public mimeType!: string;

  @Column({ name: 'card_byte_size', type: 'int', unsigned: true })
  public cardByteSize!: number;

  @Column({ name: 'full_byte_size', type: 'int', unsigned: true })
  public fullByteSize!: number;

  @Column({ type: 'int', unsigned: true })
  public width!: number;

  @Column({ type: 'int', unsigned: true })
  public height!: number;

  @Column({ name: 'alt_text', type: 'varchar', length: 300 })
  public altText!: string;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  public caption!: string | null;

  @Column({ name: 'sort_order', type: 'int', unsigned: true })
  public sortOrder!: number;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  public updatedAt!: Date;

  @ManyToOne(() => FlightPlanTemplate, (template) => template.media, {
    onDelete: 'CASCADE',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'template_id', referencedColumnName: 'id' })
  public template!: FlightPlanTemplate;
}
