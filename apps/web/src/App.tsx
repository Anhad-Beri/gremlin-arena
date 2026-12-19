import { BROWSER_GREMLINS, GREMLINS, SENTRY_FEATURES, STANDARD_IDS, playFor } from "@gremlin/shared";
import { useAction, useMutation, useQuery } from "convex/react";
import { Command } from "cmdk";
import { Activity, Keyboard, Moon, Sun } from "lucide-react";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Link, Route, Routes, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { FixPlan } from "@/components/FixPlan";
import { forceReplay, Sentry, setCheckoutFlag } from "./sentry";

function visitorId() {
  const key = "gremlin-visitor";
  const existing = localStorage.getItem(key);
  if (existing) return existing;
  const created = `visitor-${crypto.randomUUID()}`;
  localStorage.setItem(key, created);
  return created;
}

function workspaceSecret() {
  const key = "gremlin-workspace-secret";
  const existing = localStorage.getItem(key);
  if (existing) return existing;
  const created = crypto.randomUUID() + crypto.randomUUID();
  localStorage.setItem(key, created);
  return created;
}

function agentSecret() {
  const key = "gremlin-agent-secret";
  const existing = localStorage.getItem(key);
  if (existing) return existing;
  const created = crypto.randomUUID() + crypto.randomUUID();
  localStorage.setItem(key, created);
  return created;
}

function traceArg() {
  const trace = Sentry.getTraceData();
  return { sentryTrace: trace["sentry-trace"], baggage: trace.baggage };
}

function Shell({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [light, setLight] = useState(() => document.documentElement.classList.contains("light"));
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      if (event.key.toLowerCase() === "r") navigate("/raid/new");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);
  return (
    <div className="mx-auto min-h-screen max-w-6xl px-4 py-6">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <Link to="/" className="text-[16px] font-medium tracking-tight">Gremlin Arena</Link>
        <nav className="flex flex-wrap items-center gap-4 text-[13px] text-[var(--muted)]">
          <Link to="/connect">Test my setup</Link>
          <Link to="/raid/new">Demo raid</Link>
          <Link to="/coverage">Coverage</Link>
          <a href="https://github.com/Anhad-Beri/gremlin-arena">GitHub</a>
          <button type="button" aria-label="Command palette" onClick={() => setOpen(true)} className="inline-flex items-center gap-1"><Keyboard size={16} /><span className="mono text-[11px]">Ctrl K</span></button>
          <button
            type="button"
            aria-label="Toggle color theme"
            onClick={() => {
              document.documentElement.classList.toggle("light");
              setLight(document.documentElement.classList.contains("light"));
            }}
          >
            {light ? <Moon size={16} /> : <Sun size={16} />}
          </button>
        </nav>
      </header>
      {children}
      {open && (
        <div className="fixed inset-0 z-50 bg-black/50 p-4" onClick={() => setOpen(false)}>
          <Command className="mx-auto mt-24 max-w-lg rounded-xl border bg-[var(--surface)] p-2 text-[var(--text)]" onClick={(event) => event.stopPropagation()}>
            <Command.Input placeholder="Jump…" className="w-full bg-transparent px-3 py-2 outline-none" autoFocus />
            <Command.List className="mt-2">
              <Command.Item className="cursor-pointer rounded-lg px-3 py-2 aria-selected:bg-[var(--surface-2)]" onSelect={() => { setOpen(false); navigate("/connect"); }}>Test my Sentry setup</Command.Item>
              <Command.Item className="cursor-pointer rounded-lg px-3 py-2 aria-selected:bg-[var(--surface-2)]" onSelect={() => { setOpen(false); navigate("/raid/new"); }}>Launch a raid</Command.Item>
              <Command.Item className="cursor-pointer rounded-lg px-3 py-2 aria-selected:bg-[var(--surface-2)]" onSelect={() => { setOpen(false); navigate("/coverage"); }}>Open coverage</Command.Item>
              <Command.Item className="cursor-pointer rounded-lg px-3 py-2 aria-selected:bg-[var(--surface-2)]" onSelect={() => { setOpen(false); navigate("/shop"); }}>Open Crumb & Co.</Command.Item>
            </Command.List>
          </Command>
        </div>
      )}
    </div>
  );
}

function Landing() {
  const raids = useQuery(api.raids.listRecent, {});
  const fame = raids?.find((raid) => raid.hallOfFame);
  const data = useQuery(api.raids.get, fame ? { raidId: fame._id } : "skip");
  const [index, setIndex] = useState(0);
  const events = data?.events ?? [];
  useEffect(() => {
    if (!events.length) return;
    const timer = setInterval(() => setIndex((value) => (value + 1) % events.length), 1600);
    return () => clearInterval(timer);
  }, [events.length]);
  return (
    <Shell>
      <div className="grid items-start gap-8 lg:grid-cols-[1.2fr_0.8fr]">
        <section>
          <p className="mono text-[12px] uppercase tracking-[0.16em] text-[var(--cyan)]">Fire drill for your Sentry setup</p>
          <h1 className="mt-3 max-w-xl text-[44px] font-medium leading-[1.05]">Which failures would your Sentry actually catch?</h1>
          <p className="mt-4 max-w-xl text-[16px] text-[var(--muted)]">
            Connect an org, audit the setup, and fire labeled test failures through it. Crumb & Co. is the built-in demo so you can watch a full raid first.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button asChild><Link to="/connect">Test my Sentry setup</Link></Button>
            <Button variant="outline" asChild><Link to="/raid/new">Watch a demo raid</Link></Button>
            <Button variant="outline" asChild><Link to="/connect?demo=1">Try with the demo org: no token needed</Link></Button>
          </div>
        </section>
        <aside className="hairline p-4" aria-live="polite">
          <div className="mb-3 flex items-center gap-2 text-[12px] text-[var(--muted)]"><Activity size={16} /> Hall of Fame feed</div>
          <ol className="mono space-y-2 text-[12px]">
            {events.length === 0 && <li className="text-[var(--muted)]">The recorded raid loads its timeline here.</li>}
            {events.slice(0, 8).map((event, eventIndex) => (
              <li key={event._id} className={eventIndex === index % Math.max(events.length, 1) ? "text-[var(--cyan)]" : "text-[var(--muted)]"}>
                {event.actor} · {event.message}
              </li>
            ))}
          </ol>
        </aside>
      </div>
      <section className="mt-10 grid gap-3 md:grid-cols-3">
        {[["Connect", "Point the arena at a Sentry org, or use the demo org."], ["Attack", "Gremlins break the demo bakery on purpose."], ["Fix", "Blind spots come with the monitor to create, then a re-run."]].map(([title, body]) => (
          <article key={title} className="hairline p-4"><p className="font-medium">{title}</p><p className="mt-2 text-[13px] text-[var(--muted)]">{body}</p></article>
        ))}
      </section>
      <p className="mt-6 max-w-2xl text-[14px] text-[var(--muted)]">Sentry only catches what the project is set up to record and alert on. Gremlin Arena checks that setup with failures you can see.</p>
    </Shell>
  );
}

function Connect() {
  const navigate = useNavigate();
  const create = useMutation(api.workspaces.create);
  const saveOrg = useMutation(api.workspaces.saveOrg);
  const saveSecret = useAction(api.secrets.save);
  const [step, setStep] = useState(0);
  const [org, setOrg] = useState("");
  const [region, setRegion] = useState("sentry.io");
  const [token, setToken] = useState("");
  const [dsn, setDsn] = useState("");
  const started = useRef(false);
  useEffect(() => {
    if (started.current || localStorage.getItem("gremlin-workspace-ready")) return;
    started.current = true;
    const secret = workspaceSecret();
    const agent = agentSecret();
    void create({ secret, agentSecret: agent })
      .then(() => saveSecret({ secret, field: "agent", value: agent }))
      .then(() => localStorage.setItem("gremlin-workspace-ready", "1"))
      .catch(() => undefined);
  }, [create, saveSecret]);
  const secret = workspaceSecret();
  return (
    <Shell>
      <p className="mono text-[12px] text-[var(--muted)]">Step {step + 1} of 2</p>
      <h1 className="mt-2 text-[28px]">Connect Sentry</h1>
      {step === 0 && (
        <p className="mt-3"><Button variant="outline" onClick={() => navigate("/workspace/me")}>Try with the demo org: no token needed</Button></p>
      )}
      {step === 0 && (
        <div className="mt-6 max-w-lg space-y-3">
          <p className="text-[var(--muted)]">Level 1 only needs read scopes: <span className="mono">org:read project:read event:read</span>.</p>
          <a className="text-[var(--cyan)]" href={`https://${org || "sentry"}.sentry.io/settings/account/api/auth-tokens/`} target="_blank" rel="noreferrer">Create token in Sentry</a>
          <label className="block text-[13px]">Org slug<input className="mt-1 w-full rounded-lg border bg-transparent px-3 py-2" value={org} onChange={(event) => setOrg(event.target.value)} /></label>
          <label className="block text-[13px]">Region
            <select className="mt-1 w-full rounded-lg border bg-transparent px-3 py-2" value={region} onChange={(event) => setRegion(event.target.value)}>
              <option value="sentry.io">US · sentry.io</option>
              <option value="de.sentry.io">EU · de.sentry.io</option>
            </select>
          </label>
          <Button onClick={async () => { if (org) await saveOrg({ secret, orgSlug: org, region }); setStep(1); }}>Continue</Button>
        </div>
      )}
      {step === 1 && (
        <div className="mt-6 max-w-lg space-y-3">
          <label className="block text-[13px]">Read token<input className="mt-1 w-full rounded-lg border bg-transparent px-3 py-2" type="password" value={token} onChange={(event) => setToken(event.target.value)} autoComplete="off" /></label>
          <label className="block text-[13px]">Project DSN for the drill<input className="mt-1 w-full rounded-lg border bg-transparent px-3 py-2" type="password" value={dsn} onChange={(event) => setDsn(event.target.value)} autoComplete="off" /></label>
          <div className="flex gap-2">
            <Button onClick={async () => {
              if (token) await saveSecret({ secret, field: "token", value: token });
              if (dsn) await saveSecret({ secret, field: "dsn", value: dsn });
              setToken("");
              setDsn("");
              navigate("/workspace/me");
            }}>Save and continue</Button>
            <Button variant="outline" onClick={() => navigate("/workspace/me")}>Skip, use the demo org</Button>
          </div>
        </div>
      )}
    </Shell>
  );
}

function Workspace() {
  const secret = workspaceSecret();
  const data = useQuery(api.workspaces.get, { secret });
  const audit = useAction(api.audit.run);
  const drill = useAction(api.drill.run);
  const remove = useMutation(api.workspaces.remove);
  const kill = useMutation(api.workspaces.kill);
  const enqueue = useAction(api.liveFire.enqueue);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [writeToken, setWriteToken] = useState("");
  const saveSecret = useAction(api.secrets.save);
  const run = async (name: string, work: () => Promise<unknown>) => {
    setBusy(name);
    setProblem("");
    try {
      await work();
    } catch (error) {
      setProblem(error instanceof Error ? error.message.replace(/^.*Uncaught Error: /s, "").split("\n")[0] : `The ${name} failed`);
    }
    setBusy("");
  };
  const latest = data?.audits?.[data.audits.length - 1];
  const report = latest?.report ? JSON.parse(latest.report) as { rows: Array<{ id: string; name: string; grade: string; why: string; fix: string }>; score: number } : null;
  const latestDrill = data?.drills?.[data.drills.length - 1];
  const drillReport = latestDrill?.report ? JSON.parse(latestDrill.report) as { steps: Array<{ name: string; result?: string; ok?: boolean; detail: string; url?: string }>; score: number } : null;
  if (!data) return <Shell><p>Loading workspace…</p></Shell>;
  return (
    <Shell>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="mono text-[12px] text-[var(--muted)]">{data.orgSlug ?? "demo org"} · {data.region}</p>
          <h1 className="text-[28px]">Setup report {report ? <span className="mono text-[var(--lime)]">{report.score}</span> : null}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy !== ""} onClick={() => void run("audit", () => audit({ secret, demo: !data.hasToken }))}>{busy === "audit" ? "Auditing…" : "Run audit"}</Button>
          <Button variant="outline" disabled={!consent || busy !== ""} onClick={() => void run("drill", () => drill({ secret, demo: !data.hasDsn, consent }))}>{busy === "drill" ? "Drilling…" : "Run drill"}</Button>
        </div>
      </div>
      <label className="mt-4 flex items-center gap-2 text-[13px]"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /> I understand this sends labeled gremlin-drill events.</label>
      {busy === "drill" && <p className="mt-3 text-[13px] text-[var(--cyan)]">Test signals are on their way. Waiting for Sentry to show each one, which can take up to 90 seconds…</p>}
      {problem && <p className="mt-3 text-[13px] text-[var(--red)]">{problem}</p>}
      {data.auditProgress && <p className="mt-3 text-[13px] text-[var(--cyan)]">{data.auditProgress}</p>}
      {drillReport && (
        <section className="mt-6">
          <h2 className="text-[16px]">Pipeline drill <span className="mono text-[var(--lime)]">{drillReport.score}</span></h2>
          <ul className="mt-3 space-y-2">
            {drillReport.steps.map((step) => {
              const result = step.result ?? (step.ok ? "Pass" : "Fail");
              return (
                <li key={step.name} className="hairline px-3 py-2 text-[13px]">
                  <span className="mono" style={{ color: result === "Pass" ? "var(--lime)" : result === "Skipped" ? "var(--muted)" : "var(--amber)" }}>{result}</span> {step.name} — {step.detail}
                  {step.url && <> <a className="text-[var(--cyan)]" href={step.url} target="_blank" rel="noreferrer">Open in Sentry</a></>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {(report?.rows ?? GREMLINS.map((gremlin) => ({ id: gremlin.id, name: gremlin.name, grade: "Not checked yet", why: "Run the audit to check this capability in the connected org.", fix: gremlin.attack }))).map((row) => (
          <article key={row.id} className="hairline p-3">
            <div className="flex items-center justify-between"><p className="font-medium">{row.name}</p><span className="mono text-[12px]" style={{ color: row.grade === "Covered" ? "var(--lime)" : row.grade === "Partial" || row.grade === "Unknown" ? "var(--amber)" : row.grade === "Not checked yet" ? "var(--muted)" : "var(--red)" }}>{row.grade}</span></div>
            <p className="mt-2 text-[13px] text-[var(--muted)]">{row.why}</p>
            <p className="mt-2 text-[12px]">{row.fix}</p>
          </article>
        ))}
      </div>
      {report && (
        <div className="mt-6 space-y-3">
          <FixPlan target={{ secret }} applied={data.fixes} />
          {data.hasToken && !data.hasWriteToken && (
            <form className="hairline flex flex-wrap items-end gap-2 p-4" onSubmit={(event) => { event.preventDefault(); void run("token", async () => { await saveSecret({ secret, field: "writeToken", value: writeToken }); setWriteToken(""); }); }}>
              <label className="block min-w-64 flex-1 text-[13px]">Write token, only needed to apply fixes (scopes: org:read, project:write, alerts:write)<input className="mt-1 w-full rounded-lg border bg-transparent px-3 py-2" type="password" autoComplete="off" value={writeToken} onChange={(event) => setWriteToken(event.target.value)} /></label>
              <Button type="submit" variant="outline" disabled={!writeToken || busy !== ""}>Save token</Button>
            </form>
          )}
        </div>
      )}
      {latest && <p className="mt-4 text-[13px]">Share link: <Link className="text-[var(--cyan)]" to={`/share/${latest.shareToken}`}>/share/{latest.shareToken}</Link></p>}
      {data.liveFire && <p className="mt-6 text-[13px]">Live fire: {data.liveFire.status === "queued" ? "waiting for the agent to pick it up" : data.liveFire.status === "dispatched" ? "the agent is running it" : data.liveFire.status === "done" ? `the agent ran it. ${data.liveFire.detail}` : `${data.liveFire.status}. ${data.liveFire.detail}`}</p>}
      <div className="mt-6 flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy !== ""} onClick={() => void run("live fire", () => enqueue({ secret, gremlinId: "G01" }))}>Live fire: tagged error</Button>
        <Button variant="outline" onClick={() => void kill({ secret, killed: !data.killed })}>{data.killed ? "Release kill switch" : "Kill switch"}</Button>
        <Button variant="outline" onClick={async () => { await remove({ secret }); localStorage.removeItem("gremlin-workspace-secret"); localStorage.removeItem("gremlin-agent-secret"); location.href = "/"; }}>Delete workspace and all data</Button>
      </div>
    </Shell>
  );
}

function Share() {
  const { token } = useParams();
  const data = useQuery(api.workspaces.sharedReport, token ? { shareToken: token } : "skip");
  const report = data?.report ? JSON.parse(data.report) as { rows: Array<{ id: string; name: string; grade: string; why: string }>; score: number } : null;
  if (!data || !report) return <Shell><p>Report not found.</p></Shell>;
  return (
    <Shell>
      <h1 className="text-[28px]">Shared setup report <span className="mono">{report.score}</span></h1>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">{report.rows.map((row) => <article key={row.id} className="hairline p-3"><p>{row.name}</p><p className="mono text-[12px]">{row.grade}</p><p className="text-[13px] text-[var(--muted)]">{row.why}</p></article>)}</div>
    </Shell>
  );
}

const FIXABLE = ["G02", "G07", "G11", "G13", "G16"];
const SEER_IDS = ["G01", "G08", "G14"];
const ANCHOR_DOWN = /Anchor HTTP|ANCHOR_API_KEY|public WEB_URL/i;

function viaName(id: string | undefined) {
  return id ? SENTRY_FEATURES.find((feature) => feature.id === id)?.name ?? id : "—";
}

function agentPrompt(name: string, play: { what: string; why: string; steps: string[]; snippet?: string }) {
  return [`Fix a gap in this app's Sentry setup, found by the Gremlin Arena test "${name}".`, `What happened: ${play.what}`, `Likely cause: ${play.why}`, "Do this:", ...play.steps.map((step) => `- ${step}`), ...(play.snippet ? ["Example:", play.snippet] : []), "Check the current Sentry docs first, change only the Sentry setup, and show me the diff before committing."].join("\n");
}

const NODES = [
  { id: "browser", label: "Browser", x: 40, y: 40 },
  { id: "convex", label: "Convex", x: 180, y: 40 },
  { id: "worker", label: "Worker", x: 320, y: 40 },
  { id: "llm", label: "LLM", x: 460, y: 40 },
  { id: "cache", label: "Cache", x: 180, y: 120 },
  { id: "queue", label: "Queue", x: 320, y: 120 },
];

function nodeFor(gremlinId: string) {
  if (gremlinId === "G06" || gremlinId === "G07" || gremlinId === "G08") return "llm";
  if (gremlinId === "G04") return "cache";
  if (gremlinId === "G05") return "queue";
  if (gremlinId === "G01" || gremlinId === "G03" || gremlinId === "G09" || gremlinId === "G10") return "browser";
  if (gremlinId === "G02" || gremlinId === "G11" || gremlinId === "G12" || gremlinId === "G13" || gremlinId === "G15" || gremlinId === "G16") return "worker";
  return "convex";
}

function stepIndex(state: string, explained: boolean) {
  if (state === "queued") return 0;
  if (state === "attacking") return 1;
  if (state === "landed") return 3;
  if (state === "detected") return explained ? 5 : 4;
  if (state === "blind_spot" || state === "inconclusive" || state === "partial") return 4;
  return 2;
}

const STEP_LABELS = ["Arming", "Attacking", "Impact", "Listening", "Detected", "Explained", "Scored"];

// Attacks that only a browser can do. Each launch runs once per page.
function useClientGremlins(raidId: string | undefined, runs: Array<{ _id: Id<"gremlinRuns">; gremlinId: string; state: string; launchedAt?: number }> | undefined) {
  const ran = useMutation(api.runState.browserAttackRan);
  const done = useRef(new Set<string>());
  useEffect(() => {
    if (!raidId || !runs) return;
    for (const run of runs) {
      const key = `${run._id}:${run.launchedAt}`;
      if (run.state !== "landed" || !BROWSER_GREMLINS.includes(run.gremlinId) || done.current.has(key)) continue;
      done.current.add(key);
      const tags = { raid_id: raidId, gremlin_id: run.gremlinId };
      if (run.gremlinId === "G10") {
        const script = document.createElement("script");
        script.text = "window.__gremlin = 1";
        document.body.appendChild(script);
      }
      // Refuse direct calls to sentry.io, like an ad blocker does, then report an error. It can only arrive through the tunnel.
      if (run.gremlinId === "G17") {
        const real = window.fetch;
        window.fetch = (input, init) => {
          const url = input instanceof Request ? input.url : String(input);
          return /(^|\.)sentry\.io$/.test(new URL(url, location.href).hostname) ? Promise.reject(new TypeError("Blocked by Ad-Block Ninja")) : real(input, init);
        };
        Sentry.captureException(new Error("Checkout widget failed while an ad blocker was on"), { tags });
        void Sentry.flush(5000).finally(() => { window.fetch = real; });
      }
      if (run.gremlinId === "G18") Sentry.captureFeedback({ message: "The coupon button does nothing", name: "Angry Customer" }, { captureContext: { tags } });
      void ran({ runId: run._id });
    }
  }, [raidId, runs, ran]);
}

// SENTRY:F26-sentry-mcp
function CopilotTools({ calls }: { calls: Array<{ name: string; detail: string; ok: boolean; ms: number }> }) {
  if (!calls.length) return <p className="mt-1 text-[11px] text-[var(--muted)]">No Sentry MCP tools were called for this answer.</p>;
  return (
    <div className="mt-1 rounded-lg border p-2 text-[11px]">
      <p className="text-[var(--muted)]">Sentry MCP, read-only: {calls.length} tool {calls.length === 1 ? "call" : "calls"}</p>
      <ul className="mono mt-1 space-y-1">
        {calls.map((call, index) => (
          <li key={index} className="break-words">
            <span style={{ color: call.ok ? "var(--cyan)" : "var(--amber)" }}>{call.name}</span> {call.ok ? "" : "failed "}
            <span className="text-[var(--muted)]">{call.detail} {(call.ms / 1000).toFixed(1)}s</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RaidLive() {
  const { raidId } = useParams();
  const id = raidId as Id<"raids">;
  const data = useQuery(api.raids.get, raidId ? { raidId: id } : "skip");
  const ask = useAction(api.copilotActions.ask);
  const fixes = useQuery(api.fixState.listForRaid, raidId ? { raidId: id } : "skip");
  const rerun = useAction(api.fixes.rerun);
  const clicked = useRef("");
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState("Issue");
  const [question, setQuestion] = useState("What was the slowest detection?");
  const [now, setNow] = useState(Date.now());
  const seen = useMemo(() => new Set<string>(), []);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (raidId) {
      Sentry.setTag("raid_id", raidId);
      forceReplay();
    }
  }, [raidId]);
  useClientGremlins(raidId, data?.raid.status === "running" ? data.runs : undefined);
  const rageFallback = Boolean(data?.runs.some((run) => run.gremlinId === "G09" && run.state === "landed" && ANCHOR_DOWN.test(run.evidence?.detail ?? "")));
  useEffect(() => {
    if (!rageFallback || !raidId || clicked.current === raidId) return;
    let clicks = 0;
    let readyAt = 0;
    const timer = setInterval(() => {
      const frame = document.getElementById("rage-fallback") as HTMLIFrameElement | null;
      const button = frame?.contentDocument?.querySelector<HTMLButtonElement>("button.apply-coupon");
      if (!button) return;
      // Give Session Replay a moment to take its first snapshot.
      readyAt ||= Date.now();
      if (Date.now() - readyAt < 3000) return;
      clicked.current = raidId;
      button.click();
      clicks += 1;
      if (clicks >= 8) clearInterval(timer);
    }, 180);
    return () => clearInterval(timer);
  }, [raidId, rageFallback]);
  useEffect(() => {
    for (const run of data?.runs ?? []) {
      if (run.state === "detected" && !seen.has(run._id)) {
        seen.add(run._id);
        const name = GREMLINS.find((gremlin) => gremlin.id === run.gremlinId)?.name ?? run.gremlinId;
        toast(`${name} caught${run.ttdMs != null ? ` in ${(run.ttdMs / 1000).toFixed(1)}s` : ""} via ${viaName(run.detectedVia)}`);
      }
    }
  }, [data?.runs, seen]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "e") setSelected((value) => value ?? data?.runs[0]?._id ?? null);
      const lane = Number(event.key);
      if (lane >= 1 && lane <= 9) setSelected(data?.runs[lane - 1]?._id ?? null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [data?.runs]);
  if (!data) return <Shell><p>Loading raid…</p></Shell>;
  const detected = data.runs.filter((run) => run.state === "detected").length;
  const elapsed = Math.round((now - (data.raid.startedAt ?? data.raid.createdAt)) / 1000);
  const active = data.runs.find((run) => run.state === "attacking" || run.state === "landed");
  const hot = active ? nodeFor(active.gremlinId) : "";
  const picked = data.runs.find((run) => run._id === selected);
  const play = picked ? playFor(picked.gremlinId, picked.verdict ?? (picked.state === "detected" ? "detected" : "true_blind")) : null;
  return (
    <Shell>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="mono text-[12px] text-[var(--muted)]">{data.raid.mode} · {data.raid.status} · {elapsed}s</p>
          <h1 className="text-[28px]">Live raid</h1>
        </div>
        <div className="mono text-[12px] text-[var(--muted)]">
          <p title="Sentry pushes errors here by signed webhook. Everything else is read from its API.">Webhook {data.signals.some((signal) => signal.source === "webhook") ? "● live" : "○ waiting for a signal"}</p>
          <p>{data.runs.filter((run) => run.state !== "queued" && run.state !== "attacking" && run.state !== "landed").length} of {data.runs.length} gremlins resolved</p>
          <p>API poll {data.raid.status === "done" ? "○ finished" : "● every 10s"}</p>
          <p>Seer {data.runs.some((run) => run.evidence?.seerRootCause) ? "● root cause written" : data.runs.some((run) => run.evidence?.seerStatus) ? "○ could not run" : "○ waiting"}</p>
        </div>
        <div className="mono text-[28px] text-[var(--lime)]">{data.raid.status === "done" ? data.raid.score ?? "—" : `${detected}/${data.runs.length}`}</div>
      </div>
      <svg viewBox="0 0 560 180" className="hairline mb-4 h-40 w-full" role="img" aria-label="System map">
        <line x1="70" y1="55" x2="190" y2="55" stroke="rgba(255,255,255,0.15)" />
        <line x1="230" y1="55" x2="330" y2="55" stroke="rgba(255,255,255,0.15)" />
        <line x1="370" y1="55" x2="470" y2="55" stroke="rgba(255,255,255,0.15)" />
        {NODES.map((node) => (
          <g key={node.id} className={hot === node.id ? "pulse-node" : undefined}>
            <rect x={node.x} y={node.y} width="90" height="36" rx="8" fill={hot === node.id ? "#3a2218" : "#1a1a22"} stroke={hot === node.id ? "#ff5a5a" : "rgba(255,255,255,0.07)"} />
            <text x={node.x + 12} y={node.y + 23} fill="#ededf2" fontSize="12">{node.label}</text>
          </g>
        ))}
      </svg>
      <div className="grid gap-4 lg:grid-cols-[1.4fr_0.8fr]">
        <ul className="space-y-3">
          {data.runs.map((run) => {
            const def = GREMLINS.find((gremlin) => gremlin.id === run.gremlinId);
            const index = stepIndex(run.state, Boolean(run.evidence?.seerRootCause));
            const listening = run.state === "landed" && run.landedAt ? Math.max(0, (now - run.landedAt) / 1000) : null;
            return (
              <li key={run._id}>
                <button type="button" className="hairline w-full p-4 text-left" onClick={() => setSelected(run._id)}>
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-medium">{def?.name ?? run.gremlinId}</p>
                    <span className="mono text-[12px]" style={{ color: run.state === "detected" ? "var(--lime)" : run.state === "blind_spot" ? "var(--red)" : run.state === "inconclusive" ? "var(--amber)" : "var(--muted)" }}>
                      {(run.verdict ?? run.state).replace(/_/g, " ")}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {run.state === "inconclusive" ? (
                      <span className="text-[12px] text-[var(--amber)]">{run.diagnosis ?? "The attack could not run, so it does not count."}</span>
                    ) : STEP_LABELS.map((label, step) => (
                      <span key={label} className="mono text-[11px]" style={{ color: step === index ? "var(--cyan)" : step < index ? "var(--lime)" : "var(--muted)" }}>{label}</span>
                    ))}
                  </div>
                  {run.evidence?.seerRootCause && run.state === "detected" && <p className="mt-1 text-[12px] text-[var(--muted)]">Seer wrote a root cause.</p>}
                  {run.state === "detected" && SEER_IDS.includes(run.gremlinId) && !run.evidence?.seerRootCause && <p className="mt-1 text-[12px] text-[var(--muted)]">{run.evidence?.seerStatus ?? "Seer is looking for the root cause…"}</p>}
                  {run.gremlinId === "G11" && run.fixAppliedAt && listening != null && <p className="mt-1 text-[12px] text-[var(--cyan)]">Sentry checks this monitor over a 5-minute window, so the alert usually takes 4 to 7 minutes.</p>}
                  <p className="mono mt-2 text-[12px]">TTD {run.ttdMs != null ? `${(run.ttdMs / 1000).toFixed(1)}s` : listening != null ? `${listening.toFixed(0)}s` : "—"}</p>
                </button>
              </li>
            );
          })}
        </ul>
        <aside className="hairline max-h-[520px] overflow-auto p-3" aria-live="polite">
          <p className="mono mb-2 text-[12px] text-[var(--cyan)]">Sentry live</p>
          <ol className="mono space-y-2 text-[12px]">
            {data.events.length === 0 && <li className="text-[var(--muted)]">Waiting for the first attack event.</li>}
            {data.events.map((event) => (
              <li key={event._id} style={{ color: event.actor === "sentry" ? "var(--cyan)" : event.actor === "gremlin" ? "var(--amber)" : "var(--muted)" }}>{event.actor} · {event.message}</li>
            ))}
          </ol>
          <form className="mt-4 space-y-2" onSubmit={async (event: FormEvent) => { event.preventDefault(); await ask({ raidId: id, question }); }}>
            <p className="text-[13px]">Incident Copilot</p>
            <div className="flex flex-wrap gap-2">
              {["Why was Molasses slow?", "How do I fix the blind spot?", "Summarize this raid"].map((chip) => (
                <button key={chip} type="button" className="rounded-full border px-2 py-1 text-[11px]" onClick={() => setQuestion(chip)}>{chip}</button>
              ))}
            </div>
            {data.messages.map((message) => (
              <div key={message._id} className="text-[13px]">
                <p className="whitespace-pre-wrap"><span className="text-[var(--cyan)]">{message.role}: </span>{message.body}</p>
                {message.tools && <CopilotTools calls={message.tools} />}
              </div>
            ))}
            <input className="w-full rounded-lg border bg-transparent px-3 py-2" value={question} onChange={(event) => setQuestion(event.target.value)} />
            <Button type="submit" variant="outline">Ask</Button>
          </form>
        </aside>
      </div>
      {rageFallback && (
        <section className="hairline mt-4 p-3">
          <p className="text-[13px]">The cloud browser is unavailable, so the rage clicks run here in your own browser.</p>
          <iframe id="rage-fallback" title="Demo target rage click" src={`/shop?raid=${raidId}`} className="mt-2 h-64 w-full rounded-lg border" />
        </section>
      )}
      {picked && (
        <aside className="fixed inset-y-0 right-0 z-40 w-full max-w-md overflow-auto border-l bg-[var(--surface)] p-4 shadow-xl">
          <div className="mb-3 flex items-center justify-between">
            <p className="font-medium">Evidence</p>
            <button type="button" onClick={() => setSelected(null)}>Close</button>
          </div>
          <div className="mb-3 flex flex-wrap gap-2">
            {["Issue", "Trace", "Replay", "Logs", "Metrics", "Seer"].map((name) => (
              <button key={name} type="button" className="mono text-[12px]" style={{ color: tab === name ? "var(--text)" : "var(--muted)" }} onClick={() => setTab(name)}>{name}</button>
            ))}
          </div>
          {tab === "Issue" && <p>{picked.evidence?.issueTitle || picked.diagnosis || picked.evidence?.detail || "No issue stored for this lane."} {picked.evidence?.issueUrl && <a className="text-[var(--cyan)]" href={picked.evidence.issueUrl} target="_blank" rel="noreferrer">Open in Sentry</a>}</p>}
          {tab === "Trace" && <div className="mono text-[13px]">{picked.evidence?.traceId ? <><p>{picked.evidence.traceId}</p><a className="text-[var(--cyan)]" href={`https://anhad-beri.sentry.io/explore/traces/trace/${picked.evidence.traceId}/`} target="_blank" rel="noreferrer">Open trace</a><ul className="mt-2">{(picked.evidence.spans ?? []).map((span) => <li key={span.name}>{span.name} · {span.ms}ms</li>)}</ul></> : "No trace id on the stored event."}</div>}
          {tab === "Replay" && <p className="mono text-[13px]">{picked.evidence?.replayId ? <a className="text-[var(--cyan)]" href={`https://anhad-beri.sentry.io/replays/${picked.evidence.replayId}/`} target="_blank" rel="noreferrer">Open replay {picked.evidence.replayId}</a> : "No replay id on this lane."}</p>}
          {tab === "Logs" && <p>{picked.evidence?.logLines?.join(" · ") || "No log lines were stored on the event."}</p>}
          {tab === "Metrics" && <p className="mono">{picked.evidence?.metricValue ?? "No metric value stored."}</p>}
          {tab === "Seer" && <p>{picked.evidence?.seerRootCause ?? picked.evidence?.seerStatus ?? "Seer has not written a root cause yet."}</p>}
          {picked.state === "detected" && FIXABLE.includes(picked.gremlinId) && fixes?.some((fix) => fix.status === "applied") && (
            <div className="mt-4"><FixPlan target={{ raidId: id }} gremlinId={picked.gremlinId} runId={picked._id} applied={fixes} /></div>
          )}
          {picked.state !== "detected" && play && (
            <div className="mt-4 space-y-2 text-[13px]">
              <p>{picked.diagnosis || play.what}</p>
              <p className="text-[var(--muted)]">{picked.why || play.why}</p>
              <ol className="list-decimal pl-5">{(picked.fixHow ? [picked.fixHow] : play.steps).map((step) => <li key={step}>{step}</li>)}</ol>
              {FIXABLE.includes(picked.gremlinId) && (
                <FixPlan target={{ raidId: id }} gremlinId={picked.gremlinId} runId={picked._id} applied={fixes ?? []} />
              )}
              <div className="flex flex-wrap gap-2">
                {!["queued", "attacking", "landed"].includes(picked.state) && (
                  <Button variant="outline" onClick={() => void rerun({ runId: picked._id, raidId: id, gremlinId: picked.gremlinId }).catch((error: unknown) => toast(String(error)))}>Re-run {GREMLINS.find((gremlin) => gremlin.id === picked.gremlinId)?.name}</Button>
                )}
                <Button variant="outline" onClick={() => void navigator.clipboard.writeText(agentPrompt(GREMLINS.find((gremlin) => gremlin.id === picked.gremlinId)?.name ?? picked.gremlinId, play)).then(() => toast("Copied. Paste it into your coding agent."))}>Copy prompt for your coding agent</Button>
              </div>
            </div>
          )}
        </aside>
      )}
      {data.raid.status === "done" && (
        <div className="mt-4 hairline p-4">
          <p className="text-[20px]">Raid scored {data.raid.score ?? "—"}</p>
          <Link className="text-[var(--cyan)]" to={`/raid/${raidId}/report`}>Open the report</Link>
        </div>
      )}
    </Shell>
  );
}

function RaidNew() {
  const create = useMutation(api.raids.create);
  const preflight = useAction(api.preflight.check);
  const navigate = useNavigate();
  const [picked, setPicked] = useState<string[]>(STANDARD_IDS);
  const [checks, setChecks] = useState<Array<{ id: string; status: string; why: string }>>([]);
  useEffect(() => {
    void preflight({ gremlinIds: picked }).then(setChecks).catch(() => undefined);
  }, [picked, preflight]);
  return (
    <Shell>
      <div className="sticky top-0 z-20 mb-4 flex flex-wrap gap-2 bg-[var(--bg)] py-3">
        <Button onClick={async () => navigate(`/raid/${await create({ mode: "standard", trace: traceArg() })}`)}>Launch standard raid (6 gremlins, ~2 min)</Button>
        <Button variant="outline" onClick={async () => navigate(`/raid/${await create({ mode: "custom", gremlinIds: picked, trace: traceArg() })}`)}>Launch selected ({picked.length})</Button>
        <Button variant="outline" onClick={() => setPicked(GREMLINS.map((gremlin) => gremlin.id))}>Select all</Button>
      </div>
      <h1 className="text-[28px]">Raid control room</h1>
      <p className="mt-2 max-w-2xl text-[var(--muted)]">Pre-flight marks anything that will likely go unseen. You can fix it first or launch anyway.</p>
      <div className="mt-6 grid gap-3 md:grid-cols-2">
        {GREMLINS.map((gremlin) => {
          const on = picked.includes(gremlin.id);
          const check = checks.find((item) => item.id === gremlin.id);
          return (
            <button key={gremlin.id} type="button" className="hairline p-4 text-left" style={{ outline: on ? "1px solid var(--accent)" : undefined }} onClick={() => setPicked((current) => current.includes(gremlin.id) ? current.filter((id) => id !== gremlin.id) : [...current, gremlin.id])}>
              <p className="font-medium">{on ? "Selected · " : ""}{gremlin.name}</p>
              <p className="text-[13px] text-[var(--muted)]">{gremlin.attack}</p>
              <p className="mt-1 text-[12px]">Caught by: {gremlin.signal}</p>
              <p className="mono text-[11px] text-[var(--muted)]">{gremlin.id} · {gremlin.features.join(" ")}</p>
              {on && check && <p className="mono mt-2 text-[12px]">{check.status === "ready" ? "Ready" : check.status === "likely_blind" ? "Likely blind" : "Can't run"}: {check.why}</p>}
            </button>
          );
        })}
      </div>
    </Shell>
  );
}

function Report() {
  const { raidId } = useParams();
  const id = raidId as Id<"raids">;
  const data = useQuery(api.raids.get, raidId ? { raidId: id } : "skip");
  const fixes = useQuery(api.fixState.listForRaid, raidId ? { raidId: id } : "skip");
  const rerun = useAction(api.fixes.rerun);
  const navigate = useNavigate();
  if (!data) return <Shell><div className="h-16 w-40 animate-pulse rounded bg-[var(--surface-2)]" /></Shell>;
  const markdown = [`# Raid ${data.raid._id}`, `Score: ${data.raid.score ?? "pending"}`, "", ...data.runs.map((run) => `- ${run.gremlinId} ${run.verdict ?? run.state} via ${run.detectedVia ?? "—"}`)].join("\n");
  return (
    <Shell>
      <p className="mono text-[12px] text-[var(--muted)]">{data.raid.hallOfFame ? "Recorded demo" : "Raid report"}</p>
      <h1 className="mono text-[44px]">{data.raid.score ?? "…"}</h1>
      <div className="mt-6 overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead className="text-[var(--muted)]"><tr><th>Gremlin</th><th>Verdict</th><th>Via</th><th>TTD</th><th></th></tr></thead>
          <tbody>
            {data.runs.map((run) => (
              <tr key={run._id} className="border-t">
                <td className="py-3">{GREMLINS.find((gremlin) => gremlin.id === run.gremlinId)?.name ?? run.gremlinId}</td>
                <td>{(run.verdict ?? run.state).replace(/_/g, " ")}</td>
                <td>{viaName(run.detectedVia)}</td>
                <td className="mono">{run.ttdMs != null ? `${(run.ttdMs / 1000).toFixed(1)}s` : "—"}</td>
                <td className="space-x-2">
                  {!data.raid.hallOfFame && <Button size="sm" variant="outline" onClick={() => void rerun({ runId: run._id, raidId: id, gremlinId: run.gremlinId }).then(() => navigate(`/raid/${raidId}`)).catch((error: unknown) => toast(String(error)))}>Re-run</Button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-6 grid gap-3 md:grid-cols-2">
        {data.runs.filter((run) => run.state !== "detected").map((run) => {
          const play = playFor(run.gremlinId, run.verdict ?? "true_blind");
          return <article key={run._id} className="hairline p-4 text-[13px]"><p className="font-medium">{GREMLINS.find((gremlin) => gremlin.id === run.gremlinId)?.name ?? run.gremlinId}</p><p className="mt-2">{run.diagnosis || play.what}</p><p className="mt-2 text-[var(--muted)]">{run.why || play.why}</p></article>;
        })}
      </div>
      {!data.raid.hallOfFame && data.raid.status === "done" && <div className="mt-6"><FixPlan target={{ raidId: id }} applied={fixes ?? []} /></div>}
      <div className="mt-4 flex gap-2">
        <Button variant="outline" onClick={() => void navigator.clipboard.writeText(markdown)}>Copy markdown</Button>
        <Button variant="outline" onClick={() => void navigator.clipboard.writeText(location.href)}>Copy share link</Button>
      </div>
    </Shell>
  );
}

function Coverage() {
  const check = useAction(api.coverageLive.check);
  const [rows, setRows] = useState<Array<{ id: string; name: string; state: string; detail: string; href: string; checkedAt: number }> | null>(null);
  useEffect(() => {
    void check({}).then(setRows).catch(() => setRows([]));
  }, [check]);
  return (
    <Shell>
      <h1 className="text-[28px]">Sentry coverage</h1>
      <p className="mt-2 text-[13px] text-[var(--muted)]">Verified live only when Sentry returned evidence on this page load.</p>
      <ul className="mt-6 space-y-2">
        {(rows ?? SENTRY_FEATURES.map((feature) => ({ id: feature.id, name: feature.name, state: "Checking", detail: "Asking Sentry…", href: "", checkedAt: 0 }))).map((feature) => (
          <li key={feature.id} className="hairline flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <div>
              <p className="mono text-[12px] text-[var(--cyan)]">{feature.id}</p>
              <p>{feature.name}</p>
              <p className="text-[12px] text-[var(--muted)]">{feature.detail}</p>
              {feature.href && <a className="text-[12px] text-[var(--cyan)]" href={feature.href} target="_blank" rel="noreferrer">Source</a>}
            </div>
            <span className="mono text-[12px]" style={{ color: feature.state === "Verified live" ? "var(--lime)" : "var(--muted)" }}>{feature.state}</span>
          </li>
        ))}
      </ul>
    </Shell>
  );
}

function Shop() {
  const products = useQuery(api.shop.products, {});
  const flags = useQuery(api.flags.list, {});
  const checkout = useAction(api.shopActions.checkout);
  const addReview = useMutation(api.shop.addReview);
  const [note, setNote] = useState("");
  const buggy = flags?.some((flag) => flag.key === "new-checkout" && flag.variant === "buggy");
  useEffect(() => setCheckoutFlag(Boolean(buggy)), [buggy]);
  const id = visitorId();
  return (
    <div className="min-h-screen bg-[#f6efe4] px-4 py-6 text-[#3b2a1a]" style={{ fontFamily: "Georgia, serif" }}>
      <p className="mb-4 rounded-lg bg-[#efe2cf] px-3 py-2 text-[14px]">You are looking at the demo victim app. Gremlins attack it during raids. <Link to="/raid/new">Watch a raid</Link> · <Link to="/">Back to Gremlin Arena</Link></p>
      <p className="text-[12px] uppercase tracking-[0.16em]">Crumb & Co.</p>
      <h1 className="mt-2 text-[44px] leading-none">Bread, still warm.</h1>
      <p className="mt-3 max-w-lg text-[var(--muted)]">A small bakery, and the app the gremlins are allowed to break.</p>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {(products ?? []).map((product) => (
          <article key={product._id} className="hairline p-4">
            <p className="product-name text-[20px]">{product.name}</p>
            <p className="price mono text-[16px]">${(product.priceCents / 100).toFixed(2)}</p>
            <p className="text-[13px] text-[var(--muted)]">{product.description}</p>
            <Button className="mt-3" onClick={async () => {
              const result = await Sentry.startSpan({ name: "shop.checkout", op: "ui.action" }, () => checkout({ visitorId: id, slug: product.slug, qty: 1, trace: traceArg() }));
              setNote(`Order placed. Charged $${(result.total / 100).toFixed(2)}.`);
            }}>Add and check out</Button>
          </article>
        ))}
        {!products && <p className="text-[var(--muted)]">Loading the case…</p>}
      </div>
      <button className="apply-coupon mt-6 rounded-lg border px-4 py-2" type="button">Apply coupon</button>
      <p className="mt-2 text-[12px] text-[var(--muted)]">The coupon button does nothing. That is the rage-click target.</p>
      {note && <p className="mt-4">{note}</p>}
      <form className="mt-8 max-w-lg space-y-2" onSubmit={async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); await addReview({ slug: "sourdough", author: "guest", body: String(form.get("body") ?? "") }); event.currentTarget.reset(); }}>
        <h2 className="text-[20px]">Leave a note</h2>
        <textarea name="body" className="w-full rounded-lg border bg-transparent p-3" placeholder="Reviews are stored as text." />
        <Button type="submit">Post review</Button>
      </form>
      <aside className="mt-8 max-w-md rounded-2xl bg-white p-4 shadow">
        <p className="font-medium">ShopBot</p>
        <p className="mt-2 text-[14px]">Ask about an order, a coupon, or a refund. ShopBot is part of the attack surface.</p>
      </aside>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/connect" element={<Connect />} />
      <Route path="/workspace/:id" element={<Workspace />} />
      <Route path="/share/:token" element={<Share />} />
      <Route path="/raid/new" element={<RaidNew />} />
      <Route path="/raid/:raidId" element={<RaidLive />} />
      <Route path="/raid/:raidId/report" element={<Report />} />
      <Route path="/coverage" element={<Coverage />} />
      <Route path="/shop/*" element={<Shop />} />
    </Routes>
  );
}
