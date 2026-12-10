import bcrypt from "bcryptjs";

const DUMMY_PASSWORD = "timing-equalizer-not-a-real-password";

export class PasswordHasher {
  #dummyHash: Promise<string> | undefined;

  constructor(private readonly rounds: number) {}

  hash(plain: string): Promise<string> {
    return bcrypt.hash(plain, this.rounds);
  }

  verify(plain: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plain, hash);
  }

  /**
   * Burns the same amount of CPU as a real comparison. Used when the account does not exist,
   * so response time does not reveal which emails are registered.
   */
  async verifyAgainstDummy(plain: string): Promise<false> {
    this.#dummyHash ??= bcrypt.hash(DUMMY_PASSWORD, this.rounds);
    await bcrypt.compare(plain, await this.#dummyHash);
    return false;
  }
}
