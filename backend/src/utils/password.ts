import { Algorithm, hash, verify } from '@node-rs/argon2';

let dummyHashPromise: Promise<string> | null = null;

function getDummyHash(): Promise<string> {
  if (!dummyHashPromise) {
    // Generated lazily once with identical Argon2id cost parameters to equalize
    // login response timing when an email address does not exist.
    dummyHashPromise = hash('timing-equalization-placeholder', {
      algorithm: Algorithm.Argon2id,
    });
  }
  return dummyHashPromise;
}

export async function hashPassword(plainPassword: string): Promise<string> {
  return hash(plainPassword, { algorithm: Algorithm.Argon2id });
}

export async function verifyPassword(passwordHash: string, plainPassword: string): Promise<boolean> {
  try {
    return await verify(passwordHash, plainPassword);
  } catch {
    return false;
  }
}

export async function verifyDummyPassword(plainPassword: string): Promise<void> {
  const dummyHash = await getDummyHash();
  await verifyPassword(dummyHash, plainPassword);
}
