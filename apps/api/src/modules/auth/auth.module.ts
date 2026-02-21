import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { GoogleStrategy } from './strategies/google.strategy';
import { GithubStrategy } from './strategies/github.strategy';
import { AuthenticatedGuard } from '../../common/guards/authenticated.guard';

@Module({
  controllers: [AuthController],
  providers: [AuthService, GoogleStrategy, GithubStrategy, AuthenticatedGuard],
  exports: [AuthService, AuthenticatedGuard],
})
export class AuthModule {}
