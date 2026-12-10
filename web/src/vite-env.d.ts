/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_NETWORK?: string;
  readonly VITE_RPC_URL?: string;
  readonly VITE_EXPLORER_URL?: string;
  readonly VITE_ARENA_ADDRESS?: string;
  readonly VITE_USDC_ADDRESS?: string;
  readonly VITE_BLOB_URL_TEMPLATE?: string;
  readonly VITE_WALRUS_NETWORK?: string;
  readonly VITE_WALRUS_SHARDS?: string;
}
