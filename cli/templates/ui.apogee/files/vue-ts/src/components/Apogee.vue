<!--
  APOGEE · website hero, for Vue.

  The hero itself (markup, CSS, the planet, the moons, the self-play, events,
  cleanup) is apogee-core.ts beside this file, shared with every framework
  Praxis generates. This component renders the core's markup and mounts the
  core on it.

    <Apogee />
    <Apogee glow="#9fd8ff" :turn="40" cta="SUBSCRIBE" @subscribe="save" />

  Props: see apogee-core.ts (brand, line1, line2, cta, readers, glow, turn,
  sky, flat, planet, ridge, stars, mistA, mistB, grain, sound); a sent email
  emits "subscribe" with the address.
-->
<script setup lang="ts">
/* eslint-disable vue/multi-word-component-names -- the hero keeps its one-word name on every framework */
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { mount, render, type Hero, type Props } from "./apogee-core";

// Runtime declarations, so the JavaScript twin keeps them.
const props = defineProps({
  brand: { type: String, default: undefined },
  line1: { type: String, default: undefined },
  line2: { type: String, default: undefined },
  cta: { type: String, default: undefined },
  readers: { type: Number, default: undefined },
  glow: { type: String, default: undefined },
  turn: { type: Number, default: undefined },
  sky: { type: String, default: undefined },
  flat: { type: String, default: undefined },
  planet: { type: String, default: undefined },
  ridge: { type: String, default: undefined },
  stars: { type: String, default: undefined },
  mistA: { type: String, default: undefined },
  mistB: { type: String, default: undefined },
  grain: { type: String, default: undefined },
  sound: { type: Boolean, default: false },
});
const emit = defineEmits(["subscribe"]);

const current = (): Props => ({ ...props, onSubscribe: (email: string) => emit("subscribe", email) });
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
