"use client";

import { BoxIcon, GitCommitHorizontalIcon, TrendingDownIcon, TrendingUpIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ago, duration, plural } from "@/lib/format";
import type { ViewData } from "../../../src/view/types";
import { type Metric, movement, TrendChart } from "./charts";
import { type Column, Command, Count, DataTable, Findings, Muted, Panel, Period, type State, StateBadge, StateIcon } from "./parts";
import { type SectionId, useView } from "./store";

export const missingVariables = (data: ViewData) => {
  const all = data.api.env.flatMap((group) => group.variables);
  return { missing: all.filter((variable) => !variable.inEnv).length, total: all.length };
};
export const operations = (data: ViewData) => data.api.functions.length + data.api.groups.reduce((count, group) => count + group.routes.length, 0);

function StatCard({ to, label, value, badge, line, detail }: { to: SectionId; label: string; value: string; badge?: ReactNode; line: ReactNode; detail: string }) {
  return (
    <Card className="@container/card relative transition-colors hover:border-ring">
      <CardHeader>
        <CardDescription><a href={`#${to}`} className="after:absolute after:inset-0 after:rounded-xl">{label}</a></CardDescription>
        <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">{value}</CardTitle>
        {badge && <CardAction>{badge}</CardAction>}
      </CardHeader>
      <CardFooter className="mt-auto flex-col items-start gap-1.5 text-sm">
        <div className="flex items-center gap-2 font-medium">{line}</div>
        <div className="text-muted-foreground">{detail}</div>
      </CardFooter>
    </Card>
  );
}

function Fact({ to, label, value, detail, state }: { to: SectionId; label: string; value: string; detail: string; state?: State }) {
  return (
    <Card className="relative gap-1 px-4 py-4 @xl/main:px-6 transition-colors hover:border-ring">
      <p className="flex items-center justify-between text-sm text-muted-foreground"><a href={`#${to}`} className="after:absolute after:inset-0 after:rounded-xl">{label}</a>{state && <StateIcon state={state} />}</p>
      <p className="text-lg font-semibold tabular-nums">{value}</p>
      <p className="text-sm break-words text-muted-foreground">{detail}</p>
    </Card>
  );
}

export function Overview() {
  const { data, history, days } = useView();
  const { health, architecture, agentFiles, upgrade } = data;
  const run = history.runs.at(-1);
  const recent = history.runs.filter((item) => Date.parse(item.at) >= Date.now() - days * 86_400_000);
  const env = missingVariables(data);
  const findings = architecture.violations.length;
  const known = health.fingerprints === "valid";
  const backend = data.kind !== "frontend";
  const healthState: State = health.errors ? "bad" : health.warnings ? "warn" : "good";

  /** Fewer is better for all of these, so the words say it and the arrow only shows the direction. */
  const moved = (metric: Metric) => {
    const by = movement(history.snapshots, days, metric);
    if (by === null) return { badge: undefined, line: "No earlier look to compare" as ReactNode };
    const Icon = by > 0 ? TrendingUpIcon : TrendingDownIcon;
    return by === 0
      ? { badge: <Badge variant="outline">±0</Badge>, line: `Unchanged in ${days} days` as ReactNode }
      : { badge: <Badge variant="outline"><Icon />{by > 0 ? "+" : "−"}{Math.abs(by)}</Badge>, line: <>{by > 0 ? "Up" : "Down"} {Math.abs(by)} in {days} days <Icon className="size-4" /></> };
  };

  return (
    <>
      <div className="flex flex-col gap-3 rounded-xl border bg-muted/50 px-6 py-4 md:flex-row md:items-center md:justify-between" id="next">
        <div className="text-sm"><p className="font-medium">Run next</p><p className="text-muted-foreground">{data.next.reason}</p></div>
        <Command>{data.next.command}</Command>
      </div>

      <div className="grid grid-cols-1 gap-4 *:data-[slot=card]:bg-linear-to-t *:data-[slot=card]:from-primary/5 *:data-[slot=card]:to-card *:data-[slot=card]:shadow-xs @xl/main:grid-cols-2 @5xl/main:grid-cols-4" id="stats">
        <StatCard
          to="health" label="Health"
          value={health.errors ? plural(health.errors, "error") : health.warnings ? plural(health.warnings, "warning") : "Healthy"}
          badge={<StateBadge state={healthState}>{healthState === "good" ? "OK" : "Needs work"}</StateBadge>}
          line={health.fixes.length ? `${plural(health.fixes.length, "fix", "fixes")} ready to apply` : healthState === "good" ? "Matches its configuration" : "Each finding says how to fix it"}
          detail="praxiflow doctor --architecture"
        />
        {backend
          ? <StatCard to="architecture" label="Architecture findings" value={String(findings)} {...moved("findings")} detail={architecture.record ? `Rules of ${plural(architecture.layers.length, "layer")}` : "No layer rules in this project"} />
          : <StatCard to="files" label="Edited files" value={known ? String(health.files.edited.length) : "Unknown"} {...moved("edited")} detail={known ? `Of ${health.files.tracked} files Praxis wrote` : `Fingerprints ${health.fingerprints}`} />}
        <StatCard
          to="verify" label="Last verify" value={run ? (run.ok ? "Passed" : "Failed") : "Not run yet"}
          badge={run && <StateBadge state={run.ok ? "good" : "bad"}>{duration(run.durationMs)}</StateBadge>}
          line={run ? `${run.fast ? "Fast" : "Full"} run, ${ago(run.at)}` : "Run it from the button above"}
          detail={recent.length ? `${recent.filter((item) => item.ok).length} of ${recent.length} passed in ${days} days` : history.enabled ? `No run in ${days} days` : "Runs are not kept"}
        />
        <StatCard to="environment" label="Missing variables" value={String(env.missing)} {...moved("missingEnv")} detail={`Of ${env.total} in .env`} />
      </div>

      {backend && (
        <div className="grid grid-cols-2 gap-4 @5xl/main:grid-cols-4">
          <Fact to="files" label="Edited files" value={known ? String(health.files.edited.length) : "Unknown"} detail={known ? `of ${health.files.tracked} files Praxis wrote` : `fingerprints ${health.fingerprints}`} />
          <Fact
            to="files" label="Agent files" state={agentFiles.available ? (agentFiles.stale.length ? "bad" : "good") : undefined}
            value={!agentFiles.available ? "Not managed" : agentFiles.stale.length ? `${agentFiles.stale.length} stale` : "Up to date"}
            detail={agentFiles.stale.length ? "praxiflow sync rewrites them" : agentFiles.edited.length ? `${plural(agentFiles.edited.length, "file")} edited by hand` : "AGENTS.md and the others"}
          />
          <Fact to="api" label={data.kind === "serverless" ? "Functions and jobs" : "Routes"} value={String(operations(data))} detail={data.api.contract ?? "read from the code"} />
          <Fact
            to="upgrade" label="Praxis version" state={upgrade.command ? "warn" : "good"} value={data.project.writtenBy ?? "Unrecorded"}
            detail={upgrade.available ? `upgrade to ${upgrade.to}` : upgrade.command ? "newer than this Praxis" : "up to date"}
          />
        </div>
      )}

      <Panel title={backend ? "Findings over time" : "Edited files over time"} description="At the end of each day, as the last look at the project found them" action={<Period />} className="@container/card">
        <TrendChart tall series={backend ? [{ metric: "findings", label: "Architecture findings" }, { metric: "problems", label: "Other problems" }] : [{ metric: "edited", label: "Edited files" }]} />
      </Panel>

      <Work />

      <div className="grid gap-4 @4xl/main:grid-cols-[2fr_1fr]">
        <Panel title="Stack" description="The choices in praxis.config.json">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm @2xl/main:grid-cols-3">
            {data.facts.map((fact) => <div key={fact.label}><dt className="text-muted-foreground">{fact.label}</dt><dd className="font-medium break-words">{fact.value}</dd></div>)}
          </dl>
        </Panel>
        <Panel title="Capabilities" count={data.api.capabilities.length}>
          {data.api.capabilities.length
            ? <ul className="flex flex-wrap gap-2">{data.api.capabilities.map((name) => <li key={name}><Badge variant="secondary">{name}</Badge></li>)}</ul>
            : <Muted>None enabled.</Muted>}
        </Panel>
      </div>
    </>
  );
}

type Feature = ViewData["features"][number];

/** The columns of a list of features. */
export function featureColumns(data: ViewData): Array<Column<Feature>> {
  return [
    { name: "Feature", cell: (feature) => feature.name },
    { name: "Status", cell: (feature) => <StateBadge state={feature.findings ? "bad" : "good"}>{feature.findings ? plural(feature.findings, "finding") : "Clean"}</StateBadge> },
    { name: "Folder", wide: true, cell: (feature) => <span className="font-mono text-[0.8125rem] text-muted-foreground">{feature.path}</span> },
    data.kind === "serverless"
      ? { name: "Functions", numeric: true, cell: (feature) => feature.functions.length }
      : { name: "Routes", numeric: true, cell: (feature) => feature.routes.length },
    { name: "Tests", numeric: true, wide: true, cell: (feature) => feature.tests },
    { name: "Changed", numeric: true, wide: true, cell: (feature) => feature.changed },
    { name: "Last commit", wide: true, cell: (feature) => feature.lastChange ? <span title={feature.lastChange.subject}>{ago(feature.lastChange.at)}</span> : <span className="text-muted-foreground">None</span> },
  ];
}

export const commitColumns: Array<Column<ViewData["activity"]["commits"][number]>> = [
  { name: "Commit", cell: (commit) => <span className="font-medium">{commit.subject}</span> },
  { name: "In", cell: (commit) => <span className="flex flex-wrap gap-1">{(commit.features.length ? commit.features : commit.layers).slice(0, 4).map((name) => <Badge key={name} variant="outline">{name}</Badge>)}</span> },
  { name: "Files", numeric: true, wide: true, cell: (commit) => commit.files },
  { name: "Author", wide: true, cell: (commit) => commit.author },
  { name: "Hash", wide: true, cell: (commit) => <span className="font-mono text-[0.8125rem] text-muted-foreground">{commit.hash.slice(0, 7)}</span> },
  { name: "When", cell: (commit) => <span className="whitespace-nowrap">{ago(commit.at)}</span> },
];

/** The project's features, what is wrong and what was done last, as one table with tabs. */
function Work() {
  const { data, setFeature } = useView();
  const { commits, note } = data.activity;
  const findings = [...data.architecture.violations, ...data.health.problems];
  const backend = data.kind !== "frontend";
  return (
    <Tabs defaultValue={backend ? "features" : "commits"} className="gap-4">
      <TabsList className="max-w-full justify-start overflow-x-auto">
        {backend && <TabsTrigger value="features"><BoxIcon />Features <Count>{data.features.length}</Count></TabsTrigger>}
        <TabsTrigger value="findings"><StateIcon state={findings.length ? "bad" : "good"} />Findings <Count>{findings.length}</Count></TabsTrigger>
        <TabsTrigger value="commits"><GitCommitHorizontalIcon />Commits <Count>{commits.length}</Count></TabsTrigger>
      </TabsList>
      {backend && (
        <TabsContent value="features">
          {data.features.length
            ? <DataTable label="Features" columns={featureColumns(data)} rows={data.features} onRow={(feature) => { setFeature(feature.name); location.hash = "features"; }} />
            : <Muted>No feature folders yet.</Muted>}
        </TabsContent>
      )}
      <TabsContent value="findings"><Findings findings={findings} empty={<Muted>None: the project matches its configuration and its rules.</Muted>} /></TabsContent>
      <TabsContent value="commits">
        {commits.length ? <DataTable label="Latest commits" columns={commitColumns} rows={commits.slice(0, 10)} /> : <Muted>{note ?? "No commits."}</Muted>}
      </TabsContent>
    </Tabs>
  );
}
