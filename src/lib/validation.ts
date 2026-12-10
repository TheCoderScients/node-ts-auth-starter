import type Joi from "joi";
import { HttpError } from "./errors.js";

export interface FieldError {
  field: string;
  message: string;
}

/** Validates untrusted input and returns the converted value, or throws a 400 listing every problem. */
export function validate<T>(schema: Joi.AnySchema<T>, input: unknown): T {
  const { value, error } = schema.validate(input, { abortEarly: false });
  if (error) {
    const details: FieldError[] = error.details.map((detail) => ({
      field: detail.path.join("."),
      message: detail.message,
    }));
    throw new HttpError(400, "validation_error", "Request validation failed", details);
  }
  return value;
}
