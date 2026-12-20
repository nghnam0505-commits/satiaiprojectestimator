import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import {
  aiConversationSchema, aiKeySchema, aiModelSchema, aiProviderUpdateSchema, aiRoutingSchema, aiSendSchema, aiSuggestionAcceptSchema, aiSuggestionRejectSchema,
  type AiModelInput, type AiProviderUpdate, type AiRouting, type AiSendInput, type AiSuggestionAccept,
} from '@sati/shared-types';
import { UuidPipe } from '../common/uuid.pipe';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AiAssistantService } from './ai-assistant.service';
import { AiConfigService } from './ai-config.service';
import { Perm } from '../auth/decorators';

const isUuid = (s?: string) => !!s && /^[0-9a-f-]{36}$/i.test(s);

/** Cấu hình AI (Module 11). API Key chỉ nhận vào, không bao giờ trả ra. */
@Perm('ai.use', 'ai.configure')
@Controller('ai')
export class AiConfigController {
  constructor(private readonly config: AiConfigService) {}

  @Get('providers')
  providers() {
    return this.config.listProviders();
  }

  @Put('providers/:code')
  updateProvider(@Param('code') code: string, @Body(new ZodValidationPipe(aiProviderUpdateSchema)) body: AiProviderUpdate) {
    return this.config.updateProvider(code, body);
  }

  @Put('providers/:code/key')
  setKey(@Param('code') code: string, @Body(new ZodValidationPipe(aiKeySchema)) body: { apiKey: string }) {
    return this.config.setKey(code, body.apiKey);
  }

  @Delete('providers/:code/key')
  removeKey(@Param('code') code: string) {
    return this.config.removeKey(code);
  }

  @Post('providers/:code/test')
  test(@Param('code') code: string) {
    return this.config.test(code);
  }

  @Post('providers/:code/models')
  addModel(@Param('code') code: string, @Body(new ZodValidationPipe(aiModelSchema)) body: AiModelInput) {
    return this.config.addModel(code, body);
  }

  @Put('models/:id')
  updateModel(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(aiModelSchema)) body: AiModelInput) {
    return this.config.updateModel(id, body);
  }

  @Put('routing')
  routing(@Body(new ZodValidationPipe(aiRoutingSchema)) body: AiRouting) {
    return this.config.setRouting(body);
  }

  @Get('usage')
  usage(@Query('projectId') projectId?: string, @Query('status') status?: string, @Query('limit') limit?: string) {
    return this.config.usage({ projectId: isUuid(projectId) ? projectId : undefined, status, limit: limit ? Number(limit) || undefined : undefined });
  }

  @Get('prompts')
  prompts() {
    return this.config.prompts();
  }
}

/** Trợ lý AI theo dự án – chỉ gọi AI khi người dùng bấm gửi. */
@Perm('ai.use')
@Controller('ai')
export class AiAssistantController {
  constructor(private readonly assistant: AiAssistantService) {}

  @Get('conversations')
  conversations(@Query('projectId', UuidPipe) projectId: string) {
    return this.assistant.listConversations(projectId);
  }

  @Post('conversations')
  createConversation(@Body(new ZodValidationPipe(aiConversationSchema)) body: { projectId: string; title: string }) {
    return this.assistant.createConversation(body);
  }

  @Get('conversations/:id')
  conversation(@Param('id', UuidPipe) id: string) {
    return this.assistant.getConversation(id);
  }

  @Delete('conversations/:id')
  deleteConversation(@Param('id', UuidPipe) id: string, @Query('confirm') confirm?: string) {
    return this.assistant.deleteConversation(id, confirm === 'true');
  }

  @Post('conversations/:id/messages')
  send(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(aiSendSchema)) body: AiSendInput) {
    return this.assistant.send(id, body);
  }

  @Get('suggestions')
  suggestions(@Query('projectId', UuidPipe) projectId: string, @Query('status') status?: string) {
    return this.assistant.listSuggestions(projectId, status);
  }

  @Perm(['ai.use', 'boq.write'])
  @Post('suggestions/:id/accept')
  accept(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(aiSuggestionAcceptSchema)) body: AiSuggestionAccept) {
    return this.assistant.accept(id, body);
  }

  @Post('suggestions/:id/reject')
  reject(@Param('id', UuidPipe) id: string, @Body(new ZodValidationPipe(aiSuggestionRejectSchema)) body: { note: string | null }) {
    return this.assistant.reject(id, body.note);
  }
}
