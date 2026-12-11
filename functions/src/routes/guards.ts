import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../errors.js";

export function requireAdmin(_req: Request, res: Response, next: NextFunction) {
  if (res.locals.user?.role !== "admin") {
    next(new ApiError(403, "FORBIDDEN", "Admin role required"));
    return;
  }
  next();
}
