import { audit, need, type DB, type User } from "./db";

const seed: [string, string, number, number, number, string, number, string, number][] = [
  ["pillow", "Contour pillow", 245, 235, 96, "A", 158, "Velvet", 28],
  ["tote", "Canvas tote", 235, 240, 100, "A", 150, "Cotton canvas", 23],
  ["bandana", "Bandana", 240, 150, 100, "A", 36, "Woven fabric", 13],
  ["keychain", "Bag charm", 60, 60, 150, "B", 15, "Clear acrylic", 8],
  ["card", "Portrait card", 105, 148, 120, "B", 8, "Card stock", 5],
  ["sticker", "Sticker sheet", 90, 130, 120, "B", 4, "Matte vinyl", 2],
  ["suncatcher", "Suncatcher", 110, 110, 140, "B", 38, "Translucent acrylic", 23],
  ["blanket", "Throw blanket", 1016, 1270, 30, "A", 370, "Fleece", 40],
];
export const initialCatalog = {
  revision: 1,
  skus: seed.map(([key, name, width, height, dpi, factory, weight, material, refundWeight]) => ({
    key,
    name,
    width,
    height,
    dpi,
    factory,
    weight,
    material,
    refundWeight,
    faces: key === "card" ? ["front", "back"] : ["front"],
    qty: 1,
    bleed: 3,
    safe: 5,
    version: 1,
    enabled: true,
  })),
  boxes: ["core", "memorial", "deluxe"].map((tier, i) => ({
    tier,
    name: ["Core", "Always By Your Side", "Deluxe"][i],
    version: 1,
    priceVersion: 1,
    price: [7900, 8900, 11900][i],
    gift: 6,
    enabled: true,
    items: [
      "pillow",
      "tote",
      i === 1 ? "suncatcher" : "bandana",
      "keychain",
      "card",
      "sticker",
      ...(i === 2 ? ["blanket"] : []),
    ],
    colors: ["slate", "coral", "oat", "blush"],
  })),
};
export type Catalog = typeof initialCatalog;
export type Sku = Catalog["skus"][number];
export type Box = Catalog["boxes"][number];
export async function catalog(db: DB, lock = false, edit = false): Promise<Catalog> {
  await db.query("insert into catalog_config(id,data) values('active',$1) on conflict do nothing", [
    initialCatalog,
  ]);
  const result: Catalog = (
    await db.query(
      "select data from catalog_config where id='active'" + (edit ? " for update" : lock ? " for share" : ""),
    )
  ).rows[0].data;
  return result;
}
const string = (v: unknown, n = 80) => {
  need(typeof v === "string" && v.trim() && v.length <= n, "请填写名称、材质和供应方。");
  return v.trim();
};
const integer = (v: unknown, min: number, max: number) => {
  need(
    typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max,
    "数值范围 " + min + "–" + max,
  );
  return v;
};
const key = (v: string) => {
  need(
    typeof v === "string" && /^[a-z][a-z0-9_-]{1,31}$/.test(v),
    "编码使用英文小写字母、数字、下划线或短横线。",
  );
  return v;
};
export async function updateCatalog(db: DB, user: User, p: any) {
  need(user.role === "owner", "Owner access required.", 403);
  const c = await catalog(db, true, true);
  need(p.revision === c.revision, "配置已由其他页面更新，请刷新。", 409);
  need(
    p.item && typeof p.item === "object" && typeof p.item.enabled === "boolean" && p.confirm === true,
    "请确认发布范围。",
  );
  const o = p.item,
    name = string(o.name);
  const changed: string[] = [];
  if (p.type === "sku") {
    const k = key(o.key),
      pos = c.skus.findIndex((x) => x.key === k);
    const s: Sku = {
      key: k,
      name,
      material: string(o.material),
      factory: string(o.factory, 20),
      weight: integer(o.weight, 1, 2000),
      width: integer(o.width, 25, 1400),
      height: integer(o.height, 25, 1400),
      dpi: integer(o.dpi, 25, 600),
      safe: integer(o.safe, 0, 24),
      bleed: integer(o.bleed, 0, 12),
      refundWeight: integer(o.refundWeight, 1, 10000),
      qty: integer(o.qty, 1, 8),
      enabled: o.enabled,
      version: (c.skus[pos]?.version || 0) + 1,
      faces: o.faces?.includes("back") ? ["front", "back"] : ["front"],
    };
    need(
      s.safe * 2 < Math.min(s.width, s.height) &&
        (s.width + 2 * s.bleed) * (s.height + 2 * s.bleed) * (s.dpi / 25.4) ** 2 <= 16000000,
      "印刷面过大或安全区无效。",
    );
    need(["A", "B"].includes(s.factory), "请指定 A 或 B 厂。");
    need(k !== "card" || s.faces.includes("back"), "贺卡必须保留背面。");
    if (pos === -1) c.skus.push(s);
    else c.skus[pos] = s;
    for (const b of c.boxes.filter((b) => b.items.includes(k))) {
      changed.push(b.name);
      b.version++;
      if (!s.enabled) b.enabled = false;
    }
  } else {
    need(p.type === "box", "Unknown configuration.");
    const k = key(o.tier),
      pos = c.boxes.findIndex((x) => x.tier === k),
      old = c.boxes[pos];
    need(
      Array.isArray(o.items) &&
        o.items.length > 0 &&
        o.items.length <= 12 &&
        new Set(o.items).size === o.items.length,
      "请选择有效且不重复的单品。",
    );
    const items: string[] = o.items.map(key);
    need(
      items.every((k) => c.skus.some((s) => s.key === k && (!o.enabled || s.enabled))),
      "请先启用缺少的单品。",
    );
    const b: Box = {
      tier: k,
      name,
      items,
      enabled: o.enabled,
      price: integer(o.price, 1, 999999),
      gift: integer(o.gift, 0, 999),
      colors: initialCatalog.boxes[0].colors,
      version: old?.version || 1,
      priceVersion: (old?.priceVersion || 0) + 1,
    };
    if (old && (old.name !== name || old.enabled !== o.enabled || old.items.join() !== items.join()))
      b.version++;
    if (pos === -1) c.boxes.push(b);
    else c.boxes[pos] = b;
    changed.push(name);
  }
  for (const b of c.boxes)
    need(
      b.items.reduce((n, k) => n + (c.skus.find((x) => x.key === k)?.qty || 0), 0) <= 20,
      "每盒最多 20 件。",
    );
  c.revision++;
  await db.query("insert into pp_versions(kind,ref,user_id,data) values ('catalog',$1,$2,$3)", [
    String(c.revision),
    user.id,
    c,
  ]);
  await db.query("update catalog_config set data=$1 where id='active'", [c]);
  await audit(db, user.id, "catalog.publish", String(c.revision), {
    changed,
    reason: typeof p.reason === "string" ? p.reason.slice(0, 200) : "",
  });
  return c;
}
