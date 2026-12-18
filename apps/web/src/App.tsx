import { GREMLINS, SENTRY_FEATURES, STANDARD_IDS } from "@gremlin/shared";
import { useAction, useMutation, useQuery } from "convex/react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link, Route, Routes, useNavigate, useParams } from "react-router";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { forceReplay, Sentry, setCheckoutFlag } from "./sentry";

function visitorId() {
  const key = "gremlin-visitor";
  const existing = localStorage.getItem(key);
  if (existing) return existing;
  const created = `visitor-${crypto.randomUUID()}`;
  localStorage.setItem(key, created);
  return created;
}

function traceArg() {
  const trace = Sentry.getTraceData();
  return { sentryTrace: trace["sentry-trace"], baggage: trace.baggage };
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto min-h-screen max-w-6xl px-4 py-6">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <Link to="/" className="font-mono text-lg tracking-tight">
          Gremlin Arena
        </Link>
        <nav className="flex flex-wrap gap-4 text-sm text-muted-foreground">
          <Link to="/raid/new">New raid</Link>
          <Link to="/shop">Crumb & Co.</Link>
          <Link to="/coverage">Sentry coverage</Link>
        </nav>
      </header>
      {children}
    </div>
  );
}

function Lobby() {
  const raids = useQuery(api.raids.listRecent, {});
  const active = useQuery(api.raids.active, {});
  const create = useMutation(api.raids.create);
  const probe = useAction(api.shopActions.probeTrace);
  const navigate = useNavigate();
  return (
    <Shell>
      <section className="mb-10 max-w-3xl">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">Chaos engineering for your observability</p>
        <h1 className="mt-3 text-4xl font-semibold leading-tight">If something breaks right now, will Sentry actually see it?</h1>
        <p className="mt-4 text-muted-foreground">
          Gremlins attack the Crumb & Co. bakery on purpose. The arena times how fast Sentry catches each one, shows the evidence, and turns a blind spot into a one-click fix.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button
            onClick={async () => {
              const raidId = await Sentry.startSpan({ name: "raid.launch", op: "raid" }, () =>
                create({ mode: "standard", trace: traceArg() }),
              );
              navigate(`/raid/${raidId}`);
            }}
          >
            Launch a demo raid
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              Sentry.withScope((scope) => {
                scope.setTag("gremlin_id", "G01");
                scope.setTag("raid_id", "probe");
                scope.setFingerprint(["gremlin", "G01", "{{ default }}"]);
                Sentry.captureException(new TypeError("Cannot read properties of undefined (reading 'items')"));
              });
              void probe({ trace: traceArg() });
            }}
          >
            Send a test error
          </Button>
        </div>
        {active?.running && (
          <p className="mt-4 text-sm">
            A raid is live.{" "}
            <Link className="text-primary" to={`/raid/${active.running._id}`}>
              Watch it
            </Link>
            . Queue: {active.queued.length}.
          </p>
        )}
      </section>
      <section className="mb-10 grid gap-3 md:grid-cols-3">
        {["Launch a raid", "Sentry signals land live", "Fix the blind spot"].map((step, index) => (
          <article key={step} className="rounded-lg border bg-card p-4">
            <p className="font-mono text-xs text-primary">0{index + 1}</p>
            <p className="mt-2">{step}</p>
          </article>
        ))}
      </section>
      <section>
        <h2 className="mb-3 font-mono text-sm uppercase tracking-widest text-muted-foreground">Recent raids</h2>
        {!raids?.length && <p className="text-muted-foreground">No raids yet. The Hall of Fame appears after the seed runs.</p>}
        <ul className="space-y-2">
          {raids?.map((raid) => (
            <li key={raid._id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-4 py-3">
              <div>
                <p className="font-mono text-sm">{raid.mode}{raid.hallOfFame ? " · recorded demo" : ""}</p>
                <p className="text-xs text-muted-foreground">{new Date(raid.createdAt).toLocaleString()} · {raid.status}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-2xl text-accent">{raid.score ?? "—"}</span>
                <Link to={raid.status === "done" ? `/raid/${raid._id}/report` : `/raid/${raid._id}`}>Open</Link>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </Shell>
  );
}

function RaidNew() {
  const create = useMutation(api.raids.create);
  const navigate = useNavigate();
  const [picked, setPicked] = useState<string[]>(STANDARD_IDS);
  const [goal, setGoal] = useState("Test whether the AI support bot can be tricked");
  return (
    <Shell>
      <h1 className="mb-2 text-3xl">Raid control room</h1>
      <p className="mb-6 text-muted-foreground">Pick gremlins, or let the commander build the campaign from a goal.</p>
      <div className="mb-6 grid gap-3 md:grid-cols-2">
        {GREMLINS.map((gremlin) => {
          const on = picked.includes(gremlin.id);
          return (
            <button
              key={gremlin.id}
              className={`rounded-lg border p-4 text-left ${on ? "border-primary bg-card" : "bg-card/40"}`}
              onClick={() => setPicked((current) => (current.includes(gremlin.id) ? current.filter((id) => id !== gremlin.id) : [...current, gremlin.id]))}
            >
              <p className="font-mono text-xs text-primary">{gremlin.id} · {gremlin.priority} · {gremlin.features.join(" ")}</p>
              <p className="mt-1 font-medium">{gremlin.name}</p>
              <p className="text-sm text-muted-foreground">{gremlin.attack}</p>
              <p className="mt-2 text-xs">Should catch: {gremlin.signal}</p>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-3">
        <Button onClick={async () => navigate(`/raid/${await create({ mode: "custom", gremlinIds: picked, trace: traceArg() })}`)}>Launch selected</Button>
        <Button
          variant="secondary"
          onClick={async () =>
            navigate(`/raid/${await create({ mode: "commander", gremlinIds: picked.length ? picked : STANDARD_IDS, goal, trace: traceArg() })}`)
          }
        >
          Let the Gremlin Commander choose
        </Button>
      </div>
      <label className="mt-4 block text-sm">
        Goal
        <input className="mt-1 w-full rounded-md border bg-background px-3 py-2" value={goal} onChange={(event) => setGoal(event.target.value)} />
      </label>
    </Shell>
  );
}

function useClientGremlins(raidId: string | undefined, runs: Array<{ gremlinId: string; state: string }> | undefined) {
  useEffect(() => {
    if (!raidId || !runs) return;
    const attacking = new Set(runs.filter((run) => run.state === "attacking" || run.state === "landed").map((run) => run.gremlinId));
    if (attacking.has("G17")) {
      Sentry.withScope((scope) => {
        scope.setTag("raid_id", raidId);
        scope.setTag("gremlin_id", "G17");
        Sentry.captureException(new Error("ad-block path still delivered through the tunnel"));
      });
    }
    if (attacking.has("G18")) {
      Sentry.captureFeedback({ message: "The coupon button does nothing", name: "Angry Customer" });
    }
    if (attacking.has("G03")) {
      const worker = import.meta.env.VITE_WORKER_URL || "http://localhost:8787";
      void (async () => {
        for (const slug of ["sourdough", "croissant", "cookie", "bun"]) {
          await fetch(`${worker}/api/price?sku=${slug}&raid=${raidId}`);
        }
      })();
    }
    if (attacking.has("G10")) {
      const script = document.createElement("script");
      script.text = "window.__gremlin = 1";
      document.body.appendChild(script);
    }
  }, [raidId, runs?.map((run) => `${run.gremlinId}:${run.state}`).join("|")]);
}

function RaidLive() {
  const { raidId } = useParams();
  const id = raidId as Id<"raids">;
  const data = useQuery(api.raids.get, raidId ? { raidId: id } : "skip");
  const ask = useAction(api.copilotActions.ask);
  const [question, setQuestion] = useState("What was the slowest detection?");
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (raidId) {
      Sentry.setTag("raid_id", raidId);
      forceReplay();
    }
  }, [raidId]);
  useClientGremlins(raidId, data?.runs);
  if (!data) return <Shell><p>Loading raid…</p></Shell>;
  return (
    <Shell>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs text-primary">{data.raid.status} · {data.raid.mode}</p>
          <h1 className="text-3xl">Live raid</h1>
          {data.raid.commanderPlan && <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{data.raid.commanderPlan}</p>}
        </div>
        <Link to={`/raid/${raidId}/report`}>Report</Link>
      </div>
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <ul className="space-y-3">
          {data.runs.map((run) => {
            const def = GREMLINS.find((gremlin) => gremlin.id === run.gremlinId);
            const detected = run.state === "detected";
            const blind = run.state === "blind_spot";
            return (
              <li key={run._id} className="rounded-lg border bg-card p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="font-medium">{def?.name ?? run.gremlinId}</p>
                  <span className={`font-mono text-xs ${detected ? "text-accent" : blind ? "text-destructive" : "text-muted-foreground"}`}>
                    {detected ? `SENTRY ${run.detectedVia}` : blind ? "BLIND SPOT" : run.state}
                  </span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{def?.signal}</p>
                <p className="mt-2 font-mono text-xs">TTD {run.ttdMs != null ? `${(run.ttdMs / 1000).toFixed(1)}s` : "…"}</p>
              </li>
            );
          })}
        </ul>
        <aside className="rounded-lg border bg-card p-4">
          <h2 className="font-mono text-xs uppercase tracking-widest">Evidence</h2>
          <ul className="mt-3 space-y-3 text-sm">
            {data.signals.length === 0 && <li className="text-muted-foreground">Waiting for Sentry.</li>}
            {data.signals.map((signal) => (
              <li key={signal._id}>
                <p>{signal.summary}</p>
                <p className="text-xs text-muted-foreground">{signal.source} · {signal.resource}</p>
              </li>
            ))}
          </ul>
          <Button className="mt-4" variant="outline" onClick={() => setOpen(true)}>Incident Copilot</Button>
        </aside>
      </div>
      {open && (
        <form
          className="fixed inset-x-3 bottom-3 rounded-lg border bg-background p-4 shadow-xl md:inset-x-auto md:right-4 md:w-96"
          onSubmit={async (event: FormEvent) => {
            event.preventDefault();
            await ask({ raidId: id, question });
          }}
        >
          <div className="mb-2 flex items-center justify-between">
            <p className="font-medium">Incident Copilot</p>
            <button type="button" onClick={() => setOpen(false)}>Close</button>
          </div>
          <ul className="mb-3 max-h-48 space-y-2 overflow-auto text-sm">
            {data.messages.map((message) => (
              <li key={message._id}><span className="text-primary">{message.role}: </span>{message.body}</li>
            ))}
          </ul>
          <input className="w-full rounded-md border bg-card px-3 py-2" value={question} onChange={(event) => setQuestion(event.target.value)} />
          <Button className="mt-2" type="submit">Ask</Button>
        </form>
      )}
    </Shell>
  );
}

function Report() {
  const { raidId } = useParams();
  const id = raidId as Id<"raids">;
  const data = useQuery(api.raids.get, raidId ? { raidId: id } : "skip");
  const fix = useAction(api.fixes.apply);
  const rerun = useAction(api.fixes.rerun);
  const markdown = useMemo(() => {
    if (!data) return "";
    const lines = [`# Raid ${data.raid._id}`, `Score: ${data.raid.score ?? "pending"}`, ""];
    for (const run of data.runs) lines.push(`- ${run.gremlinId} ${run.state} via ${run.detectedVia ?? "—"} TTD ${run.ttdMs ?? "—"}`);
    return lines.join("\n");
  }, [data]);
  if (!data) return <Shell><p>Loading report…</p></Shell>;
  return (
    <Shell>
      <p className="font-mono text-xs text-primary">{data.raid.hallOfFame ? "Recorded demo" : "Raid report"}</p>
      <h1 className="text-5xl font-semibold">{data.raid.score ?? "…"}</h1>
      <p className="text-muted-foreground">Detection score. Average TTD {data.raid.avgTtdMs ? `${(data.raid.avgTtdMs / 1000).toFixed(1)}s` : "—"}.</p>
      <div className="mt-6 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-muted-foreground"><tr><th>Gremlin</th><th>State</th><th>Via</th><th>TTD</th><th></th></tr></thead>
          <tbody>
            {data.runs.map((run) => (
              <tr key={run._id} className="border-t">
                <td className="py-3">{run.gremlinId}</td>
                <td>{run.state}</td>
                <td>{run.detectedVia ?? "—"}</td>
                <td>{run.ttdMs != null ? `${(run.ttdMs / 1000).toFixed(1)}s` : "—"}</td>
                <td className="space-x-2">
                  {run.state === "blind_spot" && (
                    <Button size="sm" onClick={() => void fix({ runId: run._id, gremlinId: run.gremlinId, raidId: id })}>Fix in Sentry</Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => void rerun({ runId: run._id, raidId: id, gremlinId: run.gremlinId })}>Re-run</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-6 grid gap-3 md:grid-cols-2">
        {data.runs.map((run) => (
          <article key={`${run._id}-card`} className="rounded-lg border bg-card p-4 text-sm">
            <p className="font-mono text-xs">{run.gremlinId}</p>
            <p className="mt-2">{run.evidence?.issueTitle || run.evidence?.detail || "No evidence yet"}</p>
            {run.evidence?.seerRootCause && <p className="mt-2 text-accent">Seer: {run.evidence.seerRootCause}</p>}
            {run.fixSuggestion && <p className="mt-2 text-muted-foreground">{run.fixSuggestion}</p>}
          </article>
        ))}
      </div>
      <Button className="mt-4" variant="outline" onClick={() => void navigator.clipboard.writeText(markdown)}>Export as Markdown</Button>
    </Shell>
  );
}

function Coverage() {
  const rows = useQuery(api.coverage.list, {});
  const seen = new Map((rows ?? []).map((row) => [row.featureId, row.lastVerifiedAt]));
  return (
    <Shell>
      <h1 className="mb-2 text-3xl">Sentry coverage</h1>
      <p className="mb-6 text-muted-foreground">Every feature is here because a gremlin needs it. A light means a raid verified it.</p>
      <ul className="space-y-2">
        {SENTRY_FEATURES.map((feature) => {
          const when = seen.get(feature.id);
          return (
            <li key={feature.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-4 py-3">
              <div>
                <p className="font-mono text-xs text-primary">{feature.id}</p>
                <p>{feature.name}</p>
                <p className="text-xs text-muted-foreground">{feature.usedFor} · {feature.gremlins}</p>
              </div>
              <span className={`font-mono text-xs ${when ? "text-accent" : "text-muted-foreground"}`}>{when ? "verified" : "not yet"}</span>
            </li>
          );
        })}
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
    <Shell>
      <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">Victim app</p>
      <h1 className="mb-6 text-4xl">Crumb & Co.</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        {products?.map((product) => (
          <article key={product._id} className="rounded-lg border bg-card p-4">
            <p className="product-name text-lg">{product.name}</p>
            <p className="price font-mono">${(product.priceCents / 100).toFixed(2)}</p>
            <p className="text-sm text-muted-foreground">{product.description}</p>
            <Button
              className="mt-3"
              onClick={async () => {
                const result = await Sentry.startSpan({ name: "shop.checkout", op: "ui.action" }, () =>
                  checkout({ visitorId: id, slug: product.slug, qty: 1, trace: traceArg() }),
                );
                setNote(`Order placed. Charged $${(result.total / 100).toFixed(2)} (expected $${(result.expectedTotal / 100).toFixed(2)}).`);
              }}
            >
              Add and check out
            </Button>
          </article>
        ))}
      </div>
      <button className="apply-coupon mt-6 rounded-md border px-4 py-2" type="button">Apply coupon</button>
      <p className="mt-2 text-xs text-muted-foreground">The coupon button does nothing. That is the rage-click target.</p>
      {note && <p className="mt-4">{note}</p>}
      <form
        className="mt-8 space-y-2"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          await addReview({ slug: "sourdough", author: "guest", body: String(form.get("body") ?? "") });
          event.currentTarget.reset();
        }}
      >
        <h2>Leave a review</h2>
        <textarea name="body" className="w-full rounded-md border bg-card p-3" placeholder="Reviews are stored as text." />
        <Button type="submit">Post review</Button>
      </form>
      {buggy && <p className="mt-4 text-destructive">new-checkout is on the buggy variant.</p>}
    </Shell>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Lobby />} />
      <Route path="/raid/new" element={<RaidNew />} />
      <Route path="/raid/:raidId" element={<RaidLive />} />
      <Route path="/raid/:raidId/report" element={<Report />} />
      <Route path="/coverage" element={<Coverage />} />
      <Route path="/shop/*" element={<Shop />} />
    </Routes>
  );
}
