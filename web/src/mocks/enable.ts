/**
 * Menyalakan mock API hanya bila `VITE_USE_MOCK=true` (dibaca saat build/dev).
 * Tanpa flag itu, kode mock tidak ikut ke bundel produksi. Jangan set flag ini di build cloud.
 */
export const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';

export async function enableMocking(): Promise<void> {
  if (!USE_MOCK) return;
  const { worker } = await import('./browser');
  await worker.start({ onUnhandledFrame: 'bypass' });
}
