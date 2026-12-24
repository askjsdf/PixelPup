import { expireUploads } from "../../src/server/system/upload";
import { beat } from "../../src/server/system/health";
import { expireArtwork, purgeTick } from "../../src/server/system/privacy";
import { creativeTick } from "../../src/server/system/creative";
import { moneyTick } from "../../src/server/system/money";
import { commerceTick } from "../../src/server/system/commerce";
import { mailTick } from "../../src/server/system/queue";
import { pool, need, storageTick } from "../../src/server/system/db";
need(process.env.PP_MODE === "local" && process.env.PP_DATABASE_URL, "Isolated environment required");
let online = true;
async function repeat(name: string, task: () => Promise<unknown>, delay: number) {
  while (online) {
    try {
      await task();
    } catch (error) {
      console.error("PP_TASK_ERROR", name);
    }
    for(let left=delay; online && left>0; left-=250)
      await new Promise((resolve) => setTimeout(resolve, Math.min(left,250)));
  }
}
for (const sig of ["SIGTERM", "SIGINT"])
  process.on(sig, () => {
    online = false;
  });
void Promise.all([
  repeat("mail", async () => { await mailTick(); await beat(); }, 2300),
  repeat("storage", storageTick, 30000),
  repeat("uploads", expireUploads, 60_000),
  repeat("privacy", purgeTick, 12000),
  repeat("expiry", expireArtwork, 60_000),
  repeat("payment", moneyTick, 3400),
  repeat("creation", creativeTick, 1350),
  repeat("print", commerceTick, 1750),
]).then(() => pool.end());
