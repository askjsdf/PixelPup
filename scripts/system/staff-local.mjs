import fs from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { spawnSync } from "node:child_process";
import { roles, enrol, readFactor } from "../../src/server/system/staff-factor.mjs";

process.umask(0o077);
if (!process.stdin.isTTY || !process.stdout.isTTY) throw Error("Use an interactive local terminal.");
const prompt = createInterface({ input: process.stdin, output: process.stdout });
try {
  const active = ".local-preview/active";
  const ref = fs.existsSync(active) ? fs.readFileSync(active, "utf8").trim() : "";
  const preview =
    /^[0-9a-f]{40}$/.test(ref) && fs.existsSync(".local-preview/" + ref + "/src/server/system/staff.ts");
  const port = preview ? 3022 : 3020;
  const root = path.resolve(preview ? ".local-preview/" + ref : ".", ".local-system");
  if (!fs.existsSync(path.join(root, "runtime.key"))) throw Error("请先启动对应本机系统。");
  console.log("仅限本机演练 • http://127.0.0.1:" + port + "/admin/");
  console.log("店主 owner、运营 operator、创作 creator、工厂 factory / factoryb、仓库 warehouse");
  const name = (await prompt.question("选择账号 [owner] ")).trim() || "owner";
  if (!roles.includes(name)) throw Error("请选择列表中的账号。");
  const exists = !!readFactor(root, name);
  const reset =
    exists &&
    (await prompt.question("直接回车登录。如丢失凭据，输入 RESET 使旧密码、验证器和会话失效 ")).trim() ===
      "RESET";
  if (!exists || reset) {
    const { password, secret } = await enrol(root, name, reset);
    console.log("专属账号", name + "@pixelpup.test");
    console.log("一次性展示的个人密码", password);
    console.log("在自己的验证器中手动添加时间型账号（6 位，30 秒），密钥", secret);
    await prompt.question("请保管密码并完成验证器录入。勿转发、截图或粘贴到聊天。完成后按回车打开后台。");
    process.stdout.write("\x1b[2J\x1b[3J\x1b[H");
  }
  spawnSync("open", ["http://127.0.0.1:" + port + "/admin/?staff=" + name]);
} finally {
  prompt.close();
}
