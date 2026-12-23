<!--
  ALPINA · website hero, for Vue.

  The hero itself (markup, CSS, the WebGL valley, the train, the booking pill,
  events, cleanup) is alpina-core.ts beside this file, shared with every
  framework Praxis generates. This component renders the core's markup and
  mounts the core on it.

    <Alpina />
    <Alpina :speed="1.4" accent="#1f5fae" cta="See the cabins" @book="onBook" />

  Props: see alpina-core.ts (brand, cta, accent, speed, plate, train, fg,
  masks, sound); "Book" emits "book" with the chosen departure ({ date, fare }).
-->
<script setup lang="ts">
/* eslint-disable vue/multi-word-component-names -- the hero keeps its one-word name on every framework */
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { mount, render, type Booking, type Hero, type Props } from "./alpina-core";

// Runtime declarations, so the JavaScript twin keeps them.
const props = defineProps({
  brand: { type: String, default: undefined },
  cta: { type: String, default: undefined },
  accent: { type: String, default: undefined },
  speed: { type: Number, default: undefined },
  plate: { type: String, default: undefined },
  train: { type: String, default: undefined },
  fg: { type: String, default: undefined },
  masks: { type: String, default: undefined },
  sound: { type: Boolean, default: false },
});
const emit = defineEmits(["book"]);

const current = (): Props => ({ ...props, onBook: (d: Booking) => emit("book", d) });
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
