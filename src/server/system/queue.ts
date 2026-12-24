import { tx, id, need } from "./db";
// Local delivery sinks to a private inbox, never to external mail services.
export async function mailTick() {
  const lease = id();
  const claims = await tx(
    async (db) =>
      (
        await db.query(
          `update pp_queue set lease=$1,available=now()+interval '90 seconds',attempts=attempts+1
 where id in (select id from pp_queue where kind='mail' and available<=now() and done is null and attempts<5 order by available for update skip locked limit 10)
 returning id,body`,
          [lease],
        )
      ).rows,
  );
  for (const task of claims)
    await tx(async (db) => {
      const claim = await db.query(
        "update pp_queue set done=now() where id=$1 and lease=$2 and done is null returning id",
        [task.id, lease],
      );
      need(claim.rowCount, "Delivery taken over.", 409);
      await db.query("insert into pp_mail(id,user_id,body) values($1,$2,$3) on conflict do nothing", [
        task.id,
        task.body.userId,
        task.body,
      ]);
    });
  return claims.length;
}
