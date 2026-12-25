import { Role } from '../../users/user-role.enum';

export class AuthenticatedUserDto {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export class LoginResponseDto {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: string;
  user: AuthenticatedUserDto;
}
