"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ViewData, ViewHistory, ViewProjects } from "../../../src/view/types";

/**
 * What the dashboard knows and does: the project's data, its history, the
 * other projects, the open section and the one action, verify. The address
 * keeps the section (#health) and the project (?project=id).
 */

export const SECTIONS = {
  overview: "Overview",
  features: "Features",
  architecture: "Architecture",
  api: "API",
  environment: "Environment",
  health: "Health",
  verify: "Verify runs",
  trends: "Trends",
  files: "Files",
  activity: "Activity",
  upgrade: "Add and upgrade",
  projects: "Projects",
} as const;
export type SectionId = keyof typeof SECTIONS;

/** A project without a backend has none of these. */
export const BACKEND_SECTIONS: readonly SectionId[] = ["features", "architecture", "api"];

/** One step of `praxiflow verify --json`. */
interface StepResult {
  id: string;
  ok: boolean;
  durationMs: number;
  findings: Array<{ file: string | null; line: number | null; rule: string; message: string; fix: string }>;
}

export type VerifyEvent =
  | { kind: "phase"; phase: string; reason?: string }
  | { kind: "step"; step: StepResult & { title: string } }
  | { kind: "skipped"; title: string; reason: string }
  | { kind: "done"; report: { ok: boolean; steps: StepResult[] } }
  | { kind: "error"; message: string };

interface Loaded {
  data: ViewData;
  history: ViewHistory;
  projects: ViewProjects;
}

export interface View extends Loaded {
  /** The id of the project shown. */
  shown: string;
  section: SectionId;
  days: number;
  setDays(days: number): void;
  refresh(): void;
  refreshing: boolean;
  openProject(id: string): void;
  verify: { running: boolean; events: VerifyEvent[]; run(): void };
  /** The feature whose details are open. */
  feature: string | null;
  setFeature(name: string | null): void;
  explain(path: string): Promise<Explained>;
}

export interface Explained {
  path: string;
  exists: string;
  layer: { id: string } | null;
  feature: { name: string; isPublic: boolean } | null;
  generator: string | null;
  rules: string[];
  mayImport: string[];
  importedBy: string[];
  docs: string[];
}

const ViewContext = createContext<View | null>(null);

export function useView(): View {
  const view = useContext(ViewContext);
  if (!view) throw new Error("useView needs the dashboard around it");
  return view;
}

const sectionOf = (hash: string): SectionId => {
  const name = hash.slice(1);
  return Object.hasOwn(SECTIONS, name) ? (name as SectionId) : "overview";
};
const projectInAddress = (): string => new URLSearchParams(location.search).get("project") ?? "";

function api(path: string, project: string, query: Record<string, string> = {}): string {
  const parameters = new URLSearchParams(query);
  if (project) parameters.set("project", project);
  const text = parameters.toString();
  return path + (text ? `?${text}` : "");
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: { accept: "application/json" } });
  const body = await response.json().catch(() => null) as { error?: string } | null;
  if (!response.ok || body === null) throw new Error(body?.error ?? `HTTP ${response.status}`);
  return body as T;
}

export function ViewProvider({ children, waiting }: { children: ReactNode; waiting: (error: string | null, retry: () => void) => ReactNode }) {
  const [project, setProject] = useState<string | null>(null);
  const [section, setSection] = useState<SectionId>("overview");
  const [days, setDays] = useState(30);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [feature, setFeature] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [events, setEvents] = useState<VerifyEvent[]>([]);
  // Only the newest request may answer: the person may have opened another project since.
  const turn = useRef(0);
  const current = useRef("");

  const load = useCallback(async (id: string) => {
    const mine = ++turn.current;
    setRefreshing(true);
    setError(null);
    try {
      // The data first: reading the project adds the point the history then has.
      const data = await getJson<ViewData>(api("/api/data", id));
      const [history, projects] = await Promise.all([
        getJson<ViewHistory>(api("/api/history", id)),
        getJson<ViewProjects>("/api/projects"),
      ]);
      if (mine === turn.current) setLoaded({ data, history, projects });
    } catch (caught) {
      if (mine === turn.current) setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      if (mine === turn.current) setRefreshing(false);
    }
  }, []);

  const show = useCallback((id: string) => {
    current.current = id;
    setProject(id);
    setLoaded(null);
    setFeature(null);
    void load(id);
  }, [load]);

  useEffect(() => {
    const read = () => {
      const id = projectInAddress();
      // "Skip to content" changes the hash too, and is no section.
      if (location.hash !== "#main") setSection(sectionOf(location.hash));
      if (id !== current.current) show(id);
    };
    // The link carries the session once; the cookie has it from now on.
    const id = projectInAddress();
    if (new URLSearchParams(location.search).has("session")) {
      window.history.replaceState(null, "", `${location.pathname}${id ? `?project=${encodeURIComponent(id)}` : ""}${location.hash}`);
    }
    setSection(sectionOf(location.hash));
    show(id);
    window.addEventListener("hashchange", read);
    window.addEventListener("popstate", read);
    return () => {
      window.removeEventListener("hashchange", read);
      window.removeEventListener("popstate", read);
    };
  }, [show]);

  useEffect(() => {
    document.title = `${loaded ? `${loaded.data.project.name} · ` : ""}${SECTIONS[section]} · Praxis view`;
  }, [loaded, section]);

  const run = useCallback(async () => {
    if (running) return;
    const id = current.current;
    setRunning(true);
    setEvents([]);
    const add = (event: VerifyEvent) => setEvents((before) => [...before, event]);
    try {
      const response = await fetch(api("/api/verify", id), { method: "POST", headers: { accept: "text/event-stream" } });
      if (!response.ok || !response.body) {
        const body = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(body?.error ?? `HTTP ${response.status}`);
      }
      for await (const { name, data } of serverEvents(response.body)) {
        if (name === "phase") add({ kind: "phase", phase: data.phase });
        else if (name === "phase-skipped") add({ kind: "phase", phase: data.phase, reason: data.reason });
        else if (name === "step") add({ kind: "step", step: data });
        else if (name === "step-skipped") add({ kind: "skipped", title: data.title, reason: data.reason });
        else if (name === "done") add({ kind: "done", report: data });
        else if (name === "error") add({ kind: "error", message: data.message });
      }
    } catch (caught) {
      add({ kind: "error", message: caught instanceof Error ? caught.message : String(caught) });
    }
    setRunning(false);
    if (id !== current.current) return;
    const history = await getJson<ViewHistory>(api("/api/history", id)).catch(() => null);
    if (history && id === current.current) setLoaded((before) => before && { ...before, history });
  }, [running]);

  // Stable while the project is: whoever shows an explanation asks again when this changes.
  const explain = useCallback((path: string) => getJson<Explained>(api("/api/explain", project ?? "", { path })), [project]);

  const value = useMemo<View | null>(() => loaded && project !== null ? {
    ...loaded,
    shown: project || loaded.projects.current,
    section,
    days,
    setDays,
    refresh: () => void load(project),
    refreshing,
    openProject: (id) => {
      const next = id === loaded.projects.current ? "" : id;
      window.history.pushState(null, "", `${location.pathname}${next ? `?project=${encodeURIComponent(next)}` : ""}#overview`);
      setSection("overview");
      setEvents([]);
      show(next);
    },
    verify: { running, events, run: () => void run() },
    feature,
    setFeature,
    explain,
  } : null, [loaded, project, section, days, refreshing, running, events, run, feature, explain, load, show]);

  if (!value) return waiting(error, () => void load(current.current));
  return (
    <ViewContext.Provider value={value}>
      {children}
      {error && <p role="alert" className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-xl rounded-lg border bg-popover px-4 py-3 text-sm shadow-lg">Could not read the project: {error}</p>}
    </ViewContext.Provider>
  );
}

/** The events of a text/event-stream body; each has its name and one JSON document. */
async function* serverEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<{ name: string; data: any }> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    for (let end = buffer.indexOf("\n\n"); end >= 0; end = buffer.indexOf("\n\n")) {
      const lines = buffer.slice(0, end).split("\n");
      buffer = buffer.slice(end + 2);
      const name = lines.find((line) => line.startsWith("event: "))?.slice(7) ?? "message";
      const data = lines.filter((line) => line.startsWith("data: ")).map((line) => line.slice(6)).join("");
      yield { name, data: JSON.parse(data) };
    }
  }
}
