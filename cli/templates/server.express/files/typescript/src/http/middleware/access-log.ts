import type { RequestHandler } from "express";

/**
 * One structured line per request when its response finishes (or the client
 * goes away first): method, path without the query string (queries can carry
 * tokens), status and duration, through the request's logger so the line
 * carries the request ID. 5xx log as errors, 4xx as warnings.
 */
export function accessLog(): RequestHandler {
  return (request, response, next) => {
    const started = process.hrtime.bigint();
    let logged = false;
    const log = (event: "finished" | "aborted") => {
      if (logged) return;
      logged = true;
      const fields = {
        method: request.method,
        path: request.originalUrl.split("?")[0],
        status: response.statusCode,
        durationMs: Number((process.hrtime.bigint() - started) / 1000n) / 1000,
        contentLength: Number(response.getHeader("content-length") ?? 0),
      };
      if (event === "aborted") {
        request.log.warn(fields, "request aborted by the client");
      } else if (response.statusCode >= 500) {
        request.log.error(fields, "request completed");
      } else if (response.statusCode >= 400) {
        request.log.warn(fields, "request completed");
      } else {
        request.log.info(fields, "request completed");
      }
    };
    response.on("finish", () => log("finished"));
    response.on("close", () => log(response.writableFinished ? "finished" : "aborted"));
    next();
  };
}
