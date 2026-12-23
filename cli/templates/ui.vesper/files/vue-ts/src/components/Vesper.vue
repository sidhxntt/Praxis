<!--
  VESPER · website hero, for Vue.

  The hero itself (markup, CSS, the floating tiles, events, cleanup) is
  vesper-core.ts beside this file, shared with every framework Praxis
  generates. This component renders the core's markup and mounts the core on it.

    <Vesper />
    <Vesper :line="'Your day,\nread for you.'" light="#2f6bff" :depth="1.4" @cta="onCta" />

  Props: see vesper-core.ts (brand, line, cta, figure, light, depth, sound);
  the white button emits "cta".
-->
<script setup lang="ts">
/* eslint-disable vue/multi-word-component-names -- the hero keeps its one-word name on every framework */
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { mount, render, type Hero, type Props } from "./vesper-core";

// Runtime declarations, so the JavaScript twin keeps them.
const props = defineProps({
  brand: { type: String, default: undefined },
  line: { type: String, default: undefined },
  cta: { type: String, default: undefined },
  figure: { type: String, default: undefined },
  light: { type: String, default: undefined },
  depth: { type: Number, default: undefined },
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
