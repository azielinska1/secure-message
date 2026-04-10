import sodium from "libsodium-wrappers-sumo";
import {
  base64ToBytes,
  bytesToBase64,
  bytesToHex,
  concatBytes,
  stringToBytes
} from "./encoding";
import { signPayload, verifySignature } from "./signatures";
import type { UnlockedKeys } from "./keyring";

export type RecipientKey = {
  recipientId: string;
  publicKeyX25519B64: string;
};

export type AttachmentEncrypted = {
  filenameEncB64: string;
  ciphertextB64: string;
  nonceB64: string;
  hashHex: string;
  sizeBytes: number;
};

export type MessagePackage = {
  ciphertextB64: string;
  nonceB64: string;
  signatureB64: string;
  recipients: { recipientId: string; envelopeB64: string }[];
  attachments: AttachmentEncrypted[];
};

type EnvelopeInfo = {
  recipientId: string;
  envelopeBytes: Uint8Array;
};

async function hashStateUpdate(state: any, data: Uint8Array): Promise<void> {
  await sodium.ready;
  const length = new Uint8Array(4);
  const view = new DataView(length.buffer);
  view.setUint32(0, data.length, false);
  sodium.crypto_generichash_update(state, length);
  sodium.crypto_generichash_update(state, data);
}

async function buildDigest(
  ciphertext: Uint8Array,
  nonce: Uint8Array,
  attachmentHashes: string[],
  envelopes: EnvelopeInfo[]
): Promise<Uint8Array> {
  await sodium.ready;
  const state = sodium.crypto_generichash_init(null, 32);
  await hashStateUpdate(state, ciphertext);
  await hashStateUpdate(state, nonce);
  for (const hash of attachmentHashes) {
    await hashStateUpdate(state, stringToBytes(hash));
  }
  const sorted = envelopes.sort((a, b) => a.recipientId.localeCompare(b.recipientId));
  for (const env of sorted) {
    await hashStateUpdate(state, env.envelopeBytes);
  }
  return sodium.crypto_generichash_final(state, 32);
}

export async function encryptMessage(
  plaintext: string,
  attachments: File[],
  senderKeys: UnlockedKeys,
  recipients: RecipientKey[]
): Promise<MessagePackage> {
  await sodium.ready;
  const messageKey = sodium.randombytes_buf(32);
  const nonce = sodium.randombytes_buf(sodium.crypto_aead_chacha20poly1305_ietf_NPUBBYTES);
  const ciphertext = sodium.crypto_aead_chacha20poly1305_ietf_encrypt(
    stringToBytes(plaintext),
    null,
    null,
    nonce,
    messageKey
  );

  const attachmentsEncrypted: AttachmentEncrypted[] = [];
  const attachmentHashes: string[] = [];
  for (let i = 0; i < attachments.length; i += 1) {
    const file = attachments[i];
    const buffer = new Uint8Array(await file.arrayBuffer());
    const subkey = sodium.crypto_kdf_derive_from_key(32, i + 1, "ATTACH01", messageKey);
    const nameNonce = sodium.randombytes_buf(sodium.crypto_aead_chacha20poly1305_ietf_NPUBBYTES);
    const nameCipher = sodium.crypto_aead_chacha20poly1305_ietf_encrypt(
      stringToBytes(file.name),
      null,
      null,
      nameNonce,
      subkey
    );
    const attNonce = sodium.randombytes_buf(sodium.crypto_aead_chacha20poly1305_ietf_NPUBBYTES);
    const attCiphertext = sodium.crypto_aead_chacha20poly1305_ietf_encrypt(buffer, null, null, attNonce, subkey);
    const hash = sodium.crypto_generichash(32, attCiphertext);

    attachmentsEncrypted.push({
      filenameEncB64: bytesToBase64(concatBytes([nameNonce, nameCipher])),
      ciphertextB64: bytesToBase64(attCiphertext),
      nonceB64: bytesToBase64(attNonce),
      hashHex: bytesToHex(hash),
      sizeBytes: file.size
    });
    attachmentHashes.push(bytesToHex(hash));
  }

  const envelopeInfos: EnvelopeInfo[] = [];
  const recipientPayload = recipients.map((recipient) => {
    const recipientPublic = base64ToBytes(recipient.publicKeyX25519B64);
    const shared = sodium.crypto_scalarmult(senderKeys.privateKeyX25519, recipientPublic);
    const wrapKey = sodium.crypto_generichash(32, shared);
    const envNonce = sodium.randombytes_buf(sodium.crypto_aead_chacha20poly1305_ietf_NPUBBYTES);
    const envCipher = sodium.crypto_aead_chacha20poly1305_ietf_encrypt(messageKey, null, null, envNonce, wrapKey);
    const envelopeBytes = concatBytes([envNonce, envCipher]);
    envelopeInfos.push({ recipientId: recipient.recipientId, envelopeBytes });
    return { recipientId: recipient.recipientId, envelopeB64: bytesToBase64(envelopeBytes) };
  });

  const digest = await buildDigest(ciphertext, nonce, attachmentHashes, envelopeInfos);
  const signatureB64 = await signPayload(digest, senderKeys.privateKeyEd25519);

  return {
    ciphertextB64: bytesToBase64(ciphertext),
    nonceB64: bytesToBase64(nonce),
    signatureB64,
    recipients: recipientPayload,
    attachments: attachmentsEncrypted
  };
}

export async function decryptMessage(
  ciphertextB64: string,
  nonceB64: string,
  envelopeB64: string,
  attachments: { id: string; filename_enc: string; nonce: string; hash: string; size_bytes: number }[],
  signatureB64: string,
  senderPublicEd25519B64: string,
  senderPublicX25519B64: string,
  recipientKeys: UnlockedKeys,
  recipientId: string
): Promise<{ plaintext: string; verified: boolean; messageKey: Uint8Array }> {
  await sodium.ready;
  const ciphertext = base64ToBytes(ciphertextB64);
  const nonce = base64ToBytes(nonceB64);
  const envelopeBytes = base64ToBytes(envelopeB64);
  const envNonce = envelopeBytes.slice(0, sodium.crypto_aead_chacha20poly1305_ietf_NPUBBYTES);
  const envCipher = envelopeBytes.slice(sodium.crypto_aead_chacha20poly1305_ietf_NPUBBYTES);

  const senderPublicX25519 = base64ToBytes(senderPublicX25519B64);
  const shared = sodium.crypto_scalarmult(recipientKeys.privateKeyX25519, senderPublicX25519);
  const wrapKey = sodium.crypto_generichash(32, shared);
  const messageKey = sodium.crypto_aead_chacha20poly1305_ietf_decrypt(null, envCipher, null, envNonce, wrapKey);

  const plaintextBytes = sodium.crypto_aead_chacha20poly1305_ietf_decrypt(null, ciphertext, null, nonce, messageKey);
  const plaintext = new TextDecoder().decode(plaintextBytes);

  const attachmentHashes = attachments.map((att) => att.hash);
  const digest = await buildDigest(ciphertext, nonce, attachmentHashes, [
    { recipientId, envelopeBytes }
  ]);
  const verified = await verifySignature(digest, signatureB64, base64ToBytes(senderPublicEd25519B64));

  return { plaintext, verified, messageKey };
}

export async function decryptAttachment(
  ciphertextB64: string,
  nonceB64: string,
  filenameEncB64: string,
  messageKey: Uint8Array,
  index: number
): Promise<{ filename: string; data: Uint8Array }> {
  await sodium.ready;
  const ciphertext = base64ToBytes(ciphertextB64);
  const nonce = base64ToBytes(nonceB64);
  const filenameEnc = base64ToBytes(filenameEncB64);
  const subkey = sodium.crypto_kdf_derive_from_key(32, index + 1, "ATTACH01", messageKey);
  const filenameNonce = filenameEnc.slice(0, sodium.crypto_aead_chacha20poly1305_ietf_NPUBBYTES);
  const filenameCipher = filenameEnc.slice(sodium.crypto_aead_chacha20poly1305_ietf_NPUBBYTES);
  const filenameBytes = sodium.crypto_aead_chacha20poly1305_ietf_decrypt(
    null,
    filenameCipher,
    null,
    filenameNonce,
    subkey
  );
  const data = sodium.crypto_aead_chacha20poly1305_ietf_decrypt(null, ciphertext, null, nonce, subkey);
  return { filename: new TextDecoder().decode(filenameBytes), data };
}
