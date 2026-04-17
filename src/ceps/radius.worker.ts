import { parentPort, workerData } from 'node:worker_threads';
import { CepRecord } from '../common/types/cep-record.type';

interface SearchTask {
  requestId: number;
  originLat: number;
  originLon: number;
  raioKm: number;
}

interface SearchResult {
  requestId: number;
  results?: Array<{
    cep: string;
    city?: string;
    state?: string;
    distanceKm: number;
  }>;
  error?: string;
}

const records = (workerData?.records ?? []) as CepRecord[];

function toRad(value: number): number {
  return (value * Math.PI) / 180;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const earthRadiusKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadiusKm * c;
}

parentPort?.on('message', (task: SearchTask) => {
  const payload: SearchResult = { requestId: task.requestId };

  try {
    const matches: SearchResult['results'] = [];

    for (const record of records) {
      const distanceKm = haversineKm(
        task.originLat,
        task.originLon,
        record.latitude,
        record.longitude,
      );

      if (distanceKm <= task.raioKm) {
        matches.push({
          cep: record.cep,
          city: record.city,
          state: record.state,
          distanceKm: Number(distanceKm.toFixed(3)),
        });
      }
    }

    matches.sort((a, b) => a.distanceKm - b.distanceKm);
    payload.results = matches;
  } catch (error) {
    if (error instanceof Error) {
      payload.error = error.message;
    } else {
      payload.error = 'Unknown worker error';
    }
  }

  parentPort?.postMessage(payload);
});
