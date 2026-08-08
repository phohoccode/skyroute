import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { FlightPlanTemplate } from './flight-plan-template.entity';
import { FlightPlanTemplateVersionWaypoint } from './flight-plan-template-version-waypoint.entity';

@Entity({ name: 'flight_plan_template_versions' })
@Index('uq_flight_plan_template_versions_template_number', ['templateId', 'versionNumber'], {
  unique: true,
})
@Index('uq_flight_plan_template_versions_id_template', ['id', 'templateId'], { unique: true })
export class FlightPlanTemplateVersion {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'template_id', type: 'bigint', unsigned: true })
  public templateId!: string;

  @Column({ name: 'version_number', type: 'int', unsigned: true })
  public versionNumber!: number;

  @Column({ name: 'reserve_percent', type: 'decimal', precision: 5, scale: 2 })
  public reservePercent!: string;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;

  @ManyToOne(() => FlightPlanTemplate, (template) => template.versions, {
    onDelete: 'CASCADE',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'template_id', referencedColumnName: 'id' })
  public template!: FlightPlanTemplate;

  @OneToMany(() => FlightPlanTemplateVersionWaypoint, (waypoint) => waypoint.version)
  public waypoints!: FlightPlanTemplateVersionWaypoint[];
}
