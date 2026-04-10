import sodium from "libsodium-wrappers-sumo";
import { bytesToBase64, base64ToBytes } from "./encoding";

// Stały salt dla hashowania hasła przed wysłaniem do serwera
// (inny niż salt używany do szyfrowania kluczy lokalnych)
const CLIENT_HASH_SALT = "SecureMessenger-ClientHash-v1";

async function initSodium() {
  await sodium.ready;
  return sodium;
}

/**
 * Hashuje hasło po stronie klienta przed wysłaniem do serwera.
 * Serwer nigdy nie widzi oryginalnego hasła.
 * 
 * Używamy Argon2id z libsodium, który jest odporny na ataki GPU/ASIC.
 */
export async function hashPasswordForServer(password: string, username: string): Promise<string> {
  const s = await initSodium();
  
  // Tworzymy unikalny salt dla każdego użytkownika bazując na username
  // To zapewnia, że ten sam password dla różnych użytkowników da różne hashe
  const saltInput = `${CLIENT_HASH_SALT}:${username.toLowerCase()}`;
  const salt = s.crypto_generichash(s.crypto_pwhash_SALTBYTES, saltInput);
  
  // Hashujemy hasło używając Argon2id
  const hash = s.crypto_pwhash(
    32, // 256 bitów
    password,
    salt,
    s.crypto_pwhash_OPSLIMIT_MODERATE,
    s.crypto_pwhash_MEMLIMIT_MODERATE,
    s.crypto_pwhash_ALG_DEFAULT
  );
  
  // Zwracamy hash jako base64
  return bytesToBase64(hash);
}

/**
 * Sprawdza czy hasło spełnia wymagania bezpieczeństwa.
 * Te sprawdzenia są robione lokalnie, PRZED hashowaniem.
 */
export function validatePasswordStrength(password: string): { valid: boolean; error?: string } {
  if (password.length < 12) {
    return { valid: false, error: "Hasło musi mieć minimum 12 znaków" };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, error: "Hasło musi zawierać wielką literę" };
  }
  if (!/[a-z]/.test(password)) {
    return { valid: false, error: "Hasło musi zawierać małą literę" };
  }
  if (!/[0-9]/.test(password)) {
    return { valid: false, error: "Hasło musi zawierać cyfrę" };
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return { valid: false, error: "Hasło musi zawierać znak specjalny" };
  }
  return { valid: true };
}
