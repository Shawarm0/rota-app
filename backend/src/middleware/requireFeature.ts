import type { RequestHandler } from "express";
import { AppError } from "../lib/errors.js";
import { hasFeature, NAMES, type Feature } from "../lib/features.js";

// Only for businesses whose plan includes this (or any one of these). Goes after authenticate.
export function requireFeature(...anyOf: Feature[]): RequestHandler {
  return (req, _res, next) => next(hasFeature(req, ...anyOf) ? undefined : new AppError(403, `Your plan doesn't include ${NAMES[anyOf[0]]}`, "NOT_IN_PLAN"));
}
