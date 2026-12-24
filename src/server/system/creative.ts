import { attachDraft, projectRole } from "./projects";
import { permittedAsset } from "./assetPermission";
import { type DB, type User, tx, audit, need, id, notify, readFile, putFile, setPrivate } from "./db";
import { reserve, settle, release, lockWallet, wallet, reverseSpend } from "./moneyLedger";
import {
  preview,
  artPreview,
  compose,
  bundle,
  inspect,
  checksum,
  photoMaster,
  type Recipe,
  type Brief,
} from "./creativeRender";
import { editImage, imageModel, ProviderUncertain } from "./creativeProvider";

type Row = Record<string, any>;
const uuid = (v: unknown) => {
  need(typeof v === "string" && /^[a-zA-Z0-9_-]{6,100}$/.test(v), "Invalid reference.");
  return v;
};
const clean = (v: unknown, max: number, empty = false) => {
  const s = typeof v === "string" ? v.normalize("NFC").trim() : "";
  need(
    (s || empty) && Array.from(s).length <= max && !/[\u0000-\u001f\u007f]/u.test(s),
    "Check the text length and remove line breaks.",
  );
  return s;
};
const integer = (v: unknown, min: number, max: number) => {
  need(typeof v === "number" && Number.isInteger(v) && v >= min && v <= max, "Check the number.");
  return v;
};
const kindOf = (k: string): Recipe => {
  need(k === "portrait" || k === "stickers", "Choose a collection.");
  return k;
};
function briefFor(kind: Recipe, name: string, d: Row): Brief {
  need(["graphic", "club", "wash", "pop"].includes(d.style), "Choose a style.");
  need(kind === "portrait" || (Array.isArray(d.lines) && d.lines.length === 6), "Check all six captions.");
  const picks = d.marks ?? [];
  need(Array.isArray(picks) && picks.length <= 6, "Choose up to six features.");
  const marks = picks.map((p) => {
    need(
      p &&
        ["ear", "eye patch", "nose", "coat"].includes(p.type) &&
        p.asset &&
        (p.asset === d.sourceId || !("sourceId" in d)),
      "Check the markings on the selected reference.",
    );
    return { x: integer(p.x, 0, 1000), y: integer(p.y, 0, 1000), type: p.type, asset: uuid(p.asset) };
  });
  return {
    kind,
    name: clean(name, 16),
    style: d.style,
    marks,
    pack: d.pack === "office" ? "office" : "fetch",
    title: clean(d.title, 26, true),
    traits: clean(d.traits, 200, true),
    story: clean(d.story, 120, true),
    lines: kind === "stickers" ? d.lines.map((v: unknown) => clean(v, 16)) : [],
  };
}
const libraryQuery = `select j.id,j.pet_id,j.project_id,j.source_id,j.kind,j.version,j.mode,j.status,j.brief,j.engine,j.points,j.error,
  j.preview_id,j.art_id,j.created_at,j.finished_at,j.expires_at,j.unlocked_at,j.reruns,j.parent_id,j.config->>'name' name,
  (j.expires_at<=now()) expired,j.created_at+interval '10 minutes' check_at,j.created_at+interval '30 minutes' deadline,
  case when j.status='done' and j.unlocked_at is not null and j.expires_at>now() then j.result->'files' end files
  from creative_jobs j`;
async function options(db: DB, user: User) {
  const skills = (
    await db.query(
      `select s.kind,s.paused,v.version,v.recipe->>'name' name,
      (v.recipe->>'points')::int points,v.recipe->'captions' captions from creative_skills s join creative_versions v
      on v.kind=s.kind and v.version=case when $1=any(s.audience) and s.candidate is not null then s.candidate else s.active end
      order by s.kind`,
      [user.email.toLowerCase()],
    )
  ).rows;
  const { rows } = await db.query(
    "select 1 from creative_jobs where user_id=$1 and mode='trial' and status!='failed'",
    [user.id],
  );
  return { skills, free: !rows.length, model: imageModel(user.email), balance: await wallet(db, user.id) };
}
async function source(db: DB, user: User, assetId: string, petId: string) {
  const row = (
    await db.query(
      `select a.id,a.kind,a.file_id,p.name from assets a join pets p on p.id=a.pet_id
    where a.id=$1 and a.user_id=$2 and p.user_id=$2 and p.id=$3 and not p.archived
    and ${permittedAsset} for share of a,p`,
      [uuid(assetId), user.id, uuid(petId)],
    )
  ).rows[0];
  need(row, "Choose an available photo for this pup.", 404);
  return row;
}
async function character(db: DB, user: User, petId: string, d: Row) {
  if (!d.roleId) return {};
  const role = await projectRole(db,user,petId,uuid(d.roleId),"creative");
  need(role.reference_id === d.sourceId && d.style === (role.style==="ink"?"graphic":"wash") &&
    d.traits===role.features, "Reopen the character or start with your original photo.", 409);
  return {roleId:role.id};
}
async function project(db: DB, user: User, d: Row) {
  const petId = uuid(d.petId),
    kind = kindOf(d.kind);
  const pet = (
    await db.query("select name from pets where id=$1 and user_id=$2 and not archived", [petId, user.id])
  ).rows[0];
  need(pet, "Choose an active pup first.", 404);
  const data = {
    ...briefFor(kind, pet.name, d),
    ...(await character(db,user,petId,d)),
    sourceId: d.sourceId ? uuid(d.sourceId) : "",
    referenceId: d.referenceId ? uuid(d.referenceId) : "",
    label: clean(d.label || pet.name + " · " + kind, 54),
  };
  if (data.sourceId) await source(db, user, data.sourceId, petId);
  else need(!data.marks?.length, "Choose a reference first.");
  if (data.referenceId) await source(db, user, data.referenceId, petId);
  const record = d.id
    ? await db.query(
        `update creative_projects set data=$1,rev=rev+1,updated_at=now()
    where id=$2 and user_id=$3 and rev=$4 and kind=$5 and pet_id=$6 returning *`,
        [data, uuid(d.id), user.id, integer(d.rev, 1, 999999), kind, petId],
      )
    : await db.query(
        "insert into creative_projects(id,user_id,pet_id,kind,data) values($1,$2,$3,$4,$5) returning *",
        [id(), user.id, petId, kind, data],
      );
  if (!record.rowCount) {
    const latest = (
      await db.query("select * from creative_projects where id=$1 and user_id=$2", [d.id, user.id])
    ).rows[0];
    need(latest, "Project not found.", 404);
    return { conflict: true, latest };
  }
  await attachDraft(db,user,d,"creative",record.rows[0].id);
  return record.rows[0];
}
async function own(db: DB, user: User, jobId: string, lock = false) {
  const item = (
    await db.query(
      "select *,expires_at<=now() expired from creative_jobs where id=$1 and user_id=$2" +
        (lock ? " for update" : ""),
      [uuid(jobId), user.id],
    )
  ).rows[0];
  need(item, "Collection not found.", 404);
  return item;
}
async function queue(db: DB, user: User, d: Row) {
  const jobId = id(),
    kind = kindOf(d.kind),
    key = uuid(d.key);
  const fp = checksum(JSON.stringify(d));
  // One critical section includes eligibility, usage limits, immutable input and wallet reservation.
  await db.query("select pg_advisory_xact_lock(hashtext('pixelpup.creative.budget'))");
  const prior = (
    await db.query("select id,fingerprint from creative_jobs where user_id=$1 and request_key=$2", [
      user.id,
      key,
    ])
  ).rows[0];
  if (prior) {
    need(prior.fingerprint === fp, "Start a new request for changed options.", 409);
    return { id: prior.id };
  }
  const petId = uuid(d.petId),
    src = await source(db, user, d.sourceId, petId);
  const ref = d.referenceId ? await source(db, user, d.referenceId, petId) : null;
  need(!ref || ref.kind === "photo", "Use a photograph as a second reference.");
  need(src.kind === "photo" || kind === "stickers", "Choose a photo for your portrait.");
  const brief = { ...briefFor(kind, src.name, d), ...(await character(db,user,petId,d)) };
  const skill = (await db.query("select * from creative_skills where kind=$1 for update", [kind])).rows[0];
  need(skill && !skill.paused, "This collection is temporarily paused.", 409);
  const version =
    skill.candidate && skill.audience.includes(user.email.toLowerCase()) ? skill.candidate : skill.active;
  const config = (
    await db.query("select recipe from creative_versions where kind=$1 and version=$2", [kind, version])
  ).rows[0].recipe;
  const mode = d.mode === "trial" ? "trial" : "paid",
    price = mode === "trial" ? 0 : config.points;
  need(
    d.version === version && price === d.price,
    "The offer changed. Refresh and check your total before you continue.",
    409,
  );
  need(d.confirmed === true && d.mode === mode, "Review your collection before starting.");
  if (mode === "trial") {
    need(kind === "portrait", "The trial covers one portrait.");
    need(
      !(
        await db.query(
          "select id from creative_jobs where mode='trial' and user_id=$1 and status!='failed'",
          [user.id],
        )
      ).rowCount,
      "One trial per account.",
      409,
    );
  }
  const model = imageModel(user.email);
  const engine = d.engine === "local" ? "local" : model;
  need(
    engine && d.engine === engine && (engine === "local" || d.authorized === true),
    "Confirm the image provider and data use.",
  );
  need(
    engine !== "local" || process.env.PP_MODE === "local",
    "Photo-template rehearsals are only available locally.",
  );
  if (d.projectId) {
    const pr = (
      await db.query(
        "select * from creative_projects where id=$1 and user_id=$2 and pet_id=$3 and kind=$4 for share",
        [uuid(d.projectId), user.id, petId, kind],
      )
    ).rows[0];
    need(pr && pr.rev === d.rev, "Another device saved this project. Reload or make a copy.", 409);
    need((pr.data.roleId || "") === (d.roleId || ""), "Reopen the selected character before starting.", 409);
  }
  const estimate = engine === "local" ? 0 : config.cost * 2;
  const daily = (
    await db.query(
      `select coalesce(sum(allow_cost),0) used,coalesce(sum(allow_cost) filter(where kind=$1 and version=$2),0) current
    from creative_jobs where created_at>=date_trunc('day',now()) or status not in ('done','failed')`,
      [kind, version],
    )
  ).rows[0];
  need(
    +daily.current + estimate <= config.cap &&
      +daily.used + estimate <= Number(process.env.PIXELPUP_IMAGE_BUDGET_CENTS || 50000),
    "Today's creative allocation is full. Your credits are untouched.",
    409,
  );
  need(
    +(
      await db.query(
        "select count(*) n from creative_jobs where user_id=$1 and status not in ('done','failed')",
        [user.id],
      )
    ).rows[0].n < 3,
    "Finish a collection before starting another.",
    409,
  );
  if (price) await reserve(db, user.id, jobId, price);
  await db.query(
    `insert into creative_jobs(id,user_id,pet_id,kind,project_id,source_id,reference_id,request_key,fingerprint,version,config,brief,engine,mode,status,points,allow_cost)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'queued',$15,$16)`,
    [
      jobId,
      user.id,
      petId,
      kind,
      d.projectId || null,
      src.id,
      ref?.id || null,
      key,
      fp,
      version,
      config,
      brief,
      engine,
      mode,
      price,
      estimate,
    ],
  );
  if (engine !== "local")
    await db.query("insert into pp_consents(id,user_id,purpose,ref,version) values($1,$2,'creative',$3,$4)", [
      id(),
      user.id,
      jobId,
      engine,
    ]);
  await audit(db, user.id, "creative.submit", jobId, { kind, version, mode, price, engine });
  return { id: jobId };
}

async function unlock(db: DB, user: User, d: Row) {
  await lockWallet(db, user.id);
  const j = await own(db, user, d.id, true);
  need(j.status === "done" && !j.expired, "The preview has expired or is not ready.", 409);
  if (j.unlocked_at) return { id: j.id };
  const offer = (await options(db, user)).skills.find((s) => s.kind === j.kind);
  need(
    offer && !offer.paused && d.confirmed === true && offer.points === d.price,
    "Review the current price before unlocking.",
    409,
  );
  await reserve(db, user.id, j.id, d.price);
  await settle(db, user.id, j.id);
  const deadline = (
    await db.query(
      `update creative_jobs set unlocked_at=now(),warned=false,points=$2,expires_at=now()+interval '365 days'
    where id=$1 returning expires_at`,
      [j.id, d.price],
    )
  ).rows[0].expires_at;
  // Only the three finished pieces and their archive become downloadable. The print master stays private.
  await db.query("update files set private=false where id=any($1::text[]) and user_id=$2", [
    Object.values(j.result.files),
    user.id,
  ]);
  await db.query("update creative_files set expires_at=$2 where job_id=$1", [j.id, deadline]);
  if (j.art_id) {
    const clean = await artPreview(await readFile(db, user.id, j.result.masters[0]), false);
    const thumb = await putFile(db, user.id, clean, "image/png", "box-preview.png");
    await db.query("insert into creative_files(file_id,job_id,expires_at) values($1,$2,$3)", [
      thumb,
      j.id,
      deadline,
    ]);
    await db.query(
      "update assets set expires_at=$2,details=jsonb_set(details,'{previewId}',to_jsonb($3::text)) where id=$1",
      [j.art_id, deadline, thumb],
    );
  }
  await audit(db, user.id, "creative.unlock", j.id, { points: d.price });
  return { id: j.id };
}

async function revise(db: DB, user: User, d: Row, repair = false) {
  const j = await own(db, user, d.id, true);
  need(j.status === "done" && !j.expired && j.unlocked_at, "An unlocked collection is required.", 409);
  const key = uuid(d.key),
    fp = checksum(JSON.stringify(d));
  const prev = (
    await db.query("select id,fingerprint from creative_jobs where user_id=$1 and request_key=$2", [
      user.id,
      key,
    ])
  ).rows[0];
  if (prev) {
    need(prev.fingerprint === fp, "New options need a new request.", 409);
    return { id: prev.id };
  }
  const brief = briefFor(j.kind, j.brief.name, {
    ...j.brief,
    title: d.title ?? j.brief.title,
    lines: d.lines ?? j.brief.lines,
  });
  need(
    repair || brief.title !== j.brief.title || JSON.stringify(brief.lines) !== JSON.stringify(j.brief.lines),
    "Update your text first.",
  );
  const daily = await db.query(
    "select count(*) n from creative_jobs where user_id=$1 and mode='edit' and created_at>now()-interval '24 hours'",
    [user.id],
  );
  need(repair || +daily.rows[0].n < 60, "The local edition allows up to 60 new text versions each day.", 429);
  const jid = id();
  await db.query(
    `insert into creative_jobs(id,user_id,pet_id,kind,project_id,source_id,request_key,fingerprint,version,config,brief,engine,mode,status,points,parent_id,expires_at)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'queued',0,$14,$15)`,
    [
      jid,
      user.id,
      j.pet_id,
      j.kind,
      j.project_id,
      j.source_id,
      key,
      fp,
      j.version,
      j.config,
      brief,
      j.engine,
      repair ? "repair" : "edit",
      j.id,
      j.expires_at,
    ],
  );
  await audit(db, user.id, "creative.revise", jid, { parent: j.id });
  return { id: jid };
}

const jobLink = (id: string) => "/create/?job=" + id;
const inProgress = ["working", "checking"];
const userFor = (j: Row): User => ({ id: j.user_id, email: j.email, role: "buyer" });
async function validInputs(db: DB, j: Row) {
  if (j.parent_id) {
    const p = await own(db, userFor(j), j.parent_id);
    need(!p.expired && p.unlocked_at, "Source expired.", 409);
    return;
  }
  if (j.brief.roleId) await character(db,userFor(j),j.pet_id,{ ...j.brief,sourceId:j.source_id });
  if (j.engine !== "local") {
    const consent = await db.query(
      "select id from pp_consents where user_id=$1 and purpose='creative' and ref=$2 and version=$3 and revoked is null and (expiry is null or expiry>now()) for share",
      [j.user_id, j.id, j.engine],
    );
    need(consent.rowCount, "Creative permission expired.", 403);
  }
  await source(db, userFor(j), j.source_id, j.pet_id);
  if (j.reference_id) await source(db, userFor(j), j.reference_id, j.pet_id);
}
async function leaseCheck(db: DB, j: Row) {
  const r = (
    await db.query(
      "select status,lease,created_at+interval '30 minutes'>now() fresh from creative_jobs where id=$1 for update",
      [j.id],
    )
  ).rows[0];
  need(r && r.lease === j.lease && inProgress.includes(r.status) && r.fresh, "Lease ended.", 409);
}
async function pauseOnFailure(db: DB, j: Row) {
  const cfg = j.config;
  const {
    rows: [stats],
  } = await db.query(
    `select count(*) n, count(*) filter(where status='failed') bad from creative_jobs
    where kind=$1 and version=$2 and status in ('done','failed') and created_at>now()-make_interval(hours=>$3)`,
    [j.kind, j.version, cfg.window],
  );
  if (+stats.n < cfg.sample || stats.bad * 100 < cfg.threshold * stats.n) return;
  const message = "Quality hold · " + stats.bad + " failed of " + stats.n + " runs";
  const p = await db.query(
    "update creative_skills set paused=true,reason=$1,updated_at=now() where kind=$2 and (active=$3 or candidate=$3) and not paused",
    [message, j.kind, j.version],
  );
  if (p.rowCount) {
    for (const a of (await db.query("select id from users where role='owner' and not disabled")).rows)
      await notify(db, a.id, "creative", j.kind + " v" + j.version + " · " + message, "/admin/");
    await audit(db, null, "creative.hold", j.kind, { version: j.version, job: j.id, reason: message });
  }
}
async function fail(db: DB, j: Row, reason: string) {
  if (j.points) await release(db, j.user_id, j.id);
  await db.query(
    `update creative_jobs set status='failed',error=$2,finished_at=now(),lease=null,lease_until=null,
    allow_cost=case when status='unknown' then allow_cost else cost end where id=$1`,
    [j.id, reason],
  );
  await notify(db, j.user_id, "creative", reason + " No credits spent.", jobLink(j.id));
  await audit(db, null, "creative.failed", j.id, { reason });
  await pauseOnFailure(db, j);
}
async function deliver(db: DB, j: Row) {
  await validInputs(db, j);
  const trial = j.mode === "trial",
    printable = j.kind === "portrait";
  const exp = (
    await db.query(
      `update creative_jobs set status='done',finished_at=now(),lease=null,lease_until=null,error=null,
      expires_at=coalesce(expires_at,now()+make_interval(days=>$2)),unlocked_at=case when $3 then null else now() end,
      allow_cost=cost where id=$1 returning expires_at`,
      [j.id, trial ? 30 : 365, trial],
    )
  ).rows[0].expires_at;
  await db.query("update creative_files set expires_at=$2 where job_id=$1", [j.id, exp]);
  if (!trial)
    await db.query("update files set private=false where id=any($1::text[]) and user_id=$2", [
      Object.values(j.result.files),
      j.user_id,
    ]);
  await setPrivate(db, j.preview_id, false);
  if (printable) {
    const key = id(),
      thumb = await putFile(
        db,
        j.user_id,
        await artPreview(await readFile(db, j.user_id, j.result.masters[0]), trial),
        "image/png",
        "box-preview.png",
      );
    await db.query("insert into creative_files(file_id,job_id,expires_at) values($1,$2,$3)", [
      thumb,
      j.id,
      exp,
    ]);
    await db.query(
      `insert into assets(id,user_id,pet_id,file_id,kind,printable,label,expires_at,details)
    values($1,$2,$3,$4,'art',true,$5,$6,$7)`,
      [
        key,
        j.user_id,
        j.pet_id,
        j.result.masters[0],
        j.brief.name + " · " + j.brief.style + " · " + j.id.slice(0, 6),
        exp,
        { previewId: thumb, jobId: j.id, source: j.source_id, style: j.brief.style, engine: j.engine },
      ],
    );
    await db.query("update creative_jobs set art_id=$2 where id=$1", [j.id, key]);
  }
  if (j.points) await settle(db, j.user_id, j.id);
  await notify(
    db,
    j.user_id,
    "creative",
    j.brief.name +
      "’s " +
      (trial ? "preview" : j.kind === "portrait" ? "portrait set" : "sticker set") +
      " is ready.",
    jobLink(j.id),
  );
  await audit(db, null, "creative.ready", j.id, { points: j.points, version: j.version });
}

// Record the dispatch token before sending. A worker that lost a response cannot re-submit that slot.
async function draw(j: Row, slot: number, refs: Buffer[]) {
  const record = await tx(async (db) => {
    await leaseCheck(db, j);
    await validInputs(db, j);
    const previous = (
      await db.query("select * from creative_steps where job_id=$1 and slot=$2", [j.id, slot])
    ).rows[0];
    if (previous) {
      if (!previous.file_id) throw new ProviderUncertain("Dispatch being verified.");
      return { file: await readFile(db, j.user_id, previous.file_id), token: previous.token };
    }
    const token = id();
    await db.query("insert into creative_steps(job_id,slot,token) values($1,$2,$3)", [j.id, slot, token]);
    const cost =
      j.kind === "portrait"
        ? j.config.cost
        : Math.floor((j.config.cost * (slot + 1)) / 6) - Math.floor((j.config.cost * slot) / 6);
    await db.query(
      "update creative_jobs set cost=cost+$2,lease_until=now()+interval '4 minutes' where id=$1",
      [j.id, cost],
    );
    return { file: null, token };
  });
  if (record.file) return record.file;
  const out = await editImage({
    email: j.email,
    model: j.engine,
    refs,
    prompt: j.config.prompt + " " + (j.config.actions?.[slot] || ""),
    brief: j.brief,
    slot,
    token: record.token,
  });
  await tx(async (db) => {
    await leaseCheck(db, j);
    await validInputs(db, j);
    const file = await putFile(db, j.user_id, out.bytes, "image/png", "master-" + slot + ".png");
    await setPrivate(db, file);
    await db.query("update creative_steps set file_id=$2,provider_ref=$3,finished_at=now() where token=$1", [
      record.token,
      file,
      out.ref,
    ]);
  });
  return out.bytes;
}
async function inputs(j: Row) {
  const input = await tx(async (db) => {
    await leaseCheck(db, j);
    await validInputs(db, j);
    if (j.parent_id) {
      const parent = await own(db, userFor(j), j.parent_id);
      const masters: Buffer[] = [];
      for (const fid of parent.result.masters) masters.push(await readFile(db, j.user_id, fid));
      const files: Record<string, Buffer> = {};
      if (j.mode === "edit" && j.kind === "stickers")
        for (const [key, fid] of Object.entries(parent.result.files))
          if (key !== "archive") files[key] = await readFile(db, j.user_id, String(fid));
      return { parent, masters, files, refs: [], isArt: false };
    }
    const src = await source(db, userFor(j), j.source_id, j.pet_id);
    const refs = [await readFile(db, j.user_id, src.file_id)];
    if (j.reference_id)
      refs.push(
        await readFile(db, j.user_id, (await source(db, userFor(j), j.reference_id, j.pet_id)).file_id),
      );
    return {
      refs,
      isArt: src.kind === "art",
      parent: null,
      masters: [],
      files: {} as Record<string, Buffer>,
    };
  });
  if (input.parent) return input;
  const masters: Buffer[] = [];
  if (j.engine === "local") masters.push(input.isArt ? input.refs[0] : await photoMaster(input.refs[0]));
  else for (let i = 0; i < (j.kind === "portrait" ? 1 : 6); i++) masters.push(await draw(j, i, input.refs));
  if (new Set(masters.map(checksum)).size !== masters.length) throw Error("Repeated image.");
  return { ...input, masters };
}

async function execute(j: Row) {
  const { masters, parent, files: old } = await inputs(j);
  const reuse = j.mode === "edit" && j.kind === "stickers" ? { brief: parent.brief, files: old } : undefined;
  let files = await compose(masters, j.brief, reuse);
  await tx(async (db) => {
    await leaseCheck(db, j);
    await db.query("update creative_jobs set status='checking' where id=$1", [j.id]);
  });
  let details;
  try {
    if (process.env.PP_TEST === "1" && j.config.testMissing) delete files["sticker-6"];
    details = await inspect(files, j.kind);
  } catch {
    await tx(async (db) => {
      await leaseCheck(db, j);
      const retry = await db.query("update creative_jobs set reruns=reruns+1 where id=$1 and reruns=0", [
        j.id,
      ]);
      need(retry.rowCount, "A repair has already run.", 409);
    });
    files = await compose(masters, j.brief, j.kind === "stickers" ? { brief: j.brief, files } : undefined);
    if (process.env.PP_TEST === "1" && j.config.testMissing === "always") delete files["sticker-6"];
    details = await inspect(files, j.kind);
  }
  const sample = await preview(files, j.kind, j.mode === "trial");
  const zip = bundle(files, j.kind, j.id);
  await tx(async (db) => {
    await lockWallet(db, j.user_id);
    await leaseCheck(db, j);
    await validInputs(db, j);
    const store = async (data: Buffer, name: string, archive = false) => {
      const file = await putFile(db, j.user_id, data, archive ? "application/zip" : "image/png", name);
      await setPrivate(db, file);
      need(checksum(await readFile(db, j.user_id, file)) === checksum(data), "File verification failed.");
      await db.query(
        "insert into creative_files(file_id,job_id,expires_at) values($1,$2,now()+interval '1 day')",
        [file, j.id],
      );
      return file;
    };
    const available: Record<string, string> = {};
    for (const [key, data] of Object.entries(files)) {
      // A new archive and map refer to existing images for unchanged captions.
      if (reuse && old[key] === data) available[key] = parent.result.files[key];
      else available[key] = await store(data, key + ".png");
    }
    available.archive = await store(zip, "pixelpup-" + j.kind + "-" + j.id.slice(0, 8) + ".zip", true);
    const refs: string[] = parent ? [...parent.result.masters] : [];
    if (!parent) {
      if (j.engine === "local") refs.push(await store(masters[0], "portrait-master.png"));
      else
        for (const step of (
          await db.query("select file_id from creative_steps where job_id=$1 order by slot", [j.id])
        ).rows) {
          refs.push(step.file_id);
          await db.query(
            "insert into creative_files(file_id,job_id,expires_at) values($1,$2,now()+interval '1 day')",
            [step.file_id, j.id],
          );
        }
    }
    j.result = { files: available, masters: refs, details };
    j.preview_id = await store(sample, "preview.png");
    await db.query(
      "update creative_jobs set result=$2,preview_id=$3,lease=null,lease_until=null,status='review' where id=$1",
      [j.id, j.result, j.preview_id],
    );
    if (j.engine === "local" || parent) await deliver(db, j);
    else await audit(db, null, "creative.review", j.id);
  });
}

export async function creativeTick() {
  const next = await tx(async (db) => {
    const due = (
      await db.query(`select id,user_id from creative_jobs where status not in ('done','failed')
      and created_at<=now()-interval '30 minutes' order by created_at limit 1`)
    ).rows[0];
    if (due) {
      await lockWallet(db, due.user_id);
      const stale = (
        await db.query(
          "select * from creative_jobs where id=$1 and status not in ('done','failed') for update",
          [due.id],
        )
      ).rows[0];
      if (stale) await fail(db, stale, "We couldn't verify the full set in time.");
      return true;
    }
    const warning = (
      await db.query(`update creative_jobs set warned=true where id=(select id from creative_jobs
      where status='done' and not warned and expires_at between now() and now()+interval '7 days' order by expires_at limit 1 for update skip locked)
      returning id,user_id,expires_at`)
    ).rows[0];
    if (warning)
      await notify(
        db,
        warning.user_id,
        "creative",
        "Your artwork expires on " + new Date(warning.expires_at).toLocaleDateString("en-US") + ".",
        jobLink(warning.id),
      );
    const {
      rows: [item],
    } = await db.query(
      `update creative_jobs set lease=$1,lease_until=now()+interval '4 minutes',status='working'
      where id=(select id from creative_jobs where status='queued' or (status in ('working','checking') and lease_until<now())
      order by created_at limit 1 for update skip locked) returning *, (select email from users where id=creative_jobs.user_id) email`,
      [id()],
    );
    return item || Boolean(warning);
  });
  if (typeof next === "boolean") return next;
  try {
    await execute(next);
  } catch (e) {
    await tx(async (db) => {
      await lockWallet(db, next.user_id);
      const j = (
        await db.query(
          "select * from creative_jobs where id=$1 and lease=$2 and status in ('working','checking') for update",
          [next.id, next.lease],
        )
      ).rows[0];
      if (!j) return;
      if (e instanceof ProviderUncertain) {
        await db.query(
          "update creative_jobs set status='unknown',error='Checking your original request.',lease=null,lease_until=null where id=$1",
          [j.id],
        );
        await audit(db, null, "creative.unknown", j.id);
      } else {
        await fail(db, j, "We couldn’t verify all the images. Check your photo or contact support.");
        if (process.env.PP_TEST === "1") await audit(db, null, "creative.test", j.id, { error: String(e) });
      }
    });
  }
  return true;
}

async function admin(db: DB, user: User) {
  const skills = (await db.query("select * from creative_skills order by kind")).rows;
  const versions = (
    await db.query(
      `select v.*,coalesce(u.email,'PixelPup') author from creative_versions v left join users u on u.id=v.author_id order by kind,version desc`,
    )
  ).rows;
  const metrics = (
    await db.query(`select kind,version,mode,engine,count(*) total,count(*) filter(where status='done') delivered,
    count(*) filter(where status='failed') failures,sum(reruns) repairs,count(*) filter(where status in ('unknown','review')) to_check,
    sum(cost) cost,sum(allow_cost) committed,avg(extract(epoch from finished_at-created_at)) average,
    percentile_cont(0.95) within group(order by extract(epoch from finished_at-created_at)) p95
    from creative_jobs where created_at>now()-interval '30 days' group by kind,version,mode,engine order by kind,version desc`)
  ).rows;
  const jobs = (
    await db.query(`select j.id,j.created_at,j.finished_at,j.status,j.kind,j.version,j.mode,j.engine,j.points,j.cost,j.reruns,j.error,
    j.result->'details' details,j.brief->>'style' style,m.state,
    (select json_agg(json_build_object('slot',s.slot,'start',s.started_at,'end',s.finished_at,'ref',s.provider_ref,'token',s.token)) from creative_steps s where s.job_id=j.id) steps
    from creative_jobs j left join money_jobs m on m.task_id=j.id and m.user_id=j.user_id
    order by case when j.status in ('unknown','review') then 0 else 1 end,j.created_at desc limit 150`)
  ).rows;
  const issues = (await db.query("select * from creative_issues where status='open' order by created_at"))
    .rows;
  return { skills, versions, metrics, jobs, issues, owner: user.role === "owner" };
}

async function change(db: DB, user: User, op: string, d: Row) {
  const kind = kindOf(d.kind);
  const skill = (await db.query("select * from creative_skills where kind=$1 for update", [kind])).rows[0];
  if (op === "draft") {
    const actions =
      d.actions && Array.isArray(d.actions) && d.actions.length === 6
        ? d.actions.map((v: unknown) => clean(v, 110))
        : null;
    const captions =
      d.captions && Array.isArray(d.captions) && d.captions.length === 6
        ? d.captions.map((v: unknown) => clean(v, 16))
        : null;
    const recipe = {
      actions,
      captions,
      name: clean(d.name, 42),
      points: integer(d.points, 1, 500),
      prompt: clean(d.prompt, 860),
      cap: integer(d.cap, 2, 1_000_000),
      cost: integer(d.cost, 1, 50_000),
      window: integer(d.window, 1, 168),
      sample: integer(d.sample, 1, 200),
      threshold: integer(d.threshold, 1, 100),
    };
    need(
      recipe.cap >= recipe.cost * 2 &&
        !/(https?:\/\/|sk-[\w-]{16}|<\/?[a-z])/i.test([recipe.prompt, ...(actions || [])].join(" ")),
      "Check the budget or remove URLs, credentials and code.",
    );
    const v = (
      await db.query(
        "insert into creative_versions(kind,version,recipe,author_id) select $1,max(version)+1,$2,$3 from creative_versions where kind=$1 returning version",
        [kind, recipe, user.id],
      )
    ).rows[0].version;
    await audit(db, user.id, "creative.draft", kind, { version: v });
    return { version: v };
  }
  need(user.role === "owner", "Owner access required.", 403);
  const reason = clean(d.reason, 160);
  need(d.confirmed === true, "Confirm this change.");
  const version =
    op === "rollback" ? skill.previous : op === "publish" ? integer(d.version, 1, 1000000) : skill.active;
  const ver = (
    await db.query("select * from creative_versions where kind=$1 and version=$2", [kind, version])
  ).rows[0];
  need(ver, "Version unavailable.", 409);
  if (op === "pause" || op === "resume") {
    if (op === "resume")
      need(d.retested === true, "Retest failed samples and check remaining capacity first.");
    await db.query("update creative_skills set paused=$2,reason=$3,updated_at=now() where kind=$1", [
      kind,
      op === "pause",
      reason,
    ]);
  } else {
    need(op === "publish" || op === "rollback", "Action unavailable.", 404);
    if (!ver.approved) {
      const scores = Array.isArray(d.scores)
        ? d.scores.map((r: any) => ({
            found: r.found === true,
            score: integer(r.score, 1, 5),
            blocked: r.blocked === true,
          }))
        : null;
      need(
        scores?.length === 20 &&
          scores.filter((s: Row) => s.found).length >= 16 &&
          scores.reduce((sum: number, s: Row) => sum + s.score, 0) >= 80 &&
          !scores.some((s: Row) => s.blocked) &&
          d.reviewed === true,
        "Five dogs × four samples. Require 16 matches, mean ≥ 4, no critical defects and explicit sign-off.",
      );
      await db.query("update creative_versions set approved=true,review=$3 where kind=$1 and version=$2", [
        kind,
        version,
        { scores, reason, reviewer: user.id },
      ]);
    }
    const audience =
      op === "publish" && d.audience
        ? clean(d.audience, 1500)
            .toLowerCase()
            .split(",")
            .map((a) => a.trim())
        : [];
    need(
      audience.every((a) => /^[^\s@]+@[^\s@]+$/.test(a)),
      "Use comma-separated addresses.",
    );
    if (audience.length)
      await db.query(
        "update creative_skills set audience=$2,candidate=$3,reason=$4,updated_at=now() where kind=$1",
        [kind, audience, version, reason],
      );
    else
      await db.query(
        "update creative_skills set previous=active,active=$2,candidate=null,audience='{}',reason=$3,updated_at=now() where kind=$1",
        [kind, version, reason],
      );
  }
  await audit(db, user.id, "creative." + op, kind, { version, reason });
  return { version };
}

async function adjudicate(db: DB, user: User, d: Row, action: string) {
  const key = uuid(d.id);
  const ticket = (await db.query("select user_id from creative_jobs where id=$1", [key])).rows[0];
  need(ticket, "No task found.", 404);
  await lockWallet(db, ticket.user_id);
  const j = (await db.query("select * from creative_jobs where id=$1 for update", [key])).rows[0];
  const reason = clean(d.reason, 200);
  if (action === "proof") {
    need(j.status === "review" && j.engine !== "local", "No consented review.", 403);
    await validInputs(db, j);
    const src = await source(db, userFor(j), j.source_id, j.pet_id);
    const { default: sharp } = await import("sharp");
    const reduce = async (fid: string) =>
      "data:image/png;base64," +
      (
        await sharp(await readFile(db, j.user_id, fid))
          .resize(640, 640, { fit: "inside", withoutEnlargement: true })
          .png()
          .toBuffer()
      ).toString("base64");
    await audit(db, user.id, "creative.proof", j.id, { reason });
    return {
      original: await reduce(src.file_id),
      preview: await reduce(j.preview_id),
      traits: j.brief.traits,
    };
  }
  need(d.confirmed === true, "Confirm review.");
  if (action === "decide") {
    need(j.status === "review" || j.status === "unknown", "Task not in review.", 409);
    if (d.accepted) {
      need(
        j.status === "review" && j.result?.details?.length === (j.kind === "stickers" ? 13 : 3),
        "An incomplete set cannot be delivered.",
      );
      need(
        (
          await db.query("select 1 from pp_audit where user_id=$1 and ref=$2 and action='creative.proof'", [
            user.id,
            j.id,
          ])
        ).rowCount,
        "Open the comparison first.",
      );
      await deliver(db, j);
    } else {
      need(user.role === "owner", "Owner access required.", 403);
      await fail(db, j, "Your set didn’t pass final review.");
    }
    await audit(db, user.id, "creative.decide", j.id, { accepted: Boolean(d.accepted), reason });
    return { id: j.id };
  }
  const issue = (
    await db.query("select * from creative_issues where job_id=$1 and id=$2 and status='open' for update", [
      j.id,
      uuid(d.issue),
    ])
  ).rows[0];
  need(issue && j.status === "done", "This issue is already closed.", 409);
  let ref = j.id;
  if (d.resolution === "repair") {
    ref = (await revise(db, userFor(j), { id: j.id, key: issue.id, lines: d.lines, title: d.title }, true))
      .id;
  } else if (d.resolution === "reverse") {
    need(user.role === "owner" && j.points > 0, "A paid task and owner approval are required.", 403);
    await reverseSpend(db, j.user_id, j.id);
  } else need(d.resolution === "reply", "Select a resolution.");
  await db.query("update creative_issues set status=$2,reply=$3 where id=$1", [
    issue.id,
    d.resolution,
    reason,
  ]);
  await audit(db, user.id, "creative.resolve", j.id, {
    issue: issue.id,
    reason,
    ref,
    resolution: d.resolution,
  });
  await notify(db, j.user_id, "creative", reason, jobLink(ref));
  return { id: ref };
}

export async function creative(op: string, d: Row, user: User): Promise<any> {
  const action = op.replace(/^creative\./, "");
  if (action === "sample") return compareSamples(d, user);
  return tx(async (db) => {
    need(d && typeof d === "object", "Request missing.");
    if (action === "list") {
      const jobs = (
        await db.query(libraryQuery + " where j.user_id=$1 order by j.created_at desc", [user.id])
      ).rows;
      const projects = (
        await db.query("select * from creative_projects where user_id=$1 order by updated_at desc", [user.id])
      ).rows;
      const issues = (
        await db.query(
          "select i.* from creative_issues i join creative_jobs j on j.id=i.job_id where j.user_id=$1 order by i.created_at desc",
          [user.id],
        )
      ).rows;
      return { jobs, projects, issues, ...(await options(db, user)) };
    }
    if (action === "boxes") return boxesFor(db, user, d);
    if (action === "save") return project(db, user, d);
    if (action === "start") return queue(db, user, d);
    if (action === "unlock") return unlock(db, user, d);
    if (action === "edit") return revise(db, user, d);
    if (action === "issue") {
      const job = await own(db, user, d.id, true);
      need(job.status === "done" && !job.expired, "Choose an available collection.");
      const result = await db.query(
        "insert into creative_issues(id,job_id,problem) values($1,$2,$3) on conflict do nothing returning id",
        [id(), job.id, clean(d.problem, 360)],
      );
      need(result.rowCount, "Support is already checking this collection.", 409);
      await audit(db, user.id, "creative.issue", job.id, { report: result.rows[0].id });
      return result.rows[0];
    }
    if (action === "revoke") {
      await lockWallet(db, user.id);
      const j = await own(db, user, d.id, true);
      need(
        j.engine !== "local" && !j.parent_id && j.status !== "done" && j.status !== "failed",
        "This task isn’t waiting for external processing.",
        409,
      );
      await db.query(
        "update pp_consents set revoked=now() where user_id=$1 and purpose='creative' and ref=$2",
        [user.id, j.id],
      );
      await fail(db, j, "Permission withdrawn. No further image requests will be sent.");
      await audit(db, user.id, "creative.revoke", j.id);
      return { id: j.id };
    }
    need(user.role === "owner" || user.role === "creator", "Creative team access required.", 403);
    if (action === "admin") return admin(db, user);
    if (["proof", "decide", "resolve"].includes(action)) return adjudicate(db, user, d, action);
    return change(db, user, action, d);
  });
}

// The comparison harness uses the five owned sample identities. No customer file or model
// call is permitted in this path. External art quality still requires separate human evidence.
async function compareSamples(d: Row, user: User) {
  need(user.role === "creator" || user.role === "owner", "Creative team access required.", 403);
  need(
    process.env.PP_MODE === "local" && d.licensed === true,
    "Confirm permission to use these sample images.",
    403,
  );
  const kind = kindOf(d.kind),
    index = integer(d.index, 0, 19),
    version = integer(d.version, 1, 100000);
  const rows = await tx(async (db) => {
    const r = await db.query(
      `select s.active,base.recipe baseline,c.recipe candidate from creative_skills s
      join creative_versions base on base.kind=s.kind and base.version=s.active
      join creative_versions c on c.kind=s.kind and c.version=$2 where s.kind=$1`,
      [kind, version],
    );
    need(r.rowCount, "Unknown candidate.");
    await audit(db, user.id, "creative.sample", kind, { version, index, cost: 0 });
    return r.rows[0];
  });
  const name = ["Captain", "Otto", "Onyx", "Dot", "Peach"][Math.floor(index / 4)];
  const style = (["club", "pop", "graphic", "wash"] as const)[index % 4];
  const file = name.toLowerCase() + (name === "Captain" ? "-" + style : "") + "-photo.webp";
  const { readFile } = await import("node:fs/promises");
  const photo = await photoMaster(await readFile("public/gallery-art/" + file));
  const pack = index % 2 ? "office" : "fetch";
  const lines = ["Heard it", "On my way", "Again!", "Who, me?", "Out of juice", "See you"];
  const results = [];
  const start = Date.now();
  for (const recipe of [rows.baseline, rows.candidate]) {
    const b: Brief = {
      name,
      kind,
      pack,
      title: "Fetch champion",
      style,
      lines: recipe.captions || lines,
      traits: "",
      story: "",
    };
    const files = await compose([photo], b);
    const details = await inspect(files, kind);
    const image = await preview(files, kind, false);
    results.push({ src: "data:image/png;base64," + image.toString("base64"), verified: details.length });
  }
  return { file, results, duration: Date.now() - start };
}

/** Published, non-personal offers only. Account-specific prices are checked again before reservation. */
export async function publicSkills(
  db: DB,
): Promise<{ kind: Recipe; price: number; version: number; paused: boolean }[]> {
  return (
    await db.query(`select s.kind,(v.recipe->>'points')::int price,s.active as version,s.paused
    from creative_skills s inner join creative_versions v on v.kind=s.kind and v.version=s.active and v.approved
    order by s.kind`)
  ).rows;
}

/** Resolve actual printed faces in locked proofs, never expose the rest of the signed document. */
async function boxesFor(db: DB, user: User, d: Row) {
  const j = await own(db, user, d.id);
  if (!j.art_id) return { orders: [], drafts: [] };
  const args = [user.id, j.pet_id, j.art_id];
  const orders = (
    await db.query(
      `select o.id,s.version,s.version=o.revision as current,s.created_at,
    s.doc#>>'{design,tier}' as tier,o.stage,
    (select count(*)::int from jsonb_array_elements(s.doc#>'{proofs,rows}') as f where f->>'asset'=$3) as sides
    from pp_box_orders o join pp_box_signatures s on s.order_id=o.id and s.signer=$1
    where o.user_id=$1 and o.pet_id=$2 and exists (select 1 from jsonb_array_elements(s.doc#>'{proofs,rows}') as f where f->>'asset'=$3)
    order by s.created_at desc`,
      args,
    )
  ).rows;
  const drafts = (
    await db.query(
      `select d.id,d.tier,d.revision,d.updated_at from pp_box_drafts d where d.user_id=$1 and d.pet_id=$2
    and not exists (select 1 from pp_box_quotes q join pp_box_signatures s on s.quote_id=q.id where q.draft=d.id and q.revision=d.revision)
    and (d.body->>'main'=$3 or exists(select 1 from jsonb_each_text(d.body->'items') e where e.value=$3)
      or exists(select 1 from jsonb_each(d.body->'faces') e where e.value->>'asset'=$3))
    order by d.updated_at desc`,
      args,
    )
  ).rows;
  return { orders, drafts };
}
