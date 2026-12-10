import Joi from "joi";

export interface RegisterInput {
  email: string;
  name: string;
  password: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}

/** bcrypt only looks at the first 72 bytes, so longer passwords would be silently truncated. */
const BCRYPT_MAX_BYTES = 72;

const email = Joi.string().trim().lowercase().email().max(255).required();

const newPassword = Joi.string()
  .min(8)
  .custom((value: string, helpers) =>
    Buffer.byteLength(value, "utf8") > BCRYPT_MAX_BYTES ? helpers.error("password.tooLong") : value,
  )
  .messages({ "password.tooLong": `{{#label}} must not exceed ${BCRYPT_MAX_BYTES} bytes` })
  .required();

export const registerSchema = Joi.object<RegisterInput>({
  email,
  name: Joi.string().trim().min(1).max(100).required(),
  password: newPassword,
}).required();

export const loginSchema = Joi.object<LoginInput>({
  email,
  password: Joi.string().max(1024).required(),
}).required();

export const changePasswordSchema = Joi.object<ChangePasswordInput>({
  currentPassword: Joi.string().max(1024).required(),
  newPassword: newPassword
    .invalid(Joi.ref("currentPassword"))
    .messages({ "any.invalid": "{{#label}} must be different from the current password" }),
}).required();
