<!--
  ORA · website hero (AI voice receptionist), for Vue.

  The hero itself (markup, CSS, the WebGL glass ball, events, cleanup) is
  ora-core.ts beside this file, shared with every framework Praxis generates.
  This component renders the core's markup and mounts the core on it.

    <OraCall />
    <OraCall accent="#ff5a4e" :drift="1.4" @cta="onCta" />

  Props: see ora-core.ts (brand, cta, ground, accent, drift, orb, sound);
  "Hear it answer" emits "cta".
-->
<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { mount, render } from "./ora-core";
// Runtime declarations, so the JavaScript twin keeps them.
const props = defineProps({
    brand: { type: String, default: undefined },
    cta: { type: String, default: undefined },
    ground: { type: String, default: undefined },
    accent: { type: String, default: undefined },
    drift: { type: Number, default: undefined },
    orb: { type: String, default: undefined },
    sound: { type: Boolean, default: false },
});
const emit = defineEmits(["cta"]);
const current = () => ({ ...props, onCta: () => emit("cta") });
// The markup is written once; later props reach the core through update().
const html = render(current());
const host = ref(null);
let hero;
onMounted(() => {
    hero = mount(host.value, current());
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
