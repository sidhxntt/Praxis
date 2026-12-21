import {
  createReactComponent,
  IconActivityHeartbeat,
  IconBox,
  IconBrandAws,
  IconBrandAzure,
  IconBrandDjango,
  IconBrandDocker,
  IconBrandGolang,
  IconBrandGoogle,
  IconBrandNextjs,
  IconBrandNodejs,
  IconBrandTerraform,
  IconBrandTypescript,
  IconBrandVercel,
  IconBrandVite,
  IconBrandVue,
  IconCloudUpload,
  IconDatabase,
  IconPalette,
  IconServer2,
  IconStack2,
  IconTopologyStar3,
} from "@tabler/icons-react";
import { products, type ProductKey } from "@/lib/products";

/**
 * Tabler has no Netlify icon: a simplified outline of Netlify's mark (a diamond
 * crossed by its centre line), drawn on Tabler's 24px grid so it matches the rest.
 */
const IconBrandNetlify = createReactComponent("outline", "brand-netlify", "BrandNetlify", [
  ["path", { d: "M12 3l9 9l-9 9l-9 -9z", key: "svg-0" }],
  ["path", { d: "M7.5 12h9", key: "svg-1" }],
  ["path", { d: "M12 3v4.5", key: "svg-2" }],
  ["path", { d: "M12 16.5v4.5", key: "svg-3" }],
]);

export function StackStrip({ product }: { product: ProductKey }) {
  const content = products[product];
  // Railway, Render, PostgreSQL, Redis, Kafka and Kubernetes have no Tabler brand icon,
  // so they get a generic one with their name underneath.
  const items =
    product === "flow"
      ? ([
          ["Next.js", IconBrandNextjs, "Frontend"],
          ["Vite React", IconBrandVite, "Frontend"],
          ["Vue", IconBrandVue, "Frontend"],
          ["Express", IconBrandNodejs, "Backend"],
          ["PostgreSQL", IconDatabase, "Data"],
          ["UI heroes", IconPalette, "Tooling"],
          ["Vercel", IconBrandVercel, "Deploy"],
          ["Netlify", IconBrandNetlify, "Deploy"],
          ["Railway", IconServer2, "Deploy"],
          ["Render", IconCloudUpload, "Deploy"],
          ["Docker", IconBrandDocker, "Deploy"],
          ["JS + TS", IconBrandTypescript, "Language"],
        ] as const)
      : ([
          ["Django + DRF", IconBrandDjango, "Backend"],
          ["Go + Gin", IconBrandGolang, "Backend"],
          ["PostgreSQL", IconDatabase, "Data"],
          ["Redis", IconStack2, "Data"],
          ["Kafka", IconTopologyStar3, "Events"],
          ["OpenTelemetry", IconActivityHeartbeat, "Observe"],
          ["Docker", IconBrandDocker, "Deploy"],
          ["Kubernetes", IconBox, "Deploy"],
          ["Terraform", IconBrandTerraform, "Infra"],
          ["AWS", IconBrandAws, "Cloud"],
          ["Azure", IconBrandAzure, "Cloud"],
          ["Google Cloud", IconBrandGoogle, "Cloud"],
        ] as const);

  return (
    <section aria-label="Supported stack" className="border-b border-ink/[0.07] bg-white">
      <div className="mx-auto max-w-[1200px] px-5 py-14 md:px-11">
        <p className="mx-auto max-w-[520px] text-center text-[15px] leading-[1.5] text-ink/60">{content.stackLine}</p>
        <ul className="mt-9 grid grid-cols-2 overflow-hidden rounded-[22px] border border-ink/[0.08] sm:grid-cols-4 lg:grid-cols-6">
          {items.map(([name, Icon, category]) => (
            <li
              key={name}
              className="-mb-px -mr-px flex min-h-[124px] flex-col items-center justify-center gap-2 border-b border-r border-ink/[0.08] px-3 text-center"
            >
              <span className="text-[11px] font-medium text-ink/40">{category}</span>
              <Icon size={26} stroke={1.5} className="text-brand" aria-hidden="true" />
              <span className="text-[14px] font-medium tracking-[-0.01em]">{name}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
