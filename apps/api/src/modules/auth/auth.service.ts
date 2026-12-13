import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import {
  UnauthorizedError,
  type ApiEnv,
  type AuthTokenPayload,
  type LoginRequest,
  type UserPublic,
  type UserRole,
} from '@resolveai/shared';

export interface AuthUserRecord {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role: UserRole;
  isActive: boolean;
  createdAt: Date;
}

export interface AuthUsersStore {
  findByEmail: (email: string) => Promise<AuthUserRecord | null>;
  findById: (id: string) => Promise<AuthUserRecord | null>;
}

export interface AuthAuditWriter {
  append: (input: {
    actorId: string;
    actorRole: string;
    eventType: string;
    entityType: string;
    entityId: string;
    requestId?: string | null;
  }) => Promise<unknown>;
}

function mapUserPublic(record: AuthUserRecord): UserPublic {
  return {
    id: record.id,
    email: record.email,
    name: record.name,
    role: record.role,
    isActive: record.isActive,
    createdAt: record.createdAt.toISOString(),
  };
}

export class AuthService {
  constructor(
    private readonly env: ApiEnv,
    private readonly usersStore: AuthUsersStore,
    private readonly auditWriter: AuthAuditWriter,
  ) {}

  async login(
    input: LoginRequest,
    requestId: string,
  ): Promise<{ user: UserPublic; token: string }> {
    const user = await this.usersStore.findByEmail(input.email.toLowerCase());
    if (!user || !user.isActive) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const passwordValid = await argon2.verify(user.passwordHash, input.password);
    if (!passwordValid) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const payload: AuthTokenPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
    };

    const token = jwt.sign(payload, this.env.JWT_SECRET, {
      expiresIn: this.env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    });

    await this.auditWriter.append({
      actorId: user.id,
      actorRole: user.role,
      eventType: 'auth.login',
      entityType: 'user',
      entityId: user.id,
      requestId,
    });

    return {
      user: mapUserPublic(user),
      token,
    };
  }

  async getCurrentUser(userId: string): Promise<UserPublic> {
    const user = await this.usersStore.findById(userId);
    if (!user || !user.isActive) {
      throw new UnauthorizedError('Authenticated user is no longer active');
    }
    return mapUserPublic(user);
  }
}
