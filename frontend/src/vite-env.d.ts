/// <reference types="vite/client" />

declare global {
  interface Window {
    /** DEV-only E2E seam read by the fixture hand tracker; ignored in production builds. */
    __HANDSON_TEST_LANDMARKS__?: unknown;
  }
}

export {};
