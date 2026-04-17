import { Injectable, OnModuleInit } from '@nestjs/common';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { parse } from 'csv-parse';
import { CepRecord } from '../common/types/cep-record.type';

type CsvRow = Record<string, string | undefined>;

const CEP_KEYS = ['cep', 'codigo_postal', 'postcode'];
const LAT_KEYS = ['latitude', 'lat'];
const LON_KEYS = ['longitude', 'lon', 'lng', 'long'];
const CITY_KEYS = ['city', 'cidade', 'municipio', 'localidade'];
const STATE_KEYS = ['state', 'uf', 'estado', 'sigla_uf'];

@Injectable()
export class CepDataService implements OnModuleInit {
  private readonly records: CepRecord[] = [];
  private readonly byCep = new Map<string, CepRecord>();
  private ready = false;

  async onModuleInit(): Promise<void> {
    await this.loadCsv();
  }

  get isReady(): boolean {
    return this.ready;
  }

  getAll(): readonly CepRecord[] {
    return this.records;
  }

  getByCep(cep: string): CepRecord | undefined {
    return this.byCep.get(cep);
  }

  private async loadCsv(): Promise<void> {
    this.records.length = 0;
    this.byCep.clear();

    const csvCandidates = await this.resolveDataFileCandidates();
    for (const csvPath of csvCandidates) {
      const loaded = await this.tryLoadFromFile(csvPath);
      if (loaded > 0) {
        this.ready = true;
        return;
      }
    }

    throw new Error(
      'No valid CEP records were loaded. Check headers and coordinates in data/cep-aberto.csv or data/ceps.csv.',
    );
  }

  private async tryLoadFromFile(csvPath: string): Promise<number> {
    const parsed: CepRecord[] = [];

    const parser = createReadStream(csvPath).pipe(
      parse({
        columns: true,
        trim: true,
        skip_empty_lines: true,
        delimiter: [',', ';', '\t', '|'],
      }),
    );

    for await (const row of parser as AsyncIterable<CsvRow>) {
      const cep = this.normalizeCep(this.pick(row, CEP_KEYS));
      const latitude = Number(this.pick(row, LAT_KEYS));
      const longitude = Number(this.pick(row, LON_KEYS));

      if (!cep || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        continue;
      }

      const record: CepRecord = {
        cep,
        latitude,
        longitude,
        city: this.pick(row, CITY_KEYS),
        state: this.pick(row, STATE_KEYS),
      };

      parsed.push(record);
    }

    if (parsed.length === 0) {
      return 0;
    }

    for (const record of parsed) {
      this.records.push(record);
      this.byCep.set(record.cep, record);
    }

    return parsed.length;
  }

  private async resolveDataFileCandidates(): Promise<string[]> {
    const candidates = [
      process.env.CEP_CSV_PATH,
      join(process.cwd(), 'data', 'cep-aberto.csv'),
      join(process.cwd(), 'data', 'ceps.csv'),
    ].filter((value): value is string => Boolean(value));

    const available: string[] = [];

    for (const candidate of candidates) {
      try {
        const info = await stat(candidate);
        if (info.isFile() && info.size > 0) {
          available.push(candidate);
        }
      } catch {
        continue;
      }
    }

    if (available.length > 0) {
      return available;
    }

    throw new Error(
      'CSV database not found. Provide data/cep-aberto.csv (recommended) or data/ceps.csv.',
    );
  }

  private pick(row: CsvRow, aliases: string[]): string | undefined {
    for (const alias of aliases) {
      const value = row[alias];
      if (typeof value === 'string') {
        const trimmed = value.trim();
        if (trimmed.length > 0) {
          return trimmed;
        }
      }
    }

    return undefined;
  }

  private normalizeCep(cep: string | undefined): string | null {
    const onlyDigits = String(cep ?? '').replace(/\D/g, '');
    return /^\d{8}$/.test(onlyDigits) ? onlyDigits : null;
  }
}
