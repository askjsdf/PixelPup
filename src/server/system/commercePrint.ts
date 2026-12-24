import { permittedAsset } from "./assetPermission";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { zipSync, strToU8 } from "fflate";
import { need, putFile, readFile, setPrivate, type DB } from "./db";
import {
  artwork,
  facesOf,
  geometry,
  versions,
  lines,
  proofSVG,
  tones,
  type Design,
  type Stock,
  type Preset,
  type Face,
  type Preview,
  type Layer,
} from "./commerceLayout";

export const hash = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");
const stable = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(stable)
    : v && typeof v === "object"
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, stable((v as any)[k])]),
        )
      : v;
export const digest = (v: unknown) => hash(JSON.stringify(stable(v)));
type Locked = { file: string; digest: string };
export type Proofs = { name: string; config: Preset; rows: Preview[]; originals: Record<string, string> };
export type Signed = {
  proofs: Proofs;
  design: Design;
  files: Record<string, Locked>;
  address: Record<string, string>;
  amounts: Record<string, any>;
  terms: string;
};
export function validText(raw: unknown, max: number, label: string, optional = false) {
  need(
    typeof raw === "string" &&
      Array.from(raw).length <= max &&
      (optional || raw.trim().length > 0) &&
      !/[\x00-\x08\x0b-\x1f\u007f]/.test(raw),
    label + " is missing or too long.",
  );
  return raw;
}
export function normalize(body: Design, config: Preset): Design {
  const { box, skus } = config;
  need(body && body.tier === box.tier && box.colors.includes(body.color), "Choose an available box color.");
  const current = versions(config);
  if (body.templates)
    need(
      Object.keys(current).length === Object.keys(body.templates).length &&
        skus.every((s) => body.templates?.[s.key] === s.version),
      "Print settings changed. Open your latest draft and review the updated layouts.",
      409,
    );
  const form: Design = {
    templates: current,
    pet: validText(body.pet, 100, "Pup"),
    tier: box.tier,
    main: validText(body.main, 100, "Artwork"),
    color: body.color,
    note: validText(body.note ?? "", 140, "Message", true),
    items: {},
    faces: {},
  };
  for (const face of facesOf(skus)) {
    const a = body.items?.[face.piece];
    if (a) form.items[face.piece] = validText(a, 100, "Picture");
    const l = body.faces?.[face.key];
    if (!l) continue;
    const layer: Layer = {};
    if (l.background) {
      need(tones.includes(l.background), "Select a valid paper color.");
      layer.background = l.background;
    }
    if (!face.note) {
      for (const k of ["x", "y", "scale"] as const)
        if (l[k] != null) {
          const n = l[k]!;
          need(
            Number.isInteger(n) && (k === "scale" ? n >= 100 && n <= 220 : Math.abs(n) <= 12),
            "Use the controls to adjust your layout.",
          );
          layer[k] = n;
        }
      if (l.asset) layer.asset = validText(l.asset, 100, "Picture");
      if (l.title != null && geometry(face, body).withName)
        layer.title = validText(l.title, 16, "Caption", true);
    }
    form.faces[face.key] = layer;
  }
  return form;
}
export async function sources(db: DB, user: string, d: Design, cfg: Preset, proof?: Proofs) {
  const pet = (
    await db.query("select name from pets where id=$1 and user_id=$2 and not archived for share", [
      d.pet,
      user,
    ])
  ).rows[0];
  need(pet && (!proof || proof.name === pet.name), "Pup profile changed. Please review the artwork again.");
  const keys = [...new Set([d.main, ...facesOf(cfg.skus).map((f) => artwork(d, f))].filter(Boolean))].sort();
  const { rows } = await db.query(
    `select a.id,a.file_id,f.digest from assets a join files f on a.file_id=f.id
   where a.user_id=$1 and a.pet_id=$2 and a.kind in ('art','photo') and a.printable and ${permittedAsset}
   and (a.expires_at is null or a.expires_at>clock_timestamp()) and a.id=any($3::text[]) and f.user_id=a.user_id and not f.deleted order by a.id for share`,
    [user, d.pet, keys],
  );
  need(
    keys.length === rows.length && rows.every((a) => !proof || proof.originals[a.id] === a.digest),
    "A picture is expired, missing, or unavailable for print. Choose a printable photo of this pup.",
  );
  return { name: pet.name as string, rows };
}
export async function archive(db: DB, user: string, b: Buffer, mime: string, filename: string) {
  const ref = await putFile(db, user, b, mime, filename);
  await setPrivate(db, ref);
  return ref;
}
async function render(f: Face, d: Design, name: string, src?: Buffer, plate = false) {
  const g = geometry(f, d),
    s = f.sku,
    asset = artwork(d, f),
    errors: string[] = [];
  const dpi = s.dpi;
  need(
    g.width >= 1 && g.height >= 1 && g.width * g.height <= 25000000 && g.max > 0 && s.safe >= 0,
    "Verify print area and supported pixel dimensions.",
  );
  let picture = "",
    effective = dpi;
  if (f.note) {
    if (lines(d.note).length > 7) errors.push("Use up to seven lines for your note.");
  } else if (src) {
    const metadata = await sharp(src).metadata();
    const source = Math.min(metadata.width!, metadata.height!);
    const mm = (g.size * (g.l.scale || 100)) / 100;
    effective = Math.floor((source * 25.4) / mm);
    if (effective < dpi)
      errors.push(
        "Artwork needs " +
          Math.ceil((dpi * mm) / 25.4) +
          " px on its shortest side. Reduce zoom or change the picture.",
      );
    const x = g.cx - g.size / 2,
      y = g.cy - g.size / 2;
    if (
      x < s.safe ||
      y < s.safe ||
      x + g.size > s.width - s.safe ||
      y + g.size > (g.withName ? s.height * 0.79 : s.height - s.safe)
    )
      errors.push("Move the portrait back inside the print area.");
    if (
      g.folded &&
      Math.abs(g.cx - s.width / 2) + g.size / 2 >=
        (s.width / 2 - s.safe * 2) * (1 - (g.cy + g.size / 2 - s.safe) / (s.height - 3 * s.safe))
    )
      errors.push("Keep the portrait clear of the folded edge.");
    const edge = Math.max(1, Math.round((mm * dpi) / 25.4));
    const image = await sharp(src).rotate().resize(edge, edge, { fit: "cover" }).png().toBuffer();
    picture = "data:image/png;base64," + image.toString("base64");
  }
  const text = f.note ? d.note : g.withName ? (g.l.title ?? name) : "";
  if (/\p{Extended_Pictographic}|[\uE000-\uF8FF\uFFFD]/u.test(text))
    errors.push("Remove unsupported symbols before printing.");
  const raw = proofSVG(f, d, name, picture);
  const image = await sharp(Buffer.from(raw)).png().withMetadata({ density: dpi }).toBuffer();
  // Only the signed surface, without cut guides or watermark, is the comparison master.
  const thumb = await sharp(image)
    .resize(480, 480, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 90 })
    .toBuffer();
  const row: Preview = {
    key: f.key,
    hash: hash(thumb),
    asset,
    thumb: "data:image/webp;base64," + thumb.toString("base64"),
    error: errors.join(" "),
    width: g.width,
    height: g.height,
    dpi: effective,
  };
  return { row, image: plate ? image : undefined, thumb };
}
export async function proofsFor(db: DB, user: string, design: Design, config: Preset): Promise<Proofs> {
  const { name, rows } = await sources(db, user, design, config);
  const prev: Preview[] = [];
  const originals: Record<string, string> = {};
  const seen = new Map<string, Buffer>();
  const outputs = new Map<string, Preview>();
  for (const a of rows) originals[a.id] = a.digest;
  for (const f of facesOf(config.skus)) {
    const asset = artwork(design, f);
    if (asset && !seen.has(asset))
      seen.set(asset, await readFile(db, user, rows.find((a) => a.id === asset).file_id));
    const key = digest([f.sku.key, f.side, asset, design.faces[f.key]]);
    let row = outputs.get(key);
    if (!row) {
      row = (await render(f, design, name, seen.get(asset))).row;
      outputs.set(key, row);
    }
    prev.push({ ...row, key: f.key });
  }
  return { name, config, rows: prev, originals };
}
export async function copyMasters(db: DB, user: string, d: Design, p: Proofs) {
  const { rows } = await sources(db, user, d, p.config, p);
  const files: Record<string, Locked> = {};
  for (const a of rows) {
    const bytes = await readFile(db, user, a.file_id);
    need(hash(bytes) === a.digest, "A source no longer matches your preview.");
    const key = await archive(db, user, bytes, "application/octet-stream", "reserved-print-master");
    files[a.id] = { file: key, digest: a.digest };
  }
  return files;
}
export function units(skus: Stock[], assigned?: string[]) {
  return facesOf(skus)
    .filter((f) => f.side === f.sku.faces[0] && (!assigned || assigned.includes(f.piece)))
    .map((f) => ({
      piece: f.piece,
      factory: f.sku.factory,
      name: f.label,
      key: f.sku.key,
      material: f.sku.material,
      weight: f.sku.weight,
      refundWeight: f.sku.refundWeight,
    }));
}
export function allocate(amount: number, unitsIn: ReturnType<typeof units>) {
  const total = unitsIn.reduce((sum, u) => sum + u.refundWeight, 0);
  need(total > 0, "Missing item weights.");
  const shares = unitsIn
    .map((u) => ({
      piece: u.piece,
      cents: Math.floor((u.refundWeight * amount) / total),
      tail: (u.refundWeight * amount) % total,
    }))
    .sort((a, b) => b.tail - a.tail || a.piece.localeCompare(b.piece));
  const rest = amount - shares.reduce((sum, u) => sum + u.cents, 0);
  return Object.fromEntries(shares.map((s, i) => [s.piece, s.cents + (i < rest ? 1 : 0)]));
}
export async function buildPacks(
  doc: Signed,
  order: string,
  version: number,
  run: string,
  assigned: string[] | null,
  master: (file: string) => Promise<Buffer>,
) {
  const faces = facesOf(doc.proofs.config.skus).filter((f) => !assigned || assigned.includes(f.piece));
  const grouped = new Map<string, Record<string, Uint8Array>>();
  const manifest: any[] = [];
  const assets = new Map<string, Buffer>();
  for (const f of faces) {
    need(/^[a-z0-9_.-]+$/i.test(f.key) && !f.key.includes(".."), "Invalid material code.");
    const ref = artwork(doc.design, f);
    if (ref && !assets.has(ref)) {
      const bytes = await master(doc.files[ref].file);
      need(hash(bytes) === doc.files[ref].digest, "Master mismatch, hold " + f.label);
      assets.set(ref, bytes);
    }
    const { row, image, thumb } = await render(f, doc.design, doc.proofs.name, assets.get(ref), true);
    const expected = doc.proofs.rows.find((p) => p.key === f.key);
    need(
      image && !row.error && expected && expected.hash === row.hash,
      "Proof mismatch on " + f.key + ". Hold for review.",
    );
    const factory = f.sku.factory;
    if (!grouped.has(factory)) grouped.set(factory, {});
    const files = grouped.get(factory)!;
    const key = f.key.replace(".", "/");
    files[key + ".png"] = image;
    files[key + "-preview.webp"] = thumb;
    files[key + "-cut.svg"] = strToU8(proofSVG(f, doc.design, "", "", "cut"));
    if (["keychain", "suncatcher"].includes(f.sku.key))
      files[key + "-white.svg"] = strToU8(proofSVG(f, doc.design, "", "", "white"));
    manifest.push({
      factory,
      piece: f.piece,
      side: f.side,
      orientation: "upright",
      item: f.label,
      version: f.sku.version,
      material: f.sku.material,
      millimetres: [f.sku.width, f.sku.height],
      pixels: [row.width, row.height],
      dpi: f.sku.dpi,
      bleed: f.sku.bleed,
      safe: f.sku.safe,
      bytes: image.length,
      sha256: hash(image),
      proof: row.hash,
    });
  }
  const packs = [];
  for (const [factory, files] of grouped) {
    files["SIMULATION.json"] = strToU8(
      JSON.stringify(
        {
          notice: "PIXELPUP SIMULATION ONLY. NOT FOR PRODUCTION.",
          order,
          version,
          run,
          factory,
          warehouse: "TEST-HUB",
          pieces: manifest.filter((f) => f.factory === factory),
        },
        null,
        2,
      ),
    );
    files["checksums.txt"] = strToU8(
      Object.keys(files)
        .sort()
        .map((k) => hash(Buffer.from(files[k])) + "  " + k)
        .join("\n"),
    );
    const bytes = Buffer.from(zipSync(files, { level: 1 }));
    packs.push({ factory, bytes, digest: hash(bytes) });
  }
  need(packs.length, "No printable faces.");
  return packs;
}
