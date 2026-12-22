// The program-probe contract, shared by every stack adapter.
//
// A program probe is a stack-specific command (a Go program built inside the
// generated module, a `manage.py shell -c` script, an npm script) that exercises
// the project's own code where HTTP cannot reach it. It exits 0 and prints one
// line:
//
//   PRAXIS_PROBE <json>
//
// The spec's `expect.json` pattern is matched against that JSON. Inputs arrive as
// environment variables: the API's environment, PRAXIS_PROBE_NONCE, and the
// probe's own `env` from the spec (PRAXIS_PROBE_*).

export const MARKER = "PRAXIS_PROBE ";

/** Reads the JSON a probe printed after the PRAXIS_PROBE marker (the last such line). */
export function probeOutput(output) {
  const line = output.split("\n").reverse().find((candidate) => candidate.startsWith(MARKER));
  if (!line) throw new Error(`the probe printed no result line:\n${output.slice(-2000)}`);
  return JSON.parse(line.slice(MARKER.length));
}
