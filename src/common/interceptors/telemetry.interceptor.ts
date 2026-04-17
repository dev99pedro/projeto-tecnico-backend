import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, catchError, finalize } from 'rxjs';
import { TelemetryLogService } from '../services/telemetry-log.service';

@Injectable()
export class TelemetryInterceptor implements NestInterceptor {
  constructor(private readonly telemetryLogService: TelemetryLogService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const startedAt = process.hrtime.bigint();
    const cpuStartedAt = process.cpuUsage();
    let errorMessage: string | undefined;
    let statusFromError: number | undefined;

    const request = context.switchToHttp().getRequest<{
      method: string;
      originalUrl?: string;
      query: Record<string, unknown>;
    }>();
    const response = context.switchToHttp().getResponse<{ statusCode?: number }>();

    return next.handle().pipe(
      catchError((error: unknown) => {
        if (error instanceof HttpException) {
          statusFromError = error.getStatus();
          errorMessage = error.message;
        } else if (error instanceof Error) {
          statusFromError = 500;
          errorMessage = error.message;
        } else {
          statusFromError = 500;
          errorMessage = 'Unknown error';
        }

        throw error;
      }),
      finalize(() => {
        const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
        const cpuUsed = process.cpuUsage(cpuStartedAt);
        const memoryUsed = process.memoryUsage();

        this.telemetryLogService.write({
          timestamp: new Date().toISOString(),
          method: request.method,
          path: request.originalUrl ?? '',
          query: request.query ?? {},
          statusCode: statusFromError ?? response.statusCode ?? 500,
          durationMs: Number(elapsedMs.toFixed(3)),
          memory: {
            rss: memoryUsed.rss,
            heapTotal: memoryUsed.heapTotal,
            heapUsed: memoryUsed.heapUsed,
            external: memoryUsed.external,
          },
          cpu: {
            userMicros: cpuUsed.user,
            systemMicros: cpuUsed.system,
          },
          error: errorMessage,
        });
      }),
    );
  }
}
