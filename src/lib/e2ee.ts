// Standards-based End-to-End Encryption using browser Web Crypto API (ECDH P-256 + AES-GCM 256).
// Private keys stay exclusively inside the user's browser IndexedDB and are never sent to the server.

const DB_NAME = 'harbor_e2ee_keys';
const STORE_NAME = 'keys';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(key);
    req.onsuccess = () => resolve((req.result as T) ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export async function ensureKeyPair(userId: number): Promise<JsonWebKey | null> {
  if (!window.crypto?.subtle || !window.indexedDB) return null;
  const keyName = `ecdh_${userId}`;
  const existing = await idbGet<{ publicJwk: JsonWebKey; privateJwk: JsonWebKey }>(keyName);
  if (existing) return existing.publicJwk;

  const pair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey'],
  );
  const publicJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  await idbSet(keyName, { publicJwk, privateJwk });
  return publicJwk;
}

async function deriveSharedAesKey(userId: number, peerPublicJwk: Record<string, unknown>): Promise<CryptoKey | null> {
  if (!window.crypto?.subtle) return null;
  const stored = await idbGet<{ publicJwk: JsonWebKey; privateJwk: JsonWebKey }>(`ecdh_${userId}`);
  if (!stored) return null;

  const privateKey = await crypto.subtle.importKey(
    'jwk',
    stored.privateJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveKey'],
  );
  const peerPublicKey = await crypto.subtle.importKey(
    'jwk',
    peerPublicJwk as JsonWebKey,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );

  return crypto.subtle.deriveKey(
    { name: 'ECDH', public: peerPublicKey },
    privateKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptForPeer(
  userId: number,
  peerPublicJwk: Record<string, unknown>,
  plaintext: string,
): Promise<{ ciphertext: string; iv: string } | null> {
  try {
    const key = await deriveSharedAesKey(userId, peerPublicJwk);
    if (!key) return null;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(plaintext);
    const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
    return {
      ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
      iv: bytesToBase64(iv),
    };
  } catch {
    return null;
  }
}

export async function decryptFromPeer(
  userId: number,
  peerPublicJwk: Record<string, unknown>,
  ciphertext: string,
  ivB64: string,
): Promise<string | null> {
  try {
    const key = await deriveSharedAesKey(userId, peerPublicJwk);
    if (!key) return null;
    const iv = base64ToBytes(ivB64);
    const cipher = base64ToBytes(ciphertext);
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as unknown as BufferSource },
      key,
      cipher as unknown as BufferSource,
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    return null;
  }
}
