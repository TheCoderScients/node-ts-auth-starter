import type { ErrorRequestHandler, RequestHandler } from "express";
import { HttpError } from "../lib/errors.js";

export type Logger = Pick<Console, "error">;

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({ error: { code: "not_found", message: `Route ${req.method} ${req.path} not found` } });
};

/** Single place that turns errors into JSON. Unknown errors are logged but never echoed to the client. */
export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, _req, res, _next) => {
    if (error instanceof HttpError) {
      if (error.headers) res.set(error.headers);
      res.status(error.status).json({
        error: {
          code: error.code,
          message: error.message,
          ...(error.details === undefined ? {} : { details: error.details }),
        },
      });
      return;
    }

    const bodyParserType = (error as { type?: unknown } | null)?.type;
    if (bodyParserType === "entity.parse.failed") {
      res.status(400).json({ error: { code: "invalid_json", message: "Request body is not valid JSON" } });
      return;
    }
    if (bodyParserType === "entity.too.large") {
      res.status(413).json({ error: { code: "payload_too_large", message: "Request body is too large" } });
      return;
    }

    logger.error(error);
    res.status(500).json({ error: { code: "internal_error", message: "Something went wrong" } });
  };
}
