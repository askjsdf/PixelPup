import { audit, hash, id, need, RequestError, type DB, type User } from "./db";
import { text } from "./text";
import { permittedAsset } from "./assetPermission";

const optional = (value: unknown) => value == null || value === "" ? null : text(value, 80);
const unavailable = "That item is no longer available for this pup.";
const stale = "Another device saved a newer version. Compare before saving.";
type Input = Record<string, any>;

async function pet(db: DB, u: User, key: string, lock = false) {
  const row = (await db.query(
    "select name from pets where user_id=$1 and id=$2 and not archived " + (lock ? "for update" : "for share"),
    [u.id, key],
  )).rows[0];
  need(row, unavailable, 404);
  return row.name as string;
}

// A private mock-up never grants production access or permission to send files to a model.
export async function projectAsset(db: DB, u: User, petId: string, assetId: string) {
  const row = (await db.query(
    `select a.kind, f.id as preview, a.details->>'source' as source, a.details->>'style' as style from assets a
       join pets p on p.id=a.pet_id and p.user_id=a.user_id and not p.archived
       join files f on f.id=case when a.kind='photo' then a.file_id else a.details->>'previewId' end
         and f.user_id=a.user_id and not f.deleted and not f.private
     where a.user_id=$1 and a.pet_id=$2 and a.id=$3 and a.kind in ('photo','art')
       and ${permittedAsset}
     for share of a,p,f`, [u.id, petId, assetId],
  )).rows[0];
  need(u.role === "buyer" && row, unavailable, 404);
  return row;
}

const rolesSQL = `select r.id,r.reference_id,r.style,r.features,r.version,r.parent_id,
   exists(select 1 from pp_consents c where c.user_id=r.user_id and c.purpose='character'
      and c.ref=r.id and c.revoked is null and (c.expiry is null or c.expiry>now())) as reusable
   from pp_project_roles r where r.user_id=$1 and r.pet_id=$2`;

// Validate again immediately before a future creative step. A separate per-job grant is still required.
export async function projectRole(db: DB, u: User, petId: string, key: string, use: "preview" | "creative") {
  const role = (await db.query(rolesSQL + " and r.id=$3 for share of r", [u.id, petId, key])).rows[0];
  need(role, unavailable, 404);
  const ref = await projectAsset(db, u, petId, role.reference_id);
  need(ref.kind === "photo", unavailable, 404);
  if (use !== "preview") {
    const permit = await db.query(`select id from pp_consents where user_id=$1 and ref=$2 and purpose='character'
      and revoked is null and (expiry is null or expiry>now()) for share`,[u.id,key]);
    need(use === "creative" && permit.rowCount, "This character is private.", 403);
  }
  return role;
}

async function find(db: DB, u: User, key: unknown, lock = false) {
  const row = (await db.query(
    "select * from pp_projects where user_id=$1 and id=$2" + (lock ? " for update" : ""), [u.id, text(key, 80)],
  )).rows[0];
  need(row, "Project unavailable.", 404);
  return row;
}

async function view(db: DB, u: User, p: Input) {
  const name = p.pet_id ? await pet(db, u, p.pet_id) : null;
  const image = p.asset_id ? await projectAsset(db, u, p.pet_id, p.asset_id) : null;
  let ref = image?.kind === "photo" ? p.asset_id : image?.source;
  // Independently purchased art survives deletion of its original. Never restore the withdrawn reference.
  if (ref && image.kind === "art") {
    try { await projectAsset(db,u,p.pet_id,ref); }
    catch (error) {
      if (!(error instanceof RequestError)) throw error;
      ref = null;
    }
  }
  for (const [type,key] of [["creative",p.creative_id],["box",p.box_id]] as const) {
    if (!key) continue;
    const table = type === "box" ? "pp_box_drafts" : "creative_projects";
    const linked = await db.query("select 1 from "+table+" where id=$1 and user_id=$2 and pet_id=$3",[key,u.id,p.pet_id]);
    need(linked.rowCount,unavailable,404);
  }
  const roles = ref ? (await db.query(
    rolesSQL + " and r.reference_id=$3 order by r.style, r.version desc", [u.id, p.pet_id, ref],
  )).rows : [];
  const heads = ref ? (await db.query(
    "select distinct on(style) id,style,version from pp_project_roles where user_id=$1 and pet_id=$2 order by style, version desc",
    [u.id,p.pet_id])).rows : [];
  const selected = roles.find(r => r.id === p.role_id);
  return { ...p, role_id: selected?.id ?? null, pet: name, previewId: image?.preview ?? null,
    kind: image?.kind ?? null, style: image?.style ?? null, referenceId: ref ?? null, roles, heads };
}

function placement(d: Input) {
  const { x, y, scale } = d.placement ?? { x: 0, y: 0, scale: 100 };
  need([x,y,scale].every(Number.isInteger) && Math.abs(x)<=12 && Math.abs(y)<=12 && scale>=100 && scale<=220,
    "Check the bandana placement.");
  return {x, y, scale};
}

// Older editors retain their own revisions. Opening a project never edits their drafts or signatures.
async function draft(db: DB, u: User, type: "creative" | "box", key: string, petId?: string) {
  const row = (await db.query(type === "creative"
    ? "select pet_id,kind as title,rev,data from creative_projects where user_id=$1 and id=$2 for share"
    : "select pet_id,tier as title,revision as rev,body as data from pp_box_drafts where user_id=$1 and id=$2 for share",
    [u.id, key])).rows[0];
  need(row && (!petId || row.pet_id === petId), unavailable, 404);
  const name = await pet(db, u, row.pet_id);
  const d = row.data;
  need(d && typeof d === "object" && (type !== "box" || d.pet === row.pet_id), unavailable, 404);
  const source = optional(type === "creative" ? d.sourceId : d.main);
  const related = type === "creative" ? [d.referenceId] :
    [...Object.values(d.items ?? {}), ...Object.values(d.faces ?? {}).map((face: any) => face?.asset)];
  need(related.length <= 80, unavailable);
  for (const value of new Set([source, ...related])) {
    const asset = optional(value);
    if (asset) await projectAsset(db, u, row.pet_id, asset);
  }
  return { name, source, title: row.title, petId: row.pet_id, version: row.rev };
}

async function history(db: DB, u: User, key: string, action: string) {
  const row = await find(db, u, key);
  await db.query("insert into pp_project_versions(project_id,revision,snapshot) values($1,$2,$3)",
    [key, row.revision, row]);
  await audit(db, u.id, action, key, { revision: row.revision });
  return view(db, u, row);
}

async function save(db: DB, u: User, d: Input, original?: string) {
  const before = d.id ? await find(db, u, d.id, true) : null;
  const copy = d.copy === true;
  need(!copy || before, "Choose an existing project to copy.");
  if (before && !copy) need(d.revision === before.revision, stale, 409);
  const petId = optional(d.petId), asset = optional(d.assetId), role = optional(d.roleId);
  const creative = optional(d.creativeId), box = optional(d.boxId);
  need(petId || !(asset || role || creative || box), "Choose your pup first.");
  need(!before?.pet_id || before.pet_id === petId, "Start another project for a different pup.");
  if (petId) await pet(db, u, petId, true);
  const image = asset ? await projectAsset(db, u, petId!, asset) : null;
  if (role) {
    const r = await projectRole(db, u, petId!, role, "preview");
    need(r.reference_id === (image?.kind === "photo" ? asset : image?.source), unavailable, 404);
    need(image?.kind !== "art" || image.style === (r.style === "ink" ? "graphic" : "wash"), unavailable, 404);
  }
  const cv = creative ? await draft(db, u, "creative", creative, petId!) : null;
  const bv = box ? await draft(db, u, "box", box, petId!) : null;
  const entry = before?.entry ?? d.entry;
  const restored = original && !original.startsWith("request:");
  need(["photo","bandana"].includes(entry) || (restored || before) && ["creative","box"].includes(entry),
    "Choose how to start.");
  need(d.target == null || d.target === "bandana", "Unknown mock-up.");
  const values = [text(d.name, 60), d.target ?? null, placement(d), petId, asset, role, creative, cv?.version ?? null,
    box, bv?.version ?? null, u.id];
  if (before && !copy) {
    await db.query(`update pp_projects set name=$1,target=$2,placement=$3,pet_id=$4,asset_id=$5,role_id=$6,
      creative_id=$7,creative_version=$8,box_id=$9,box_version=$10,revision=revision+1,updated_at=clock_timestamp()
      where user_id=$11 and id=$12`, [...values,before.id]);
    return history(db,u,before.id,d.overwrite === true ? "project.overwrite" : "project.update");
  }
  const key = id();
  await db.query(`insert into pp_projects(name,target,placement,pet_id,asset_id,role_id,creative_id,creative_version,
    box_id,box_version,user_id,id,entry,original,copied_from,revision)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,1)`,
    [...values,key,entry,original ?? null,before?.id ?? null]);
  return history(db,u,key,restored ? "project.restore" : copy ? "project.copy" : "project.create");
}

async function newRole(db: DB, u: User, d: Input) {
  const p = await find(db,u,d.id,true);
  need(p.revision === d.revision, stale, 409);
  need(p.pet_id && p.asset_id && d.confirmed === true, "Save the reference photo and confirm its features.");
  await pet(db,u,p.pet_id,true);
  need((await projectAsset(db,u,p.pet_id,p.asset_id)).kind === "photo", "Choose the original photo.");
  need(d.style === "ink" || d.style === "wash", "Choose a style.");
  const features = text(d.features, 200);
  need(!/[\r\n\t\u007f]/.test(features), "Use a single line for the features.");
  const last = (await db.query(
    "select id,version from pp_project_roles where user_id=$1 and pet_id=$2 and style=$3 order by version desc limit 1",
    [u.id,p.pet_id,d.style])).rows[0];
  need((last?.id ?? null) === optional(d.parentId), "This style changed. Reopen the project to compare.", 409);
  const key = id();
  await db.query(`insert into pp_project_roles(id,user_id,pet_id,reference_id,style,features,version,parent_id)
    values($1,$2,$3,$4,$5,$6,$7,$8)`, [key,u.id,p.pet_id,p.asset_id,d.style,features,(last?.version ?? 0)+1,last?.id ?? null]);
  if (d.reusable === true) await db.query(
    "insert into pp_consents(id,user_id,purpose,ref,version) values($1,$2,'character',$3,'character-v1')",
    [id(),u.id,key]);
  await db.query("update pp_projects set role_id=$1,revision=revision+1,updated_at=clock_timestamp() where id=$2",
    [key,p.id]);
  return history(db,u,p.id,"project.character");
}

// Attach a newly created editor draft in the same transaction as its first save.
// A stale hand-off rolls back the draft rather than overwriting a newer selection.
export async function attachDraft(db: DB, u: User, input: Input, type: "creative"|"box", draftId: string) {
  if (!input.labId || input.id) return;
  const p = await find(db,u,input.labId,true);
  need(p.revision===input.labRevision,stale,409);
  const source = type==="creative" ? input.sourceId : input.body?.main;
  need(p.asset_id && p.asset_id===source && p.pet_id, unavailable,404);
  const link = type==="creative" ? {creativeId:draftId} : {boxId:draftId};
  await save(db,u,{id:p.id,revision:p.revision,name:p.name,target:p.target,placement:p.placement,petId:p.pet_id,
    assetId:p.asset_id,roleId:p.role_id,creativeId:p.creative_id,boxId:p.box_id,...link});
}

export async function projects(db: DB, op: string, d: Input, u: User) {
  need(u.role === "buyer", "Use a buyer account.", 403);
  if (op === "project.list") {
    const rows = (await db.query(
      "select id,name,revision,updated_at from pp_projects where user_id=$1 order by updated_at desc", [u.id])).rows;
    const legacy = (await db.query(`select d.*,exists(select 1 from pp_audit ah where ah.action='project.review' and ah.ref=d.id and ah.user_id=$1) as review from (
      select 'creative' as type,id,kind as title,pet_id from creative_projects where user_id=$1
      union all select 'box',id,tier,pet_id from pp_box_drafts where user_id=$1
      ) d where not exists(select 1 from pp_projects p where p.user_id=$1 and
        (p.original=d.type||':'||d.id or (d.type='creative' and p.creative_id=d.id) or (d.type='box' and p.box_id=d.id)))`, [u.id])).rows;
    return { rows, legacy };
  }
  if (op === "project.get") return view(db,u,await find(db,u,d.id));
  if (op === "project.save") {
    if (d.createKey && (!d.id || d.copy === true)) {
      // A lost HTTP response must not create a second project or fork.
      need(/^[a-f0-9-]{36}$/.test(text(d.createKey,36)),"Invalid project request.");
      const request = "request:" + hash(JSON.stringify(d));
      await db.query("select pg_advisory_xact_lock(hashtext($1))",[u.id+request]);
      const replay = (await db.query("select * from pp_projects where user_id=$1 and original=$2",[u.id,request])).rows[0];
      if (replay) return view(db,u,replay);
      return save(db,u,d,request);
    }
    return save(db,u,d);
  }
  if (op === "project.role") return newRole(db,u,d);
  if (op === "project.revoke") {
    const k = text(d.roleId,80);
    const r = await db.query("select id from pp_project_roles where user_id=$1 and id=$2 for update", [u.id,k]);
    need(r.rowCount, unavailable, 404);
    await db.query("update pp_consents set revoked=now() where user_id=$1 and purpose='character' and ref=$2 and revoked is null", [u.id,k]);
    await audit(db,u.id,"character.revoke",k);
    return { revoked: true };
  }
  if (op === "project.legacy") {
    need(d.type === "creative" || d.type === "box", "Choose a draft.");
    const key = text(d.id,80), original = d.type + ":" + key;
    await db.query("select id from users where id=$1 for update", [u.id]);
    const existing = (await db.query("select id from pp_projects where user_id=$1 and original=$2", [u.id,original])).rows[0];
    if (existing) return view(db,u,await find(db,u,existing.id));
    let link;
    try { link = await draft(db,u,d.type,key); }
    catch (error) {
      if (!(error instanceof RequestError)) throw error;
      const table = d.type === "creative" ? "creative_projects" : "pp_box_drafts";
      need((await db.query("select 1 from "+table+" where user_id=$1 and id=$2",[u.id,key])).rowCount, unavailable, 404);
      await audit(db,u.id,"project.review",key,{ type:d.type });
      return { review: true };
    }
    return save(db,u,{ name: link.name + " · " + link.title, entry:d.type, petId:link.petId, assetId:link.source,
      creativeId:d.type === "creative" ? key : null, boxId:d.type === "box" ? key : null }, original);
  }
  need(false, "Unknown project action.", 404);
}
