<!--
  LIMELIGHT · website hero, for Vue.

  The hero itself (markup, CSS, the WebGL2 light, events, cleanup) is
  limelight-core.ts beside this file, shared with every framework Praxis
  generates. This component renders the core's markup and mounts the core on it.

    <Limelight />
    <Limelight word="NOTICED" tone="#fb8b1e" :light="1.3" @cta="onCta" />

  Props: see limelight-core.ts (brand, word, cta, tone, light, portrait,
  faces, sound); the nav button emits "cta".
-->
<script setup lang="ts">
/* eslint-disable vue/multi-word-component-names -- the hero keeps its one-word name on every framework */
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { mount, render, type Hero, type Props } from "./limelight-core";

// Runtime declarations, so the JavaScript twin keeps them.
const props = defineProps({
  brand: { type: String, default: undefined },
  word: { type: String, default: undefined },
  cta: { type: String, default: undefined },
  tone: { type: String, default: undefined },
  light: { type: Number, default: undefined },
  portrait: { type: String, default: undefined },
  faces: { type: String, default: undefined },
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
