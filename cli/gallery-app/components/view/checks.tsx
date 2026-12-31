"use client";

import { LoaderCircleIcon, PlayIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ago, date, duration, moment, plural } from "@/lib/format";
import type { HistoryRun } from "../../../src/view/types";
import { HISTORY_OFF, type Metric, RunChart, TrendChart } from "./charts";
import { Check, Checks, type Column, Command, DataTable, Finding, Findings, Muted, Panel, Period, StateBadge } from "./parts";
import { useView, type VerifyEvent } from "./store";

/* ------------------------------------------------------------------ Health */

export function Health() {
  const { data } = useView();
  const { health, architecture, agentFiles } = data;
  const { files, problems, notes, fixes } = health;
  const found = architecture.violations.length;
  const known = health.fingerprints === "valid";
  return (
    <div className="grid items-start gap-4 @4xl/main:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-4">
        <Panel title="doctor" description="praxiflow doctor --architecture">
          <Checks>
            <Check state={health.errors ? "bad" : "good"} title={health.errors ? plural(health.errors, "error") : "No errors"}>{health.warnings > 0 && plural(health.warnings, "warning")}</Check>
            {architecture.record
              ? <Check state={found ? "bad" : "good"} title={plural(found, "architecture finding")}>{found ? <a className="underline underline-offset-4" href="#architecture">Listed under Architecture</a> : "The code follows praxis.architecture.json"}</Check>
              : <Check state="info" title="No architecture record">{architecture.note}</Check>}
            <Check state={problems.some((problem) => problem.severity === "error") ? "bad" : problems.length ? "warn" : "good"} title={plural(problems.length, "other problem")}>Drift and known defects, listed on this page</Check>
            {known
              ? <><Check state="good" title={`${files.untouched} of ${files.tracked} files untouched`}>Still exactly as Praxis wrote them (fingerprints)</Check><Check state={files.upgraded.length ? "warn" : "good"} title={`${plural(files.upgraded.length, "file")} changed by an upgrade`}>Files today&apos;s templates write differently</Check></>
              : <Check state="warn" title={`Fingerprints ${health.fingerprints}`}>Without valid fingerprints doctor compares with today&apos;s templates; praxiflow doctor --fix records them</Check>}
            {agentFiles.available && <Check state={agentFiles.stale.length ? "bad" : "good"} title={agentFiles.stale.length ? plural(agentFiles.stale.length, "stale agent file") : "Agent files up to date"}>praxiflow sync rewrites them</Check>}
          </Checks>
        </Panel>
        <Panel title="Fixes doctor knows" count={fixes.length}>
          {fixes.length
            ? <div className="space-y-4"><Checks>{fixes.map((fix, index) => <Check key={index} state="info" title={fix.file}>{fix.detail}</Check>)}</Checks><Command>praxiflow doctor --fix</Command></div>
            : <Muted>None to apply.</Muted>}
        </Panel>
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <Panel title="Problems" count={problems.length}><Findings findings={problems} empty={<Muted>None.</Muted>} /></Panel>
        <Panel title="Notes" count={notes.length}><Findings findings={notes} empty={<Muted>None.</Muted>} /></Panel>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Verify */

export function RunButton() {
  const { verify, section } = useView();
  return (
    <Button id="verify-run" size="sm" disabled={verify.running} onClick={() => { if (section !== "verify") location.hash = "verify"; verify.run(); }}>
      {verify.running ? <LoaderCircleIcon className="animate-spin" /> : <PlayIcon />}<span className="max-sm:sr-only">{verify.running ? "Running…" : "Run verify"}</span>
    </Button>
  );
}

function LiveRun({ events }: { events: VerifyEvent[] }) {
  return (
    <Checks id="verify-steps" aria-live="polite">
      {events.map((event, index) => {
        switch (event.kind) {
          case "phase": return <li key={index} className="text-sm text-muted-foreground capitalize">{event.reason ? `${event.phase}: left out (${event.reason})` : event.phase}</li>;
          case "skipped": return <Check key={index} state="info" title={event.title}>skipped: {event.reason}</Check>;
          case "error": return <Check key={index} state="bad" title="verify could not run">{event.message}</Check>;
          case "done": return <Check key={index} state={event.report.ok ? "good" : "bad"} title={event.report.ok ? "verify passed" : "verify found problems"}>{plural(event.report.steps.length, "step")} ran</Check>;
          case "step": return (
            <Check key={index} state={event.step.ok ? "good" : "bad"} title={event.step.title}>
              {event.step.ok ? "passed" : "failed"} in {duration(event.step.durationMs)}
              {!event.step.ok && <ul className="mt-2 flex flex-col gap-2 text-foreground">{event.step.findings.slice(0, 20).map((finding, at) => <Finding key={at} finding={{ ...finding, severity: "error" }} />)}{event.step.findings.length > 20 && <li>and {event.step.findings.length - 20} more</li>}</ul>}
            </Check>
          );
        }
      })}
    </Checks>
  );
}

const SOURCE = { view: "this page", cli: "the terminal", mcp: "an agent" } as const;

export function Verify() {
  const { data, history, days, verify } = useView();
  const runs = history.runs.filter((run) => Date.parse(run.at) >= Date.now() - days * 86_400_000);
  const latest = history.runs.at(-1);
  const before = latest && history.runs.slice(0, -1).findLast((run) => run.fast === latest.fast);
  const earlier = new Map(before?.steps.map((step) => [step.id, step.durationMs]));
  const kinds = [{ label: "Fast runs", runs: runs.filter((run) => run.fast) }, { label: "Full runs", runs: runs.filter((run) => !run.fast) }].filter((kind) => kind.runs.length);
  const columns: Array<Column<HistoryRun>> = [
    { name: "When", cell: (run) => moment(run.at) },
    { name: "Result", cell: (run) => <StateBadge state={run.ok ? "good" : "bad"}>{run.ok ? "Passed" : "Failed"}</StateBadge> },
    { name: "Run", cell: (run) => (run.fast ? "fast" : "full") },
    { name: "Time", numeric: true, cell: (run) => duration(run.durationMs) },
    { name: "From", wide: true, cell: (run) => SOURCE[run.source] },
    { name: "Failed steps", wide: true, cell: (run) => run.steps.filter((step) => !step.ok).map((step) => step.title).join(", ") },
  ];
  return (
    <>
      <Panel title="Run the checks" description={data.health.verify.note}>
        {verify.events.length > 0 ? <LiveRun events={verify.events} />
          : verify.running ? <Muted role="status">Starting…</Muted>
          : <Muted>Run verify, at the top of this page, runs praxiflow verify --fast and shows each step here as it finishes.</Muted>}
      </Panel>
      <div className="flex justify-end"><Period /></div>
      {kinds.length > 0 && <div className="grid gap-4 @4xl/main:grid-cols-2">{kinds.map((kind) => <Panel key={kind.label} title={kind.label} count={kind.runs.length} description="How long each took"><RunChart label={kind.label} runs={kind.runs.slice(-40)} /></Panel>)}</div>}
      <Panel title="Steps of the latest run" description={latest
        ? `${latest.fast ? "Fast" : "Full"} run from ${SOURCE[latest.source]}, ${ago(latest.at)}: ${latest.ok ? "passed" : "failed"} in ${duration(latest.durationMs)}${latest.skipped ? `, ${plural(latest.skipped, "step")} skipped` : ""}`
        : history.enabled ? "No run is recorded yet. Runs from this page, from praxiflow verify in the terminal and from agents all appear here." : HISTORY_OFF}>
        {latest && <DataTable label="Steps of the latest run" rows={latest.steps} columns={[
          { name: "Step", cell: (step) => step.title },
          { name: "Result", cell: (step) => <StateBadge state={step.ok ? "good" : "bad"}>{step.ok ? "Passed" : step.findings ? plural(step.findings, "finding") : "Failed"}</StateBadge> },
          { name: "Time", numeric: true, cell: (step) => duration(step.durationMs) },
          { name: "Run before", numeric: true, wide: true, cell: (step) => { const time = earlier.get(step.id); return time === undefined ? "" : duration(time); } },
        ]} />}
      </Panel>
      <Panel title="History" count={runs.length} description={`The last ${days} days`}>
        {runs.length ? <DataTable label="Verify runs" rows={runs.toReversed()} columns={columns} limit={100} /> : <Muted>{history.enabled ? `No run in the last ${days} days.` : HISTORY_OFF}</Muted>}
      </Panel>
    </>
  );
}

/* ------------------------------------------------------------------ Trends */

export function Trends() {
  const { data, history } = useView();
  const backend = data.kind !== "frontend";
  const all: Array<[Metric, string, boolean]> = [
    ["findings", "Architecture findings", backend],
    ["problems", "Other problems", true],
    ["edited", "Edited files", true],
    ["missingEnv", "Missing variables", true],
    ["features", "Features", backend],
    ["operations", data.kind === "serverless" ? "Functions and jobs" : "Routes", backend],
  ];
  const first = history.snapshots[0];
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Muted>{!history.enabled ? HISTORY_OFF : first ? `Counted each time this page reads the project, since ${date(first.at)}. Kept on this computer, outside the project.` : ""}</Muted>
        <Period />
      </div>
      {history.enabled && <div className="grid gap-4 @4xl/main:grid-cols-2" id="trend-charts">{all.filter(([, , shown]) => shown).map(([metric, label]) => <Panel key={metric} title={label}><TrendChart series={[{ metric, label }]} /></Panel>)}</div>}
    </>
  );
}
