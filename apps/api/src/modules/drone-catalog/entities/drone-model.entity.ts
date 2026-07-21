import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { UserDrone } from '@api/modules/user-drones/entities/user-drone.entity';

import { DroneModelStatus } from './drone-model.enums';

@Entity({ name: 'drone_models' })
@Index(
  'uq_drone_models_manufacturer_model_name_version',
  ['manufacturer', 'modelName', 'version'],
  {
    unique: true,
  },
)
@Index('idx_drone_models_status_archived_at', ['status', 'archivedAt'])
export class DroneModel {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ type: 'varchar', length: 120 })
  public manufacturer!: string;

  @Column({ name: 'model_name', type: 'varchar', length: 120 })
  public modelName!: string;

  @Column({ name: 'weight_kg', type: 'decimal', precision: 10, scale: 3 })
  public weightKg!: string;

  @Column({ name: 'cruise_speed_mps', type: 'decimal', precision: 10, scale: 3 })
  public cruiseSpeedMps!: string;

  @Column({ name: 'max_speed_mps', type: 'decimal', precision: 10, scale: 3 })
  public maxSpeedMps!: string;

  @Column({ name: 'max_wind_speed_mps', type: 'decimal', precision: 10, scale: 3 })
  public maxWindSpeedMps!: string;

  @Column({ name: 'nominal_flight_minutes', type: 'decimal', precision: 10, scale: 2 })
  public nominalFlightMinutes!: string;

  @Column({ type: 'int', unsigned: true })
  public version!: number;

  @Column({ type: 'enum', enum: DroneModelStatus, default: DroneModelStatus.ACTIVE })
  public status!: DroneModelStatus;

  @Column({ name: 'effective_at', type: 'datetime', precision: 3, nullable: true })
  public effectiveAt!: Date | null;

  @Column({ name: 'published_at', type: 'datetime', precision: 3, nullable: true })
  public publishedAt!: Date | null;

  @Column({ name: 'archived_at', type: 'datetime', precision: 3, nullable: true })
  public archivedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  public updatedAt!: Date;

  @OneToMany(() => UserDrone, (userDrone) => userDrone.droneModel)
  public userDrones!: UserDrone[];
}
