import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import { resetPasswordSchema, userCreateSchema, userUpdateSchema, type UserCreateInput, type UserUpdateInput } from '@sati/shared-types';
import { UuidPipe } from '../common/uuid.pipe';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Perm } from './decorators';
import { UsersService } from './users.service';

@Perm('user.manage')
@Controller()
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('roles')
  roles() {
    return this.users.roles();
  }

  @Get('users')
  list() {
    return this.users.list();
  }

  @Post('users')
  create(@Body(new ZodValidationPipe(userCreateSchema)) body: UserCreateInput) {
    return this.users.create(body);
  }

  @Put('users/:id')
  update(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(userUpdateSchema)) body: UserUpdateInput) {
    return this.users.update(id, body);
  }

  @Post('users/:id/reset-password')
  reset(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(resetPasswordSchema)) body: { password: string }) {
    return this.users.resetPassword(id, body.password);
  }
}
