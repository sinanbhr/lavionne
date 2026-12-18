/** Kalıcı iş kuyruğu işleyicisi. Çalıştırma: npm run worker */
import { claimJobs, completeJob, failJob } from "../src/lib/jobs";
import { handlers } from "../src/lib/services/worker-handlers";
import { db } from "../src/lib/db";

let stopping = false;
process.on("SIGTERM", () => (stopping = true));
process.on("SIGINT", () => (stopping = true));

export async function runOnce(limit = 20) {
  const jobs = await claimJobs(limit);
  for (const j of jobs) {
    const h = handlers[j.type];
    try {
      if (!h) throw new Error(`Bilinmeyen iş türü: ${j.type}`);
      await h((j.payload ?? {}) as Record<string, unknown>);
      await completeJob(j.id);
    } catch (e) {
      await failJob(j.id, j.attempts, j.maxAttempts, (e as Error).message);
    }
  }
  return jobs.length;
}

async function main() {
  console.log("LA VIONNE worker başladı");
  while (!stopping) {
    const n = await runOnce();
    if (n === 0) await new Promise((r) => setTimeout(r, 2000));
  }
  await db.$disconnect();
}

if (process.argv[1]?.endsWith("worker.ts")) main();
