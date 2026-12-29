import { GeneratorError } from "./types";

/**
 * Names the generators derive from what the user types. Pure and
 * deterministic: the same name always gives the same identifiers.
 *
 *   resource "order_items"  ->  folder order_items, table order_items,
 *                               URL /order-items, model OrderItem,
 *                               delegate orderItem, plural OrderItems
 */

/** Feature (module) names: the record's rule (a folder, and a package name on Django and Gin). */
export const FEATURE_NAME = /^[a-z][a-z0-9_]*$/;

/** Words a resource cannot be called: they would shadow a foundation route or a JavaScript name. */
export const RESERVED_FEATURES: ReadonlySet<string> = new Set(["health", "api", "modules", "generated", "prototype", "constructor"]);

export function words(value: string): string[] {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word) => word.toLowerCase());
}

export function pascalCase(value: string): string {
  return words(value).map((word) => word[0].toUpperCase() + word.slice(1)).join("");
}

export function camelCase(value: string): string {
  const pascal = pascalCase(value);
  return pascal ? pascal[0].toLowerCase() + pascal.slice(1) : pascal;
}

export function snakeCase(value: string): string {
  return words(value).join("_");
}

export function kebabCase(value: string): string {
  return words(value).join("-");
}

/**
 * The singular of an English plural, by a few suffix rules: categories ->
 * category, addresses -> address, boxes -> box, orders -> order. Words that
 * already look singular (status, analysis, address) stay as they are.
 */
export function singular(word: string): string {
  if (/[^aeiou]ies$/.test(word)) return `${word.slice(0, -3)}y`;
  if (/(ss|sh|ch|x|z)es$/.test(word)) return word.slice(0, -2);
  if (/(ss|us|is)$/.test(word)) return word;
  if (/s$/.test(word) && word.length > 1) return word.slice(0, -1);
  return word;
}

/** Every name a resource generates, from its feature name. */
export interface ResourceNames {
  /** The feature folder and table: order_items. */
  feature: string;
  /** The URL segment: order-items. */
  segment: string;
  /** The Prisma model: OrderItem. */
  model: string;
  /** The Prisma client delegate: orderItem. */
  delegate: string;
  /** PascalCase plural for factory names: OrderItems (createOrderItemsRouter). */
  pluralPascal: string;
  /** camelCase plural: orderItems. */
  pluralCamel: string;
  /** Human words, singular and plural: "order item", "order items". */
  label: string;
  labelPlural: string;
  /** snake_case singular, for error codes: order_item. */
  singularSnake: string;
}

export function resourceNames(feature: string): ResourceNames {
  const parts = feature.split("_").filter(Boolean);
  const singularParts = [...parts.slice(0, -1), singular(parts[parts.length - 1])];
  const singularName = singularParts.join("_");
  return {
    feature,
    segment: parts.join("-"),
    model: pascalCase(singularName),
    delegate: camelCase(singularName),
    pluralPascal: pascalCase(feature),
    pluralCamel: camelCase(feature),
    label: singularParts.join(" "),
    labelPlural: parts.join(" "),
    singularSnake: singularName,
  };
}

/** Checks a feature name the user typed; throws a usage error naming the rule. */
export function checkFeatureName(value: string, what = "resource"): string {
  if (!FEATURE_NAME.test(value) || /__|_$/.test(value)) {
    const suggestion = snakeCase(value);
    const hint = suggestion && FEATURE_NAME.test(suggestion) && suggestion !== value ? ` Did you mean "${suggestion}"?` : "";
    throw new GeneratorError(
      "usage",
      `"${value}" is not a valid ${what} name: start with a lowercase letter and use lowercase letters, digits and single underscores (it becomes a folder, a table and a URL segment).${hint}`,
    );
  }
  if (RESERVED_FEATURES.has(value)) {
    throw new GeneratorError("usage", `"${value}" is reserved (it would shadow a foundation route or a JavaScript name). Choose another ${what} name.`);
  }
  return value;
}

/** A migration name: snake_case, as Prisma's folders use it. */
export function checkMigrationName(value: string): string {
  const name = snakeCase(value);
  if (!name || !/^[a-z]/.test(name) || name.length > 64) {
    throw new GeneratorError(
      "usage",
      `"${value}" is not a usable migration name: use words such as add_order_status (letters, digits and underscores, starting with a letter, at most 64 characters).`,
    );
  }
  return name;
}

/** A job name: camelCase, accepted as camelCase, snake_case or kebab-case. */
export function checkJobName(value: string): string {
  const name = camelCase(value);
  if (!name || !/^[a-z][A-Za-z0-9]*$/.test(name) || !/^[A-Za-z][A-Za-z0-9_-]*$/.test(value)) {
    throw new GeneratorError(
      "usage",
      `"${value}" is not a usable job name: use words such as send-receipts or sendReceipts (letters and digits, starting with a letter).`,
    );
  }
  return name;
}
