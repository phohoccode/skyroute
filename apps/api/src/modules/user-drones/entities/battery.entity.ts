import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { UserDrone } from './user-drone.entity';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import { BatteryStatus } from './user-drone.enums';

@Entity({ name: 'batteries' })
@Index('idx_batteries_user_drone_id', ['userDroneId'])
@Index('idx_batteries_archived_at', ['archivedAt'])
@Index('idx_batteries_user_drone_status_archived_at', ['userDroneId', 'status', 'archivedAt'])
export class Battery {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'user_drone_id', type: 'bigint', unsigned: true })
  public userDroneId!: string;

  @Column({ type: 'varchar', length: 120 })
  public name!: string;

  @Column({ type: 'decimal', precision: 12, scale: 3 })
  public capacity!: string;

  @Column({ name: 'health_percent', type: 'decimal', precision: 5, scale: 2, default: '100.00' })
  public healthPercent!: string;

  @Column({ name: 'cycle_count', type: 'int', unsigned: true, nullable: true })
  public cycleCount!: number | null;

  @Column({ type: 'enum', enum: BatteryStatus, default: BatteryStatus.ACTIVE })
  public status!: BatteryStatus;

  @Column({ name: 'archived_at', type: 'datetime', precision: 3, nullable: true })
  public archivedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  public updatedAt!: Date;

  @ManyToOne(() => UserDrone, (userDrone) => userDrone.batteries, {
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'user_drone_id', referencedColumnName: 'id' })
  public userDrone!: UserDrone;

  @OneToMany(() => FlightPlan, (flightPlan) => flightPlan.battery)
  public flightPlans!: FlightPlan[];
}
