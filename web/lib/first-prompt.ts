/**
 * The prompt a person pastes into their agent. The CLI's final screen prints
 * FIRST_PROMPT_BODY word for word (cli/src/agentDocs/agentSetup.ts); the site
 * adds the preamble, because someone copying it here may have no project yet, or a
 * folder with code of their own. web/docs/get-started/first-prompt.mdx repeats
 * FIRST_PROMPT, and tests/docs/site.test.mjs keeps the two the same.
 */
export const FIRST_PROMPT_PREAMBLE =
  "If this folder already has code Praxis didn't create, create nothing inside it: run `npx praxiflow@latest adopt --check`, which only reads, show me what it says, and ask whether to adopt the project, carry on without Praxis or start a new project elsewhere. If this folder has no Praxis project yet, help me create one first: talk through my idea, write a detailed PRD, wait for my approval, then set it up with Praxis. Then carry on below.";

export const FIRST_PROMPT_BODY = `You are working in a project created by Praxis.
1. Learn it. Read AGENTS.md, ARCHITECTURE.md, README.md, praxis.config.json, and praxis.architecture.json and docs/PRD.md if they exist. If the praxiflow and praxis-docs MCP servers are not connected, tell me how to connect them. Use praxis-docs for how Praxis works and what it can't do.
2. Brief me. Run \`npx praxiflow status\`, then show what was created: the stack, folders, features, sign-in and deploy targets, and which parts are ready and which are still empty.
3. Set it up. Do the README's setup steps: dependencies, settings files, database and migrations. Ask me for any key or account you need. Never invent one.
4. Check it. Run \`npx praxiflow doctor\` and \`npx praxiflow verify --fast\`, plus the frontend's own lint, tests and build if there is one, and fix what fails. Start the app, tell me where to open it, and offer \`npx praxiflow view\`.
5. Get going. Give me a short list of what to do next, in order. If there is a PRD, propose the first feature from it. If not, ask me what to build. Wait for my go-ahead.
While building, add features with \`npx praxiflow add\` and run \`npx praxiflow explain\` before adding or moving files, where the project supports them, and run verify before you say anything is done.`;

export const FIRST_PROMPT = `${FIRST_PROMPT_PREAMBLE}\n\n${FIRST_PROMPT_BODY}`;
