<!--
  NOCTURNE · website hero, for Vue.

  The hero itself (markup, CSS, the loop, events, cleanup) is
  nocturne-core.ts beside this file, shared with every framework Praxis
  generates. This component renders the core's markup and mounts the core on it.

    <Nocturne />
    <Nocturne accent="#9fd4ff" :pace="6" @play="(title) => player.open(title)" />

  Props: see nocturne-core.ts (brand, accent, pace, haze, salt, sisters, tide,
  north, sound); "Play film" emits "play" with the film's title.
-->
<script setup lang="ts">
/* eslint-disable vue/multi-word-component-names -- the hero keeps its one-word name on every framework */
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { mount, render, type Hero, type Props } from "./nocturne-core";

// Runtime declarations, so the JavaScript twin keeps them.
const props = defineProps({
  brand: { type: String, default: undefined },
  accent: { type: String, default: undefined },
  pace: { type: Number, default: undefined },
  haze: { type: Number, default: undefined },
  salt: { type: String, default: undefined },
  sisters: { type: String, default: undefined },
  tide: { type: String, default: undefined },
  north: { type: String, default: undefined },
  sound: { type: Boolean, default: false },
});
const emit = defineEmits(["play"]);

const current = (): Props => ({ ...props, onPlay: (title: string) => emit("play", title) });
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
