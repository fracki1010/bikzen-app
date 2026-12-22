import express, { type NextFunction, type Request, type Response } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { ApiError } from "./errors.js";
import { serviceRoutes } from "./routes/services.js";
import { supplyRoutes } from "./routes/supplies.js";
import { customerRoutes } from "./routes/customers.js";
import { bikeRoutes } from "./routes/bikes.js";
import { publicShareRoutes } from "./routes/publicShare.js";
import { superadminRoutes } from "./routes/superadmin.js";
import { salesRoutes } from "./routes/sales.js";
import { cashRoutes } from "./routes/cash.js";
import { photoRoutes } from "./routes/photos.js";
import type { PhotoStorage } from "./photos/cloudinary.js";
import { requireSuperadmin } from "./routes/guards.js";
import { isTenantActive, type TenantAuth } from "./repositories/tenantRepository.js";

// A shop member has tenantId and role. A platform superadmin has superadmin and may have neither.
export interface AuthUser {
  uid: string;
  // Shown next to what this user records, such as cash movements.
  name?: string;
  tenantId?: string;
  role?: "admin" | "staff";
  superadmin?: boolean;
}

export interface AppDeps {
  db: Firestore;
  // Firebase Auth admin operations, used to create the first admin of a new company.
  auth: TenantAuth;
  photos: PhotoStorage;
  // Resolves a bearer token to a user from custom claims.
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

// Shop routes need a member of an active company; a superadmin-only account is refused here.
function requireShopMember(db: Firestore) {
  return async (_req: Request, res: Response, next: NextFunction) => {
    const user = res.locals.user as AuthUser;
    if (!user.tenantId || !user.role) {
      next(new ApiError(403, "FORBIDDEN", "Shop member required"));
      return;
    }
    if (!(await isTenantActive(db, user.tenantId))) {
      next(new ApiError(403, "FORBIDDEN", "Company is inactive"));
      return;
    }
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
  app.use(
    "/api/superadmin",
    authenticate(deps.verifyToken),
    requireSuperadmin,
    superadminRoutes(deps.db, deps.auth),
  );
  app.use(
    "/api",
    authenticate(deps.verifyToken),
    requireShopMember(deps.db),
    serviceRoutes(deps.db),
    supplyRoutes(deps.db),
    customerRoutes(deps.db),
    bikeRoutes(deps.db),
    salesRoutes(deps.db),
    cashRoutes(deps.db),
    photoRoutes(deps.db, deps.photos),
  );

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
