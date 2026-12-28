// The TypeScript page and wrapper of a landing-page template for each
// framework, written from its template.json and its core's Props type. They are
// the same for every template apart from names, so nobody edits them by hand:
// build-design.mjs writes them, transpile-hero.mjs makes their JavaScript twins
// and ui:verify fails when one differs.
import { heroTargetsFor, kebab } from "./hero-targets.mjs";

/** onAction → action: the event a callback prop becomes in Vue, Angular and Astro. */
export function eventName(prop) {
  return prop.name[2].toLowerCase() + prop.name.slice(3);
}

/** The payload type of "(plan: string) => void", or undefined for "() => void". */
function payload(prop) {
  return prop.type.match(/^\(\s*\w+\s*:\s*([^)]+)\)\s*=>/)?.[1].trim();
}

const VUE_TYPES = { string: "String", number: "Number", boolean: "Boolean" };

/** { path under files/: contents } for every TypeScript target the template ships for. */
export function wrapperFiles({ id, name, component }, props, frameworks) {
  const data = props.filter((prop) => !/^on[A-Z]/.test(prop.name));
  const events = props.filter((prop) => /^on[A-Z]/.test(prop.name));
  for (const prop of data) if (!(prop.type in VUE_TYPES)) throw new Error(`${id}: prop ${prop.name} is ${prop.type}; props are string, number or boolean`);
  const core = `./${id}-core`;
  const shared = `The page itself (markup, CSS, film, events, cleanup) is ${id}-core.ts beside
 * this file, shared with every framework Praxis generates.`;
  const list = data.map((prop) => prop.name).join(", ");
  const files = {};
  const targets = heroTargetsFor(frameworks).filter((target) => target.language === "typescript");
  for (const target of targets) {
    const wrapper = `${target.dir}/${target.components}/${target.wrapper(component)}`;
    if (target.framework === "next" || target.framework === "vite") {
      files[wrapper] = `"use client";

/**
 * ${name} · landing page, for React.
 *
 * ${shared} This
 * component renders the core's markup, so the server HTML already carries the
 * page's text, and mounts the core on it once in the browser.
 *
 * Props: see Props in ${id}-core.ts (${props.map((prop) => prop.name).join(", ")}).
 */

import { useLayoutEffect, useRef, useState } from "react";
import { mount, render, type Mounted, type Props } from "${core}";

export default function ${component}(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const page = useRef<Mounted | null>(null);
  // The markup is written once; later props reach the core through update().
  const [html] = useState(() => render(props));

  // Before the paint: a page drawn in the browser must not show its still layout first.
  useLayoutEffect(() => {
    const mounted = mount(host.current!, props);
    page.current = mounted;
    return () => {
      page.current = null;
      mounted.destroy();
    };
    // Mounted once; the effect below hands the core every later change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    page.current?.update(props);
  });

  // The core turns motion on in the server's HTML before React arrives, so the root's class may differ.
  return <div ref={host} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: html }} />;
}
`;
      files[`${target.dir}/${target.page}`] = target.framework === "next"
        ? `import ${component} from "../components/${component}";\n\nexport default function Home() {\n  return <${component} />;\n}\n`
        : `import ${component} from "./components/${component}";\n\nexport default function App() {\n  return <${component} />;\n}\n`;
    }
    if (target.framework === "vue") {
      const handlers = events.map((prop) => payload(prop)
        ? `${prop.name}: (value) => emit("${eventName(prop)}", value)`
        : `${prop.name}: () => emit("${eventName(prop)}")`);
      files[wrapper] = `<!-- eslint-disable vue/multi-word-component-names -- the template keeps its one-word name on every framework -->
<!--
  ${name} · landing page, for Vue.

  The page itself (markup, CSS, film, events, cleanup) is ${id}-core.ts beside
  this file, shared with every framework Praxis generates. This component
  renders the core's markup and mounts the core on it.

  Props: see Props in ${id}-core.ts (${list}).${events.map((prop) => `\n  "${eventName(prop)}" is emitted for ${prop.name}.`).join("")}
-->
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { mount, render, type Mounted, type Props } from "${core}";

// Runtime declarations, so the JavaScript twin keeps them.
const props = defineProps({
${data.map((prop) => `  ${prop.name}: { type: ${VUE_TYPES[prop.type]}, default: undefined },`).join("\n")}
});
const emit = defineEmits([${events.map((prop) => `"${eventName(prop)}"`).join(", ")}]);

const current = (): Props => ({ ...props${handlers.map((handler) => `, ${handler}`).join("")} });
// The markup is written once; later props reach the core through update().
const html = render(current());
const host = ref<HTMLDivElement | null>(null);
let page: Mounted | undefined;

onMounted(() => {
  page = mount(host.value!, current());
});
watch(() => ({ ...props }), () => page?.update(current()));
onBeforeUnmount(() => {
  page?.destroy();
  page = undefined;
});
</script>

<template>
  <div ref="host" v-html="html" />
</template>
`;
      files[`${target.dir}/${target.page}`] = `<script setup lang="ts">\nimport ${component} from "./components/${component}.vue";\n</script>\n\n<template>\n  <${component} />\n</template>\n`;
    }
    if (target.framework === "astro") {
      const omitted = events.map((prop) => `"${prop.name}"`).join(" | ");
      files[wrapper] = `---
/*
 * ${name} · landing page, for Astro.
 *
 * ${shared}
 * The page is rendered on the server with the core's markup, so the HTML already
 * carries its text; the script below mounts the core on it in the browser. No UI
 * framework runs on the page.
 *
 * Props: see Props in ${id}-core.ts (${list}).${events.map((prop) => `\n * ${prop.name} is a bubbling "${id}:${eventName(prop)}" event instead.`).join("")}
 */
import { render, type Props as PageProps } from "${core}";

type Props = ${omitted ? `Omit<PageProps, ${omitted}>` : "PageProps"};

const props: Props = Astro.props;
---

<div data-praxis-template="${id}" data-props={JSON.stringify(props)} set:html={render(props)} />

<script>
  import { mount } from "${core}";

  for (const host of document.querySelectorAll<HTMLElement>("[data-praxis-template=${id}]")) {
    mount(host, JSON.parse(host.getAttribute("data-props") ?? "{}"));
  }
</script>
`;
      files[`${target.dir}/${target.page}`] = `---
import ${component} from "../components/${component}.astro";
import "../styles/global.css";
---

<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="description" content="A Praxis project" />
    <title>{{projectName}}</title>
  </head>
  <body>
    <${component} />
  </body>
</html>
`;
    }
    if (target.framework === "angular") {
      files[wrapper] = `/**
 * ${name} · landing page, for Angular.
 *
 * ${shared} This
 * standalone component mounts the core into its own element and hands it every
 * input change.
 *
 * Inputs: see Props in ${id}-core.ts (${list}).${events.map((prop) => `\n * ${prop.name} is the output (${eventName(prop)}).`).join("")}
 */
import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  OnDestroy,
  Output,
} from "@angular/core";
import { mount, type Mounted, type Props } from "${core}";

@Component({
  selector: "praxis-${kebab(component)}",
  template: "",
  styles: [":host { display: block; }"],
})
export class ${component} implements AfterViewInit, OnChanges, OnDestroy {
${data.map((prop) => `  @Input() ${prop.name}?: ${prop.type};`).join("\n")}
${events.map((prop) => `  @Output() readonly ${eventName(prop)} = new EventEmitter<${payload(prop) ?? "void"}>();`).join("\n")}

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private page?: Mounted;

  ngAfterViewInit(): void {
    this.page = mount(this.host.nativeElement, this.props());
  }

  ngOnChanges(): void {
    this.page?.update(this.props());
  }

  ngOnDestroy(): void {
    this.page?.destroy();
    this.page = undefined;
  }

  private props(): Props {
    return {
${data.map((prop) => `      ${prop.name}: this.${prop.name},`).join("\n")}
${events.map((prop) => payload(prop)
    ? `      ${prop.name}: (value) => this.${eventName(prop)}.emit(value),`
    : `      ${prop.name}: () => this.${eventName(prop)}.emit(),`).join("\n")}
    };
  }
}
`;
      files[`${target.dir}/${target.page}`] = `import { Component } from "@angular/core";
import { ${component} } from "./components/${kebab(component)}";

@Component({
  selector: "app-root",
  imports: [${component}],
  templateUrl: "./app.html",
})
export class App {}
`;
      files[`${target.dir}/src/app/app.html`] = `<praxis-${kebab(component)} />\n`;
    }
  }
  return files;
}
