// Builds the web app with production settings and uploads the result to the gremlin-arena Vercel project.
// The output is staged and linked by name, because deploying apps/web/dist directly creates a second project called "dist".
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PROJECT = "gremlin-arena";

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: "inherit", shell: true, ...options });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run("node", ["scripts/build-web.mjs"]);

const stage = fs.mkdtempSync(path.join(os.tmpdir(), "gremlin-web-"));
fs.cpSync("apps/web/dist", stage, { recursive: true });
const config = JSON.parse(fs.readFileSync("apps/web/vercel.json", "utf8"));
fs.writeFileSync(
  path.join(stage, "vercel.json"),
  JSON.stringify({ ...config, framework: null, installCommand: "", buildCommand: "", outputDirectory: "." }, null, 2),
);

run("vercel", ["link", "--project", PROJECT, "--yes"], { cwd: stage });
const linked = JSON.parse(fs.readFileSync(path.join(stage, ".vercel", "project.json"), "utf8"));
if (linked.projectName && linked.projectName !== PROJECT) {
  console.error(`Linked to ${linked.projectName}, expected ${PROJECT}. Nothing was deployed.`);
  process.exit(1);
}
run("vercel", ["deploy", "--prod", "--yes"], { cwd: stage });
try {
  fs.rmSync(stage, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
} catch {
  console.warn(`Deployed. Windows still has the staging folder open: ${stage}`);
}
