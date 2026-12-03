import Ajv2020 from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { examplesFor, operations, responseSchema, spec } from './contract';
import { handlers } from './handlers';
import { server } from './server';

const BASE = 'http://127.0.0.1:8000';

const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema(spec, 'openapi');

function validatorFor(schema: unknown) {
  const ref = (schema as { $ref?: string }).$ref;
  return ajv.compile(ref ? { $ref: `openapi${ref}` } : (schema as object));
}

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('mock API dari openapi.yaml', () => {
  it('punya satu handler untuk setiap operasi GET di kontrak', () => {
    expect(operations).toHaveLength(10);
    expect(handlers).toHaveLength(operations.length);
  });

  it.each(operations.map((op) => [op.operationId, op] as const))(
    'contoh %s lolos validasi skema OpenAPI',
    (_id, op) => {
      const statuses = Object.keys(op.responses).map(Number);
      const all = statuses.flatMap((status) => examplesFor(op, status));
      expect(all.length).toBeGreaterThan(0);
      for (const example of all) {
        const validate = validatorFor(responseSchema(op, example.status, example.contentType));
        const ok = validate(example.body);
        expect(
          ok,
          `${op.operationId} ${example.status} ${example.name}: ${ajv.errorsText(validate.errors)}`,
        ).toBe(true);
      }
    },
  );

  it('respons mock setiap operasi 200 sama dengan contoh kontrak dan lolos skema', async () => {
    for (const op of operations) {
      const path = op.mswPath.replace(':code', '93');
      const query = op.operationId === 'getDetections' ? '?province_code=93' : '';
      const res = await fetch(`${BASE}${path}${query}`);
      expect(res.status, op.operationId).toBe(200);
      const example = examplesFor(op, 200)[0];
      expect(res.headers.get('content-type')).toContain(example.contentType);
      const body = await res.json();
      expect(body).toEqual(example.body);
      expect(validatorFor(responseSchema(op, 200, example.contentType))(body)).toBe(true);
    }
  });

  it('mengembalikan 404 untuk kode provinsi tidak dikenal, sesuai skema Error', async () => {
    const op = operations.find((o) => o.operationId === 'getProvince')!;
    const res = await fetch(`${BASE}/api/v1/provinces/99`);
    expect(res.status).toBe(404);
    expect(validatorFor(responseSchema(op, 404, 'application/json'))(await res.json())).toBe(true);
  });

  it.each([
    ['parameter tidak dikenal', '/api/v1/summary?foo=1'],
    ['satelit tidak dikenal', '/api/v1/summary?satellite=N19'],
    ['province_code wajib di /detections', '/api/v1/detections'],
    [
      'rentang peta > 7 hari',
      '/api/v1/detections?province_code=93&date_from=2026-08-01&date_to=2026-08-10',
    ],
  ])('mengembalikan 422 untuk %s, sesuai skema Error', async (_name, url) => {
    const op = operations.find((o) => o.operationId === 'getSummary')!;
    const res = await fetch(`${BASE}${url}`);
    expect(res.status).toBe(422);
    expect(validatorFor(responseSchema(op, 422, 'application/json'))(await res.json())).toBe(true);
  });

  it('hanya GET yang ditangani (tanpa handler untuk metode lain)', async () => {
    await expect(fetch(`${BASE}/api/v1/summary`, { method: 'POST' })).rejects.toThrow();
  });
});

describe('flag VITE_USE_MOCK', () => {
  it('mati secara default: enableMocking tidak menyalakan worker', async () => {
    const { USE_MOCK, enableMocking } = await import('./enable');
    expect(USE_MOCK).toBe(false);
    await expect(enableMocking()).resolves.toBeUndefined();
  });
});
