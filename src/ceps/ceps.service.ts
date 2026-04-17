import {
  BadRequestException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { cpus } from 'node:os';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { CepRecord } from '../common/types/cep-record.type';
import { CepDataService } from './cep-data.service';

export interface RadiusResult {
  cep: string;
  city?: string;
  state?: string;
  distanceKm: number;
}

interface SearchInput {
  originLat: number;
  originLon: number;
  raioKm: number;
}

interface SearchWorkerRequest extends SearchInput {
  requestId: number;
}

interface SearchWorkerResponse {
  requestId: number;
  results?: RadiusResult[];
  error?: string;
}

interface PendingRequest {
  resolve: (value: RadiusResult[]) => void;
  reject: (reason: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
}

@Injectable()
export class CepsService implements OnModuleDestroy {
  private readonly workers: Worker[] = [];
  private readonly pendingRequests = new Map<number, PendingRequest>();
  private nextWorkerIndex = 0;
  private requestSequence = 0;
  private initializingPoolPromise: Promise<void> | null = null;

  constructor(private readonly cepDataService: CepDataService) {}

  async findByRadius(rawCep: string, raioKm: number) {
    if (!this.cepDataService.isReady) {
      throw new ServiceUnavailableException('CEP database is not ready yet');
    }

    const cep = this.normalizeCep(rawCep);
    if (!cep) {
      throw new BadRequestException('Invalid CEP format');
    }

    if (!Number.isFinite(raioKm) || raioKm <= 0) {
      throw new BadRequestException('Invalid raioKm value');
    }

    const origem = this.cepDataService.getByCep(cep);
    if (!origem) {
      throw new NotFoundException('CEP not found in database');
    }

    const matches = await this.searchInWorker({
      originLat: origem.latitude,
      originLon: origem.longitude,
      raioKm,
    });

    return {
      origemCep: cep,
      raioKm,
      total: matches.length,
      ceps: matches,
    };
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all(
      this.workers.map(async (worker) => {
        await worker.terminate();
      }),
    );

    this.workers.length = 0;
    this.rejectAllPendingRequests(new Error('Worker pool terminated'));
  }

  private normalizeCep(cep: string): string | null {
    const onlyDigits = String(cep ?? '').replace(/\D/g, '');
    return /^\d{8}$/.test(onlyDigits) ? onlyDigits : null;
  }

  private async searchInWorker(input: SearchInput): Promise<RadiusResult[]> {
    await this.ensureWorkerPool();

    const worker = this.pickWorker();
    const requestId = ++this.requestSequence;

    return new Promise<RadiusResult[]>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingRequests.delete(requestId);
        reject(new Error('Worker request timed out'));
      }, 30_000);

      this.pendingRequests.set(requestId, {
        resolve,
        reject,
        timeout,
      });

      const request: SearchWorkerRequest = {
        requestId,
        originLat: input.originLat,
        originLon: input.originLon,
        raioKm: input.raioKm,
      };

      worker.postMessage(request);
    });
  }

  private async ensureWorkerPool(): Promise<void> {
    if (this.workers.length > 0) {
      return;
    }

    if (this.initializingPoolPromise) {
      await this.initializingPoolPromise;
      return;
    }

    const records = this.cepDataService.getAll();

    this.initializingPoolPromise = this.createWorkerPool(records).finally(() => {
      this.initializingPoolPromise = null;
    });

    await this.initializingPoolPromise;
  }

  private async createWorkerPool(records: readonly CepRecord[]): Promise<void> {
    const workerCount = this.getWorkerCount();
    const workerScriptPath = this.resolveWorkerScriptPath();

    for (let i = 0; i < workerCount; i += 1) {
      const worker = new Worker(workerScriptPath, {
        workerData: { records },
        execArgv: workerScriptPath.endsWith('.ts')
          ? ['-r', 'ts-node/register/transpile-only']
          : undefined,
      });

      worker.on('message', (payload: SearchWorkerResponse) => {
        const pendingRequest = this.pendingRequests.get(payload.requestId);
        if (!pendingRequest) {
          return;
        }

        this.pendingRequests.delete(payload.requestId);
        clearTimeout(pendingRequest.timeout);

        if (payload.error) {
          pendingRequest.reject(new Error(payload.error));
          return;
        }

        pendingRequest.resolve(payload.results ?? []);
      });

      worker.on('error', (error) => {
        this.rejectAllPendingRequests(error instanceof Error ? error : new Error(String(error)));
      });

      worker.on('exit', (code) => {
        if (code !== 0) {
          this.rejectAllPendingRequests(new Error(`Worker exited with code ${code}`));
        }
      });

      this.workers.push(worker);
    }
  }

  private pickWorker(): Worker {
    const worker = this.workers[this.nextWorkerIndex % this.workers.length];
    this.nextWorkerIndex = (this.nextWorkerIndex + 1) % this.workers.length;
    return worker;
  }

  private rejectAllPendingRequests(error: Error): void {
    for (const [requestId, pendingRequest] of this.pendingRequests.entries()) {
      clearTimeout(pendingRequest.timeout);
      pendingRequest.reject(error);
      this.pendingRequests.delete(requestId);
    }
  }

  private getWorkerCount(): number {
    const cpuCount = cpus().length;
    return Math.max(1, Math.min(4, cpuCount - 1));
  }

  private resolveWorkerScriptPath(): string {
    const distWorkerPath = join(__dirname, 'radius.worker.js');
    if (existsSync(distWorkerPath)) {
      return distWorkerPath;
    }

    return join(process.cwd(), 'src', 'ceps', 'radius.worker.ts');
  }
}
