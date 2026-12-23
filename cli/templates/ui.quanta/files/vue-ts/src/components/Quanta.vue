<!--
  QUANTA · website hero, for Vue.

  The hero itself (markup, CSS, the particle ring, the live console, events,
  cleanup) is quanta-core.ts beside this file, shared with every framework
  Praxis generates. This component renders the core's markup and mounts the
  core on it.

    <Quanta />
    <Quanta model="Quanta 3 Mini" :tps="2400" tone="#0a7d4b" accent="#ffe14a" @cta="onCta" />

  Props: see quanta-core.ts (brand, model, tps, tone, accent, ask, cta,
  sound); the main button emits "cta".
-->
<script setup lang="ts">
/* eslint-disable vue/multi-word-component-names -- the hero keeps its one-word name on every framework */
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { mount, render, type Hero, type Props } from "./quanta-core";

// Runtime declarations, so the JavaScript twin keeps them.
const props = defineProps({
  brand: { type: String, default: undefined },
  model: { type: String, default: undefined },
  tps: { type: Number, default: undefined },
  tone: { type: String, default: undefined },
  accent: { type: String, default: undefined },
  ask: { type: Number, default: undefined },
  cta: { type: String, default: undefined },
  sound: { type: Boolean, default: false },
});
const emit = defineEmits(["cta"]);

const current = (): Props => ({ ...props, onCta: () => emit("cta") });
// The markup is written once; later props reach the core through update().
const html = render(current());
const host = ref<HTMLDivElement | null>(null);
let hero: Hero | undefined;

onMounted(() => {
  hero = mount(host.value!, current());
});
watch(() => ({ ...props }), () => hero?.update(current()));
onBeforeUnmount(() => {
  hero?.destroy();
  hero = undefined;
});
</script>

<template>
  <div ref="host" v-html="html" />
</template>
