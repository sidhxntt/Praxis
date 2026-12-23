<!--
  COMMONS · website hero, for Vue.

  The hero itself (markup, CSS, the lawn and everything moving on it, events,
  cleanup) is commons-core.ts beside this file, shared with every framework
  Praxis generates. This component renders the core's markup and mounts the
  core on it.

    <Commons />
    <Commons lawn="#6fb35a" :pace="1.3" park="Villa Borghese · the pine lawn" @search="onSearch" />

  Props: see commons-core.ts (brand, title, lede, cta, chip, search, park,
  people, shade, lawn, pace, the twelve cut-outs, sound); the button emits
  "cta" and the search emits "search" with its text.
-->
<script setup lang="ts">
/* eslint-disable vue/multi-word-component-names -- the hero keeps its one-word name on every framework */
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { mount, render, type Hero, type Props } from "./commons-core";

// Runtime declarations, so the JavaScript twin keeps them.
const props = defineProps({
  brand: { type: String, default: undefined },
  title: { type: String, default: undefined },
  lede: { type: String, default: undefined },
  cta: { type: String, default: undefined },
  chip: { type: String, default: undefined },
  search: { type: String, default: undefined },
  park: { type: String, default: undefined },
  people: { type: Number, default: undefined },
  shade: { type: String, default: undefined },
  lawn: { type: String, default: undefined },
  pace: { type: Number, default: undefined },
  reader: { type: String, default: undefined },
  sleeper: { type: String, default: undefined },
  eater: { type: String, default: undefined },
  cyclist: { type: String, default: undefined },
  bike: { type: String, default: undefined },
  dog: { type: String, default: undefined },
  playera: { type: String, default: undefined },
  playerb: { type: String, default: undefined },
  flyer: { type: String, default: undefined },
  child: { type: String, default: undefined },
  cards: { type: String, default: undefined },
  sunbather: { type: String, default: undefined },
  sound: { type: Boolean, default: false },
});
const emit = defineEmits(["cta", "search"]);

const current = (): Props => ({
  ...props,
  onCta: () => emit("cta"),
  onSearch: (text: string) => emit("search", text),
});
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
