<!--
  HANA · website hero, for Vue.

  The hero itself (markup, CSS, the WebGL glass, events, cleanup) is
  hana-core.ts beside this file, shared with every framework Praxis generates.
  This component renders the core's markup and mounts the core on it.

    <Hana />
    <Hana :flutes="18" :drift="1.4" cta="Book Hana" @book="onBook" />

  Props: see hana-core.ts (name, cta, flutes, drift, backdrop, portrait,
  sound); "Book a talk" emits "book".
-->
<script setup lang="ts">
/* eslint-disable vue/multi-word-component-names -- the hero keeps its one-word name on every framework */
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { mount, render, type Hero, type Props } from "./hana-core";

// Runtime declarations, so the JavaScript twin keeps them.
const props = defineProps({
  name: { type: String, default: undefined },
  cta: { type: String, default: undefined },
  flutes: { type: Number, default: undefined },
  drift: { type: Number, default: undefined },
  backdrop: { type: String, default: undefined },
  portrait: { type: String, default: undefined },
  sound: { type: Boolean, default: false },
});
const emit = defineEmits(["book"]);

const current = (): Props => ({ ...props, onBook: () => emit("book") });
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
