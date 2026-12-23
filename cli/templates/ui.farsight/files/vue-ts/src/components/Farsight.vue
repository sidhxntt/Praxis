<!--
  FARSIGHT · website hero, for Vue.

  The hero itself (markup, CSS, the 3D ring, events, cleanup) is
  farsight-core.ts beside this file, shared with every framework Praxis
  generates. This component renders the core's markup and mounts the core on it.

    <Farsight />
    <Farsight :pace="1.4" :glow="1.2" @open="(place) => go(place.slug)" />

  Props: see farsight-core.ts (brand, cta, places, pace, glow, turn, sound);
  the nav button emits "cta", pressing the middle card emits "open" with the place.
-->
<script setup lang="ts">
/* eslint-disable vue/multi-word-component-names -- the hero keeps its one-word name on every framework */
import { onBeforeUnmount, onMounted, ref, watch, type PropType } from "vue";
import { mount, render, type Hero, type Place, type Props } from "./farsight-core";

// Runtime declarations, so the JavaScript twin keeps them.
const props = defineProps({
  brand: { type: String, default: undefined },
  cta: { type: String, default: undefined },
  places: { type: Array as PropType<Place[]>, default: undefined },
  pace: { type: Number, default: undefined },
  glow: { type: Number, default: undefined },
  turn: { type: Number, default: undefined },
  sound: { type: Boolean, default: false },
});
const emit = defineEmits(["cta", "open"]);

const current = (): Props => ({ ...props, onCta: () => emit("cta"), onOpen: (place: Place) => emit("open", place) });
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
