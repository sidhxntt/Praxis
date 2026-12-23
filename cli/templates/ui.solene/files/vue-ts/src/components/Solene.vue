<!--
  SOLÈNE · website hero, for Vue.

  The hero itself (markup, CSS, the living room of light and water, events,
  cleanup) is solene-core.ts beside this file, shared with every framework
  Praxis generates. This component renders the core's markup and mounts the
  core on it.

    <Solene />
    <Solene word="thermes" light="#ffd9c7" :pace="2.2" @cta="openBooking" />

  Props: see solene-core.ts (mark, word, statement, cta, nav, water, hours,
  photo, light, pace, autoplay, sound); the button emits "cta".
-->
<script setup lang="ts">
/* eslint-disable vue/multi-word-component-names -- the hero keeps its one-word name on every framework */
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { mount, render, type Hero, type Props } from "./solene-core";

// Runtime declarations, so the JavaScript twin keeps them.
const props = defineProps({
  mark: { type: String, default: undefined },
  word: { type: String, default: undefined },
  statement: { type: String, default: undefined },
  cta: { type: String, default: undefined },
  nav: { type: Array, default: undefined },
  water: { type: String, default: undefined },
  hours: { type: Array, default: undefined },
  photo: { type: String, default: undefined },
  light: { type: String, default: undefined },
  pace: { type: Number, default: undefined },
  autoplay: { type: Boolean, default: undefined },
  sound: { type: Boolean, default: false },
});
const emit = defineEmits(["cta"]);

const current = (): Props => ({ ...props, onCta: () => emit("cta") }) as Props;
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
