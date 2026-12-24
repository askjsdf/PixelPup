import type { DB } from "./db";
// Local-only counts. Never combine this data with a commercial dataset.
// Group by the original user or task before joining to avoid counting split payments twice.
export async function metrics(db: DB) {
  const summary = (
    await db.query(`
 with buyers as (select id from users where role='buyer'),
 paid as (select p.* from money_payments p join buyers b on b.id=p.user_id
  left join money_receipts r on r.id=p.accepted
  where p.status in ('paid','partial') and p.paid_at is not null and coalesce(r.dispute,'none')<>'lost'),
 creators as (select distinct j.user_id from creative_projects j join buyers b on b.id=j.user_id
  union select distinct j.user_id from creative_jobs j join buyers b on b.id=j.user_id where j.mode<>'test'),
 firsts as (select user_id,min(paid_at) as first_date from paid where kind='credits' group by user_id),
 mature as (select * from firsts where first_date<=now()-interval '30 days'),
 jobs as (select j.* from creative_jobs j join buyers b on b.id=j.user_id where j.mode<>'test'),
 given as (select m.user_id,min(m.created_at) as used_at from money_moves m
  join money_batches a on a.id=m.batch_id and a.source='box' join buyers b on b.id=m.user_id where m.to_bucket='spent' group by m.user_id),
 entitled as (select * from jobs where unlocked_at is not null and status='done'),
 downloads as (select distinct j.user_id from entitled j join pp_audit d on d.user_id=j.user_id and d.action='file.download'
  where exists (select 1 from jsonb_each_text(j.result->'files') rf where rf.value=d.ref))
 select
  (select count(*) from creators) creators,
  (select count(*) from creators c join firsts f on f.user_id=c.user_id) converted,
  (select count(*) from mature) mature,
  (select count(*) from mature c where exists(select 1 from paid p where p.user_id=c.user_id and p.kind='credits' and p.paid_at>c.first_date and p.paid_at<=c.first_date+interval '30 days')) recurring,
  (select count(*) from given) gift_used,
  (select count(*) from given g where exists(select 1 from paid p where p.user_id=g.user_id and p.kind='credits' and p.paid_at>g.used_at)) gift_next,
  (select count(distinct user_id) from entitled) entitled,
  (select count(*) from downloads) downloaded,
  (select count(*) from paid where kind='box') net_boxes,
  (select count(*) from jobs where status='failed') failed,
  (select count(*) from money_refunds f join buyers b on b.id=f.user_id where f.state='succeeded') refunds,
  (select count(*) from jobs where status='done') completed,
  (select count(*) from pp_events where kind='visit') visits,
  (select count(distinct user_id) from jobs where status='done') made,
  (select count(distinct d.user_id) from pp_box_drafts d where exists(select 1 from jobs j where j.user_id=d.user_id and j.status='done' and j.finished_at<=d.updated_at and j.art_id is not null and strpos(d.body::text,j.art_id)>0)) added
 `)
  ).rows[0];
  const skills = (
    await db.query(`select kind,version,count(*) as n,count(*) filter(where status='done') as completed,
  round((percentile_cont(.5) within group(order by extract(epoch from finished_at-j.created_at)) filter(where status='done'))::numeric,1) as median,
  round((percentile_cont(.95) within group(order by extract(epoch from finished_at-j.created_at)) filter(where status='done'))::numeric,1) as p95
  from creative_jobs j join users u on u.id=j.user_id and u.role='buyer' where j.mode<>'test'
  group by j.kind,j.version order by kind,version desc limit 30`)
  ).rows;
  return { summary, skills };
}
