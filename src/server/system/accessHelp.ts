import { randomBytes } from "node:crypto";
import { type DB, type User, hash, id, audit, need } from "./db";
import { text } from "./text";

// Possession of this recovery receipt only reveals this reply. It cannot sign a person in.
export async function accessHelp(db: DB, data: Record<string,unknown>) {
  if (data.action === "open") {
    const body = text(data.body, 650);
    need(body.length >= 8 && !/@|\b\d{6}\b|https?:\/\//i.test(body), "Describe the issue without email addresses, codes or links.");
    const receipt = randomBytes(18).toString("base64url"), key = id();
    await db.query("insert into pp_access_help(id,lookup_hash,body) values ($1,$2,$3)", [key,hash(receipt),body]);
    await audit(db,null,"access-help.open",key);
    return { id:key, receipt };
  }
  need(data.action==="read","Unknown action.");
  const row=(await db.query("select id,created_at,reply,replied_at from pp_access_help where lookup_hash=$1",
    [hash(text(data.receipt,80))])).rows[0];
  need(row,"Check the private reference you saved.",404);
  return row;
}
export async function replyAccessHelp(db: DB, data: Record<string, unknown>, user:User) {
  need(user.role==="owner" || user.role==="operator","Operations access required.",403);
  const key=text(data.id,80), reply=text(data.reply,900);
  need(reply.length>=5 && !/@|\b\d{6}\b|https?:\/\//i.test(reply),"回复不能包含验证码、邮箱或外链。");
  const result=await db.query("update pp_access_help set reply=$1,replied_at=now(),agent=$2 where id=$3 and replied_at is null",
    [reply,user.id,key]);
  need(result.rowCount,"该请求已处理或不存在。",409);
  await audit(db,user.id,"access-help.reply",key);
  return {id:key};
}
