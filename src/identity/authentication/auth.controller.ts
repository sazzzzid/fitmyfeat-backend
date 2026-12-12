import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Authenticated } from '../../shared/http/decorators/authenticated.decorator.js';
import { CurrentUser } from '../../shared/http/decorators/current-user.decorator.js';
import { Public } from '../../shared/http/decorators/public.decorator.js';
import type { AuthenticatedUser } from '../../shared/http/authenticated-user.interface.js';
import {
  ACCESS_COOKIE,
  accessCookieOptions,
  readAccessTokens,
} from './access-cookie.js';
import { AuthThrottle } from './auth-throttle.guard.js';
import { AuthService } from './auth.service.js';
import {
  ForgotPasswordDto,
  RegisterDto,
  ResetPasswordDto,
  SignInDto,
} from './dto/index.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @AuthThrottle('register')
  @Post('register')
  @HttpCode(201)
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto.email, dto.password);
  }

  @Public()
  @AuthThrottle('sign_in')
  @Post('sign-in')
  @HttpCode(200)
  async signIn(
    @Body() dto: SignInDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { accessToken } = await this.authService.signIn(
      dto.email,
      dto.password,
    );
    response.cookie(ACCESS_COOKIE, accessToken, accessCookieOptions());
    return this.authService.signInBody(accessToken);
  }

  @Public()
  @AuthThrottle('forgot_password')
  @Post('forgot-password')
  @HttpCode(200)
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto.email);
  }

  @Public()
  @AuthThrottle('reset_password')
  @Post('reset-password')
  @HttpCode(200)
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto.token, dto.password);
  }

  /**
   * Public so a missing or invalid token still gets 204 and a cleared cookie.
   * The service revokes the session of each validly signed token (BE-P0-05).
   */
  @Public()
  @Post('sign-out')
  @HttpCode(204)
  async signOut(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.authService.signOut(readAccessTokens(request.headers));
    response.cookie(ACCESS_COOKIE, '', accessCookieOptions(0));
  }

  @Get('me')
  @Authenticated()
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.currentUser(user);
  }
}
