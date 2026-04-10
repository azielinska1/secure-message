import sodium from "libsodium-wrappers-sumo";
import { bytesToBase64, base64ToBytes } from "./encoding";

export async function signPayload(payload: Uint8Array, privateKey: Uint8Array): Promise<string> {
  await sodium.ready;
  const signature = sodium.crypto_sign_detached(payload, privateKey);
  return bytesToBase64(signature);
}

export async function verifySignature(
  payload: Uint8Array,
  signatureB64: string,
  publicKey: Uint8Array
): Promise<boolean> {
  await sodium.ready;
  const signature = base64ToBytes(signatureB64);
  return sodium.crypto_sign_verify_detached(signature, payload, publicKey);
}
