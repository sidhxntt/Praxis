<!--
  SLATE · website hero, for Vue.

  The hero itself (markup, CSS, the camera, the walk, events, cleanup) is
  slate-core.ts beside this file, shared with every framework Praxis generates.
  This component renders the core's markup and mounts the core on it.

    <Slate />
    <Slate word="FJELL" :weather="1.5" @cta="openBrief" />

  Props: see slate-core.ts (brand, word, script, cta, house, sky, clouds,
  tone, weather, rain, autoplay, sound); the action at the top right emits
  "cta".
-->
<script setup lang="ts">
/* eslint-disable vue/multi-word-component-names -- the hero keeps its one-word name on every framework */
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { mount, render, type Hero, type Props } from "./slate-core";

// Runtime declarations, so the JavaScript twin keeps them.
const props = defineProps({
  brand: { type: String, default: undefined },
  word: { type: String, default: undefined },
  script: { type: String, default: undefined },
  cta: { type: String, default: undefined },
  house: { type: String, default: undefined },
  sky: { type: String, default: undefined },
  clouds: { type: String, default: undefined },
  tone: { type: String, default: undefined },
  weather: { type: Number, default: undefined },
  rain: { type: Boolean, default: true },
  autoplay: { type: Boolean, default: true },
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
