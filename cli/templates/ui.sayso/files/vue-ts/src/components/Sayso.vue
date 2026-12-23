<!--
  SAYSO · website hero, for Vue.

  The hero itself (markup, CSS, the device and its canvas grill, events,
  cleanup) is sayso-core.ts beside this file, shared with every framework
  Praxis generates. This component renders the core's markup and mounts the
  core on it.

    <Sayso />
    <Sayso tone="#1f4fff" set="work" @speak="recorder.start()" @send="build" />

  Props: see sayso-core.ts (brand, line, line2, cta, tone, set, sound,
  autoplay); holding the white key emits "speak", sending emits "send" with
  the request.
-->
<script setup lang="ts">
/* eslint-disable vue/multi-word-component-names -- the hero keeps its one-word name on every framework */
import { onBeforeUnmount, onMounted, ref, watch, type PropType } from "vue";
import { mount, render, type Hero, type Props } from "./sayso-core";

// Runtime declarations, so the JavaScript twin keeps them.
const props = defineProps({
  brand: { type: String, default: undefined },
  line: { type: String, default: undefined },
  line2: { type: String, default: undefined },
  cta: { type: String, default: undefined },
  tone: { type: String, default: undefined },
  set: { type: String as PropType<"everyday" | "work">, default: undefined },
  sound: { type: Boolean, default: false },
  autoplay: { type: Boolean, default: true },
});
const emit = defineEmits(["speak", "send"]);

const current = (): Props => ({
  ...props,
  onSpeak: () => emit("speak"),
  onSend: (text: string) => emit("send", text),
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
