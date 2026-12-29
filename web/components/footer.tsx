import Link from "next/link";
import { products, type ProductKey } from "@/lib/products";


export function Footer({ product }: { product: ProductKey }) {
  const content = products[product];
  const columns = [
    {
      title: "Documentation",
      links: [
        { title: "Quickstart", href: "/docs/get-started/quickstart" },
        { title: "Connect your agent", href: "/docs/get-started/connect-your-agent" },
        { title: "CLI reference", href: "/docs/reference/cli" },
      ],
    },
    {
      title: "Resources",
      links: [
        { title: "GitHub", href: "https://github.com/sidhxntt/Praxis" },
        { title: "Docs for agents", href: "/llms.txt" },
        { title: "UI templates", href: "/preview" },
        { title: "Starter prompts", href: "/prompts" },
      ],
    },
    {
      title: "Praxis",
      links: [
        { title: "Stacks", href: "/docs/stacks/express" },
        { title: "Modules and upgrades", href: "/docs/build/modules-and-upgrades" },
        { title: "FAQ", href: "/#faqs" },
      ],
    },
    {
      title: "Legal",
      links: [
        { title: "PolyForm Shield 1.0.0", href: "https://github.com/sidhxntt/Praxis/blob/main/LICENSE.txt" },
        { title: "Output and template terms", href: "https://github.com/sidhxntt/Praxis/blob/main/NOTICE" },
      ],
    },
  ];

  return (
    <footer className="bg-brand-deep text-white/70">
      <div className="mx-auto max-w-[1200px] px-5 pb-10 pt-20 md:px-11">
        <div className="flex flex-col gap-14 md:flex-row md:justify-between">
          <div>
            <Link href="/#home" className="flex items-center gap-2.5 text-[18px] font-semibold tracking-[-0.01em] text-white">
              <span className="h-4 w-4 rounded-full bg-white" aria-hidden="true" />
              {content.name}
            </Link>
            <p className="mt-4 max-w-[280px] text-[14px] leading-[1.5]">{content.tagline}</p>
          </div>
          <div className="grid grid-cols-2 gap-10 text-[14px] sm:grid-cols-4 lg:gap-16">
            {columns.map((col) => (
              <div key={col.title}>
                <p className="font-medium text-white">{col.title}</p>
                <ul className="mt-4 space-y-3">
                  {col.links.map((l) => (
                    <li key={l.title}>
                      <a href={l.href} className="transition hover:text-white">
                        {l.title}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <p
          aria-hidden="true"
          className="mt-20 select-none font-serif text-[clamp(64px,17vw,220px)] italic leading-[0.8] tracking-[-0.03em] text-white/[0.08]"
        >
          {content.name}
        </p>
        <div className="mt-8 flex flex-col justify-between gap-2 border-t border-white/10 pt-6 text-[12.5px] sm:flex-row">
          <span>Source-available · Generated code is yours.</span>
          <span className="font-mono">{content.command}</span>
        </div>
      </div>
    </footer>
  );
}
