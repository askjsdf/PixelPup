// Isolated order-line contract. This module must never be mounted as a checkout route.
import { canPayBox } from "../../../src/server/system/commerce";
import { facesOf } from "../../../src/server/system/commerceLayout";
import { allocate, digest, units, type Signed } from "../../../src/server/system/commercePrint";
import { gate, requireSupply } from "../../../src/server/system/commerceShared";
import { need, tx, type User } from "../../../src/server/system/db";

export type CoreLine = Readonly<{ sku: "core"; quantity: 1; proofRef: string; cents: number; currency: "USD" }>;

export function expand(doc: Signed) {
  const { config, rows } = doc.proofs;
  const pieces = units(config.skus);
  const faces = facesOf(config.skus);
  const approvals = new Map(rows.map((r) => [r.key, r]));
  need(
    config.box.tier === "core" &&
      pieces.length === 6 && faces.length === 7 && rows.length === faces.length &&
      faces.every(({ key }) => {
        const proof = approvals.get(key);
        return proof?.hash && !proof.error;
      }),
    "Incomplete Core proof.",
    409,
  );
  // A1.6 apportions merchandise only. The store's tax-inclusive shares stay untouched.
  return { pieces, faces, merchandise: allocate(doc.amounts.price, pieces) };
}

// A future plugin must call this equivalent twice, resolving from trusted state at each
// transition. No approvals, signing identity or factory paths are copied to the cart.
export async function checkpoint(order: string, line: CoreLine, actor: User) {
  need(process.env.PP_TEST === "1" && process.env.PP_MODE === "local", "Lab only.");
  return tx(async (db) => {
    const { row, doc, cfg } = await gate(db, order);
    const bound = (await db.query(
      `select q.amounts, q.expires_at, p.amount, p.currency, p.status
       from pp_box_signatures s join pp_box_quotes q on q.id=s.quote_id
       join money_payments p on p.id=$1 and p.ref=s.order_id and p.kind='box'
       where s.id=$2 and s.order_id=$3 and s.version=$4 and s.signer=$5
       and q.user_id=$5 and p.user_id=$5`,
      [row.payment, line.proofRef, order, row.revision, actor.id],
    )).rows[0];
    need(bound && row.user_id === actor.id, "Unknown order proof.", 404);
    const amounts = doc.amounts;
    need(
      line.sku === doc.design.tier && line.quantity === 1 &&
        digest(bound.amounts) === digest(amounts) &&
        amounts.approval === digest([doc.design, doc.proofs]) &&
        amounts.currency === "USD" && line.currency === amounts.currency && bound.currency === line.currency &&
        line.cents === amounts.price && amounts.price + amounts.shipping + amounts.tax === row.total &&
        row.total === amounts.total && row.total === bound.amount,
      "Quote mismatch.",
      409,
    );
    need(bound.expires_at.getTime() > Date.now(), "Expired quote.", 409);
    requireSupply(doc.proofs.config, cfg);
    const result = expand(doc);
    need(bound.status === "open" && await canPayBox(db, order), "Checkout unavailable.", 409);
    return { payment: row.payment, total: row.total, ...result };
  });
}
