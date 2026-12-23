<!--
  RITAGLIO · website hero, for Vue.

  The hero itself (markup, CSS, the stop-motion clock, events, cleanup) is
  ritaglio-core.ts beside this file, shared with every framework Praxis
  generates. This component renders the core's markup and mounts the core on it.

    <Ritaglio />
    <Ritaglio line1="made by" line2="Hand" accent="#f5c63c" :fps="8" @cta="onCta" />

  Props: see ritaglio-core.ts (brand, tag, line1, line2, lede, cta, accent,
  fps, pool, swimmer, floater, diver, ball, ring, umbrella, lido, market,
  parade, sound); the button emits "cta".
-->
<script setup lang="ts">
/* eslint-disable vue/multi-word-component-names -- the hero keeps its one-word name on every framework */
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { mount, render, type Hero, type Props } from "./ritaglio-core";

// Runtime declarations, so the JavaScript twin keeps them.
const props = defineProps({
  brand: { type: String, default: undefined },
  tag: { type: String, default: undefined },
  line1: { type: String, default: undefined },
  line2: { type: String, default: undefined },
  lede: { type: String, default: undefined },
  cta: { type: String, default: undefined },
  accent: { type: String, default: undefined },
  fps: { type: Number, default: undefined },
  pool: { type: String, default: undefined },
  swimmer: { type: String, default: undefined },
  floater: { type: String, default: undefined },
  diver: { type: String, default: undefined },
  ball: { type: String, default: undefined },
  ring: { type: String, default: undefined },
  umbrella: { type: String, default: undefined },
  lido: { type: String, default: undefined },
  market: { type: String, default: undefined },
  parade: { type: String, default: undefined },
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
