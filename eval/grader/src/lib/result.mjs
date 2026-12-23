// The three outcomes a check can have. Every result carries evidence: the
// commands, responses or files the verdict rests on.

export const PASS = "pass";
export const FAIL = "fail";
export const NOT_APPLICABLE = "not-applicable";

/**
 * @param {"pass"|"fail"|"not-applicable"} status
 * @param {string} summary one sentence
 * @param {string[]} [evidence]
 * @param {Record<string, unknown>} [details] machine-readable facts
 */
export function outcome(status, summary, evidence = [], details = {}) {
  return { status, summary, evidence, details };
}

export const pass = (summary, evidence, details) => outcome(PASS, summary, evidence, details);
export const fail = (summary, evidence, details) => outcome(FAIL, summary, evidence, details);
export const notApplicable = (summary, evidence, details) => outcome(NOT_APPLICABLE, summary, evidence, details);
