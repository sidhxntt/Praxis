<!--
  JUNO · website hero, for Vue.

  The hero itself (markup, CSS, the desk you can touch, events, cleanup) is
  juno-core.ts beside this file, shared with every framework Praxis generates.
  This component renders the core's markup and mounts the core on it.

    <Juno />
    <Juno name="MIRA" frame="#2f6bff" paper="grid" @cta="onCta" />

  Props: see juno-core.ts (name, line, cta, frame, paper, portrait, street,
  desk, sound); the button emits "cta".
-->
<script setup lang="ts">
/* eslint-disable vue/multi-word-component-names -- the hero keeps its one-word name on every framework */
import { onBeforeUnmount, onMounted, ref, watch, type PropType } from "vue";
import { mount, render, type Hero, type Props } from "./juno-core";

// Runtime declarations, so the JavaScript twin keeps them.
const props = defineProps({
  name: { type: String, default: undefined },
  line: { type: Array as unknown as PropType<[string, string]>, default: undefined },
  cta: { type: String, default: undefined },
  frame: { type: String, default: undefined },
  paper: { type: String as PropType<"lined" | "grid" | "plain">, default: undefined },
  portrait: { type: String, default: undefined },
  street: { type: String, default: undefined },
  desk: { type: String, default: undefined },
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
