import express from "express";
import { onRequest } from "firebase-functions/v2/https";

// Express app served as one Cloud Function. Routes arrive with T004–T010.
const app = express();

app.use(express.json());

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

export const api = onRequest(app);
