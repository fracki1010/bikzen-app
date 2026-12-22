import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../errors.js";
import type { Actor } from "../repositories/cashTimeline.js";

// The signed-in user, as stored with what they record. Comes from the verified token, never from the request body.
export function actorOf(res: Response): Actor {
  return { uid: res.locals.user.uid, name: res.locals.user.name ?? null };
}

export function requireAdmin(_req: Request, res: Response, next: NextFunction) {
  if (res.locals.user?.role !== "admin") {
    next(new ApiError(403, "FORBIDDEN", "Admin role required"));
    return;
  }
  next();
}

export function requireSuperadmin(_req: Request, res: Response, next: NextFunction) {
  if (res.locals.user?.superadmin !== true) {
    next(new ApiError(403, "FORBIDDEN", "Superadmin role required"));
    return;
  }
  next();
}
