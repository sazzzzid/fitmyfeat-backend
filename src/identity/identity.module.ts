import { AuthModule } from './authentication/auth.module.js';
import { UsersModule } from './accounts/users.module.js';
import { Module } from '@nestjs/common';

@Module({
  imports: [
    AuthModule,
    UsersModule,
  ],
})
export class IdentityModule {}
