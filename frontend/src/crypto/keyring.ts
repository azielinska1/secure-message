import sodium from "libsodium-wrappers-sumo";
import { bytesToBase64, base64ToBytes } from "./encoding";
import { saveKeys, loadKeys } from "./keystore";

export type PublicKeys = {
  publicKeyX25519: string;
  publicKeyEd25519: string;
};

export type UnlockedKeys = {
  publicKeyX25519: Uint8Array;
  privateKeyX25519: Uint8Array;
  publicKeyEd25519: Uint8Array;
  privateKeyEd25519: Uint8Array;
};

async function initSodium() {
  await sodium.ready;
  return sodium;
}

async function deriveKek(password: string, salt: Uint8Array): Promise<Uint8Array> {
  const s = await initSodium();
  return s.crypto_pwhash(
    32,
    password,
    salt,
    s.crypto_pwhash_OPSLIMIT_MODERATE,
    s.crypto_pwhash_MEMLIMIT_MODERATE,
    s.crypto_pwhash_ALG_DEFAULT
  );
}

async function encryptPrivateKey(password: string, privateKey: Uint8Array, salt: Uint8Array) {
  const s = await initSodium();
  const kek = await deriveKek(password, salt);
  const nonce = s.randombytes_buf(s.crypto_aead_chacha20poly1305_ietf_NPUBBYTES);
  const ciphertext = s.crypto_aead_chacha20poly1305_ietf_encrypt(privateKey, null, null, nonce, kek);
  return {
    nonceB64: bytesToBase64(nonce),
    ciphertextB64: bytesToBase64(ciphertext)
  };
}

async function decryptPrivateKey(password: string, salt: Uint8Array, nonce: Uint8Array, ciphertext: Uint8Array) {
  const s = await initSodium();
  const kek = await deriveKek(password, salt);
  return s.crypto_aead_chacha20poly1305_ietf_decrypt(null, ciphertext, null, nonce, kek);
}

export async function generateAndStoreKeyPairs(username: string, password: string): Promise<PublicKeys> {
  const s = await initSodium();
  const salt = s.randombytes_buf(s.crypto_pwhash_SALTBYTES);
  const x25519 = s.crypto_box_keypair();
  const ed25519 = s.crypto_sign_keypair();

  const xEnc = await encryptPrivateKey(password, x25519.privateKey, salt);
  const eEnc = await encryptPrivateKey(password, ed25519.privateKey, salt);

  await saveKeys({
    username: username.toLowerCase(),
    saltB64: bytesToBase64(salt),
    x25519PublicB64: bytesToBase64(x25519.publicKey),
    x25519PrivateEncB64: xEnc.ciphertextB64,
    x25519PrivateNonceB64: xEnc.nonceB64,
    ed25519PublicB64: bytesToBase64(ed25519.publicKey),
    ed25519PrivateEncB64: eEnc.ciphertextB64,
    ed25519PrivateNonceB64: eEnc.nonceB64
  });

  return {
    publicKeyX25519: bytesToBase64(x25519.publicKey),
    publicKeyEd25519: bytesToBase64(ed25519.publicKey)
  };
}

export async function loadPublicKeys(username: string): Promise<PublicKeys | null> {
  const record = await loadKeys(username.toLowerCase());
  if (!record) {
    return null;
  }
  return {
    publicKeyX25519: record.x25519PublicB64,
    publicKeyEd25519: record.ed25519PublicB64
  };
}

export async function unlockKeyPairs(username: string, password: string): Promise<UnlockedKeys | null> {
  const record = await loadKeys(username.toLowerCase());
  if (!record) {
    return null;
  }
  const salt = base64ToBytes(record.saltB64);
  const xPrivate = await decryptPrivateKey(
    password,
    salt,
    base64ToBytes(record.x25519PrivateNonceB64),
    base64ToBytes(record.x25519PrivateEncB64)
  );
  const edPrivate = await decryptPrivateKey(
    password,
    salt,
    base64ToBytes(record.ed25519PrivateNonceB64),
    base64ToBytes(record.ed25519PrivateEncB64)
  );

  return {
    publicKeyX25519: base64ToBytes(record.x25519PublicB64),
    privateKeyX25519: xPrivate,
    publicKeyEd25519: base64ToBytes(record.ed25519PublicB64),
    privateKeyEd25519: edPrivate
  };
}
