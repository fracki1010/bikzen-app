import express, { type NextFunction, type Request, type Response } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { ApiError } from "./errors.js";
import { serviceRoutes } from "./routes/services.js";
import { supplyRoutes } from "./routes/supplies.js";
import { customerRoutes } from "./routes/customers.js";
import { bikeRoutes } from "./routes/bikes.js";
import { publicShareRoutes } from "./routes/publicShare.js";

export interface AuthUser {
  uid: string;
  tenantId: string;
  role: "admin" | "staff";
}

export interface AppDeps {
  db: Firestore;
  // Resolves a bearer token to a user with tenantId and role from custom claims.
  // Returns null when the token is missing or invalid.
  verifyToken: (token: string) => Promise<AuthUser | null>;
}

function authenticate(verifyToken: AppDeps["verifyToken"]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const header = req.headers.authorization ?? "";
    const token = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
    const user = token ? await verifyToken(token) : null;
    if (!user) {
      next(new ApiError(401, "UNAUTHORIZED", "Valid token required"));
      return;
    }
    res.locals.user = user;
    next();
  };
}

export function createApp(deps: AppDeps) {
  const app = express();
  app.use(express.json());

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.use("/api", publicShareRoutes(deps.db));
  app.use("/api", authenticate(deps.verifyToken), serviceRoutes(deps.db), supplyRoutes(deps.db), customerRoutes(deps.db), bikeRoutes(deps.db));

  // Public error envelope: { code, message }. Unknown errors never leak details.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ApiError) {
      res.status(err.status).json({ code: err.code, message: err.message });
      return;
    }
    if (err instanceof SyntaxError && "body" in err) {
      res.status(400).json({ code: "VALIDATION", message: "Malformed JSON body" });
      return;
    }
    console.error(err);
    res.status(500).json({ code: "INTERNAL", message: "Internal error" });
  });

  return app;
}
