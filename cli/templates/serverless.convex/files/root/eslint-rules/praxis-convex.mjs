// Praxis architecture rules for convex/ (a local ESLint plugin; no build step).
// Each message names the rule and how to fix it. eslint.config.mjs decides
// which files each rule covers; tests/architecture-rules.test.ts proves every
// rule fails on a bad example.
//
//   praxis/function-contract      every registered function declares args and returns
//                                 validators; every public function and HTTP route
//                                 carries `// @praxis:auth <mode>` and calls that mode's
//                                 auth helper first
//   praxis/no-db-outside-handler  ctx.db only in convex/<feature>/handler.ts
//   praxis/no-db-in-actions       actions and HTTP actions never use ctx.db
//   praxis/no-cross-feature-imports
//                                 a feature imports another feature only through its
//                                 handler.ts; _shared/ never imports a feature
import path from "node:path";

const PUBLIC_REGISTRARS = new Set(["query", "mutation", "action"]);
const INTERNAL_REGISTRARS = new Set(["internalQuery", "internalMutation", "internalAction"]);
const ACTION_REGISTRARS = new Set(["action", "internalAction", "httpAction"]);
const WRAPPERS = new Set(["handleHttp", "observe"]);
const MARKER = /^\s*@praxis:auth\s+(\S+)(?:\s+(.*))?$/;
const AUTH_HELPERS = {
  user: ["requireUser", "requireRole"],
  webhook: ["verifyWebhookSecret", "verifyStandardWebhook"],
  operator: ["requireOperator", "requireRole"],
};
const MODES = ["user", "webhook", "operator", "public"];

function calleeName(node) {
  if (node?.type !== "CallExpression") return null;
  if (node.callee.type === "Identifier") return node.callee.name;
  if (node.callee.type === "MemberExpression" && node.callee.property.type === "Identifier") {
    return node.callee.property.name;
  }
  return null;
}

function isFunction(node) {
  return node?.type === "ArrowFunctionExpression" || node?.type === "FunctionExpression";
}

/** Child nodes of an ESTree node, without parent links and without descending into functions. */
function children(node) {
  const result = [];
  for (const [key, value] of Object.entries(node)) {
    if (key === "parent" || key === "loc" || key === "range") continue;
    for (const child of Array.isArray(value) ? value : [value]) {
      if (child && typeof child.type === "string" && !isFunction(child)) result.push(child);
    }
  }
  return result;
}

/** Calls in `node`, not looking inside nested functions. */
function shallowCalls(node) {
  const calls = [];
  const stack = [node];
  while (stack.length > 0) {
    const current = stack.pop();
    if (current.type === "CallExpression") calls.push(current);
    stack.push(...children(current));
  }
  return calls;
}

/** The first thing a function does: its concise body, or its first statement. */
function firstStep(fn) {
  if (fn.body.type !== "BlockStatement") return fn.body;
  return fn.body.body[0] ?? null;
}

/**
 * Whether the function's first step calls one of `helpers`. When the first
 * step hands the work to a wrapper (handleHttp, observe), the wrapped
 * callback's first step is checked instead.
 */
function callsHelperFirst(fn, helpers) {
  const step = firstStep(fn);
  if (step === null) return false;
  const calls = shallowCalls(step);
  if (calls.some((call) => helpers.includes(calleeName(call)))) return true;
  for (const call of calls) {
    if (!WRAPPERS.has(calleeName(call))) continue;
    const callback = call.arguments.at(-1);
    if (isFunction(callback) && callsHelperFirst(callback, helpers)) return true;
  }
  return false;
}

function propertyNamed(objectExpression, name) {
  return objectExpression.properties.find(
    (property) =>
      property.type === "Property" &&
      ((property.key.type === "Identifier" && property.key.name === name) ||
        (property.key.type === "Literal" && property.key.value === name)),
  );
}

function markerFor(sourceCode, statement) {
  const comments = sourceCode.getCommentsBefore(statement);
  for (let index = comments.length - 1; index >= 0; index -= 1) {
    const match = MARKER.exec(comments[index].value);
    if (match) return { mode: match[1], reason: (match[2] ?? "").trim(), comment: comments[index] };
  }
  return null;
}

function checkMarker(context, statement, node, label) {
  const marker = markerFor(context.sourceCode, statement);
  if (marker === null) {
    context.report({ node, messageId: "missingMarker", data: { label } });
    return null;
  }
  if (!MODES.includes(marker.mode)) {
    context.report({ node: marker.comment, messageId: "unknownMode", data: { label, mode: marker.mode } });
    return null;
  }
  if (marker.mode === "public" && marker.reason === "") {
    context.report({ node: marker.comment, messageId: "publicWithoutReason", data: { label } });
    return null;
  }
  return marker.mode;
}

function checkHelper(context, fn, mode, label) {
  const helpers = AUTH_HELPERS[mode];
  if (!helpers || !fn) return;
  if (!callsHelperFirst(fn, helpers)) {
    context.report({ node: fn, messageId: "helperNotFirst", data: { label, mode, helpers: helpers.join(" or ") } });
  }
}

const functionContract = {
  meta: {
    type: "problem",
    docs: { description: "Registered Convex functions declare validators; public ones and HTTP routes declare and enforce an auth mode." },
    schema: [],
    messages: {
      missingValidators:
        "praxis/function-contract: {{label}} needs both an `args` and a `returns` validator. Fix: add `args: { … }` and `returns: v.…` to the function definition.",
      missingMarker:
        "praxis/function-contract: {{label}} has no `// @praxis:auth <mode>` comment directly above it. Fix: add one of `// @praxis:auth user`, `webhook`, `operator` or `public <reason>`.",
      unknownMode:
        "praxis/function-contract: {{label}} declares an unknown auth mode \"{{mode}}\". Fix: use user, webhook, operator or public <reason>.",
      publicWithoutReason:
        "praxis/function-contract: {{label}} is `@praxis:auth public` without a reason. Fix: say why anyone may call it (`// @praxis:auth public <reason>`) and rate-limit it.",
      helperNotFirst:
        "praxis/function-contract: {{label}} is `@praxis:auth {{mode}}` but its first statement does not call {{helpers}}. Fix: authenticate the caller before doing anything else.",
    },
  },
  create(context) {
    return {
      VariableDeclarator(node) {
        const registrar = calleeName(node.init);
        if (!PUBLIC_REGISTRARS.has(registrar) && !INTERNAL_REGISTRARS.has(registrar)) return;
        if (node.init.callee.type !== "Identifier") return;
        const label = `${registrar} "${node.id.type === "Identifier" ? node.id.name : "?"}"`;
        const definition = node.init.arguments[0];
        if (definition?.type !== "ObjectExpression" || !propertyNamed(definition, "args") || !propertyNamed(definition, "returns")) {
          context.report({ node: node.init, messageId: "missingValidators", data: { label } });
        }
        if (!PUBLIC_REGISTRARS.has(registrar)) return;
        const declaration = node.parent;
        const statement = declaration.parent?.type === "ExportNamedDeclaration" ? declaration.parent : declaration;
        const mode = checkMarker(context, statement, node, label);
        const handler = definition?.type === "ObjectExpression" ? propertyNamed(definition, "handler")?.value : undefined;
        if (mode) checkHelper(context, isFunction(handler) ? handler : null, mode, label);
      },
      CallExpression(node) {
        if (node.callee.type !== "MemberExpression" || calleeName(node) !== "route") return;
        const definition = node.arguments[0];
        if (definition?.type !== "ObjectExpression" || !propertyNamed(definition, "handler")) return;
        const pathProperty = propertyNamed(definition, "path") ?? propertyNamed(definition, "pathPrefix");
        const label = `HTTP route ${pathProperty?.value?.type === "Literal" ? pathProperty.value.value : "?"}`;
        const statement = node.parent?.type === "ExpressionStatement" ? node.parent : node;
        const mode = checkMarker(context, statement, node, label);
        const handler = propertyNamed(definition, "handler").value;
        const fn = calleeName(handler) === "httpAction" ? handler.arguments[0] : null;
        if (mode && isFunction(fn)) checkHelper(context, fn, mode, label);
      },
    };
  },
};

function isCtxDb(node) {
  return (
    node.type === "MemberExpression" &&
    !node.computed &&
    node.property.type === "Identifier" &&
    node.property.name === "db" &&
    node.object.type === "Identifier" &&
    /ctx$/i.test(node.object.name)
  );
}

const noDbOutsideHandler = {
  meta: {
    type: "problem",
    docs: { description: "ctx.db is used only in a feature's handler.ts." },
    schema: [],
    messages: {
      dbOutsideHandler:
        "praxis/no-db-outside-handler: ctx.db is used only in convex/<feature>/handler.ts. Fix: move this read or write into a handler.ts function and call that from here.",
    },
  },
  create(context) {
    return {
      MemberExpression(node) {
        if (isCtxDb(node)) context.report({ node, messageId: "dbOutsideHandler" });
      },
    };
  },
};

const noDbInActions = {
  meta: {
    type: "problem",
    docs: { description: "Actions and HTTP actions never use ctx.db." },
    schema: [],
    messages: {
      dbInAction:
        "praxis/no-db-in-actions: actions and HTTP actions never use ctx.db. Fix: read with ctx.runQuery(internal.…) and change state with ctx.runMutation(internal.…) through an internal function in internal.ts.",
    },
  },
  create(context) {
    const inActionsFile = path.basename(context.filename) === "actions.ts";
    return {
      MemberExpression(node) {
        if (!isCtxDb(node)) return;
        const insideAction = context.sourceCode
          .getAncestors(node)
          .some((ancestor) => ACTION_REGISTRARS.has(calleeName(ancestor)));
        if (inActionsFile || insideAction) context.report({ node, messageId: "dbInAction" });
      },
    };
  },
};

/** convex/-relative path of a file, or null when it is not under a convex/ folder. */
function convexRelative(file) {
  const parts = path.resolve(file).split(path.sep);
  const index = parts.lastIndexOf("convex");
  return index === -1 ? null : parts.slice(index + 1).join("/");
}

const noCrossFeatureImports = {
  meta: {
    type: "problem",
    docs: { description: "Features import each other only through handler.ts; _shared/ never imports a feature." },
    schema: [],
    messages: {
      crossFeature:
        "praxis/no-cross-feature-imports: {{from}} imports {{to}}. A feature is reached only through its handler.ts exports. Fix: export what you need from convex/{{feature}}/handler.ts and import that, or call its internal functions through `internal.{{feature}}.…`.",
      sharedImportsFeature:
        "praxis/no-cross-feature-imports: {{from}} imports the feature file {{to}}. Nothing in convex/_shared/ imports a feature. Fix: move the shared part into convex/_shared/.",
    },
  },
  create(context) {
    const from = convexRelative(context.filename);
    if (from === null) return {};
    const fromParts = from.split("/");
    const fromFeature = fromParts.length > 1 ? fromParts[0] : null;
    return {
      ImportDeclaration(node) {
        const source = node.source.value;
        if (typeof source !== "string" || !source.startsWith(".")) return;
        const to = convexRelative(path.resolve(path.dirname(context.filename), source));
        if (to === null) return;
        const toParts = to.split("/");
        if (toParts.length < 2) return;
        const toFeature = toParts[0];
        if (toFeature === "_generated" || toFeature === "_shared" || toFeature === fromFeature) return;
        if (fromFeature === "_shared") {
          context.report({ node, messageId: "sharedImportsFeature", data: { from, to } });
          return;
        }
        const target = toParts.at(-1).replace(/\.(ts|js)$/, "");
        if (target !== "handler") {
          context.report({ node, messageId: "crossFeature", data: { from, to, feature: toFeature } });
        }
      },
    };
  },
};

export default {
  meta: { name: "praxis-convex", version: "1.0.0" },
  rules: {
    "function-contract": functionContract,
    "no-db-outside-handler": noDbOutsideHandler,
    "no-db-in-actions": noDbInActions,
    "no-cross-feature-imports": noCrossFeatureImports,
  },
};
