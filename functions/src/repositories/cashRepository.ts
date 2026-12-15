import type { DocumentData, Firestore } from "firebase-admin/firestore";
import { ApiError } from "../errors.js";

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

// Cash that should be in the drawer: opening + cash sales + cash customer payments − expenses paid from it.
export function expectedCashCents(
  openingCents: number,
  cashSalesCents: number,
  cashPaymentsCents: number,
  expensesCents: number,
): number {
  return openingCents + cashSalesCents + cashPaymentsCents - expensesCents;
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

// Cash sales recorded against a session. Only "cash" counts toward the drawer.
async function cashSalesFor(db: Firestore, tenantId: string, sessionId: string, tx?: FirebaseTx): Promise<number> {
  const query = db
    .collection(`tenants/${tenantId}/sales`)
    .where("cashSessionId", "==", sessionId)
    .where("paymentMethod", "==", "cash");
  const snap = tx ? await tx.get(query) : await query.get();
  return snap.docs.reduce((sum, doc) => sum + (doc.data().totalCents as number), 0);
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
  return {
    session: toSession(doc.id, data),
    cashSalesCents,
    cashPaymentsCents,
    expensesCents,
    expectedCents: expectedCashCents(data.openingCents as number, cashSalesCents, cashPaymentsCents, expensesCents),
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
    const expectedCents = expectedCashCents(data.openingCents as number, cashSalesCents, cashPaymentsCents, expensesCents);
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

const MAX_SESSIONS = 60;

// Newest sessions first, bounded so the list stays cheap.
export async function listCashSessions(db: Firestore, tenantId: string): Promise<CashSession[]> {
  const snap = await db
    .collection(`tenants/${tenantId}/cashSessions`)
    .orderBy("openedAt", "desc")
    .limit(MAX_SESSIONS)
    .get();
  return snap.docs.map((doc) => toSession(doc.id, doc.data()));
}

const byCreatedAt = (a: { createdAt: string }, b: { createdAt: string }) => a.createdAt.localeCompare(b.createdAt);

// One session with everything that moved through it: sales (with totals per payment method),
// expenses and customer payments. Returns null when the session does not exist.
export async function getCashSessionDetail(db: Firestore, tenantId: string, sessionId: string) {
  const sessionSnap = await db.doc(`tenants/${tenantId}/cashSessions/${sessionId}`).get();
  if (!sessionSnap.exists) throw new ApiError(404, "NOT_FOUND", "Cash session not found");
  const forSession = (collection: string) =>
    db.collection(`tenants/${tenantId}/${collection}`).where("cashSessionId", "==", sessionId).get();
  const [salesSnap, expensesSnap, paymentsSnap] = await Promise.all([
    forSession("sales"),
    db
      .collection(`tenants/${tenantId}/cashMovements`)
      .where("cashSessionId", "==", sessionId)
      .where("type", "==", "expense")
      .get(),
    forSession("customerPayments"),
  ]);

  const sales = salesSnap.docs
    .map((doc) => ({
      id: doc.id,
      paymentMethod: doc.data().paymentMethod as string,
      totalCents: doc.data().totalCents as number,
      customerId: (doc.data().customerId as string | undefined) ?? null,
      createdAt: doc.data().createdAt as string,
    }))
    .sort(byCreatedAt);
  const salesByMethod: Record<string, number> = {};
  for (const sale of sales) salesByMethod[sale.paymentMethod] = (salesByMethod[sale.paymentMethod] ?? 0) + sale.totalCents;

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

  return { session: toSession(sessionSnap.id, sessionSnap.data() ?? {}), salesByMethod, sales, expenses, customerPayments };
}
