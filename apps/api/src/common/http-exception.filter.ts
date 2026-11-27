import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { MulterError } from 'multer';
import type { Response } from 'express';

/**
 * Xử lý lỗi tập trung: trả thông báo tiếng Việt, không lộ stack trace hay thông tin nội bộ.
 * Dạng phản hồi: { statusCode, message, errors? }
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let body: Record<string, unknown> = { message: 'Lỗi hệ thống. Vui lòng thử lại hoặc liên hệ quản trị.' };

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const r = exception.getResponse();
      body = typeof r === 'string' ? { message: r } : { ...(r as Record<string, unknown>) };
      delete body.error;
      if (status === HttpStatus.PAYLOAD_TOO_LARGE) {
        body.message = 'File vượt quá dung lượng cho phép';
      }
      if (status === 404 && typeof body.message === 'string' && body.message.startsWith('Cannot ')) {
        body.message = 'Không tìm thấy đường dẫn API';
      }
    } else if (exception instanceof MulterError) {
      status = HttpStatus.BAD_REQUEST;
      body = {
        message: exception.code === 'LIMIT_FILE_SIZE' ? 'File vượt quá dung lượng cho phép' : `Lỗi tải file: ${exception.message}`,
      };
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        status = HttpStatus.CONFLICT;
        body = { message: 'Dữ liệu bị trùng (giá trị đã tồn tại)' };
      } else if (exception.code === 'P2025') {
        status = HttpStatus.NOT_FOUND;
        body = { message: 'Không tìm thấy dữ liệu' };
      } else if (exception.code === 'P2003') {
        status = HttpStatus.CONFLICT;
        body = { message: 'Dữ liệu đang được tham chiếu, không thể thực hiện' };
      } else {
        this.logger.error(`Prisma ${exception.code}: ${exception.message}`);
      }
    } else {
      this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    }
    res.status(status).json({ statusCode: status, ...body });
  }
}
