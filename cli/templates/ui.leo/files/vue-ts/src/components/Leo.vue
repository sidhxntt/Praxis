<!--
  LEO · website hero, for Vue.

  The hero itself (markup, CSS, the head turn, the dolly, the prints, events,
  cleanup) is leo-core.ts beside this file, shared with every framework Praxis
  generates. This component renders the core's markup and mounts the core on it.

    <Leo />
    <Leo ink="#1f3fd6" name="Leo" @cta="onCta" />

  Props: see leo-core.ts (ink, ground, name, fullName, line, cta, body, heads,
  prints, roll, sound); the main button emits "cta".
-->
<script setup lang="ts">
/* eslint-disable vue/multi-word-component-names -- the hero keeps its one-word name on every framework */
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { mount, render, type Hero, type Props } from "./leo-core";

// Runtime declarations, so the JavaScript twin keeps them.
const props = defineProps({
  ink: { type: String, default: undefined },
  ground: { type: String, default: undefined },
  name: { type: String, default: undefined },
  fullName: { type: String, default: undefined },
  line: { type: String, default: undefined },
  cta: { type: String, default: undefined },
  body: { type: String, default: undefined },
  heads: { type: String, default: undefined },
  prints: { type: String, default: undefined },
  roll: { type: Number, default: undefined },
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
