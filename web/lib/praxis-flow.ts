/**
 * From an idea to the `npx praxiflow ...` command, for the praxis MCP server
 * (app/praxis/mcp/route.ts). Stateless: every call carries what has been agreed
 * so far, and the answer says what to do next.
 *
 * The questions, their order, what is allowed, the recommended answers and the
 * command all come from questionnaire.ts, which is built from the CLI's own
 * catalog. Nothing of that is decided here.
 *
 * Order is enforced with receipts: a short hash the server hands out when a
 * stage is shown (the approved PRD, the template list, the plan) and asks for
 * before the next one. They stop an agent skipping a stage by accident; they
 * are not a security measure.
 */
import { createHash } from "node:crypto";
import { FIRST_PROMPT_BODY } from "./first-prompt";
import { findPage } from "./docs-search";
import {
  capabilityLabel,
  chosenCapabilities,
  hasBackend,
  impliedBy,
  infrastructureNotes,
  isServerless,
  question,
  questionnaireCommand,
  questionnaireSteps,
  resolvedCapabilities,
  type Answers,
  type Step,
} from "./questionnaire";
import { SITE_URL } from "./site";
import templates from "./ui-templates.json";

export const PRD_LIMITS = { min: 800, max: 40_000, headings: 4 } as const;

/** What every site Praxis generates ships, said in the plan so nobody has to ask for it or promise more. */
const SEO_BASICS = `## SEO and AI search (every site)
The site ships the technical basics, made from the project's name and a description: page title and meta description, canonical URL, Open Graph and Twitter card tags, robots.txt, sitemap.xml, llms.txt and schema.org JSON-LD. Vite, Vue and Angular also put them in the served HTML with a short noscript summary. The public site address is one setting in the frontend's .env (localhost until changed). No ranking or AI citation is promised, and the content is the person's.`;

export interface FlowInput {
  prd?: string;
  prdApproved?: boolean;
  prdReceipt?: string;
  mode?: "recommended" | "manual";
  name?: string;
  answers?: Answers;
  reasons?: Record<string, string>;
  templateReceipt?: string;
  planReceipt?: string;
  planConfirmed?: boolean;
}

export interface FlowReply {
  text: string;
  isError?: boolean;
}

/** Fits every place the CLI writes the name into (folder, npm, Docker Compose, Kubernetes, Terraform). */
const NAME = /^[a-z]([a-z0-9-]{0,38}[a-z0-9])?$/;

/** The step the person always answers: which landing page. */
const TEMPLATE_STEP = "ui";

const digest = (...parts: string[]) =>
  createHash("sha256").update(JSON.stringify(["praxis-flow-1", ...parts])).digest("hex").slice(0, 16);

const prdReceiptFor = (prd: string) => {
  const hash = digest("prd", prd);
  return `prd-${hash}-${digest("prd-check", hash).slice(0, 8)}`;
};

function isPrdReceipt(receipt: string): boolean {
  const [, hash, check] = /^prd-([0-9a-f]{16})-([0-9a-f]{8})$/.exec(receipt) ?? [];
  return hash !== undefined && digest("prd-check", hash).slice(0, 8) === check;
}

const refuse = (text: string): FlowReply => ({ text, isError: true });

const PRD_STAGE = `# Step 1 of 6: the PRD

Do not choose a stack or ask setup questions yet.
1. Talk the idea through with the person and ask what you do not know. Do not invent requirements.
2. Write a detailed PRD in Markdown with headings, for example: Problem and goal; Users; Features (what is in the first version); Data; Sign-in and permissions; Pages and screens; Integrations; Non-functional needs (scale, hosting, budget); Out of scope; How we know it works.
3. Show the person the whole PRD and ask them to approve it. Change it until they do.
4. Only after they say yes, call next_step with "prd" (the full approved text) and "prdApproved": true.`;

const modeStage = (receipt: string) => `# Step 2 of 6: Praxis recommended, or manual?

PRD received. prdReceipt: ${receipt}
Pass "prdReceipt" (not the PRD) on every later call.

Ask the person this, in these words, and wait for the answer. Do not choose for them.

"Praxis recommended, or manual?"
- Praxis recommended: I map your PRD to Praxis's setup questions, tell you why for each, and you only pick the landing page template.
- Manual: I ask you each question, one at a time.

Then call next_step with "prdReceipt" and "mode": "recommended" or "manual".`;

/** A question and its choices, as the agent should put it. */
function describeStep(step: Step): string {
  const lines = [`### ${step.question}`, `answer key: "${step.id}" (${step.multiple ? "a list of values, [] for none" : "one value"})`];
  if (step.note) lines.push(step.note);
  for (const choice of step.choices) {
    const tags = [
      choice.isDefault ? "recommended" : "",
      step.preselected?.includes(choice.value) && !step.locked?.includes(choice.value) ? "pre-ticked by the Praxis builder" : "",
      step.locked?.includes(choice.value) ? "always included" : "",
    ].filter(Boolean);
    lines.push(
      choice.disabled
        ? `- ${choice.value}: ${choice.label}. NOT ALLOWED: ${choice.disabled}`
        : `- ${choice.value}: ${choice.label}${tags.length ? ` [${tags.join(", ")}]` : ""}. ${choice.description}`,
    );
  }
  return lines.join("\n");
}

/** Every answer against the questions the answers themselves raise: unknown, disallowed or wrongly shaped. */
function checkAnswers(given: Answers): { answers: Answers; problems: string[] } {
  const answers: Answers = { ...given };
  const problems: string[] = [];
  const steps = questionnaireSteps(answers);
  const ids = new Set(steps.map((step) => step.id));
  const open = steps.find((step) => answers[step.id] === undefined);

  for (const step of steps) {
    const value = answers[step.id];
    if (value === undefined) continue;
    if (step.multiple !== Array.isArray(value)) {
      problems.push(`"${step.id}" takes ${step.multiple ? "a list of values" : "one value, not a list"}.`);
      continue;
    }
    let values = Array.isArray(value) ? [...new Set(value)] : [value];
    if (step.multiple && values.length === 1 && values[0] === "none") values = [];
    const bad = values.flatMap((item) => {
      const choice = step.choices.find((entry) => entry.value === item);
      if (!choice) return [`"${item}" is not a choice for "${step.id}". Choices: ${step.choices.map((entry) => entry.value).join(", ")}.`];
      return choice.disabled ? [`"${item}" is not allowed for "${step.id}": ${choice.disabled}`] : [];
    });
    problems.push(...bad);
    answers[step.id] = step.multiple ? values : values[0];
  }

  // A refused value changes which questions follow, so those are judged once it is fixed.
  for (const key of problems.length ? [] : Object.keys(answers)) {
    if (ids.has(key)) continue;
    problems.push(
      `"${key}" is not a question for these answers: either it does not apply to this kind of project, or an earlier question is still open${
        open ? ` (next open: "${open.id}")` : ""
      }. Remove it.`,
    );
  }
  return { answers, problems };
}

/** The templates that ship for the framework, plus the starter: in the local gallery, or with website previews. */
function templateStage(answers: Answers, receipt: string, problem?: string): string {
  const framework = String(answers.framework);
  const step = questionnaireSteps(answers).find((item) => item.id === TEMPLATE_STEP)!;
  const rows = step.choices
    .filter((choice) => !choice.disabled)
    .map((choice) => {
      const template = templates.find((item) => item.id === choice.value);
      return template
        ? `- ${template.id}: **${template.label}** (${template.theme}; ${template.traits.join(", ")}). ${template.description}\n  Preview: ${SITE_URL}/preview?t=${template.id}`
        : `- ${choice.value}: **${choice.label}**. ${choice.description} (no preview: it is a plain page)`;
    });
  const frameworkLabel = question("framework").values.find((value) => value.value === framework)?.label ?? framework;
  return `# Step 4 of 6: the landing page (${frameworkLabel})
${problem ? `\n${problem}\n` : ""}
templateReceipt: ${receipt}

The person picks the landing page; never pick for them. There are ${rows.length} options, the starter page among them. You may say which suits the PRD, after they have seen them all. How they see them depends on you:

## If you can run commands on the person's computer (Claude Code, Codex, Antigravity and similar)
Use Praxis's local gallery, which runs on their computer. Do not send them the website preview links.
- With the praxiflow MCP server connected: call choose_template for the framework "${framework}". It opens the browser and returns at once with the address and an id. Give the person the address, then call template_choice with that id. While it says "waiting", ask them to tell you when they have chosen and call it again.
- Otherwise run: npx praxiflow templates --framework ${framework} --json
  It prints the gallery address first, then waits up to 10 minutes for the pick and prints the picked id. Run it in the background, or with a timeout that long, so you can give the person the address while it waits.

## If you cannot (a chat without a terminal, such as Claude Desktop)
Show the person ALL ${rows.length} options below, every one with its preview link. Do not shorten the list, filter it or pick for them. Wait for their choice.

${rows.join("\n")}

All previews in one place: ${SITE_URL}/preview

Then call next_step with the same values, plus "answers"."ui": their choice, and "templateReceipt". Keep passing "templateReceipt" on every later call.`;
}

/** A section of the limits page, so what is said here cannot drift from the docs. */
function limitsSection(heading: string): string {
  const markdown = findPage("/docs/help/limits")?.markdown ?? "";
  const section = markdown.split(/^## /m).find((part) => part.startsWith(`${heading}\n`));
  return section ? `## ${section.trim()}` : `## ${heading}\nRead /docs/help/limits with read_page before you promise anything.`;
}

function labelsFor(step: Step, value: string | string[] | undefined): string {
  const values = value === undefined ? [] : Array.isArray(value) ? value : [value];
  const shown = [...new Set([...(step.locked ?? []), ...values])];
  return shown.length ? shown.map((item) => step.choices.find((choice) => choice.value === item)?.label ?? item).join(", ") : "None";
}

function planStage(input: FlowInput, name: string, answers: Answers, receipt: string, changed: boolean): string {
  const steps = questionnaireSteps(answers);
  const rows = steps.map((step) => {
    const why = input.mode === "recommended" ? (step.id === TEMPLATE_STEP ? "your choice" : input.reasons?.[step.id]) : undefined;
    return `- ${step.question}: **${labelsFor(step, answers[step.id])}**${why ? ` (${why})` : ""}`;
  });
  const parts = [
    `# Step 5 of 6: the plan`,
    ...(changed ? ["The plan is not the one that was confirmed: something changed, or the receipt is wrong. Show it again."] : []),
    `planReceipt: ${receipt}`,
    `Show the person this plan${input.mode === "recommended" ? ", with the reason for each choice," : ""} and ask them to confirm it. Do not give or run any command yet.`,
    `Project: **${name}** (a new folder ./${name}; Praxis never writes into an existing folder)\n${rows.join("\n")}`,
  ];
  const template = templates.find((item) => item.id === answers[TEMPLATE_STEP]);
  if (template) parts.push(`Landing page preview (give this link only if you have no terminal for the local gallery): ${SITE_URL}/preview?t=${template.id}`);
  if (hasBackend(answers)) {
    const added = impliedBy(chosenCapabilities(answers), isServerless(answers) ? String(answers.platform) : undefined);
    parts.push(
      [
        `Resolved capabilities: ${resolvedCapabilities(answers).map(capabilityLabel).join(", ") || "none (the production baseline only)"}`,
        ...(added.length
          ? [`Added by implication: ${added.map((item) => `${capabilityLabel(item.capability)} (by ${capabilityLabel(item.by)})`).join(", ")}`]
          : []),
        ...infrastructureNotes(answers),
      ].join("\n"),
    );
  }
  if (answers.framework !== undefined) parts.push(SEO_BASICS);
  parts.push(
    "Before asking for confirmation, compare the PRD with the lists below and tell the person which PRD features Praxis does not generate: those are written afterwards, in the project.",
    limitsSection("What Praxis cannot do"),
    limitsSection("What you need"),
    `When they confirm, call next_step with the same values, plus "planConfirmed": true and "planReceipt". If they want a change, change the answer and call again for a new plan.`,
  );
  return parts.join("\n\n");
}

function commandStage(name: string, command: string): string {
  return `# Step 6 of 6: create the project

The exact command. Do not add, drop or change flags:

\`\`\`bash
${command}
\`\`\`

## If you can run commands on the person's computer (Claude Code, Codex, Antigravity and similar)
1. In the folder that should contain the project, check that "${name}" does not exist, then run the command. npx may ask to download praxiflow: accept it.
2. Save the approved PRD, unchanged, as ${name}/docs/PRD.md.
3. Continue inside ${name} with the steps under "First prompt" below.
If the command fails, show the person the real error. Do not hand-write the project instead.

## If you cannot (a chat without a terminal)
Do not say you created anything. Give the person:
1. The command, in a code block, to run in a terminal (Node.js 20 or newer).
2. The full approved PRD as a file named PRD.md (or a code block), to save as ${name}/docs/PRD.md.
3. The first prompt below, to paste into their coding agent once it has opened the ${name} folder.

## First prompt
${FIRST_PROMPT_BODY}`;
}

export function nextStepReply(input: FlowInput): FlowReply {
  // 1. The PRD, approved.
  if (input.prd !== undefined) {
    if (input.prdApproved !== true) {
      return refuse(`The person has not approved the PRD. Show it to them, and call again with "prdApproved": true only after they say yes.\n\n${PRD_STAGE}`);
    }
    const prd = input.prd.trim();
    const headings = prd.match(/^#{1,6} +\S/gm)?.length ?? 0;
    if (prd.length < PRD_LIMITS.min || headings < PRD_LIMITS.headings) {
      return refuse(
        `That PRD is not detailed enough: it has ${prd.length} characters and ${headings} Markdown headings; it needs at least ${PRD_LIMITS.min} characters and ${PRD_LIMITS.headings} headings. Do not pad it: ask the person what is missing, then get their approval again.\n\n${PRD_STAGE}`,
      );
    }
    // Sent with the PRD itself, a mode was never asked for: always stop here.
    return { text: modeStage(prdReceiptFor(prd)) };
  }
  if (input.prdReceipt === undefined) return { text: PRD_STAGE };
  if (!isPrdReceipt(input.prdReceipt)) return refuse(`That prdReceipt was not issued by this server.\n\n${PRD_STAGE}`);

  // 2. Recommended or manual.
  if (!input.mode) return { text: modeStage(input.prdReceipt) };
  const manual = input.mode === "manual";

  // 3. The answers.
  if (input.name !== undefined && !NAME.test(input.name)) {
    return refuse(`"${input.name}" cannot be the project name: use 1 to 40 lowercase letters, digits and hyphens, starting with a letter and ending with a letter or digit.`);
  }
  const { answers, problems } = checkAnswers(input.answers ?? {});
  if (problems.length) {
    const failing = questionnaireSteps(answers).filter((step) => problems.some((problem) => problem.includes(`"${step.id}"`)));
    return refuse(
      [`Refused. Fix these and call again${manual ? " (ask the person; do not choose for them)" : ""}:`, ...problems.map((problem) => `- ${problem}`), ...failing.map(describeStep)].join("\n"),
    );
  }
  if (manual && input.name === undefined) {
    return {
      text: `# Step 3 of 6: manual

Ask the person only this: "What is the project called?" (lowercase letters, digits and hyphens; you may suggest one from the PRD). Then call next_step with "prdReceipt", "mode": "manual" and "name".`,
    };
  }

  const steps = questionnaireSteps(answers);
  const framework = String(answers.framework);
  const hasTemplateStep = steps.some((step) => step.id === TEMPLATE_STEP);
  const templateReceipt = digest("templates", framework);
  const templateShown = input.templateReceipt === templateReceipt;

  if (manual) {
    const index = steps.findIndex((step) => answers[step.id] === undefined);
    if (index !== -1) {
      const early = steps.slice(index + 1).filter((step) => answers[step.id] !== undefined);
      if (early.length) {
        return refuse(
          `Manual means one question at a time, in order. The next open question is "${steps[index].id}", so remove these answers and ask them in turn: ${early.map((step) => `"${step.id}"`).join(", ")}.\n\n${describeStep(steps[index])}`,
        );
      }
    }
    if (hasTemplateStep && answers[TEMPLATE_STEP] !== undefined && !templateShown) {
      return { text: templateStage(answers, templateReceipt, "The template was answered before this list was shown (or the framework changed). Show the list and let the person pick.") };
    }
    if (index !== -1) {
      const step = steps[index];
      if (step.id === TEMPLATE_STEP) return { text: templateStage(answers, templateReceipt) };
      return {
        text: `# Step 3 of 6: manual, question ${index + 1} of ${steps.length} (the total can change with the answers)

Ask the person this one question, with every allowed option and which one is recommended. Wait for their answer; never fill it in yourself. If they are unsure, explain using search_docs.

${describeStep(step)}

Then call next_step with everything so far plus "answers"."${step.id}".`,
      };
    }
  } else {
    const open = steps.filter((step) => step.id !== TEMPLATE_STEP && answers[step.id] === undefined);
    if (open.length) {
      return {
        text: `# Step 3 of 6: map the PRD to the answers

Answer these yourself from the PRD. Do not ask the person. Prefer the "recommended" value (and, for lists, the pre-ticked ones) unless the PRD needs something else, and add an optional capability only if the PRD needs it. For every answer add one sentence in "reasons" under the same key, saying why. More questions may appear once these are answered. The landing page template comes later and is the person's choice: leave "ui" out.

${open.map(describeStep).join("\n\n")}

Call next_step with "prdReceipt", "mode": "recommended", "name" (a short name from the PRD), all "answers" so far and "reasons".`,
      };
    }
    if (hasTemplateStep && (answers[TEMPLATE_STEP] === undefined || !templateShown)) {
      return {
        text: templateStage(
          answers,
          templateReceipt,
          answers[TEMPLATE_STEP] !== undefined ? "The template was answered before this list was shown (or the framework changed). Show the list and let the person pick." : undefined,
        ),
      };
    }
    const unexplained = steps.filter((step) => step.id !== TEMPLATE_STEP && !input.reasons?.[step.id]?.trim());
    if (unexplained.length) {
      return refuse(`Say why for each answer: "reasons" is missing ${unexplained.map((step) => `"${step.id}"`).join(", ")}.`);
    }
    if (input.name === undefined) {
      return refuse(`"name" is missing: propose a project name from the PRD (lowercase letters, digits and hyphens).`);
    }
  }

  // 5 and 6. The plan, then the command.
  const name = input.name!;
  const command = questionnaireCommand(answers, name).join(" ");
  const planReceipt = digest("plan", input.prdReceipt, command);
  if (input.planConfirmed === true && input.planReceipt === planReceipt) return { text: commandStage(name, command) };
  return { text: planStage(input, name, answers, planReceipt, input.planReceipt !== undefined && input.planReceipt !== planReceipt) };
}
