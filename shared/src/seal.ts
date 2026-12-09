import { bytesToHex, hexToBytes, type Hex } from "viem";

/**
 * Sealed blob format (what is stored on Walrus):
 *   magic "SARENA1" (7 bytes) || iv (12 bytes) || AES-256-GCM ciphertext+tag
 * The 32-byte key is revealed on Arc at unseal time.
 */
const MAGIC = new TextEncoder().encode("SARENA1");

const subtle = () => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error("WebCrypto is unavailable (needs a secure context / Node 18+)");
  return s;
};

const buf = (u: Uint8Array): ArrayBuffer => u.slice().buffer as ArrayBuffer;

export async function sha256Hex(data: Uint8Array): Promise<Hex> {
  return bytesToHex(new Uint8Array(await subtle().digest("SHA-256", buf(data))));
}

export function randomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  globalThis.crypto.getRandomValues(out);
  return out;
}

export async function seal(plaintext: Uint8Array, key: Uint8Array = randomBytes(32)): Promise<{ key: Hex; sealed: Uint8Array }> {
  if (key.length !== 32) throw new Error("key must be 32 bytes");
  const iv = randomBytes(12);
  const k = await subtle().importKey("raw", buf(key), "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv: buf(iv) }, k, buf(plaintext)));
  const sealed = new Uint8Array(MAGIC.length + iv.length + ct.length);
  sealed.set(MAGIC, 0);
  sealed.set(iv, MAGIC.length);
  sealed.set(ct, MAGIC.length + iv.length);
  return { key: bytesToHex(key), sealed };
}

export async function unseal(sealed: Uint8Array, key: Hex): Promise<Uint8Array> {
  for (let i = 0; i < MAGIC.length; i++) if (sealed[i] !== MAGIC[i]) throw new Error("Not a Sealed Arena blob (bad magic)");
  const iv = sealed.slice(MAGIC.length, MAGIC.length + 12);
  const ct = sealed.slice(MAGIC.length + 12);
  const k = await subtle().importKey("raw", buf(hexToBytes(key)), "AES-GCM", false, ["decrypt"]);
  return new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv: buf(iv) }, k, buf(ct)));
}
