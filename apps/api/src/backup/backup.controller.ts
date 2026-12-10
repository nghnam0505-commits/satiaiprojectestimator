import { Body, Controller, Delete, Get, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { Perm } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { BackupService } from './backup.service';

const createSchema = z.object({ note: z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().max(300).optional()) });

/** Sao lưu dữ liệu (quyền backup.run). Phục hồi chạy bằng công cụ dòng lệnh khi đã dừng ứng dụng – xem INSTALLATION_GUIDE.md. */
@Perm('backup.run')
@Controller('backups')
export class BackupController {
  constructor(private readonly backups: BackupService) {}

  @Get()
  status() {
    return this.backups.status();
  }

  @Post()
  create(@Body(new ZodValidationPipe(createSchema)) body: { note?: string }) {
    return this.backups.create(body.note ?? null);
  }

  @Post(':name/verify')
  verify(@Param('name') name: string) {
    return this.backups.verify(name);
  }

  @Get(':name/files/:file')
  download(@Param('name') name: string, @Param('file') file: string, @Res() res: Response) {
    const f = this.backups.filePath(name, file);
    res.setHeader('X-Content-SHA256', f.sha256);
    res.download(f.abs, `${name}-${f.name}`);
  }

  @Delete(':name')
  remove(@Param('name') name: string, @Query('confirm') confirm?: string) {
    return this.backups.remove(name, confirm === 'true');
  }
}
