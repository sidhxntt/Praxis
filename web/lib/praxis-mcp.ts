/**
 * The praxis MCP server, served at /praxis/mcp: from an idea to the command that
 * creates the project, and the docs tools. Read only: it creates nothing.
 */
import { z } from "zod";
import { createDocsServer } from "./docs-mcp";
import { nextStepReply, PRD_LIMITS } from "./praxis-flow";

const INSTRUCTIONS = `Praxis (npm: praxiflow) takes a person from an idea to a new project whose architecture stays enforced. When someone wants to build, start or set up a new app, site, API or product, call next_step first and do exactly what each reply says, one step at a time. Never skip, merge or reorder the steps, and never answer for the person:
1. Write a detailed PRD from the conversation and get the person's explicit approval.
2. Ask: "Praxis recommended, or manual?"
3. Recommended: you map the PRD to the answers from the options given, say why for each, and ask the person only for the landing page template. Manual: ask one question at a time, in the order next_step gives.
4. In both, the person picks from ALL the landing page templates for the chosen framework and the starter page. With a terminal on their computer, open the local gallery (choose_template then template_choice, or npx praxiflow templates --framework <framework> --json); without one, show the full list with its website preview links. A backend-only project has no template.
5. Show the plan and get the person's confirmation.
6. Only then use the exact command next_step returns (never one you wrote yourself), and save the approved PRD as docs/PRD.md in the new project. Without a terminal, hand the person the command and the PRD; do not claim you created anything.

What Praxis cannot do, so never promise it: it writes none of the app's own APIs, data model or business rules; no payments or billing, SMS, push notifications, product analytics or AI features; no mobile or desktop apps; no sign-up or sign-in forms with JWT, platform or Supabase Auth; it cannot change a project's stack later. An existing project can be adopted only when its backend is Express 5 with Prisma 7 (alone or with its frontend), Django 6, Gin with pgx, Supabase or Convex (npx praxiflow@latest adopt --check, which only reads, says so); it does not host, deploy or create accounts or keys. Server databases are PostgreSQL only. Read /docs/help/limits with read_page before promising a feature.

Every new site (any frontend, starter page or template) already ships SEO and AI-search (AEO) basics made from the project's name and a description: title and meta description, canonical URL, Open Graph and Twitter card tags, robots.txt, sitemap.xml, llms.txt and schema.org JSON-LD. The public site address is one setting in the frontend's .env. Do not hand-write these again, and never promise a ranking or an AI citation.

To change the landing page template of an existing project: Praxis has no command that swaps it, you do it by copying from a throwaway project made with: npx praxiflow templates --framework <the project's> --out <temporary folder>. First read /docs/stacks/templates with read_page and follow "Change the template of a project": it lists the files for each framework. Never overwrite a file the person edited without showing them and asking.

The docs tools (search_docs, read_page, list_pages) answer how Praxis works. Do not claim a feature, command or flag the documentation does not show.`;

const NEXT_STEP = `The only way to create a new Praxis project. Call it with no arguments to start, then again after each step with everything agreed so far (the server keeps nothing between calls). It returns what to do next; do exactly that and nothing further. Order: (1) detailed PRD, approved by the person; (2) "Praxis recommended, or manual?"; (3) recommended: you answer from the PRD with a reason for each; manual: one question at a time; (4) the person picks the landing page: in the local gallery if you have a terminal, else from the full list with preview links (not for a backend); (5) the person confirms the plan; (6) the exact npx praxiflow command, then docs/PRD.md. It refuses unknown or disallowed choices and says why. It changes nothing and runs nothing. It is not for a folder that already has code: for that, read /docs/build/adopt-a-project. Praxis writes no business logic, payments, AI features or mobile apps.`;

const key = z.string().max(60);
const atMost40 = (value: object) => Object.keys(value).length <= 40;

const input = z.strictObject({
  prd: z.string().max(PRD_LIMITS.max).optional().describe("Step 1 only: the full PRD in Markdown, after the person approved it"),
  prdApproved: z.boolean().optional().describe("Step 1 only: true once the person has said yes to that PRD"),
  prdReceipt: z.string().max(60).optional().describe("From the reply to the approved PRD; pass on every later call instead of the PRD"),
  mode: z.enum(["recommended", "manual"]).optional().describe("The person's answer to: Praxis recommended, or manual?"),
  name: z.string().max(60).optional().describe("Project name: lowercase letters, digits and hyphens"),
  answers: z
    .record(key, z.union([z.string().max(60), z.array(z.string().max(60)).max(40)]))
    .refine(atMost40, "too many answers")
    .optional()
    .describe('Every answer so far, keyed by the "answer key" next_step gave, for example {"type":"fullstack","capabilities:application":["redis-cache"]}'),
  reasons: z
    .record(key, z.string().max(400))
    .refine(atMost40, "too many reasons")
    .optional()
    .describe("Recommended mode: why each answer, one sentence, same keys as answers"),
  templateReceipt: z.string().max(60).optional().describe("From the reply that listed the templates, once you have shown them all"),
  planReceipt: z.string().max(60).optional().describe("From the reply with the plan"),
  planConfirmed: z.boolean().optional().describe("True only once the person confirmed that plan"),
});

export function createPraxisServer() {
  const server = createDocsServer();
  // The docs tools are reused as they are. The SDK takes a server's name and
  // instructions only in its constructor, so they are replaced here.
  Object.assign(server.server, { _serverInfo: { name: "praxis", version: "1.0.0" }, _instructions: INSTRUCTIONS });

  server.registerTool(
    "next_step",
    {
      title: "Start a Praxis project, one step at a time",
      description: NEXT_STEP,
      inputSchema: input,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => {
      const { text, isError } = nextStepReply(args);
      return { content: [{ type: "text" as const, text }], ...(isError && { isError }) };
    },
  );

  return server;
}
