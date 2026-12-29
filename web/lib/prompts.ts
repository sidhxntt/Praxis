import { SITE_URL } from "./site";

/**
 * The starter prompts on /prompts: one card per use case, in this order. To add
 * a card, add an entry; the page needs nothing else.
 *
 * List only what works with the published praxiflow and the hosted MCP servers.
 * tests/docs/site.test.mjs fails on a command, flag, value, tool or docs page
 * that does not exist. Words in [brackets] are for the person to replace.
 */
export interface StarterPrompt {
  /** The card's anchor: /prompts#<id>. */
  id: string;
  title: string;
  description: string;
  /** Where it applies, shown above the title. */
  where: string;
  prompt: string;
}

const NEW_FOLDER = "Makes a new folder";
const YOUR_PROJECT = "Any project, Praxis or not";

/** What the praxis connector does on its own; without it, the numbered steps do the same with the CLI. */
const connector = (detail = "") =>
  `If the \`praxis\` MCP server is connected, call its \`next_step\` tool${detail} and do exactly what each reply says. If it is not, do this:`;

const CREATE_RULE =
  "Create it in a new folder, never inside a folder that already has code: Praxis can't adopt an existing project.";

export const STARTER_PROMPTS: readonly StarterPrompt[] = [
  {
    id: "new-project",
    title: "New project from an idea",
    description: "Talk your idea through, approve a written plan, then get a project with a website and a backend.",
    where: NEW_FOLDER,
    prompt: `Start a new project for me with Praxis (the npm package praxiflow).
My idea: [describe it in a sentence or two]

${connector()}
1. Talk the idea through with me, write a detailed PRD, and wait for my approval.
2. Run \`npx praxiflow@latest options\` to see every choice. Match the PRD to them and tell me why for each one.
3. If it has a website, run \`npx praxiflow@latest templates --framework <next|vite|vue|astro|angular>\` in the background and give me the address it prints, so I can pick the landing page.
4. Run \`npx praxiflow@latest <name> --dry-run\` with the flags for those choices. Show me the plan and what in the PRD Praxis does not write. Wait for my yes.
5. Run it again without \`--dry-run\`. ${CREATE_RULE} Save the PRD as docs/PRD.md inside it.

Then follow the new project's README to set it up, run \`npx praxiflow@latest verify --fast\` there, fix what fails, and show me how to open it.`,
  },
  {
    id: "backend-only",
    title: "Backend only",
    description: "An API with no website: Express, Django or Gin with PostgreSQL, or Convex or Supabase.",
    where: NEW_FOLDER,
    prompt: `Create a backend for me with Praxis (the npm package praxiflow). No website.
What it is for: [who uses it, what it stores, who may see what]

${connector(", keep the project type as backend,")}
1. Ask me what you need to know, write a detailed PRD, and wait for my approval.
2. Help me choose. A server I run: \`--stack <express|django|gin>\`, each with PostgreSQL. A managed platform: \`--architecture serverless --platform <convex|supabase>\`. \`npx praxiflow@latest options\` lists sign-in and the other choices.
3. Run \`npx praxiflow@latest <name> --type backend --dry-run\` with those flags, show me the plan, and wait for my yes.
4. Run it again without \`--dry-run\`. ${CREATE_RULE} Save the PRD as docs/PRD.md inside it.

Then, in the new folder, follow its README to set it up. Add the first feature with \`npx praxiflow@latest add resource <name>\`. On Express, Django and Gin its routes are public, so ask me who may call each one and protect them. Run \`npx praxiflow@latest verify --fast\` and fix what fails before you say it is done.`,
  },
  {
    id: "frontend-only",
    title: "Frontend only",
    description: "A website with no backend: Next.js, Vite, Vue, Astro or Angular, from a landing page you pick.",
    where: NEW_FOLDER,
    prompt: `Create a website for me with Praxis (the npm package praxiflow). No backend.
What it is for: [what the site is about and who visits it]

${connector(", keep the project type as frontend,")}
1. Ask me what you need to know, write a detailed PRD, and wait for my approval.
2. Recommend a framework (Next.js, Vite, Vue, Astro or Angular) and say why.
3. Run \`npx praxiflow@latest templates --framework <next|vite|vue|astro|angular>\` in the background and give me the address it prints. I pick the landing page there, not you.
4. Run \`npx praxiflow@latest <name> --type frontend --dry-run\` with \`--framework\` and, for my pick, \`--ui\`. Show me the plan and wait for my yes.
5. Run it again without \`--dry-run\`. ${CREATE_RULE} Save the PRD as docs/PRD.md inside it.

Then, in the new folder, replace the example words, names and numbers with mine, asking for what you don't know. Set the name and description in site.json, and tell me which setting in .env holds the public address. Run \`npx praxiflow@latest verify\` and the build, fix what fails, and show me how to open it.`,
  },
  {
    id: "landing-page",
    title: "Just a landing page in my project",
    description: "Pick one of the animated landing pages and have it copied in, without overwriting files you edited.",
    where: YOUR_PROJECT,
    prompt: `Add one of Praxis's landing pages to this project and change nothing else. Praxis is the npm package praxiflow.

1. Find this project's frontend framework and language. The pages exist for Next.js, Vite with React, Vue, Astro and Angular. If it uses none of these, tell me and stop.
2. Run this in the background, with a new temporary folder outside this project:
\`npx praxiflow@latest templates --framework <next|vite|vue|astro|angular> --language <typescript|javascript> --out <temporary folder> --json\`
It prints an address and waits up to 10 minutes. Give me the address so I can pick a page. (If the \`praxiflow\` MCP server is connected, use \`choose_template\`, then \`template_choice\` with \`out\`, instead.)
3. It writes a whole example project into the temporary folder and lists the files to copy. Ask me which address the page should have in my site. Do not assume it replaces my home page.
4. If this project has a praxis.config.json, follow "Change the template of a project" at ${SITE_URL}/docs/stacks/templates.md. If not, copy only:
- the page's component, its core file and the template kit file;
- its folders in public/fonts and public/templates-media;
- media.lock.json, scripts/fetch-media.mjs and NOTICE.
The page carries its own styles, so leave theme.css and DESIGN.md behind. Add the media script to my package.json, run it before dev and build, and add the "Landing page media" lines to my .gitignore.
5. Never overwrite a file that is already here. Show me the difference and ask.
6. Run the media script and my build, then show me the page. Point out the example words, names, prices and numbers I must replace. Delete the temporary folder when I say it looks right.`,
  },
  {
    id: "api-client",
    title: "Just an API client",
    description: "Typed TypeScript for calling an API, written from its OpenAPI file. One file that needs only fetch.",
    where: YOUR_PROJECT,
    prompt: `Write a typed TypeScript client for an API and change nothing else in this project. Use Praxis (the npm package praxiflow).
The API's OpenAPI file: [path or address of a 3.0 or 3.1 file, JSON or YAML]

1. If that is an address, download the file into a new temporary folder outside this project first: Praxis reads only local files. If there is no OpenAPI file, tell me and stop. Do not invent one.
2. If this is a Praxis project (it has a praxis.config.json), the API is its own backend and package.json has an api:client script, run that script and stop here.
3. Otherwise run \`npx praxiflow@latest client <file> --out <temporary folder>\`. It writes one file, index.ts, and works in any project.
4. Suggest where it belongs in this project and ask me. If an index.ts is already there, show me the difference and ask before you replace it, even if Praxis wrote it: I may have edited it. Never use \`--force\`.
5. Copy it in, run this project's own type check, and show me one real call with the API's base address. Then delete the temporary folder.`,
  },
  {
    id: "ask",
    title: "Ask about Praxis",
    description: "Get an answer from the documentation, with the page it came from. Nothing in your folder changes.",
    where: "Anywhere",
    prompt: `Answer my question about Praxis (the npm package praxiflow) from its documentation. Change nothing in this folder.
My question: [what you want to know]

Use the \`praxis-docs\` MCP server, or \`praxis\`, which has the same documentation tools: \`search_docs\` first, then \`read_page\` on the pages that match. If neither is connected, read ${SITE_URL}/llms.txt and the pages it lists.
Before you say Praxis can do something, read its limits page: ${SITE_URL}/docs/help/limits.md
Answer in plain words, name the page each fact came from, and give me the exact command if there is one. If the documentation doesn't say, tell me so. Don't guess.`,
  },
];
