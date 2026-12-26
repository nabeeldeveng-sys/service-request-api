import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { ProviderAvailability, Role } from '../user-role.enum';

@Entity('users')
@Unique('uq_users_id_role', ['id', 'role'])
@Check(
  'chk_users_availability_only_for_providers',
  `("role" = 'PROVIDER') = ("availability" IS NOT NULL)`,
)
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255, unique: true })
  email: string;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ name: 'password_hash', type: 'varchar', length: 255, select: false })
  passwordHash: string;

  @Column({ type: 'enum', enum: Role, enumName: 'user_role' })
  role: Role;

  @Column({
    type: 'enum',
    enum: ProviderAvailability,
    enumName: 'provider_availability',
    nullable: true,
  })
  availability: ProviderAvailability | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
