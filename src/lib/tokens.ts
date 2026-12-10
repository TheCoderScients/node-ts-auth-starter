import jwt from "jsonwebtoken";

export interface TokenClaims {
  userId: number;
  tokenVersion: number;
}

/**
 * Short-lived HS256 access tokens. The `ver` claim must match the user's current token version,
 * so bumping the version (e.g. on password change) revokes every token issued before it.
 */
export class TokenService {
  constructor(
    private readonly secret: string,
    readonly expiresInSeconds: number,
  ) {}

  sign(claims: TokenClaims): string {
    return jwt.sign({ ver: claims.tokenVersion }, this.secret, {
      algorithm: "HS256",
      subject: String(claims.userId),
      expiresIn: this.expiresInSeconds,
    });
  }

  /** Returns the claims of a valid token, or null for anything expired, forged or malformed. */
  verify(token: string): TokenClaims | null {
    let payload: string | jwt.JwtPayload;
    try {
      payload = jwt.verify(token, this.secret, { algorithms: ["HS256"] });
    } catch {
      return null;
    }
    if (typeof payload === "string") return null;

    const userId = Number(payload.sub);
    const tokenVersion: unknown = payload.ver;
    if (!Number.isSafeInteger(userId) || userId <= 0) return null;
    if (typeof tokenVersion !== "number" || !Number.isInteger(tokenVersion)) return null;
    return { userId, tokenVersion };
  }
}
