import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { users, type User } from '../db/schema.js';
import { ApiError } from '../errors.js';
import { hashPassword, verifyPassword } from './password.js';

export type PublicUser = Pick<User, 'id' | 'email' | 'name' | 'role'>;

export const toPublicUser = ({ id, email, name, role }: User): PublicUser => ({ id, email, name, role });

// Checked when the email is unknown, so response time doesn't reveal which emails exist.
const decoyHash = hashPassword('no account uses this password');

export async function signup(db: Db, input: { email: string; password: string; name: string }): Promise<User> {
  const passwordHash = await hashPassword(input.password);
  const [user] = await db
    .insert(users)
    .values({ email: input.email, name: input.name, passwordHash })
    .onConflictDoNothing({ target: users.email })
    .returning();
  if (!user) throw new ApiError(409, 'email_taken', 'An account with this email already exists.');
  return user;
}

export async function login(db: Db, input: { email: string; password: string }): Promise<User> {
  const [user] = await db.select().from(users).where(eq(users.email, input.email));
  const matches = await verifyPassword(input.password, user?.passwordHash ?? (await decoyHash));
  if (!user || !matches) throw new ApiError(401, 'invalid_credentials', 'Email or password is incorrect.');
  return user;
}

export async function findUser(db: Db, id: string): Promise<User | undefined> {
  const [user] = await db.select().from(users).where(eq(users.id, id));
  return user;
}

/** Creates the admin account from configuration, or restores its role and password. */
export async function ensureAdmin(db: Db, email: string, password: string) {
  const passwordHash = await hashPassword(password);
  await db
    .insert(users)
    .values({ email: email.toLowerCase(), name: 'Admin', passwordHash, role: 'admin' })
    .onConflictDoUpdate({ target: users.email, set: { passwordHash, role: 'admin' } });
}
