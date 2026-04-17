import { Injectable } from '@nestjs/common';
import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

export interface TelemetryLogEntry {
  timestamp: string;
  method: string;
  path: string;
  query: Record<string, unknown>;
  statusCode: number;
  durationMs: number;
  memory: {
    rss: number;
    heapTotal: number;
    heapUsed: number;
    external: number;
  };
  cpu: {
    userMicros: number;
    systemMicros: number;
  };
  error?: string;
}

@Injectable()
export class TelemetryLogService {
  private readonly logsDir = join(process.cwd(), 'logs');
  private readonly logFilePath = join(this.logsDir, 'requests.log');
  private readonly setupPromise: Promise<void>;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor() {
    this.setupPromise = mkdir(this.logsDir, { recursive: true }).then(() => undefined);
  }

  write(entry: TelemetryLogEntry): void {
    const line = `${JSON.stringify(entry)}\n`;

    this.writeQueue = this.writeQueue
      .then(() => this.setupPromise)
      .then(() => appendFile(this.logFilePath, line, 'utf8'))
      .catch(() => undefined);
  }
}
