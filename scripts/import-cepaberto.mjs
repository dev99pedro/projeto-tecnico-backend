import { createReadStream, createWriteStream } from 'node:fs';
import { access, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { parse } from 'csv-parse';

const CEP_KEYS = ['cep', 'codigo_postal', 'postcode'];
const LAT_KEYS = ['latitude', 'lat'];
const LON_KEYS = ['longitude', 'lon', 'lng', 'long'];
const CITY_KEYS = ['city', 'cidade', 'municipio', 'localidade'];
const STATE_KEYS = ['state', 'uf', 'estado', 'sigla_uf'];

function pick(row, aliases) {
  for (const alias of aliases) {
    const value = row[alias];
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }
  }
  return undefined;
}

function normalizeCep(rawCep) {
  const digits = String(rawCep ?? '').replace(/\D/g, '');
  return /^\d{8}$/.test(digits) ? digits : null;
}

async function exists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function resolveInputFile() {
  const argPath = process.argv[2];
  if (argPath) {
    return resolve(process.cwd(), argPath);
  }

  const defaultCandidates = [
    join(process.cwd(), 'data', 'cep-aberto.raw.csv'),
    join(process.cwd(), 'data', 'cep-aberto-source.csv'),
    join(process.cwd(), 'data', 'ceps.csv'),
  ];

  for (const candidate of defaultCandidates) {
    if (await exists(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    'No input CSV found. Provide a file path: npm run import:cepaberto -- data/your-source.csv',
  );
}

async function main() {
  const inputFile = await resolveInputFile();
  const outputFile = join(process.cwd(), 'data', 'cep-aberto.csv');

  await mkdir(dirname(outputFile), { recursive: true });

  const parser = createReadStream(inputFile).pipe(
    parse({
      columns: true,
      trim: true,
      skip_empty_lines: true,
      delimiter: [',', ';', '\t', '|'],
    }),
  );

  const output = createWriteStream(outputFile, { encoding: 'utf8' });
  output.write('cep,latitude,longitude,city,state\n');

  const seen = new Set();
  let imported = 0;

  for await (const row of parser) {
    const cep = normalizeCep(pick(row, CEP_KEYS));
    const latitude = Number(pick(row, LAT_KEYS));
    const longitude = Number(pick(row, LON_KEYS));
    const city = pick(row, CITY_KEYS) ?? '';
    const state = pick(row, STATE_KEYS) ?? '';

    if (!cep || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      continue;
    }

    if (seen.has(cep)) {
      continue;
    }

    seen.add(cep);
    imported += 1;

    output.write(`${cep},${latitude},${longitude},${city},${state}\n`);
  }

  await new Promise((resolvePromise, rejectPromise) => {
    output.end((error) => {
      if (error) {
        rejectPromise(error);
      } else {
        resolvePromise();
      }
    });
  });

  process.stdout.write(
    `CEP Aberto import finished. Output: data/cep-aberto.csv, records: ${imported}\n`,
  );
}

main().catch((error) => {
  process.stderr.write(`Import failed: ${error.message}\n`);
  process.exitCode = 1;
});
