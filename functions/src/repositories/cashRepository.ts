import type { DocumentData, Firestore, Query } from "firebase-admin/firestore";
import { ApiError } from "../errors.js";
import { type Actor, cashTimeline, type CashTimelineRow, totalsByMethod } from "./cashTimeline.js";
import { cashCentsOf, MIXED, partsOf } from "./paymentParts.js";

export interface CashSession {
  id: string;
  status: "open" | "closed";
  openedAt: string;
  openingCents: number;
  closedAt: string | null;
  countedCents: number | null;
  expectedCents: number | null;
  differenceCents: number | null;
}

// Cash that should be in the drawer: opening + cash sales + cash customer payments − expenses paid from it
// + the net of manual adjustments (ingresos menos egresos de ajuste).
export function expectedCashCents(
  openingCents: number,
  cashSalesCents: number,
  cashPaymentsCents: number,
  expensesCents: number,
  adjustmentsNetCents: number,
): number {
  return openingCents + cashSalesCents + cashPaymentsCents - expensesCents + adjustmentsNetCents;
}

// Only one cash session may be open per company. Checked inside the transaction so two
// simultaneous openings cannot both succeed.
export async function openCashSession(db: Firestore, tenantId: string, openingCents: number): Promise<{ id: string }> {
  const sessions = db.collection(`tenants/${tenantId}/cashSessions`);
  const ref = sessions.doc();
  await db.runTransaction(async (tx) => {
    const open = await tx.get(sessions.where("status", "==", "open").limit(1));
    if (!open.empty) throw new ApiError(409, "CASH_ALREADY_OPEN", "A cash session is already open");
    tx.set(ref, {
      status: "open",
      openedAt: new Date().toISOString(),
      openingCents,
      closedAt: null,
      countedCents: null,
      expectedCents: null,
      differenceCents: null,
      tenantId,
    });
  });
  return { id: ref.id };
}

// Cash received from sales in a session. Only the cash part of a sale counts toward the drawer.
async function cashSalesFor(db: Firestore, tenantId: string, sessionId: string, tx?: FirebaseTx): Promise<number> {
  const query = db
    .collection(`tenants/${tenantId}/sales`)
    .where("cashSessionId", "==", sessionId)
    .where("paymentMethod", "in", ["cash", MIXED]);
  const snap = tx ? await tx.get(query) : await query.get();
  return snap.docs.reduce((sum, doc) => sum + cashCentsOf(doc.data()), 0);
}

type FirebaseTx = Parameters<Parameters<Firestore["runTransaction"]>[0]>[0];

// Cash received on customer accounts during a session. Transfers and Mercado Pago never enter the drawer.
async function cashPaymentsFor(db: Firestore, tenantId: string, sessionId: string, tx?: FirebaseTx): Promise<number> {
  const query = db
    .collection(`tenants/${tenantId}/customerPayments`)
    .where("cashSessionId", "==", sessionId)
    .where("method", "==", "cash");
  const snap = tx ? await tx.get(query) : await query.get();
  return snap.docs.reduce((sum, doc) => sum + (doc.data().amountCents as number), 0);
}

// Expenses paid from a session, such as purchases paid from the drawer. Other movement types are not subtracted.
async function cashExpensesFor(db: Firestore, tenantId: string, sessionId: string, tx?: FirebaseTx): Promise<number> {
  const query = db
    .collection(`tenants/${tenantId}/cashMovements`)
    .where("cashSessionId", "==", sessionId)
    .where("type", "==", "expense");
  const snap = tx ? await tx.get(query) : await query.get();
  return snap.docs.reduce((sum, doc) => sum + (doc.data().amountCents as number), 0);
}

// Manual adjustments of a session, signed: "in" adds to the drawer, "out" takes from it.
async function cashAdjustmentsNetFor(db: Firestore, tenantId: string, sessionId: string, tx?: FirebaseTx): Promise<number> {
  const query = db
    .collection(`tenants/${tenantId}/cashMovements`)
    .where("cashSessionId", "==", sessionId)
    .where("type", "==", "adjustment");
  const snap = tx ? await tx.get(query) : await query.get();
  return snap.docs.reduce((sum, doc) => {
    const cents = doc.data().amountCents as number;
    return sum + (doc.data().direction === "in" ? cents : -cents);
  }, 0);
}

// The open session id, or null. Used inside purchase transactions, where a missing session is not an error.
export async function findOpenCashSessionId(tx: FirebaseTx, db: Firestore, tenantId: string): Promise<string | null> {
  const open = await tx.get(db.collection(`tenants/${tenantId}/cashSessions`).where("status", "==", "open").limit(1));
  return open.docs[0]?.id ?? null;
}

export async function currentCashSession(
  db: Firestore,
  tenantId: string,
): Promise<{
  session: CashSession;
  cashSalesCents: number;
  cashPaymentsCents: number;
  expensesCents: number;
  adjustmentsCents: number;
  expectedCents: number;
} | null> {
  const open = await db.collection(`tenants/${tenantId}/cashSessions`).where("status", "==", "open").limit(1).get();
  if (open.empty) return null;
  const doc = open.docs[0];
  if (!doc) return null;
  const data = doc.data();
  const cashSalesCents = await cashSalesFor(db, tenantId, doc.id);
  const cashPaymentsCents = await cashPaymentsFor(db, tenantId, doc.id);
  const expensesCents = await cashExpensesFor(db, tenantId, doc.id);
  const adjustmentsCents = await cashAdjustmentsNetFor(db, tenantId, doc.id);
  return {
    session: toSession(doc.id, data),
    cashSalesCents,
    cashPaymentsCents,
    expensesCents,
    adjustmentsCents,
    expectedCents: expectedCashCents(
      data.openingCents as number,
      cashSalesCents,
      cashPaymentsCents,
      expensesCents,
      adjustmentsCents,
    ),
  };
}

// Closes the open session with the amount actually counted. The difference is counted minus expected.
export async function closeCashSession(db: Firestore, tenantId: string, countedCents: number): Promise<CashSession> {
  const sessions = db.collection(`tenants/${tenantId}/cashSessions`);
  return db.runTransaction(async (tx) => {
    const open = await tx.get(sessions.where("status", "==", "open").limit(1));
    if (open.empty) throw new ApiError(409, "CASH_CLOSED", "There is no open cash session");
    const doc = open.docs[0];
    if (!doc) throw new ApiError(409, "CASH_CLOSED", "There is no open cash session");
    const data = doc.data();
    const cashSalesCents = await cashSalesFor(db, tenantId, doc.id, tx);
    const cashPaymentsCents = await cashPaymentsFor(db, tenantId, doc.id, tx);
    const expensesCents = await cashExpensesFor(db, tenantId, doc.id, tx);
    const adjustmentsCents = await cashAdjustmentsNetFor(db, tenantId, doc.id, tx);
    const expectedCents = expectedCashCents(
      data.openingCents as number,
      cashSalesCents,
      cashPaymentsCents,
      expensesCents,
      adjustmentsCents,
    );
    const closedAt = new Date().toISOString();
    const patch = {
      status: "closed" as const,
      closedAt,
      countedCents,
      expectedCents,
      differenceCents: countedCents - expectedCents,
    };
    tx.update(doc.ref, patch);
    return toSession(doc.id, { ...data, ...patch });
  });
}

export async function requireOpenCashSession(tx: FirebaseTx, db: Firestore, tenantId: string): Promise<string> {
  const open = await tx.get(db.collection(`tenants/${tenantId}/cashSessions`).where("status", "==", "open").limit(1));
  const doc = open.docs[0];
  if (!doc) throw new ApiError(409, "CASH_CLOSED", "Open the cash session before selling or collecting");
  return doc.id;
}

function toSession(id: string, data: DocumentData): CashSession {
  return {
    id,
    status: data.status,
    openedAt: data.openedAt,
    openingCents: data.openingCents,
    closedAt: data.closedAt ?? null,
    countedCents: data.countedCents ?? null,
    expectedCents: data.expectedCents ?? null,
    differenceCents: data.differenceCents ?? null,
  };
}

export interface PendingExpense {
  id: string;
  amountCents: number;
  createdAt: string;
  supplyMovementId: string | null;
}

// Expenses recorded while no cash session was open. They count toward a session only once assigned.
export async function listPendingExpenses(db: Firestore, tenantId: string): Promise<PendingExpense[]> {
  const snap = await db.collection(`tenants/${tenantId}/cashMovements`).where("status", "==", "pending").get();
  return snap.docs
    .map((doc) => ({
      id: doc.id,
      amountCents: doc.data().amountCents as number,
      createdAt: doc.data().createdAt as string,
      supplyMovementId: (doc.data().supplyMovementId as string | undefined) ?? null,
    }))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

// Attaches a pending expense to the open session. Only the open session receives it; closed ones are final.
export async function assignPendingExpense(db: Firestore, tenantId: string, expenseId: string): Promise<void> {
  const expenseRef = db.doc(`tenants/${tenantId}/cashMovements/${expenseId}`);
  await db.runTransaction(async (tx) => {
    const sessionId = await requireOpenCashSession(tx, db, tenantId);
    const expense = await tx.get(expenseRef);
    if (!expense.exists) throw new ApiError(404, "NOT_FOUND", "Expense not found");
    if (expense.data()?.status !== "pending") {
      throw new ApiError(409, "ALREADY_ASSIGNED", "This expense is already assigned to a cash session");
    }
    tx.update(expenseRef, { cashSessionId: sessionId, status: "assigned", assignedAt: new Date().toISOString() });
  });
}

export interface CashSessionFilter {
  status?: "open" | "closed";
  // ISO instants (UTC), inclusive. The route converts the calendar dates in Argentina time.
  fromIso?: string;
  toIso?: string;
  // openedAt of the last session of the previous page.
  cursor?: string;
  limit: number;
}

// Newest sessions first, one page at a time. Ask for limit + 1 to know whether another page exists.
export async function listCashSessions(
  db: Firestore,
  tenantId: string,
  filter: CashSessionFilter,
): Promise<{ items: CashSession[]; nextCursor: string | null }> {
  let query: Query = db.collection(`tenants/${tenantId}/cashSessions`);
  if (filter.status) query = query.where("status", "==", filter.status);
  if (filter.fromIso) query = query.where("openedAt", ">=", filter.fromIso);
  if (filter.toIso) query = query.where("openedAt", "<=", filter.toIso);
  query = query.orderBy("openedAt", "desc");
  if (filter.cursor) query = query.startAfter(filter.cursor);

  const snap = await query.limit(filter.limit + 1).get();
  const docs = snap.docs.slice(0, filter.limit);
  const items = docs.map((doc) => toSession(doc.id, doc.data()));
  const last = items[items.length - 1];
  const hasMore = snap.docs.length > filter.limit;
  return { items, nextCursor: hasMore && last ? last.openedAt : null };
}

// Manual movement of the drawer, admin only, in the open session. The reason is kept with the movement.
export async function recordCashAdjustment(
  db: Firestore,
  tenantId: string,
  input: { direction: "in" | "out"; amountCents: number; reason: string },
  createdBy: Actor,
): Promise<string> {
  const ref = db.collection(`tenants/${tenantId}/cashMovements`).doc();
  await db.runTransaction(async (tx) => {
    const sessionId = await requireOpenCashSession(tx, db, tenantId);
    tx.set(ref, {
      type: "adjustment",
      direction: input.direction,
      amountCents: input.amountCents,
      reason: input.reason,
      cashSessionId: sessionId,
      status: "assigned",
      createdAt: new Date().toISOString(),
      createdBy,
      tenantId,
    });
  });
  return ref.id;
}

const byCreatedAt = (a: { createdAt: string }, b: { createdAt: string }) => a.createdAt.localeCompare(b.createdAt);

// One session with everything that moved through it: sales (with totals per payment method),
// expenses and customer payments. Returns null when the session does not exist.
export async function getCashSessionDetail(db: Firestore, tenantId: string, sessionId: string) {
  const sessionSnap = await db.doc(`tenants/${tenantId}/cashSessions/${sessionId}`).get();
  if (!sessionSnap.exists) throw new ApiError(404, "NOT_FOUND", "Cash session not found");
  const forSession = (collection: string) =>
    db.collection(`tenants/${tenantId}/${collection}`).where("cashSessionId", "==", sessionId).get();
  const [salesSnap, expensesSnap, paymentsSnap, adjustmentsSnap] = await Promise.all([
    forSession("sales"),
    db
      .collection(`tenants/${tenantId}/cashMovements`)
      .where("cashSessionId", "==", sessionId)
      .where("type", "==", "expense")
      .get(),
    forSession("customerPayments"),
    db
      .collection(`tenants/${tenantId}/cashMovements`)
      .where("cashSessionId", "==", sessionId)
      .where("type", "==", "adjustment")
      .get(),
  ]);
  const adjustments = adjustmentsSnap.docs
    .map((doc) => ({
      id: doc.id,
      direction: doc.data().direction as "in" | "out",
      amountCents: doc.data().amountCents as number,
      reason: doc.data().reason as string,
      createdAt: doc.data().createdAt as string,
    }))
    .sort(byCreatedAt);

  const sales = salesSnap.docs
    .map((doc) => ({
      id: doc.id,
      paymentMethod: doc.data().paymentMethod as string,
      totalCents: doc.data().totalCents as number,
      parts: partsOf(doc.data()),
      customerId: (doc.data().customerId as string | undefined) ?? null,
      status: doc.data().status === "cancelled" ? ("cancelled" as const) : ("confirmed" as const),
      lines: ((doc.data().lines ?? []) as DocumentData[]).map((line) => ({
        name: (line.name ?? line.description ?? "") as string,
        quantity: line.quantity as number,
        totalCents: line.lineTotalCents as number,
      })),
      createdAt: doc.data().createdAt as string,
    }))
    .sort(byCreatedAt);
  // Each part counts toward its own method, so a split sale appears under every method it used.
  const salesByMethod: Record<string, number> = {};
  for (const sale of sales) {
    if (sale.status === "cancelled") continue;
    for (const part of sale.parts) salesByMethod[part.method] = (salesByMethod[part.method] ?? 0) + part.amountCents;
  }

  const expenses = expensesSnap.docs
    .map((doc) => ({
      id: doc.id,
      amountCents: doc.data().amountCents as number,
      createdAt: doc.data().createdAt as string,
    }))
    .sort(byCreatedAt);
  const customerPayments = paymentsSnap.docs
    .map((doc) => ({
      id: doc.id,
      customerId: doc.data().customerId as string,
      amountCents: doc.data().amountCents as number,
      method: doc.data().method as string,
      createdAt: doc.data().createdAt as string,
    }))
    .sort(byCreatedAt);

  const stored = (docs: { id: string; data(): DocumentData }[]) => docs.map((doc) => ({ id: doc.id, data: doc.data() }));
  const timeline = cashTimeline({
    sales: stored(salesSnap.docs),
    customerPayments: stored(paymentsSnap.docs),
    cashMovements: stored([...expensesSnap.docs, ...adjustmentsSnap.docs]),
  });

  // Job charges and debt payments store only an id, so their text comes from the job or the customer.
  const pathOf = (row: CashTimelineRow) =>
    row.source && row.source.type !== "sale" ? `tenants/${tenantId}/${row.source.type}s/${row.source.id}` : null;
  const paths = [...new Set(timeline.flatMap((row) => pathOf(row) ?? []))];
  const linked = paths.length > 0 ? await db.getAll(...paths.map((path) => db.doc(path))) : [];
  const textByPath = new Map(
    linked.map((doc) => {
      const jobLines = (doc.get("lines") ?? []) as { name: string }[];
      return [doc.ref.path, (doc.get("name") as string | undefined) ?? (jobLines.map((line) => line.name).join(", ") || null)];
    }),
  );
  for (const row of timeline) row.description ??= textByPath.get(pathOf(row) ?? "") ?? null;

  return {
    session: toSession(sessionSnap.id, sessionSnap.data() ?? {}),
    timeline,
    totalsByMethod: totalsByMethod(timeline),
    salesByMethod,
    sales,
    expenses,
    customerPayments,
    adjustments,
  };
}
