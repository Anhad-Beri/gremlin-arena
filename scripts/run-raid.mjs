// Launches a standard raid on the live app and waits for its score.
// A non-zero exit becomes an error check-in on the scheduled-raid cron monitor.
const POLL_MS = 10_000;
const TIMEOUT_MS = 25 * 60_000;

const url = process.env.CONVEX_URL?.trim().replace(/\/+$/, "");
if (!url) {
  console.error("CONVEX_URL is not set, so no raid can run.");
  process.exit(1);
}

async function convex(kind, path, args) {
  const response = await fetch(`${url}/api/${kind}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path, args, format: "json" }),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}: ${text.slice(0, 300)}`);
  const body = JSON.parse(text);
  if (body.status !== "success") throw new Error(`${path} failed: ${body.errorMessage}`);
  return body.value;
}

async function waitForScore(raidId) {
  const deadline = Date.now() + TIMEOUT_MS;
  let last = "";
  while (Date.now() < deadline) {
    try {
      const data = await convex("query", "raids:get", { raidId });
      const line = `${data.raid.status}: ${data.runs.map((run) => `${run.gremlinId}=${run.state}`).join(" ")}`;
      if (line !== last) console.log(line);
      last = line;
      if (data.raid.status === "done") return data;
    } catch (error) {
      // One failed read should not fail a raid that is still running.
      console.warn(`Could not read the raid, trying again: ${error.message}`);
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  throw new Error(`Raid ${raidId} did not finish in ${TIMEOUT_MS / 60_000} minutes.`);
}

try {
  const raidId = await convex("mutation", "raids:create", { mode: "standard" });
  console.log(`Raid ${raidId} launched.`);
  const { raid, runs } = await waitForScore(raidId);
  const detected = runs.filter((run) => run.detectedAt != null).length;
  console.log(`Raid done. Score ${raid.score}. Sentry detected ${detected} of ${runs.length} gremlins.`);
  // Some blind spots are expected. Catching nothing means the pipeline is broken.
  if (detected === 0) throw new Error("Sentry detected none of the gremlins.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
