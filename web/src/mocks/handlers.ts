import { http, HttpResponse, type HttpHandler } from 'msw';
import { errorExample, examplesFor, getOperation, operations, type Operation } from './contract';

/**
 * Handler MSW untuk setiap operasi GET di `openapi.yaml`. Isi respons selalu contoh dari kontrak.
 * Galat 404/422 memakai contoh galat kontrak dan hanya dipicu oleh kasus yang jelas di kontrak:
 * parameter tidak dikenal, nilai `satellite`/`confidence` tidak dikenal, `province_code`
 * wajib di /detections, dan kode provinsi yang tidak ada di /api/v1/meta.
 */

const MAX_DETECTION_DAYS = 7;

interface MetaExample {
  provinces: { code: string }[];
}

function firstExample(op: Operation, status: number) {
  const example = examplesFor(op, status)[0];
  if (!example) throw new Error(`Kontrak tidak punya contoh ${status} untuk ${op.operationId}`);
  return example;
}

function reply(op: Operation, status: number, name?: string): Response {
  const examples = examplesFor(op, status);
  const example = (name && examples.find((e) => e.name === name)) || firstExample(op, status);
  return HttpResponse.json(example.body as Record<string, unknown>, {
    status,
    headers: { 'Content-Type': example.contentType },
  });
}

function validationError(name: string): Response {
  return HttpResponse.json(errorExample(name) as Record<string, unknown>, {
    status: 422,
    headers: { 'Content-Type': 'application/json' },
  });
}

function dayCount(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
}

function checkQuery(op: Operation, url: URL): Response | null {
  const known = new Set(op.parameters.filter((p) => p.in === 'query').map((p) => String(p.name)));
  for (const key of url.searchParams.keys()) {
    if (!known.has(key)) return validationError('error-validation');
  }
  const satellite = url.searchParams.get('satellite');
  if (satellite && satellite.split(',').some((s) => !['N20', 'N21'].includes(s))) {
    return validationError('error-validation');
  }
  const confidence = url.searchParams.get('confidence');
  if (confidence && confidence.split(',').some((c) => !['l', 'n', 'h'].includes(c))) {
    return validationError('error-validation');
  }
  if (op.operationId === 'getDetections') {
    if (!url.searchParams.get('province_code')) return validationError('error-validation');
    const from = url.searchParams.get('date_from');
    const to = url.searchParams.get('date_to');
    if (from && to && dayCount(from, to) > MAX_DETECTION_DAYS) {
      return validationError('error-range');
    }
  }
  return null;
}

function provinceCodes(): string[] {
  const meta = firstExample(getOperation('getMeta'), 200).body as MetaExample;
  return meta.provinces.map((p) => p.code);
}

function handlerFor(op: Operation): HttpHandler {
  return http.get(`*${op.mswPath}`, ({ request, params }) => {
    const url = new URL(request.url);
    if (op.operationId === 'getProvince' && !provinceCodes().includes(String(params.code))) {
      return reply(op, 404);
    }
    const invalid = op.path.startsWith('/api/v1/') ? checkQuery(op, url) : null;
    return invalid ?? reply(op, 200);
  });
}

export const handlers: HttpHandler[] = operations.map(handlerFor);
