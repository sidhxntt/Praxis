// Cost, from the transcript alone: tokens, turns, tool calls, retries and wall
// time. The transcript is what the agent harness streamed (one JSON document
// per line); nothing here knows which arm it came from.

/** Reads a newline-delimited JSON transcript; malformed lines are counted, not thrown. */
export function parseTranscript(text) {
  const events = [];
  let malformed = 0;
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    try {
      events.push(JSON.parse(line));
    } catch {
      malformed += 1;
    }
  }
  return { events, malformed };
}

const usageOf = (event) => event?.message?.usage ?? event?.usage ?? null;

/**
 * Totals one run's cost.
 *
 * @param {string} transcript newline-delimited JSON
 * @param {{ durationMs?: number }} [run]
 */
export function costOf(transcript, run = {}) {
  const { events, malformed } = parseTranscript(transcript);
  const tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  const toolCalls = {};
  let turns = 0;
  let errors = 0;
  let result = null;

  for (const event of events) {
    if (event.type === "assistant") turns += 1;
    const usage = usageOf(event);
    if (usage) {
      tokens.input += usage.input_tokens ?? 0;
      tokens.output += usage.output_tokens ?? 0;
      tokens.cacheRead += usage.cache_read_input_tokens ?? 0;
      tokens.cacheWrite += usage.cache_creation_input_tokens ?? 0;
    }
    for (const part of event?.message?.content ?? []) {
      if (part?.type === "tool_use" && typeof part.name === "string") toolCalls[part.name] = (toolCalls[part.name] ?? 0) + 1;
      if (part?.type === "tool_result" && part.is_error === true) errors += 1;
    }
    if (event.type === "result") result = event;
  }

  const total = tokens.input + tokens.output + tokens.cacheRead + tokens.cacheWrite;
  return {
    turns: result?.num_turns ?? turns,
    tokens: { ...tokens, total },
    toolCalls,
    toolCallCount: Object.values(toolCalls).reduce((sum, count) => sum + count, 0),
    toolErrors: errors,
    /** Only when the harness reported it; the grader never prices tokens itself. */
    reportedCostUsd: typeof result?.total_cost_usd === "number" ? result.total_cost_usd : null,
    durationMs: result?.duration_ms ?? run.durationMs ?? null,
    stopReason: result?.subtype ?? result?.stop_reason ?? null,
    malformedLines: malformed,
    events: events.length,
  };
}
