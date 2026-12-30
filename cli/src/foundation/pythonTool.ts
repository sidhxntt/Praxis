/**
 * The tool that installs and runs a Django project. Praxis writes PDM; a
 * project that was adopted keeps its own, and its record names it
 * (pythonTool). The templates and renderers are written for PDM once, and
 * their text is turned into uv's here, so there is one source for both.
 */
export const PYTHON_TOOLS = ["pdm", "uv"] as const;
export type PythonTool = (typeof PYTHON_TOOLS)[number];

/** The uv the image and CI of such a project install. */
const UV_VERSION = "0.13.14";

/** What the scripts of the template's [tool.pdm.scripts] run: uv has no scripts. */
const SCRIPTS: Readonly<Record<string, string>> = {
  dev: "python manage.py runserver",
  migrate: "python manage.py migrate --noinput",
  "format-check": "ruff format --check .",
  lint: "ruff check .",
  typecheck: "mypy .",
  architecture: "lint-imports",
  test: "pytest -m 'not integration'",
  "test-integration": "pytest -m integration",
  schema: "python manage.py openapi",
  "schema-check": "python manage.py openapi --check",
};

type Replacement = [RegExp, string | ((match: string, name: string) => string)];

const UV: readonly Replacement[] = [
  [/\[tool\.pdm\]\ndistribution = false\n\n\[tool\.pdm\.scripts\]\n(?:(?:#[^\n]*|[\w-]+ = [^\n]*)\n)*/g, "[tool.uv]\npackage = false\n"],
  [/- uses: pdm-project\/setup-pdm@[^\n]*\n\s+with:\n\s+python-version: [^\n]*/g, `- name: Install uv\n        run: pipx install uv==${UV_VERSION}`],
  [/\bpdm==[\d.]+/g, `uv==${UV_VERSION}`],
  [/\bpdm install --check --frozen-lockfile --prod --no-editable/g, "uv sync --locked --no-dev --no-install-project"],
  [/\bpdm install --check(?: --frozen-lockfile)?/g, "uv sync --locked"],
  [/\bpdm install\b/g, "uv sync"],
  [/\bpdm run ([a-z][a-z-]*)(?![\w.-])/g, (match, name) => (name in SCRIPTS ? `uv run ${SCRIPTS[name]}` : match)],
  [/\n\.pdm-python\n\.pdm-build\//g, ""],
  [/\bPDM\b/g, "uv"],
  [/\bpdm\b/g, "uv"],
];

/** Text Praxis writes for PDM, for a project that uses this tool. Python files name the command alone, so their lines stay short. */
export function forPythonTool(text: string, tool: PythonTool | undefined, file = ""): string {
  if (tool !== "uv" || !/pdm/i.test(text)) return text;
  const source = file.endsWith(".py") ? text.replace(/\bpdm run (schema(?:-check)?)\b(?!-)/g, (_match, name: string) => SCRIPTS[name]) : text;
  return UV.reduce((result, [from, to]) => result.replace(from, to as string), source);
}
