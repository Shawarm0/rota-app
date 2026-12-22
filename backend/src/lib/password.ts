import bcrypt from "bcrypt";

const SALT_ROUNDS = 12;

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, SALT_ROUNDS);
}

// Compared against when there's no such account, so a sign-in takes as long either way and
// the timing doesn't give away which emails have one
const NO_ACCOUNT = bcrypt.hash("no account has this password", SALT_ROUNDS);
export async function verifyNoAccount(plain: string) {
  await bcrypt.compare(plain, await NO_ACCOUNT);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}
