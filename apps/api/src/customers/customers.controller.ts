import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { contactSchema, customerSchema, type ContactInput, type CustomerInput } from '@sati/shared-types';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { UuidPipe } from '../common/uuid.pipe';
import { CustomersService } from './customers.service';
import { Perm } from '../auth/decorators';

@Perm('customer.read', 'customer.write')
@Controller('customers')
export class CustomersController {
  constructor(private readonly service: CustomersService) {}

  @Get()
  list(@Query('search') search?: string) {
    return this.service.list(search);
  }

  @Get(':id')
  get(@Param('id', UuidPipe) id: string) {
    return this.service.get(id);
  }

  @Post()
  create(@Body(new ZodValidationPipe(customerSchema)) body: CustomerInput) {
    return this.service.create(body);
  }

  /** Cập nhật toàn bộ thông tin (trường không gửi sẽ được xóa trống). */
  @Put(':id')
  update(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(customerSchema)) body: CustomerInput) {
    return this.service.update(id, body);
  }

  @Perm('customer.delete')
  @Delete(':id')
  remove(@Param('id', UuidPipe) id: string) {
    return this.service.remove(id);
  }

  @Post(':id/contacts')
  addContact(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(contactSchema)) body: ContactInput) {
    return this.service.addContact(id, body);
  }

  @Put(':id/contacts/:contactId')
  updateContact(
    @Param('id', UuidPipe) id: string,
    @Param('contactId', UuidPipe) contactId: string,
    @Body(new ZodValidationPipe(contactSchema)) body: ContactInput,
  ) {
    return this.service.updateContact(id, contactId, body);
  }

  @Delete(':id/contacts/:contactId')
  removeContact(@Param('id', UuidPipe) id: string, @Param('contactId', UuidPipe) contactId: string) {
    return this.service.removeContact(id, contactId);
  }
}
