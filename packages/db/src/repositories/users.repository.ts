import { desc, eq } from 'drizzle-orm';
import { ConflictError, type UserPublic, type UserRole } from '@resolveai/shared';
import type { DatabaseClient } from '../client.js';
import { users } from '../schema/index.js';

export type UserRecord = typeof users.$inferSelect;

export interface CreateUserInput {
  email: string;
  name: string;
  passwordHash: string;
  role: UserRole;
}

export function toUserPublic(record: UserRecord): UserPublic {
  return {
    id: record.id,
    email: record.email,
    name: record.name,
    role: record.role,
    isActive: record.isActive,
    createdAt: record.createdAt.toISOString(),
  };
}

export class UsersRepository {
  constructor(private readonly db: DatabaseClient) {}

  async findByEmail(email: string): Promise<UserRecord | null> {
    const [row] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, email.toLowerCase()))
      .limit(1);
    return row ?? null;
  }

  async findById(id: string): Promise<UserRecord | null> {
    const [row] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    return row ?? null;
  }

  async createIfNotExists(input: CreateUserInput): Promise<UserRecord> {
    const normalizedEmail = input.email.toLowerCase();
    await this.db
      .insert(users)
      .values({
        email: normalizedEmail,
        name: input.name,
        passwordHash: input.passwordHash,
        role: input.role,
      })
      .onConflictDoNothing({ target: users.email });

    const existing = await this.findByEmail(normalizedEmail);
    if (!existing) {
      throw new Error(`Failed to create or load user ${normalizedEmail}`);
    }
    return existing;
  }

  async createUser(input: CreateUserInput): Promise<UserRecord> {
    const normalizedEmail = input.email.toLowerCase();
    const existing = await this.findByEmail(normalizedEmail);
    if (existing) {
      throw new ConflictError('An account with this email already exists');
    }

    const [created] = await this.db
      .insert(users)
      .values({
        email: normalizedEmail,
        name: input.name,
        passwordHash: input.passwordHash,
        role: input.role,
      })
      .returning();

    if (!created) {
      throw new Error(`Failed to create user ${normalizedEmail}`);
    }
    return created;
  }

  async listAll(): Promise<UserPublic[]> {
    const rows = await this.db.select().from(users).orderBy(desc(users.createdAt));
    return rows.map(toUserPublic);
  }
}
