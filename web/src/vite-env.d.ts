/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `true` menyalakan mock API (MSW) dari contoh openapi.yaml. Hanya untuk dev/test. */
  readonly VITE_USE_MOCK?: string;
}
