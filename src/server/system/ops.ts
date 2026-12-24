import { replyAccessHelp } from "./accessHelp";
import { wallet, lockWallet } from "./moneyLedger";
import { threads } from "./tickets";
import { metrics } from "./metrics";
import { type DB, type User, need, audit, notify, id, readFile } from "./db";
import { text } from "./identity";
import { catalog } from "./catalog";
import sharp from "sharp";

const grantJoin = ` from pp_consents c join assets a on a.id=c.ref and c.user_id=a.user_id
 join files f on f.id=a.details->>'previewId' and f.user_id=c.user_id
 where c.purpose='gallery' and c.revoked is null and c.expiry>now() and not a.deleted
 and (a.expires_at is null or a.expires_at>now()) and a.kind='art' and not f.deleted `;
export async function posts(db: DB) {
  const c = await catalog(db);
  const result = (
    await db.query(`select p.id,p.type,p.published from pp_posts p where p.state='published' and
 (coalesce(p.published->>'grant','')='' or (p.type='gallery' and exists(select 1 ${grantJoin} and c.id=p.published->>'grant')))
 order by (published->>'rank')::integer desc,updated_at desc limit 60`)
  ).rows;
  return result.map(({ id, type, published: p }) => ({
    id,
    type,
    title: p.title,
    body: p.body,
    source: p.source,
    alt: p.alt,
    tier: c.boxes.find((b) => b.tier === p.tier && b.enabled)?.tier,
    cover: p.grant ? "/api/asset/?post=" + id : p.cover ? "/captain/" + p.cover + ".webp" : null,
  }));
}
export async function publicPreview(db: DB, key: string, owner?: User) {
  if (owner) need(owner.role === "owner", "Owner required.", 403);
  const shared =
    "(select published->>'grant' from pp_posts where id=$1 and type='gallery' and state='published')";
  const r = (await db.query(`select f.id,f.user_id ${grantJoin} and c.id=${owner ? "$1" : shared}`, [key]))
    .rows[0];
  need(r, "This image is unavailable.", 404);
  return sharp(await readFile(db, r.user_id, r.id))
    .resize(600, 600, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();
}
export async function ops(db: DB, op: string, d: any, u: User) {
  const owner = u.role === "owner",
    operator = owner || u.role === "operator";
  need(operator, "Operations access required.", 403);
  const rows = async (sql: string, args: any[] = []) => (await db.query(sql, args)).rows;
  if (op === "ops.replyAccess") return replyAccessHelp(db, d, u);
  if (op === "ops.overview") {
    const q = text(d.query, 80, false);
    const tickets = await rows(
      "select * from pp_tickets where status<>'closed' or updated_at>now()-interval '7 days' order by (status='closed'),followup nulls last,created_at limit 100",
    );
    const warnings =
      await rows(`select 'orders' as area,id,stage as reason,updated_at as since_time from pp_box_orders where (stage='review' or coalesce(data->>'hold','')<>'' or coalesce(data#>>'{current,block}','')<>'')
   union all select 'support',id,category,created_at from pp_tickets where status<>'closed' and (followup is null or followup<=now())
   ${owner ? "union all select 'funds',id,summary,created_at from money_exceptions where closed_at is null union all select 'create',id,status,created_at from creative_jobs where status in ('review','unknown')" : ""}
   order by since_time limit 100`);
    const find = q
      ? await rows(
          `select 'orders' as area,id,stage as detail from pp_box_orders where strpos(id,$1)>0
   union all select 'support',id,category from pp_tickets where strpos(id,$1)>0 or strpos(ref,$1)>0
   ${owner ? "union all select 'create',id,kind from creative_jobs where strpos(id,$1)>0 or strpos(art_id,$1)>0 union all select 'funds',id,status from money_payments where strpos(id,$1)>0 or strpos(ref,$1)>0 union all select 'funds',payment_id,summary from money_exceptions where strpos(id,$1)>0" : ""}
   limit 50`,
          [q],
        )
      : [];
    if (q && owner) {
      const cfg = await catalog(db);
      for (const sku of cfg.skus.filter((s) => s.key === q))
        find.push({ area: "sku", id: sku.key, detail: sku.name });
      for (const box of cfg.boxes.filter((s) => s.tier === q))
        find.push({ area: "box", id: box.tier, detail: box.name });
    }
    const stats = (
      await rows(`select (select count(*) from pp_box_orders where paid_at is not null) as paid,
   (select count(*) from pp_box_drafts) as drafts,
   (select count(*) from creative_jobs where status='done' and mode<>'test') as finished,
   (select count(*) from creative_jobs where mode<>'test') as jobs,
   (select coalesce(sum(minutes),0) from pp_tickets) as mins,
   (select count(*) from pp_tickets where status<>'closed' and followup<now()) as due,
   (select count(*) from pp_queue where done is null and attempts>=5) as dead`)
    )[0];
    const auditLog = owner
      ? await rows(
          "select id,user_id,action,ref,created_at from pp_audit where $1='' or strpos(ref,$1)>0 order by id desc limit 45",
          [q],
        )
      : [];
    return {
      tickets,
      accessHelp: await rows("select id,body,created_at from pp_access_help where replied_at is null order by created_at limit 50"),
      warnings,
      stats,
      auditLog,
      find,
      threads: await threads(db),
      metrics: owner ? await metrics(db) : undefined,
    };
  }
  if (op === "ops.respond") {
    const ref = text(d.id),
      reply = text(d.reply, 1000, false),
      status = text(d.status),
      minutes = Number(d.minutes || 0);
    need(
      ["open", "waiting", "closed"].includes(status) &&
        Number.isInteger(minutes) &&
        minutes >= 0 &&
        minutes <= 720,
      "请核对状态和处理时长。",
    );
    const followup = status === "waiting" ? new Date(d.followup) : null;
    need(!followup || followup.getTime() > Date.now(), "等待回复时需填写下次跟进时间。");
    const t = (await rows("select * from pp_tickets where id=$1 for update", [ref]))[0];
    need(t && t.status !== "closed", "工单已关闭或不存在。", 409);
    need(
      !d.revision || new Date(d.revision).getTime() === new Date(t.updated_at).getTime(),
      "请求有新进展，请刷新后回复。",
      409,
    );
    if (t.category === "account-closure" && status === "closed") {
      need(owner, "仅店主可结案。", 403);
      await lockWallet(db,t.user_id);
      const balance=await wallet(db,t.user_id);
      need(!balance.available && !balance.reserved && !balance.frozen, "存在可用、预留或冻结积分，请先联系顾客确认处理办法。",409);
      const pending=await db.query("select 1 from pp_box_orders where user_id=$1 and stage not in ('delivered','cancelled','refunded') limit 1",[t.user_id]);
      need(!pending.rowCount,"仍有订单待处理。",409);
      // Close the support case only. This does not authorize deleting a customer or their ledger.
      await audit(db,u.id,"closure.reviewed",t.id);
    }
    need(t.category !== "removal" || status !== "closed", "素材清理由清理任务核验后关闭。");
    need(t.category !== "account-closure" || owner, "店主权限。", 403);
    need(status !== "closed" || reply, "关闭前需填写回复。");
    await db.query(
      "update pp_tickets set assignee=$2,reply=coalesce(nullif($3,''),reply),status=$4,minutes=minutes+$5,followup=$6,updated_at=now() where id=$1",
      [ref, u.id, reply, status, minutes, followup],
    );
    if (reply)
      await db.query("insert into pp_messages(ticket_id,author,body) values($1,'staff',$2)", [ref, reply]);
    if (reply) await notify(db, t.user_id, "support", reply, "/account/#support");
    await audit(db, u.id, "support." + status, ref, { minutes });
    return { id: ref };
  }
  if (op === "ops.impact") need(owner, "Owner access required.", 403);
  if (op === "ops.content") {
    return {
      list: await rows("select * from pp_posts order by updated_at desc"),
      grants: await rows("select c.id,c.expiry " + grantJoin + " order by c.created_at desc"),
      history: await rows(
        "select id,ref,data,created_at from pp_versions where kind='post' order by id desc limit 100",
      ),
    };
  }
  if (op === "ops.impact") {
    const c = await catalog(db),
      affected = c.boxes
        .filter((b) => (d.type === "sku" ? b.items.includes(d.key) : b.tier === d.key))
        .map((b) => b.tier);
    const orders = await rows(
      "select o.id,o.stage,o.paid_at from pp_box_orders o join pp_box_signatures s on s.order_id=o.id and s.version=o.revision where s.doc#>>'{design,tier}'=any($1::text[])",
      [affected],
    );
    return {
      affected,
      orders,
      drafts: await rows("select id from pp_box_drafts where tier=any($1::text[])", [affected]),
    };
  }
  if (op === "ops.post") {
    need(owner || d.mode === "draft", "运营可编辑草稿，发布或撤下需店主确认。", 403);
    const key = d.id ? text(d.id) : id(),
      mode = text(d.mode);
    const current = (await rows("select * from pp_posts where id=$1 for update", [key]))[0];
    need(!d.id || (current && d.revision === current.draft.revision), "内容已更新，请刷新。", 409);
    if (mode === "offline") {
      need(current, "找不到该内容。");
      await db.query("update pp_posts set state='offline', updated_at=now() where id=$1", [key]);
    } else {
      need(mode === "draft" || mode === "publish", "无效操作。");
      const type = text(d.type),
        grant = text(d.grant, 80, false),
        cover = text(d.cover, 30, false),
        tier = text(d.tier, 40, false);
      need(
        ["home", "gallery", "help", "story", "boxes", "styles"].includes(type) &&
          (!current || current.type === type),
        "版位不可更换。",
      );
      need(
        !grant ||
          (type === "gallery" &&
            (await rows("select c.id " + grantJoin + " and c.id=$1 for share of c", [grant])).length),
        "授权无效，顾客作品仅限画廊。",
      );
      need(
        !cover || ["designer", "gift-run", "happy", "portrait", "park", "box", "ball", "nap"].includes(cover),
        "请选择品牌素材。",
      );
      need(!tier || (await catalog(db)).boxes.some((b) => b.tier === tier && b.enabled), "关联款式已停用。");
      const data = {
        revision: (current?.draft.revision || 0) + 1,
        title: text(d.title, 90),
        body: text(d.body, 1800),
        alt: text(d.alt, 120, !!grant || !!cover),
        grant,
        cover,
        tier,
        rank: Math.max(0, Math.min(999, Math.floor(+d.rank || 0))),
        source: grant ? "Community portrait" : d.source === "AI sample" ? "AI sample" : "PixelPup",
      };
      await db.query(
        `insert into pp_posts(id,type,draft,state,published) values($1,$2,$3,$4,case when $4='published' then $3::jsonb else null end)
   on conflict(id) do update set draft=excluded.draft,state=case when excluded.state='published' then 'published' else pp_posts.state end,
   published=coalesce(excluded.published,pp_posts.published),updated_at=now()`,
        [key, type, data, mode === "publish" ? "published" : "draft"],
      );
      await db.query("insert into pp_versions(kind,ref,user_id,data) values('post',$1,$2,$3)", [
        key,
        u.id,
        { ...data, type },
      ]);
    }
    await audit(db, u.id, "content." + mode, key);
    return { id: key };
  }
  need(false, "Unknown action", 404);
}
