import { parse } from 'yaml';
import openapiRaw from '../../../docs/03-specs/api/openapi.yaml?raw';

/**
 * Membaca kontrak `docs/03-specs/api/openapi.yaml` (C-P3-002). Mock hanya memakai contoh yang
 * tertulis di kontrak; tidak ada data yang disalin atau dikarang di sini.
 */

type Json = unknown;
type Obj = Record<string, Json>;

export interface OpenApiDoc extends Obj {
  paths: Record<string, Record<string, Obj>>;
  components: Obj;
}

export const spec = parse(openapiRaw) as OpenApiDoc;

function isObj(value: Json): value is Obj {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Mengikuti `$ref` lokal (`#/a/b`) sampai ke nilai akhirnya. */
export function resolve<T = Json>(node: Json): T {
  let current = node;
  while (isObj(current) && typeof current.$ref === 'string') {
    const ref = current.$ref;
    if (!ref.startsWith('#/')) throw new Error(`$ref tidak lokal: ${ref}`);
    current = ref
      .slice(2)
      .split('/')
      .reduce<Json>((acc, key) => (isObj(acc) ? acc[key] : undefined), spec);
    if (current === undefined) throw new Error(`$ref tidak ditemukan: ${ref}`);
  }
  return current as T;
}

export interface Operation {
  operationId: string;
  /** Path OpenAPI, mis. `/api/v1/provinces/{code}`. */
  path: string;
  /** Path gaya MSW, mis. `/api/v1/provinces/:code`. */
  mswPath: string;
  parameters: Obj[];
  responses: Record<string, Obj>;
}

export const operations: Operation[] = Object.entries(spec.paths).flatMap(([path, item]) => {
  const get = item.get;
  if (!get) return [];
  return [
    {
      operationId: String(get.operationId),
      path,
      mswPath: path.replace(/\{(\w+)\}/g, ':$1'),
      parameters: ((get.parameters as Json[] | undefined) ?? []).map((p) => resolve<Obj>(p)),
      responses: get.responses as Record<string, Obj>,
    },
  ];
});

export interface ExampleResponse {
  status: number;
  contentType: string;
  body: Json;
  /** Nama contoh di kontrak (kunci di `examples`), atau `example` bila tunggal. */
  name: string;
}

/** Semua contoh untuk satu status respons, urut sesuai kontrak. */
export function examplesFor(op: Operation, status: number): ExampleResponse[] {
  const rawResponse = op.responses[String(status)];
  if (!rawResponse) return [];
  const response = resolve<Obj>(rawResponse);
  const content = response.content as Record<string, Obj> | undefined;
  if (!content) return [];
  return Object.entries(content).flatMap(([contentType, media]) => {
    if (isObj(media.examples)) {
      return Object.entries(media.examples).map(([name, ex]) => ({
        status,
        contentType,
        name,
        body: resolve<Obj>(ex).value,
      }));
    }
    if (media.example !== undefined) {
      return [{ status, contentType, name: 'example', body: media.example }];
    }
    return [];
  });
}

/** Skema respons (dengan `$ref` utuh) untuk validasi. */
export function responseSchema(op: Operation, status: number, contentType: string): Json {
  const response = resolve<Obj>(op.responses[String(status)]);
  const content = response.content as Record<string, Obj>;
  return content[contentType].schema;
}

export function getOperation(operationId: string): Operation {
  const op = operations.find((o) => o.operationId === operationId);
  if (!op) throw new Error(`operationId tidak ada di kontrak: ${operationId}`);
  return op;
}

/** Contoh galat bernama dari `components.examples` (mis. `error-validation`). */
export function errorExample(name: string): Json {
  return resolve<Obj>((spec.components.examples as Obj)[name]).value;
}
