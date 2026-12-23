<!--
  FURROW · website hero, for Vue.

  The hero itself (markup, CSS, the sweep, events, cleanup) is
  furrow-core.ts beside this file, shared with every framework Praxis
  generates. This component renders the core's markup and mounts the core on it.

    <Furrow />
    <Furrow accent="#9be7ff" :pace="8" @cta="openDemo" @plan="onPlan" />

  Props: see furrow-core.ts (brand, headline, line, cta, photo, accent, pace,
  zones, autoplay, sound); the primary button emits "cta", a planned fix
  emits "plan" with the zone's name.
-->
<script setup lang="ts">
/* eslint-disable vue/multi-word-component-names -- the hero keeps its one-word name on every framework */
import { onBeforeUnmount, onMounted, ref, watch, type PropType } from "vue";
import { mount, render, type FurrowZone, type Hero, type Props } from "./furrow-core";

// Runtime declarations, so the JavaScript twin keeps them.
const props = defineProps({
  brand: { type: String, default: undefined },
  headline: { type: String, default: undefined },
  line: { type: String, default: undefined },
  cta: { type: String, default: undefined },
  photo: { type: String, default: undefined },
  accent: { type: String, default: undefined },
  pace: { type: Number, default: undefined },
  zones: { type: Array as PropType<FurrowZone[]>, default: undefined },
  autoplay: { type: Boolean, default: undefined },
  sound: { type: Boolean, default: false },
});
const emit = defineEmits(["cta", "plan"]);

const current = (): Props => ({
  ...props,
  onCta: () => emit("cta"),
  onPlan: (zone: string) => emit("plan", zone),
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
