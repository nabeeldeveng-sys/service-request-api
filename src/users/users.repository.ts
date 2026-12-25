import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from './entities/user.entity';
import { ProviderAvailability, Role } from './user-role.enum';

@Injectable()
export class UsersRepository {
  constructor(@InjectRepository(User) private readonly users: Repository<User>) {}

  findByEmailWithPassword(email: string): Promise<User | null> {
    return this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.email = :email', { email: email.toLowerCase() })
      .getOne();
  }

  findProviderById(id: string): Promise<User | null> {
    return this.users.findOneBy({ id, role: Role.PROVIDER });
  }

  async setProviderAvailability(
    id: string,
    availability: ProviderAvailability,
  ): Promise<User | null> {
    const result = await this.users.update({ id, role: Role.PROVIDER }, { availability });
    return result.affected ? this.findProviderById(id) : null;
  }
}
