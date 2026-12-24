// Keep the actual Next process in the foreground of the operator's terminal.
// No login items, background jobs, port takeovers or changes to proxy settings.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const hostname = "127.0.0.1";
const url = port => "http://" + hostname + ":" + port;
const site = url(3011);
const version = "1.1";
const checkOnly = process.argv.includes("--check");

function free(port) {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", e => e.code === "EADDRINUSE" ? resolve(false) : reject(e));
    probe.listen(port, hostname, () => probe.close(() => resolve(true)));
  });
}
async function status(port) {
  try {
    const response = await fetch(url(port) + "/api/captain/", {
      redirect: "error", signal: AbortSignal.timeout(1500)
    });
    if (!response.ok) return;
    const info = await response.json();
    if (info.service === "pixelpup-captain-v1") return info;
  } catch { /* The server may still be starting. */ }
}
function report(info) {
  console.log("PixelPup Captain V" + (info.version ?? "1.0") + "  " + site + "/#ask-captain");
  console.log(info.enabled ? "已连接本机客服接口。请发送一条自由提问验证 AI 回复。" :
    "当前只提供本地问答。请检查本机密钥配置和 CAPTAIN_AI 开关。");
}
function run(file, args) {
  const child = spawn(file, args, { stdio: "inherit" });
  return new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("exit", (code, signal) => {
      if (signal === "SIGINT" || signal === "SIGTERM") resolve();
      else if (code !== 0) reject(new Error("启动失败，请查看上方的错误信息。"));
      else resolve();
    });
  });
}

async function main() {
  let port = await free(3011) ? 3011 : 3013;
  const current = await status(3011);
  if (current?.version === version) return report(current);
  if (current) throw new Error("3011 正在运行旧版完整站点，请先结束对应的旧版预览。");
  if (port === 3013) {
    const response = await fetch(site + "/", { redirect: "error", signal: AbortSignal.timeout(2500) });
    if (!response.ok || !existsSync("out/index.html") || await response.text() !== readFileSync("out/index.html", "utf8"))
      throw new Error("3011 上的页面不是当前项目的静态预览。没有更改任何服务。");
    for (const candidate of [3013, 3015]) {
      const companion = await status(candidate);
      if (companion?.version === version) return report(companion);
    }
    if (!await free(3013)) port = 3015;
    if (!await free(port)) throw new Error("本地客服端口均被占用，未更改任何服务。");
  }
  const paired = port !== 3011;
  const dir = paired ? ".next-companion" : ".next";
  let built = false;
  try {
    const manifest = JSON.parse(readFileSync(dir + "/required-server-files.json", "utf8"));
    built = existsSync(dir + "/BUILD_ID") && existsSync(dir + "/server/pages/api/captain.js") &&
      manifest.config.env.NEXT_PUBLIC_CAPTAIN_VERSION === version && manifest.config.env.NEXT_PUBLIC_CAPTAIN_MODE === "server" && manifest.config.output !== "export";
  } catch { /* First launch or partial build. */ }
  console.log("本次启动使用端口", port);
  if (checkOnly) {
    console.log(built ? "已找到服务端构建。" : "启动前需要构建。");
    return;
  }
  if (!built) await run("npm", ["run", paired ? "build:local" : "build"]);
  if (paired) process.env.PIXELPUP_COMPANION = "1";
  console.log("请保持本终端打开。按 Ctrl+C 可停止本次启动的服务。");
  const running = run(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", hostname, "--port", String(port)]);
  async function readiness() {
    for (let attempt = 0; attempt < 20; attempt++) {
      await delay(400);
      const info = await status(port);
      if (info) return report(info);
    }
    console.warn("服务还没有准备好，请检查上方日志。");
  }
  await Promise.race([running, readiness()]);
  await running;
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
