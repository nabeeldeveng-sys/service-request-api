import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { RequestStatus } from '../request-status';

export const ACTIVE_REQUEST_PER_PROVIDER_INDEX = 'uq_active_request_per_provider';

@Entity('service_requests')
@Index(ACTIVE_REQUEST_PER_PROVIDER_INDEX, ['providerId'], {
  unique: true,
  where: `"status" = 'ACCEPTED'`,
})
@Index('idx_service_requests_status_created_at', ['status', 'createdAt'])
@Index('idx_service_requests_customer_id', ['customerId'])
@Index('idx_service_requests_provider_id', ['providerId'])
@Check(
  'chk_service_requests_provider_matches_status',
  `("status" IN ('PENDING', 'CANCELLED') AND "provider_id" IS NULL) OR ("status" IN ('ACCEPTED', 'COMPLETED') AND "provider_id" IS NOT NULL)`,
)
@Check('chk_service_requests_pickup_lat', `"pickup_lat" BETWEEN -90 AND 90`)
@Check('chk_service_requests_pickup_lng', `"pickup_lng" BETWEEN -180 AND 180`)
@Check('chk_service_requests_destination_lat', `"destination_lat" BETWEEN -90 AND 90`)
@Check('chk_service_requests_destination_lng', `"destination_lng" BETWEEN -180 AND 180`)
export class ServiceRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'customer_id', type: 'uuid' })
  customerId: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'customer_id' })
  customer?: User;

  @Column({ name: 'provider_id', type: 'uuid', nullable: true })
  providerId: string | null;

  @ManyToOne(() => User, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'provider_id' })
  provider?: User | null;

  @Column({ name: 'pickup_lat', type: 'double precision' })
  pickupLat: number;

  @Column({ name: 'pickup_lng', type: 'double precision' })
  pickupLng: number;

  @Column({ name: 'destination_lat', type: 'double precision' })
  destinationLat: number;

  @Column({ name: 'destination_lng', type: 'double precision' })
  destinationLng: number;

  @Column({
    type: 'enum',
    enum: RequestStatus,
    enumName: 'request_status',
    default: RequestStatus.PENDING,
  })
  status: RequestStatus;

  @Column({ name: 'accepted_at', type: 'timestamptz', nullable: true })
  acceptedAt: Date | null;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt: Date | null;

  @Column({ name: 'cancelled_at', type: 'timestamptz', nullable: true })
  cancelledAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
