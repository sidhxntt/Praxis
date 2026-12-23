<!--
  SORA · website hero, for Vue.

  The hero itself (markup, CSS, the WebGL tile field and card, events,
  cleanup) is sora-core.ts beside this file, shared with every framework
  Praxis generates. This component renders the core's markup and mounts the
  core on it.

    <Sora />
    <Sora tone="#0e8a63" :waves="1.4" cta="Open an account" @cta="onCta" />

  Props: see sora-core.ts (brand, cta, tone, waves, last4, sound); the main
  button emits "cta".
-->
<script setup lang="ts">
/* eslint-disable vue/multi-word-component-names -- the hero keeps its one-word name on every framework */
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { mount, render, type Hero, type Props } from "./sora-core";

// Runtime declarations, so the JavaScript twin keeps them.
const props = defineProps({
  brand: { type: String, default: undefined },
  cta: { type: String, default: undefined },
  tone: { type: String, default: undefined },
  waves: { type: Number, default: undefined },
  last4: { type: String, default: undefined },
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
