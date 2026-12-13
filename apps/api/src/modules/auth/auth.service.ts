import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import {
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
  type AdminCreateUserRequest,
  type ApiEnv,
  type AuthTokenPayload,
  type LoginRequest,
  type RegisterRequest,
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
  createUser?: (input: {
    email: string;
    name: string;
    passwordHash: string;
    role: UserRole;
  }) => Promise<AuthUserRecord>;
  listAll?: () => Promise<UserPublic[]>;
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

  /**
   * Public account registration: strictly assigns `requester` role in code so
   * callers cannot self-escalate privileges.
   */
  async register(
    input: RegisterRequest,
    requestId: string,
  ): Promise<{ user: UserPublic; token: string }> {
    const created = await this.createAccountWithRole(
      { ...input, role: 'requester' },
      null,
      'requester',
      'auth.register',
      requestId,
    );
    const payload: AuthTokenPayload = {
      sub: created.id,
      email: created.email,
      role: created.role,
      name: created.name,
    };
    const token = jwt.sign(payload, this.env.JWT_SECRET, {
      expiresIn: this.env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    });
    return { user: mapUserPublic(created), token };
  }

  async createUserByAdmin(
    actor: { userId: string; role: UserRole },
    input: AdminCreateUserRequest,
    requestId: string,
  ): Promise<UserPublic> {
    if (actor.role !== 'admin') {
      throw new ForbiddenError('Only admins can provision role accounts');
    }
    const created = await this.createAccountWithRole(
      input,
      actor.userId,
      actor.role,
      'users.created',
      requestId,
    );
    return mapUserPublic(created);
  }

  async listUsers(): Promise<UserPublic[]> {
    if (!this.usersStore.listAll) {
      return [];
    }
    return this.usersStore.listAll();
  }

  private async createAccountWithRole(
    input: { name: string; email: string; password: string; role: UserRole },
    actorId: string | null,
    actorRole: string,
    eventType: string,
    requestId: string,
  ): Promise<AuthUserRecord> {
    if (!this.usersStore.createUser) {
      throw new Error('User creation store not configured');
    }
    const existing = await this.usersStore.findByEmail(input.email.toLowerCase());
    if (existing) {
      throw new ConflictError('An account with this email already exists');
    }
    const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
    const created = await this.usersStore.createUser({
      email: input.email.toLowerCase(),
      name: input.name,
      passwordHash,
      role: input.role,
    });
    await this.auditWriter.append({
      actorId: actorId ?? created.id,
      actorRole,
      eventType,
      entityType: 'user',
      entityId: created.id,
      requestId,
    });
    return created;
  }
}
