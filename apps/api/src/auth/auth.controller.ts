import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { changePasswordSchema, loginSchema, setupSchema, type ChangePasswordInput, type LoginInput, type SetupInput } from '@sati/shared-types';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { loadEnv } from '../config/env';
import { AuthService, SESSION_COOKIE } from './auth.service';
import { AllowDuringPasswordChange, AuthOnly, Public } from './decorators';
import type { RequestUser } from './request-context';

type AuthedRequest = Request & { user: RequestUser };
const meta = (req: Request) => ({ ip: req.ip, userAgent: req.headers['user-agent'] });

function setCookie(res: Response, token: string, maxAgeSec: number) {
  res.cookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: loadEnv().COOKIE_SECURE, path: loadEnv().COOKIE_PATH, maxAge: maxAgeSec * 1000 });
}

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Get('status')
  async status() {
    return { setupRequired: await this.auth.setupRequired() };
  }

  @Public()
  @Post('setup')
  async setup(@Body(new ZodValidationPipe(setupSchema)) body: SetupInput, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const s = await this.auth.setup(body, meta(req));
    setCookie(res, s.token, s.maxAgeSec);
    return { ok: true };
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body(new ZodValidationPipe(loginSchema)) body: LoginInput, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const s = await this.auth.login(body, meta(req));
    setCookie(res, s.token, s.maxAgeSec);
    return { ok: true };
  }

  @AuthOnly()
  @AllowDuringPasswordChange()
  @Get('me')
  me(@Req() req: AuthedRequest) {
    return this.auth.me(req.user);
  }

  @AuthOnly()
  @AllowDuringPasswordChange()
  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(req.user);
    res.clearCookie(SESSION_COOKIE, { path: loadEnv().COOKIE_PATH });
    return { ok: true };
  }

  @AuthOnly()
  @AllowDuringPasswordChange()
  @Post('password')
  @HttpCode(200)
  changePassword(@Req() req: AuthedRequest, @Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordInput) {
    return this.auth.changePassword(req.user, body);
  }
}
