import {
  DuplicateEmailError,
  toPublicUser,
  type PublicUser,
  type User,
  type UserRepository,
} from "../../domain/types.js";
import { HttpError, conflict, invalidCredentials, tooManyRequests, unauthorized } from "../../lib/errors.js";
import type { PasswordHasher } from "../../lib/password.js";
import type { FailedAttemptLimiter } from "../../lib/rateLimiter.js";
import type { TokenService } from "../../lib/tokens.js";
import type { ChangePasswordInput, LoginInput, RegisterInput } from "./auth.schemas.js";

export interface AuthResult {
  user: PublicUser;
  accessToken: string;
  tokenType: "Bearer";
  expiresIn: number;
}

export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly passwords: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly loginLimiter: FailedAttemptLimiter,
  ) {}

  async register(input: RegisterInput): Promise<AuthResult> {
    const passwordHash = await this.passwords.hash(input.password);
    try {
      const user = await this.users.create({ email: input.email, name: input.name, passwordHash });
      return this.#issueToken(user);
    } catch (error) {
      if (error instanceof DuplicateEmailError) throw conflict("Email is already registered");
      throw error;
    }
  }

  async login({ email, password }: LoginInput): Promise<AuthResult> {
    const waitSeconds = this.loginLimiter.retryAfterSeconds(email);
    if (waitSeconds > 0) throw tooManyRequests(waitSeconds);

    const user = await this.users.findByEmail(email);
    const passwordMatches = user
      ? await this.passwords.verify(password, user.passwordHash)
      : await this.passwords.verifyAgainstDummy(password);

    if (!user || !passwordMatches) {
      this.loginLimiter.recordFailure(email);
      throw invalidCredentials();
    }
    this.loginLimiter.reset(email);
    return this.#issueToken(user);
  }

  /** Changing the password bumps the token version, which logs out every other session. */
  async changePassword(userId: number, input: ChangePasswordInput): Promise<AuthResult> {
    const user = await this.users.findById(userId);
    if (!user) throw unauthorized();
    if (!(await this.passwords.verify(input.currentPassword, user.passwordHash))) {
      throw new HttpError(400, "invalid_current_password", "Current password is incorrect");
    }
    const updated = await this.users.updatePassword(userId, await this.passwords.hash(input.newPassword));
    if (!updated) throw unauthorized();
    return this.#issueToken(updated);
  }

  /** Resolves an Authorization header to the current user, rejecting revoked or stale tokens. */
  async authenticate(authorizationHeader: string | undefined): Promise<PublicUser> {
    const token = /^Bearer (\S+)$/i.exec(authorizationHeader ?? "")?.[1];
    if (!token) throw unauthorized();

    const claims = this.tokens.verify(token);
    const user = claims ? await this.users.findById(claims.userId) : null;
    if (!claims || user?.tokenVersion !== claims.tokenVersion) {
      throw unauthorized("Invalid or expired token");
    }
    return toPublicUser(user);
  }

  #issueToken(user: User): AuthResult {
    return {
      user: toPublicUser(user),
      accessToken: this.tokens.sign({ userId: user.id, tokenVersion: user.tokenVersion }),
      tokenType: "Bearer",
      expiresIn: this.tokens.expiresInSeconds,
    };
  }
}
