// Local rehearsal identities only. Neither the password nor the TOTP secret
// is issued through HTTP. Enrolment requires access to the private runtime.
import { createHmac, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";

export const roles = Object.freeze(["owner", "operator", "creator", "factory", "factoryb", "warehouse"]);
export function staffRole(email) {
  return roles.find((name) => email === name + "@pixelpup.test");
}
function directory(root) {
  const dir = join(root, "staff");
  mkdirSync(dir, { mode: 0o700, recursive: true });
  for (const path of [root, dir]) {
    const st = lstatSync(path);
    if (!st.isDirectory() || st.uid !== process.getuid() || st.mode & 0o077)
      throw Error("A private staff directory is required.");
  }
  return dir;
}
function file(root, name) {
  if (!roles.includes(name)) throw Error("Choose a local staff account.");
  return join(directory(root), name + ".json");
}
export function readFactor(root, name) {
  const path = file(root, name);
  try {
    const st = lstatSync(path);
    if (!st.isFile() || st.uid !== process.getuid() || st.mode & 0o077)
      throw Error("Invalid credential file permissions.");
    const data = JSON.parse(readFileSync(path, "utf8"));
    if (data.name !== name || !data.id) throw Error("Invalid staff account.");
    return data;
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
}

// This random password is never stored. The second factor uses a 160-bit
// seed for six-digit authenticator codes in 30-second intervals (RFC 6238).
const derive = promisify(scrypt);
export async function enrol(root, name, replace = false) {
  const path = file(root, name);
  const password = randomBytes(18).toString("base64url");
  const salt = randomBytes(16).toString("hex");
  const seed = randomBytes(20);
  const data = {
    name,
    id: randomUUID(),
    salt,
    verifier: (await derive(password, salt, 32)).toString("hex"),
    seed: seed.toString("hex"),
  };
  const temp = replace ? path + "." + randomUUID() : path;
  writeFileSync(temp, JSON.stringify(data), { flag: "wx", mode: 0o600 });
  if (replace) renameSync(temp, path);
  const bits = [...seed].map((b) => b.toString(2).padStart(8, "0")).join("");
  const secret = bits
    .match(/.{5}/g)
    .map((s) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"[parseInt(s, 2)])
    .join("");
  return { password, secret };
}
export function authenticator(seed, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", Buffer.from(seed, "hex")).update(counter).digest();
  return String((mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1000000).padStart(6, "0");
}
export async function verifyFactor(factor, password, code) {
  const digest = await derive(password, factor?.salt ?? "unavailable", 32);
  if (!factor || !timingSafeEqual(digest, Buffer.from(factor.verifier, "hex"))) return null;
  const now = Math.floor(Date.now() / 30000);
  for (const step of [now, now - 1, now + 1]) {
    if (timingSafeEqual(Buffer.from(authenticator(factor.seed, step)), Buffer.from(code))) return step;
  }
  return null;
}
