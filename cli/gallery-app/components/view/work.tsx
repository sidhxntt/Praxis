"use client";

import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useState } from "react";
import { ago, plural } from "@/lib/format";
import type { ViewChange } from "../../../src/view/types";
import { CommitChart, FeatureChart } from "./charts";
import { commitColumns } from "./overview";
import { Block, Check, Checks, Code, type Column, Command, DataTable, Files as FileList, LetterTile, Muted, Panel, Period, StateBadge } from "./parts";
import { useView } from "./store";

/* ------------------------------------------------------------------- Files */

const CHANGE = { modified: "Changed", added: "Added", deleted: "Removed" } as const;

export const changeColumns: Array<Column<ViewChange>> = [
  { name: "Change", className: "w-28", cell: (entry) => <Badge variant={entry.status === "modified" ? "secondary" : "outline"}>{CHANGE[entry.status]}</Badge> },
  { name: "File", cell: (entry) => <Code className="break-all">{entry.path}{entry.secret ? " (holds secrets)" : entry.binary ? " (binary)" : ""}</Code> },
  { name: "+", numeric: true, className: "w-16", cell: (entry) => entry.additions },
  { name: "−", numeric: true, className: "w-16", cell: (entry) => entry.deletions },
];

export function Files() {
  const { data } = useView();
  const [words, setWords] = useState("");
  const { health: { files, fingerprints }, changes, agentFiles } = data;
  const some = changes.entries.filter((entry) => entry.path.toLowerCase().includes(words.trim().toLowerCase()));
  const parts = [
    { count: files.untouched, label: "as Praxis wrote them", color: "bg-muted-foreground/40" },
    { count: files.edited.length, label: "edited by you", color: "bg-primary" },
    { count: files.upgraded.length, label: "written differently by today's templates", color: "bg-chart-2" },
  ];
  return (
    <>
      <Panel title="Files Praxis wrote" count={fingerprints === "valid" ? files.tracked : undefined}>
        {fingerprints !== "valid" ? <Muted>Unknown: the fingerprints are {fingerprints}. praxiflow doctor --fix records them.</Muted> : (
          <div className="space-y-4">
            <div className="flex h-2 gap-0.5" role="img" aria-label={parts.map((part) => `${part.count} ${part.label}`).join(", ")}>
              {parts.filter((part) => part.count).map((part) => <span key={part.label} className={`min-w-1 rounded-full ${part.color}`} style={{ flexGrow: part.count }} />)}
            </div>
            <ul className="flex flex-wrap gap-x-6 gap-y-1 text-sm">{parts.map((part) => <li key={part.label} className="flex items-center gap-2"><span aria-hidden="true" className={`size-2.5 rounded-[3px] ${part.color}`} /><b className="font-semibold tabular-nums">{part.count}</b> {part.label}</li>)}</ul>
            {files.upgraded.length > 0 && <Block title="Written differently by today's templates"><FileList files={files.upgraded} empty={null} /></Block>}
          </div>
        )}
      </Panel>
      <Panel title="Changed since generation" count={changes.entries.length} description="Line counts only. praxiflow diff shows the lines."
        action={<Input id="change-filter" type="search" aria-label="Filter by path" placeholder="Filter…" value={words} onChange={(event) => setWords(event.target.value)} className="w-32 sm:w-56" />}>
        {changes.note && <Muted className="mb-3">{changes.note}</Muted>}
        {some.length ? <DataTable label="Changed files" columns={changeColumns} rows={some} more="more files" /> : <Muted>{changes.entries.length ? "Nothing matches." : "Nothing changed."}</Muted>}
      </Panel>
      <div className="grid items-start gap-4 @4xl/main:grid-cols-2">
        <Panel title="Agent files">
          {!agentFiles.available ? <Muted>This project has no architecture record, so praxiflow sync does not manage its agent files.</Muted> : (
            <div className="space-y-4">
              <Checks>
                {agentFiles.stale.length
                  ? <Check state="bad" title={plural(agentFiles.stale.length, "stale file")}>{agentFiles.stale.join(", ")}</Check>
                  : <Check state="good" title="Up to date">AGENTS.md, ARCHITECTURE.md, CLAUDE.md, the folder notes and the enforcement config match the code</Check>}
                {agentFiles.edited.length > 0 && <Check state="info" title={`${plural(agentFiles.edited.length, "file")} edited by hand`}>sync leaves them alone: {agentFiles.edited.join(", ")}</Check>}
              </Checks>
              {agentFiles.stale.length > 0 && <Command>praxiflow sync</Command>}
            </div>
          )}
        </Panel>
        <Panel title="Left alone">
          <div className="space-y-4">
            <Block title="Excluded in praxis.config.json" items={changes.excluded} code />
            <Block title="Lockfiles" items={changes.lockfiles} code />
            {!changes.excluded.length && !changes.lockfiles.length && <Muted>No excluded file and no lockfile.</Muted>}
          </div>
        </Panel>
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- Activity */

export function Activity() {
  const { data: { activity }, days } = useView();
  if (!activity.available) return <Muted>{activity.note}</Muted>;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - days + 1);
  const commits = activity.commits.filter((commit) => Date.parse(commit.at) >= start.getTime());
  const counts = new Map<string, number>();
  for (const commit of commits) for (const feature of commit.features) counts.set(feature, (counts.get(feature) ?? 0) + 1);
  const ranked = [...counts].map(([feature, count]) => ({ feature, commits: count })).sort((a, b) => b.commits - a.commits || a.feature.localeCompare(b.feature)).slice(0, 12);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Muted>{activity.branch ? `On branch ${activity.branch}. ` : "No branch is checked out. "}{plural(commits.length, "commit")} in the last {days} days, merges left out.{activity.truncated && ` Only the newest ${activity.commits.length} are read.`}</Muted>
        <Period />
      </div>
      <div className="grid items-start gap-4 @4xl/main:grid-cols-2">
        <Panel title="Commits per day"><CommitChart times={commits.map((commit) => commit.at)} /></Panel>
        <Panel title="Commits by feature">{ranked.length ? <FeatureChart counts={ranked} /> : <Muted>No commit in this period touched a feature folder.</Muted>}</Panel>
      </div>
      <Panel title="Not committed yet" count={activity.uncommitted.length}><FileList files={activity.uncommitted} empty={<Muted>Everything is committed.</Muted>} /></Panel>
      <Panel title="Commits" count={commits.length}>{commits.length ? <DataTable label="Commits" columns={commitColumns} rows={commits} limit={60} /> : <Muted>None in this period.</Muted>}</Panel>
    </>
  );
}

/* --------------------------------------------------------- Add and upgrade */

const Commands = ({ items }: { items: string[] }) => items.length
  ? <ul className="flex flex-wrap gap-2">{items.map((item) => <li key={item} className="max-w-full"><Command>{item}</Command></li>)}</ul>
  : <Muted>None left.</Muted>;

export function Upgrade() {
  const { data: { upgrade, addable } } = useView();
  const others = addable.modules.filter((id) => !addable.capabilities.includes(id));
  const add = (id: string) => `praxiflow add ${id}`;
  return (
    <>
      <Panel title="Praxis version">
        <div className="space-y-5">
          <Checks><Check state={upgrade.command ? "warn" : "good"} title={upgrade.available ? `Praxis ${upgrade.to} is available` : upgrade.command ? "This project is newer" : "Up to date"}>{upgrade.message.replace(/^Up to date: w/, "W")}</Check></Checks>
          {upgrade.command && <Command>{upgrade.command}</Command>}
          {upgrade.available && upgrade.applied.length > 0 && <Block title={`upgrade would change ${plural(upgrade.applied.length, "file")}`}><DataTable label="What upgrade would change" rows={upgrade.applied} limit={100} columns={[{ name: "File", cell: (change) => <Code className="break-all">{change.path}</Code> }, { name: "Why it is safe", cell: (change) => change.reason }]} /></Block>}
          {upgrade.available && upgrade.manual.length > 0 && <Block title={`It would leave ${plural(upgrade.manual.length, "file")} to you`}><DataTable label="What upgrade leaves to you" rows={upgrade.manual} limit={100} columns={[{ name: "File", cell: (item) => <Code className="break-all">{item.path}</Code> }, { name: "Why", cell: (item) => item.message }]} /></Block>}
          {upgrade.command && upgrade.notes.map((note) => <Muted key={note}>{note}</Muted>)}
        </div>
      </Panel>
      {addable.generators.length > 0 && <Panel title="Write feature code" description="The generators this project accepts"><Commands items={addable.generators.map((usage) => usage.replace(/ \[.*\]$/, ""))} /></Panel>}
      <Panel title="Capabilities you can add" count={addable.capabilities.length}><Commands items={addable.capabilities.map(add)} /></Panel>
      <Panel title="Other modules you can add" count={others.length}><Commands items={others.map(add)} /></Panel>
    </>
  );
}

/* ---------------------------------------------------------------- Projects */

export function Projects() {
  const { projects, shown, openProject } = useView();
  return (
    <>
      <Muted>{projects.enabled ? "The Praxis projects on this computer that praxiflow view or praxiflow verify ran in. The counts are from the last time each was opened here." : "The list of projects is off (PRAXIS_HISTORY=off, or CI)."}</Muted>
      <ul className="grid gap-4 @xl/main:grid-cols-2 @4xl/main:grid-cols-3" id="project-cards">
        {projects.projects.map((project) => (
          <li key={project.id}>
            <Card className="relative h-full gap-4 py-5 transition-colors hover:border-ring">
              <CardHeader className="flex flex-row items-center gap-3">
                <LetterTile name={project.name} />
                <div className="min-w-0 flex-1"><CardTitle><button type="button" className="text-left after:absolute after:inset-0 after:rounded-xl" onClick={() => openProject(project.id)}>{project.name}</button></CardTitle><CardDescription>{project.stack ?? "Not opened here yet"}</CardDescription></div>
                {project.id === shown && <CardAction className="self-start"><Badge>Open</Badge></CardAction>}
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="font-mono text-xs break-all text-muted-foreground">{project.root}</p>
                {project.snapshot && <div className="flex flex-wrap gap-2"><StateBadge state={project.snapshot.errors ? "bad" : "good"}>{project.snapshot.errors ? plural(project.snapshot.errors, "error") : "Healthy"}</StateBadge>{project.snapshot.features > 0 && <Badge variant="secondary">{plural(project.snapshot.features, "feature")}</Badge>}</div>}
              </CardContent>
              <CardFooter className="mt-auto text-sm text-muted-foreground">{project.run ? `verify ${project.run.ok ? "passed" : "failed"} ${ago(project.run.at)}` : "No verify run yet"}</CardFooter>
            </Card>
          </li>
        ))}
      </ul>
    </>
  );
}
