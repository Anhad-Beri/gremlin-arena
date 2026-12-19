import { useAction } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";

type Applied = { id: Id<"fixes">; key: string; title: string; url: string; status: string };
type Plan = { org: string; demo: boolean; canWrite: boolean; items: Array<{ key: string; gremlinId: string; title: string; why: string; status: string; action: string }> };
type Result = { key: string; ok: boolean; detail: string; url: string | null };

function message(error: unknown) {
  return error instanceof Error ? error.message.replace(/^.*Uncaught Error: /s, "").split("\n")[0] : "Something went wrong";
}

// Shows what would change in Sentry, asks once, applies it, and offers undo.
export function FixPlan({ target, gremlinId, runId, applied, onApplied }: {
  target: { raidId?: Id<"raids">; secret?: string };
  gremlinId?: string;
  runId?: Id<"gremlinRuns">;
  applied: Applied[];
  onApplied?: () => void;
}) {
  const loadPlan = useAction(api.fixes.plan);
  const apply = useAction(api.fixes.apply);
  const undo = useAction(api.fixes.undo);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [off, setOff] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const { raidId, secret } = target;

  useEffect(() => {
    let live = true;
    setPlan(null);
    setResults([]);
    setNote("");
    void loadPlan({ raidId, secret })
      .then((next) => { if (live) setPlan(next); })
      .catch((error: unknown) => { if (live) setNote(message(error)); });
    return () => { live = false; };
  }, [loadPlan, raidId, secret, gremlinId]);

  const items = (plan?.items ?? []).filter((item) => !gremlinId || item.gremlinId === gremlinId);
  const open = items.filter((item) => item.status === "missing" || item.status === "off");
  const chosen = open.filter((item) => !off.includes(item.key));
  const undoable = applied.filter((fix) => fix.status === "applied" && (!gremlinId || items.some((item) => item.key === fix.key)));

  async function run() {
    setBusy("apply");
    setNote("");
    try {
      const next = await apply({ raidId, secret, runId, keys: chosen.map((item) => item.key), confirmed: true });
      setResults(next);
      if (next.some((result) => result.ok)) onApplied?.();
      setPlan(await loadPlan({ raidId, secret }));
    } catch (error) {
      setNote(message(error));
    }
    setBusy("");
  }

  async function revert(fix: Applied) {
    setBusy(fix.id);
    setNote("");
    try {
      const result = await undo({ raidId, secret, fixId: fix.id });
      setNote(`${fix.title}: ${result.detail}`);
      setResults([]);
      setPlan(await loadPlan({ raidId, secret }));
    } catch (error) {
      setNote(message(error));
    }
    setBusy("");
  }

  return (
    <section className="hairline space-y-3 p-4 text-[13px]" aria-label="Fix plan">
      <p className="text-[16px] font-medium">Fix plan{plan ? ` for ${plan.demo ? "the demo org" : plan.org}` : ""}</p>
      {!plan && !note && <p className="text-[var(--muted)]">Reading your Sentry setup…</p>}
      {plan && open.length === 0 && <p className="text-[var(--muted)]">{items.length ? "Everything the arena can fix here is already in place." : "There is no Sentry setting the arena can change for this one."}</p>}
      {open.map((item) => (
        <label key={item.key} className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" checked={!off.includes(item.key)} disabled={busy !== ""} onChange={() => setOff((current) => current.includes(item.key) ? current.filter((key) => key !== item.key) : [...current, item.key])} />
          <span>
            <span className="block font-medium">{item.title}</span>
            <span className="block text-[var(--muted)]">{item.why}</span>
            <span className="block text-[var(--cyan)]">{item.action}</span>
          </span>
        </label>
      ))}
      {plan && !plan.canWrite && open.length > 0 && <p className="text-[var(--amber)]">Your audit token can only read. Add a write token below to apply this plan.</p>}
      {open.length > 0 && plan?.canWrite && (
        <div>
          <Button disabled={busy !== "" || chosen.length === 0} onClick={() => void run()}>{busy === "apply" ? "Applying…" : `Apply ${chosen.length} ${chosen.length === 1 ? "change" : "changes"} in Sentry`}</Button>
          <p className="mt-2 text-[12px] text-[var(--muted)]">New monitors are named "Gremlin Arena" and email only the token owner. You can undo each change.</p>
        </div>
      )}
      {results.map((result) => (
        <p key={result.key} style={{ color: result.ok ? "var(--lime)" : "var(--red)" }}>
          {result.detail} {result.url && <a className="text-[var(--cyan)]" href={result.url} target="_blank" rel="noreferrer">Open in Sentry</a>}
        </p>
      ))}
      {undoable.map((fix) => (
        <div key={fix.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
          <span>Applied: {fix.title}</span>
          <Button size="sm" variant="outline" disabled={busy !== ""} onClick={() => void revert(fix)}>{busy === fix.id ? "Undoing…" : "Undo"}</Button>
        </div>
      ))}
      {note && <p className="text-[var(--amber)]">{note}</p>}
    </section>
  );
}
