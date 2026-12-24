import { purgeTick } from "../../src/server/system/privacy";
import { creativeTick } from "../../src/server/system/creative";
import { moneyTick } from "../../src/server/system/money";
import { commerceTick } from "../../src/server/system/commerce";
import { mailTick } from "../../src/server/system/queue";
import { pool, need } from "../../src/server/system/db";
need(process.env.PP_MODE === "local" && process.env.PP_DATABASE_URL, "Isolated environment required");
let online = true;
async function repeat(name: string, task: () => Promise<unknown>, delay: number) {
  while (online) {
    try {
      await task();
    } catch (error) {
      console.error(name, (error as Error).name, (error as Error).message.slice(0, 140));
    }
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}
for (const sig of ["SIGTERM", "SIGINT"])
  process.on(sig, () => {
    online = false;
  });
void Promise.all([
  repeat("mail", mailTick, 2300),
  repeat("privacy", purgeTick, 12000),
  repeat("payment", moneyTick, 3400),
  repeat("creation", creativeTick, 1350),
  repeat("print", commerceTick, 1750),
]).then(() => pool.end());
