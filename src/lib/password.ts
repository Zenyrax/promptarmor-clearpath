import "server-only";
import { hash, verify } from "@node-rs/argon2";

// argon2id with the library's default parameters.
export function hashPassword(password: string) {
  return hash(password);
}

let dummyHash: Promise<string> | undefined;

/**
 * Checks a password against a stored hash. When there is no stored hash (the
 * email is unknown) it still does a full verification against a throwaway
 * hash, so response time does not reveal which emails have accounts.
 */
export async function verifyPassword(
  storedHash: string | undefined,
  password: string,
) {
  if (!storedHash) {
    dummyHash ??= hash("placeholder-password-for-timing");
    await verify(await dummyHash, password).catch(() => false);
    return false;
  }
  try {
    return await verify(storedHash, password);
  } catch {
    return false;
  }
}
