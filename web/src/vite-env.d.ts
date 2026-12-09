/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `true` menyalakan mock API (MSW) dari contoh openapi.yaml. Hanya untuk dev/test. */
  readonly VITE_USE_MOCK?: string;
  /** Alamat dasar API (mis. `http://127.0.0.1:8000`). Kosong = origin yang sama dengan halaman. */
  readonly VITE_API_BASE_URL?: string;
}
