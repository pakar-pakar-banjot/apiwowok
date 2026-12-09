import type { Meta } from '../api/types';
import { examplesFor, getOperation } from '../mocks/contract';

/** `getMeta` dari contoh kontrak (bukan data karangan). */
export function metaExample(): Meta {
  const example = examplesFor(getOperation('getMeta'), 200)[0];
  return example.body as Meta;
}
