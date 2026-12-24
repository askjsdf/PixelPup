import sharp from "sharp";
import { id, need, audit, RequestError, type DB, type User } from "./db";
import { catalog } from "./catalog";
import { closePayment, paymentState, requestRefund } from "./money";
import { facesOf } from "./commerceLayout";
import { archive, digest, validText, units, type Signed } from "./commercePrint";
import {
  admin,
  activeCase,
  gate,
  address,
  empty,
  record,
  enqueue,
  requireSupply,
  compatible,
  pieces,
  position,
  type Row,
  type Case,
} from "./commerceShared";
import { funded, packs, verifyPack, settleCase, workerAddress } from "./commerceWorker";

const now = () => new Date().toISOString();
const later = () => new Date(Date.now() + 86400000).toISOString();
const staff = (user: User) => ["owner", "operator"].includes(user.role);
const fields = (r: Row) => ({
  id: r.id,
  stage: r.stage,
  created_at: r.created_at,
  updated_at: r.updated_at,
  revision: r.revision,
});
function ticketView(ticket: Case) {
  const { id, status, kind, reason, piece, notes, plan, opened, refund, issue, resolution, replyAt, amount } =
    ticket;
  return {
    id,
    status,
    kind,
    reason,
    piece,
    notes,
    plan,
    opened,
    refund,
    issue,
    resolution,
    replyAt,
    amount,
    hasEvidence: !!ticket.image,
  };
}

async function list(db: DB, user: User, ops: boolean) {
  if (ops && !staff(user)) need(["factory", "warehouse"].includes(user.role), "Access denied.", 403);
  const scope = !ops
    ? "o.user_id=$1"
    : user.role === "warehouse"
      ? "o.stage in ('producing','packing','labelled')"
      : user.role === "factory"
        ? "exists(select 1 from pp_box_packs p where p.order_id=o.id and p.run=o.data->'current'->>'run' and p.issued_to=$1 and not p.revoked and p.expires_at>clock_timestamp())"
        : "true";
  const data = (
    await db.query(
      `select o.*,p.status,p.expires_at,
 s.doc->'proofs'->'config' as config, 
 exists(select 1 from money_receipts r where r.id=p.accepted and r.dispute not in ('none','won')) or
 exists(select 1 from money_refunds r where r.receipt_id=p.accepted and r.state in ('pending','requested')) as blocked,
 s.id as proof,s.doc->'proofs'->>'name' as pup,s.doc->'proofs'->'config'->'box'->>'name' as box,
 j.status as production from pp_box_orders o join pp_box_signatures s on o.id=s.order_id and o.revision=s.version
 join money_payments p on p.id=o.payment left join pp_box_jobs j on j.order_id=o.id and j.run=o.data->'current'->>'run'
 where ${scope} order by ${ops ? "(coalesce(o.data->>'hold','')<>'' or j.status='failed') desc nulls last, o.updated_at asc" : "o.created_at desc"} limit 500`,
      !ops ? [user.id] : user.role === "factory" ? [user.email] : [],
    )
  ).rows;
  if (ops && user.role === "factory") {
    const rows = await db.query(
      "select p.id,p.order_id,p.factory,p.run,p.expires_at,p.received_at from pp_box_packs p join pp_box_orders o on o.id=p.order_id where p.issued_to=$1 and not p.revoked and p.expires_at>clock_timestamp() and p.run=o.data->'current'->>'run' and o.stage in ('released','producing')",
      [user.email],
    );
    return { role: user.role, list: rows.rows };
  }
  const pkgs =
    ops && staff(user)
      ? (
          await db.query(`select p.id,p.order_id,p.factory,p.expires_at,p.received_at,p.revoked,p.run
   from pp_box_packs p join pp_box_orders o on o.id=p.order_id where p.run=o.data->'current'->>'run'`)
        ).rows
      : [];
  const active = ops && staff(user) ? await catalog(db) : null;
  return {
    role: user.role,
    list: data.map((row) => {
      const c = row.data.current;
      const info = {
        ...fields(row),
        pup: row.pup,
        box: row.box,
        proof: row.proof,
        run: c.run,
        service: activeCase(row)?.status,
        hold: !!row.data.hold || !!c.block,
      };
      if (ops && user.role === "warehouse") return info;
      const box = active?.boxes.find((b) => b.tier === row.config.box.tier);
      const available = !!box && box.enabled && row.config.box.version === box.version;
      const workshop = pkgs
        .filter((p) => p.order_id === row.id)
        .map((p) => {
          const count = units(row.config.skus, c.assigned).filter((x) => x.factory === p.factory).length;
          const skip = info.hold
            ? "暂停"
            : !available
              ? "供应已变"
              : row.blocked || !["paid", "partial"].includes(row.status)
                ? "资金待复核"
                : p.revoked
                  ? "已撤销"
                  : !["released", "producing"].includes(row.stage) || !p.expires_at
                    ? "不在交接阶段"
                    : p.expires_at.getTime() <= Date.now()
                      ? "已过期"
                      : "";
          return { ...p, count, skip };
        });
      return {
        ...info,
        total: row.total,
        payment: row.payment,
        money: row.status,
        expires: row.expires_at,
        ...(ops
          ? {
              owner: row.data.owner,
              due: row.data.due,
              job: row.production,
              packs: workshop,
              received: c.received.length,
            }
          : {}),
      };
    }),
  };
}
async function details(db: DB, user: User, row: Row, doc: Signed, ops: boolean, supply: boolean) {
  const c = row.data.current,
    sum = pieces(doc, row),
    addr = row.data.address;
  const signatures = (
    await db.query(
      `select s.id,s.created_at,s.version,s.digest,q.draft,q.expires_at 
   from pp_box_signatures s join pp_box_quotes q on q.id=s.quote_id where s.order_id=$1 order by s.version desc`,
      [row.id],
    )
  ).rows;
  const items = sum.map((x) => ({ ...x, code: position(row, x.piece) }));
  const faces = facesOf(doc.proofs.config.skus).filter((f) => sum.some((u) => u.piece === f.piece));
  const job = (
    await db.query("select status,error,attempts from pp_box_jobs where order_id=$1 and run=$2", [
      row.id,
      c.run,
    ])
  ).rows[0];
  const mask =
    addr.recipient.slice(0, 1) + "•• · " + addr.city + ", " + addr.state + " " + addr.zip.slice(0, 3) + "••";
  const common = {
    ...fields(row),
    color: doc.design.color,
    pup: doc.proofs.name,
    box: doc.proofs.config.box.name,
    run: c.run,
    hold: row.data.hold || c.block ? "Paused" : "",
    address: mask,
    addressVersion: row.data.addressVersion || 1,
    supply,
  };
  if (ops && user.role === "warehouse") {
    need(["producing", "packing", "labelled"].includes(row.stage), "No items at the hub.", 403);
    return {
      ...common,
      items,
      faces,
      proofs: doc.proofs.rows.filter((r) => faces.some((f) => f.key === r.key && !f.note)),
      current: {
        quarantine: c.quarantine,
        received: c.received,
        dispatched: c.dispatched,
        checked: !!c.checked,
        tracking: c.tracking,
      },
      role: user.role,
    };
  }
  const orders = (await db.query("select * from pp_box_events where order_id=$1 order by id desc", [row.id]))
    .rows;
  const status = await paymentState(db, row.payment);
  const refunds = (
    await db.query(
      "select id,state,amount,created_at from money_refunds where payment_id=$1 order by created_at desc",
      [row.payment],
    )
  ).rows;
  const tracking = [...row.data.tracking, c]
    .filter((t) => t.tracking)
    .map((t) => ({
      tracking: t.tracking,
      carrier: t.carrier,
      pickedUp: t.pickedUp,
      delivered: t.delivered,
      replacement: !!t.assigned,
    }));
  const summary = {
    ...common,
    payment: row.payment,
    total: row.total,
    paid_at: row.paid_at,
    money: status,
    refunds,
    tracking,
    signatures,
    events: orders.filter((e) => !!e.public_label).map((e) => ({ label: e.public_label, at: e.created_at })),
    cases: row.data.cases.map(ticketView),
    ticket: activeCase(row) && ticketView(activeCase(row)!),
    proofs: doc.proofs.rows,
    config: doc.proofs.config,
    amounts: doc.amounts,
    note: doc.design.note,
    terms: doc.terms,
    all: units(doc.proofs.config.skus),
    ...(activeCase(row)?.status === "resign" && !ops
      ? { change: { design: doc.design, address: row.data.address } }
      : {}),
  };
  if (!ops) return summary;
  const pkgs = (await packs(db, row)).map(({ file_id, ...rest }) => rest);
  return {
    ...summary,
    items,
    faces,
    current: c,
    job,
    role: user.role,
    owner: row.data.owner,
    due: row.data.due,
    history: orders,
    packs: pkgs,
    hold: row.data.hold || c.block,
    cases: row.data.cases,
    ticket: activeCase(row),
  };
}

async function evidence(db: DB, user: string, input: any) {
  need(
    typeof input === "string" &&
      input.length <= 8 * 1024 * 1024 &&
      /^data:image\/(jpeg|png|webp);base64,/.test(input),
    "Attach a JPG, PNG or WebP under 6 MB.",
  );
  const bytes = Buffer.from(input.slice(input.indexOf(",") + 1), "base64");
  const image = sharp(bytes, { limitInputPixels: 25_000_000 });
  const meta = await image.metadata().catch(() => null);
  need(
    meta && ["jpeg", "png", "webp"].includes(meta.format) && meta.width >= 100 && meta.height >= 100,
    "Choose a clear packing photo.",
  );
  const safe = await image
    .rotate()
    .resize(1000, 1000, { fit: "inside", withoutEnlargement: true })
    .jpeg()
    .toBuffer();
  return archive(db, user, safe, "image/jpeg", "SIMULATION-evidence.jpg");
}
async function revoke(db: DB, row: Row) {
  await db.query("update pp_box_packs set revoked=true where order_id=$1 and run=$2", [
    row.id,
    row.data.current.run,
  ]);
}
function invalidateLabel(row: Row) {
  const c = row.data.current;
  if (row.stage === "labelled" && c.tracking && !c.pickedUp) {
    (c.oldTracking ??= []).push(c.tracking);
    delete c.tracking;
    delete c.labelledAt;
    delete c.carrier;
    row.stage = "packing";
  }
}
async function service(db: DB, user: User, row: Row, doc: Signed, p: any) {
  const c = row.data.current,
    ticket = activeCase(row);
  if (p.kind === "supplement") {
    need(ticket, "There is no open request.");
    need(!p.ticket || ticket.id === p.ticket, "This request has changed. Refresh your order first.");
    const note = validText(p.reason, 600, "Message").trim();
    if (ticket.notes.at(-1) === note) return ticketView(ticket);
    ticket.notes.push(note);
    await record(db, user.id, row, "supplement", "We received your follow-up.");
    return ticketView(ticket);
  }
  if (ticket) return ticketView(ticket);
  if (p.kind === "cancel" && row.stage === "cancelled")
    return row.data.cases[0] ? ticketView(row.data.cases[0]) : { status: "closed" };
  if (row.stage === "awaiting" && p.kind === "cancel") {
    await closePayment(db, row.payment);
    row.stage = "cancelled";
    await record(
      db,
      user.id,
      row,
      "cancel-unpaid",
      "Your checkout is closed. You can edit a copy from My orders.",
    );
    return { status: "closed" };
  }
  const prepaid = ["cancel", "art", "address"].includes(p.kind);
  need(row.paid_at && row.stage !== "cancelled", "Select an active paid order.");
  if (prepaid)
    need(!c.pickedUp && !c.assigned, "The carrier has this box. Open a service request to discuss options.");
  else need(["refund", "replace"].includes(p.kind) && !!c.pickedUp, "Choose an available service option.");
  const piece = units(doc.proofs.config.skus).find((x) => x.piece === p.piece)?.piece;
  if (!prepaid)
    need(piece || (p.issue === "missing-package" && p.kind === "refund"), "Select the affected gift.");
  const reason = validText(p.reason, 600, "Reason");
  const issue = validText(p.issue || "", 50, "Issue", true);
  const to = p.kind === "address" ? address(p.address) : undefined;
  const identity = digest([
    p.kind,
    piece,
    issue,
    to || null,
    prepaid ? row.revision : c.run,
    prepaid ? reason.trim() : "",
  ]);
  const prior = row.data.cases.find(
    (t) =>
      t.identity === identity ||
      (!prepaid && t.piece === piece && t.status === "closed" && !!t.refund) ||
      (!prepaid && t.piece === piece && t.kind === p.kind && t.issue === issue && t.reason === reason),
  );
  if (prior) return ticketView(prior);
  if (to) need(digest(to) !== digest(row.data.address), "That address is already on this order.");
  const item: Case = {
    id: id(),
    identity,
    opened: now(),
    kind: p.kind,
    status: "review",
    reason,
    piece,
    notes: [],
    replyAt: later(),
    issue,
    address: to,
  };
  if (p.image) item.image = await evidence(db, row.user_id, p.image);
  row.data.cases.unshift(item);
  row.data.hold = "Service review";
  await revoke(db, row);
  await record(db, user.id, row, "request", "Request received. We’ll check what’s possible and reply here.", {
    ticket: item.id,
  });
  return ticketView(item);
}

async function resolve(db: DB, user: User, row: Row, doc: Signed, p: any, supply: boolean) {
  const t = activeCase(row),
    c = row.data.current,
    ps = await packs(db, row);
  need(
    t && t.id === p.ticket && ["review", "resign"].includes(t.status),
    "Check the latest service request.",
  );
  const decision = p.decision;
  const reason = validText(p.reason, 400, "Decision");
  const stopRequired = ps.filter((pack) => pack.received_at || c.accepted[pack.factory]);
  const stopped = stopRequired.every((pack) => c.stop.includes(pack.factory));
  const paid = await paymentState(db, row.payment);
  need(
    !paid.inFlight && ["paid", "partial"].includes(paid.status),
    "Check the payment and outstanding refunds first.",
  );
  if (decision === "deny") {
    need(supply || !!c.pickedUp, "Verify the original proof and supply before resuming.");
    t.status = "declined";
    row.data.hold = "";
    await db.query("update pp_box_packs set revoked=false where order_id=$1 and run=$2", [row.id, c.run]);
    if (c.stop.length) {
      for (const factory of c.stop) delete c.accepted[factory];
      c.stop = [];
      if (!c.pickedUp && ["released", "producing"].includes(row.stage)) row.stage = "released";
    }
  } else {
    need(decision === "approve" && t.status === "review", "Review this request before deciding.");
    if (t.kind === "cancel" || t.kind === "art") {
      need(!c.pickedUp && stopped, "Confirm a stop receipt from every workshop that received this proof.");
      need(!c.tracking, "Intercept the existing label first.");
    }
    if (t.kind === "cancel" || t.kind === "refund") {
      const cents = t.piece && t.kind === "refund" ? doc.amounts.shares[t.piece] : row.total - paid.refunded;
      need(
        !t.piece ||
          !row.data.cases.some(
            (other) => other.piece === t.piece && other.refund && other.status === "closed",
          ),
        "This item has already been reimbursed.",
      );
      need(cents > 0 && cents <= row.total - paid.refunded, "Review the remaining refundable amount.");
      t.refund = await requestRefund(db, row.payment, cents, reason, t.id + "-" + (t.refund || "first"));
      t.status = "refund";
      t.amount = cents;
    } else if (t.kind === "art") {
      t.status = "resign";
    } else if (t.kind === "address") {
      need(
        t.address && !c.pickedUp && !c.tracking,
        "Confirm the intercept and new address before changing the label.",
      );
      row.data.address = address(t.address);
      row.data.addressVersion = (row.data.addressVersion || 1) + 1;
      row.data.hold = "";
      t.status = "closed";
      await db.query("update pp_box_packs set revoked=false where order_id=$1 and run=$2", [row.id, c.run]);
    } else if (t.kind === "replace") {
      need(
        supply && t.piece && Number.isInteger(p.cost) && p.cost > 0 && p.cost <= 1000000,
        "Confirm the item, availability and cost in cents.",
      );
      t.status = "reprint";
      t.cost = p.cost;
      t.resolution = validText(p.party, 80, "Responsible party");
      row.data.tracking.push(c);
      row.data.current = empty([t.piece]);
      row.data.hold = "";
      row.stage = "review";
      row.data.due = later();
      await enqueue(db, row);
    } else need(false, "Unsupported request.");
  }
  t.plan = reason;
  await record(
    db,
    user.id,
    row,
    "decision",
    t.status === "resign"
      ? "Please review and sign the revised box."
      : t.status === "refund"
        ? "Your refund was submitted for review."
        : t.status === "reprint"
          ? "We’ve started a replacement for the affected item."
          : "We’ve replied to your request.",
    { request: t.id, reason, status: t.status },
  );
}

async function act(db: DB, user: User, row: Row, doc: Signed, p: any, supply: boolean) {
  const c = row.data.current,
    warehouse = user.role === "warehouse";
  if (warehouse)
    need(["receive", "qc", "label", "isolate"].includes(p.action), "Restricted hub action.", 403);
  else admin(user);
  need(p.run === c.run, "This production run was replaced. Refresh before continuing.", 409);
  const req = (...stages: string[]) =>
    need(stages.includes(row.stage), "This action is unavailable at this stage.", 409);
  const say = (label?: string, metadata?: object) => record(db, user.id, row, p.action, label, metadata);
  const reason = () => validText(p.reason, 400, "Receipt or reason");
  const items = pieces(doc, row),
    factories = [...new Set(items.map((i) => i.factory))];
  const pkg = await packs(db, row),
    pack = pkg.find((x) => x.factory === p.factory);
  const item = items.find((x) => x.piece === p.piece);
  const ticket = activeCase(row);
  switch (p.action) {
    case "claim": {
      row.data.owner = user.id;
      if (p.owner && p.owner !== user.id) {
        need(
          user.role === "owner" &&
            (
              await db.query(
                "select id from users where id=$1 and role in ('owner','operator') and not disabled",
                [p.owner],
              )
            ).rowCount,
          "Choose an active team member.",
        );
        row.data.owner = p.owner;
      }
      await say(undefined, { owner: row.data.owner });
      return;
    }
    case "pause":
    case "isolate": {
      need(!c.block && row.paid_at && row.stage !== "cancelled", "Order already paused or unavailable.");
      c.block = reason();
      await say("We’ve paused your order for an additional check.", { reason: c.block });
      return;
    }
    case "resume": {
      need(c.block && supply, "Resolve the hold and check supply first.");
      c.block = "";
      await say("Our check is complete.", { reason: reason() });
      return;
    }
    case "resolve":
      return resolve(db, user, row, doc, p, supply);
    case "stop": {
      need(
        ticket &&
          ["art", "cancel"].includes(ticket.kind) &&
          ticket.status === "review" &&
          pack &&
          !c.stop.includes(pack.factory),
        "No open stop request.",
      );
      c.stop.push(pack.factory);
      await say(undefined, { factory: pack.factory, receipt: reason() });
      return;
    }
    case "intercept": {
      req("labelled");
      need(c.tracking === p.tracking, "Check the active label.");
      invalidateLabel(row);
      await say("The shipping label was cancelled before pickup.", {
        tracking: p.tracking,
        receipt: reason(),
      });
      return;
    }
    case "notice": {
      const message = validText(p.reason, 240, "Update");
      row.data.due = later();
      row.data.owner = user.id;
      await say(message, { next: row.data.due });
      return;
    }
    case "pickup":
    case "delivered":
    case "transit": {
      const receipt = reason();
      const prior = [...row.data.tracking, c].find(
        (t) =>
          t.tracking === String(p.tracking).trim().toUpperCase() && p.tracking && t.carrier === p.carrier,
      );
      need(prior, "Verify the carrier and active tracking number.");
      if (
        prior !== c ||
        (p.action === "pickup" && prior.pickedUp) ||
        (p.action === "delivered" && prior.delivered)
      ) {
        await say(undefined, { tracking: p.tracking, receipt, historical: true });
        return;
      }
      if (p.action === "pickup") {
        req("labelled");
        await funded(db, row);
        need(supply && c.checked, "Check supply and packing before pickup.");
        c.pickedUp = now();
        row.stage = "shipped";
        await say(
          c.assigned ? "The carrier picked up your replacement." : "The carrier picked up your box.",
          { receipt, tracking: c.tracking },
        );
        return;
      }
      if (p.action === "transit") {
        req("shipped", "delivered");
        await say(row.stage === "shipped" ? "The carrier recorded a new transit update." : undefined, {
          receipt,
          tracking: c.tracking,
        });
        return;
      }
      req("shipped");
      c.delivered = now();
      row.stage = "delivered";
      if (ticket?.status === "reprint") ticket.status = "closed";
      await say(c.assigned ? "Your replacement was delivered." : "Your box was delivered.", {
        receipt,
        tracking: c.tracking,
      });
      return;
    }
  }
  await funded(db, row);
  need(supply, "Print settings or supply changed. Hold this order for review.", 409);
  switch (p.action) {
    case "retry": {
      req("review");
      const result = await db.query(
        "update pp_box_jobs set status='queued',lease=null where order_id=$1 and run=$2 and status in ('failed','ready')",
        [row.id, c.run],
      );
      need(result.rowCount, "This job is already processing.");
      c.reviewed = [];
      await say(undefined, { reason: reason() });
      return;
    }
    case "inspect": {
      req("review");
      const face = facesOf(doc.proofs.config.skus).find(
        (f) => f.key === p.face && items.some((i) => i.piece === f.piece),
      );
      const proof = doc.proofs.rows.find((r) => r.key === p.face);
      need(
        face && proof && proof.hash === p.hash && !proof.error && p.confirm === true,
        "Check this print surface against the signed proof.",
      );
      if (c.reviewed.includes(face.key)) return;
      c.reviewed.push(face.key);
      await say(undefined, { face: face.key, proof: proof.hash });
      return;
    }
    case "release": {
      req("review");
      const job = (
        await db.query("select status from pp_box_jobs where order_id=$1 and run=$2", [row.id, c.run])
      ).rows[0];
      need(job?.status === "ready" && pkg.length === factories.length, "Wait for every workshop package.");
      need(
        facesOf(doc.proofs.config.skus)
          .filter((f) => items.some((i) => i.piece === f.piece))
          .every((f) => c.reviewed.includes(f.key)),
        "Review all print surfaces first.",
      );
      for (const f of factories) {
        const file = pkg.find((x) => x.factory === f);
        need(file && !file.revoked, "Workshop package missing or revoked.");
        await verifyPack(db, row, file);
        await db.query("update pp_box_packs set issued_to=$2 where id=$1", [
          file.id,
          workerAddress(f) || null,
        ]);
      }
      await db.query(
        "update pp_box_packs set expires_at=clock_timestamp()+interval '24 hours' where order_id=$1 and run=$2",
        [row.id, c.run],
      );
      row.stage = "released";
      await say("Your artwork passed review. We’re waiting for the workshops to accept it.", { factories });
      return;
    }
    case "renew": {
      req("released", "producing");
      need(pack && !pack.revoked, "Workshop no longer assigned.");
      await db.query("update pp_box_packs set expires_at=clock_timestamp()+interval '24 hours' where id=$1", [
        pack.id,
      ]);
      await say(undefined, { factory: pack.factory, reason: reason() });
      return;
    }
    case "accept": {
      req("released");
      need(pack && !pack.revoked && !c.accepted[pack.factory], "Unknown or duplicate workshop.");
      c.accepted[pack.factory] = reason();
      const done = factories.every((f) => c.accepted[f]);
      if (done) row.stage = "producing";
      await say(done ? "Every workshop has accepted the job. Production has started." : undefined, {
        factory: pack.factory,
        receipt: c.accepted[pack.factory],
        pieces: items.filter((i) => i.factory === pack.factory).map((i) => i.piece),
        due: row.data.due,
      });
      return;
    }
    case "finish":
    case "dispatch":
    case "receive": {
      req("producing");
      if (
        p.action === "receive" &&
        (!item || position(row, item.piece) !== p.code || c.received.includes(item.piece))
      ) {
        const reason = !item
          ? "unexpected"
          : position(row, item.piece) !== p.code
            ? "wrong-order-or-version"
            : "duplicate";
        const tag = digest(String(p.code)).slice(0, 12);
        const entry = { piece: item?.piece || "unknown", tag, reason, at: now() };
        if (!c.quarantine?.some((i) => i.piece === entry.piece && i.tag === tag && i.reason === reason)) {
          c.quarantine = [entry, ...(c.quarantine || [])].slice(0, 30);
          await say(undefined, { quarantined: entry });
        }
        return new RequestError(
          "已隔离，未入仓。请核对订单、稿号和件码。 Wrong order, item or version. Isolated.",
          409,
        );
      }
      need(
        item && c.accepted[item.factory] && position(row, item.piece) === p.code,
        "Wrong order, item or version. Isolate this item.",
      );
      const finished = (c.finished ??= []),
        sent = (c.dispatched ??= []);
      const target = p.action === "finish" ? finished : p.action === "dispatch" ? sent : c.received;
      need(!target.includes(item.piece), "This item was already recorded.");
      if (p.action === "dispatch") need(finished.includes(item.piece), "Record completion before dispatch.");
      if (p.action === "receive")
        need(
          sent.includes(item.piece) && p.confirm === true,
          "Confirm quantity, version and appearance on arrival.",
        );
      target.push(item.piece);
      if (c.received.length === items.length) row.stage = "packing";
      await say(c.received.length === items.length ? "All pieces arrived at the packing desk." : undefined, {
        code: p.code,
      });
      return;
    }
    case "qc": {
      req("packing");
      const dims = [p.x, p.y, p.z];
      need(
        c.received.length === items.length &&
          dims.every((n) => Number.isInteger(n) && n > 0 && n <= 100) &&
          dims.reduce((a, b) => a + b, 0) <= 160 &&
          Number.isInteger(p.weight) &&
          p.weight >= items.reduce((a, i) => a + i.weight, 0) &&
          p.weight <= 5000,
        "Check weight and dimensions. Repack if the parcel exceeds 5 kg, 100 cm per side or 160 cm combined.",
      );
      c.checked = {
        image: await evidence(db, row.user_id, p.image),
        weight: p.weight,
        x: p.x,
        y: p.y,
        z: p.z,
        seal: validText(p.seal, 40, "Packaging version"),
      };
      await say(undefined, { weight: p.weight, dimensions: dims, packaging: c.checked.seal });
      return;
    }
    case "label": {
      req("packing");
      const carrier = validText(p.carrier, 40, "Practice carrier").trim(),
        tracking = validText(p.tracking, 64, "Tracking number").trim().toUpperCase();
      need(
        p.addressVersion === (row.data.addressVersion || 1),
        "Shipping details have changed. Verify the latest address before printing a new label.",
        409,
      );
      need(
        c.checked && /^[A-Z0-9-]{4,64}$/.test(tracking) && p.confirm === true,
        "Check the parcel and label details first.",
      );
      const inserted = await db.query(
        "insert into pp_box_tracking(carrier,number,order_id,run) values($1,$2,$3,$4) on conflict do nothing",
        [carrier, tracking, row.id, c.run],
      );
      need(inserted.rowCount, "That tracking code has already been used.");
      c.tracking = tracking;
      c.carrier = carrier;
      c.labelledAt = now();
      row.stage = "labelled";
      await say("Label ready. Waiting for carrier pickup.", {
        tracking,
        carrier,
        addressVersion: p.addressVersion,
      });
      return;
    }
    default:
      need(false, "Unknown operation.", 404);
  }
}

export async function operations(db: DB, user: User, op: string, p: any) {
  switch (op) {
    case "commerce.list":
      return list(db, user, false);
    case "commerce.adminList":
      return list(db, user, true);
  }
  const ops = ["commerce.adminOrder", "commerce.act", "commerce.shipping"].includes(op);
  if (ops) need(staff(user) || user.role === "warehouse", "Access denied.", 403);
  else
    need(
      (await db.query("select 1 from pp_box_orders where id=$1 and user_id=$2", [p.id, user.id])).rowCount,
      "Order not found.",
      404,
    );
  const { row, doc, cfg } = await gate(db, p.id);
  await settleCase(db, row);
  const supply = compatible(doc.proofs.config, cfg);
  switch (op) {
    case "commerce.order":
    case "commerce.adminOrder":
      return details(db, user, row, doc, ops, supply);
    case "commerce.shipping":
      need(
        ["packing", "labelled"].includes(row.stage) && !!row.data.current.checked,
        "Complete quality control first.",
      );
      await funded(db, row);
      await audit(db, user.id, "commerce.shipping", row.id, { run: row.data.current.run });
      return { ...row.data.address, addressVersion: row.data.addressVersion || 1 };
    case "commerce.service":
      return service(db, user, row, doc, p);
    case "commerce.act":
      const result = await act(db, user, row, doc, p, supply);
      if (result instanceof RequestError) return result;
      return { id: row.id, stage: row.stage };
    default:
      need(false, "Unknown order action.", 404);
  }
}
