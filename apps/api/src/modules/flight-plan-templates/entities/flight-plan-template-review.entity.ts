import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity({ name: 'flight_plan_template_reviews' })
@Index('uq_template_reviews_rating', ['ratingId'], { unique: true })
export class FlightPlanTemplateReview {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'rating_id', type: 'bigint', unsigned: true })
  public ratingId!: string;

  @Column({ type: 'varchar', length: 1500 })
  public body!: string;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  public updatedAt!: Date;
}
