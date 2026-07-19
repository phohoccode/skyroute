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

import { DroneModel } from '@api/modules/drone-catalog/entities/drone-model.entity';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import { User } from '@api/modules/users/entities/user.entity';

import { Battery } from './battery.entity';
import { UserDroneStatus } from './user-drone.enums';

export type CustomDroneSpecs = Readonly<{
  cruiseSpeedMps: number;
  maxSpeedMps: number;
  maxWindSpeedMps: number;
  nominalFlightMinutes: number;
  weightKg: number;
}>;

@Entity({ name: 'user_drones' })
@Index('idx_user_drones_owner_id', ['ownerId'])
@Index('idx_user_drones_drone_model_id', ['droneModelId'])
@Index('idx_user_drones_archived_at', ['archivedAt'])
export class UserDrone {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'owner_id', type: 'bigint', unsigned: true })
  public ownerId!: string;

  @Column({ name: 'drone_model_id', type: 'bigint', unsigned: true, nullable: true })
  public droneModelId!: string | null;

  @Column({ name: 'display_name', type: 'varchar', length: 120 })
  public displayName!: string;

  @Column({ name: 'is_custom_configuration', type: 'boolean', default: false })
  public isCustomConfiguration!: boolean;

  @Column({ name: 'custom_specs', type: 'json', nullable: true })
  public customSpecs!: CustomDroneSpecs | null;

  @Column({ type: 'enum', enum: UserDroneStatus, default: UserDroneStatus.ACTIVE })
  public status!: UserDroneStatus;

  @Column({ name: 'archived_at', type: 'datetime', precision: 3, nullable: true })
  public archivedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  public updatedAt!: Date;

  @ManyToOne(() => User, (user) => user.userDrones, {
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'owner_id', referencedColumnName: 'id' })
  public owner!: User;

  @ManyToOne(() => DroneModel, (droneModel) => droneModel.userDrones, {
    nullable: true,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'drone_model_id', referencedColumnName: 'id' })
  public droneModel!: DroneModel | null;

  @OneToMany(() => Battery, (battery) => battery.userDrone)
  public batteries!: Battery[];

  @OneToMany(() => FlightPlan, (flightPlan) => flightPlan.userDrone)
  public flightPlans!: FlightPlan[];
}
