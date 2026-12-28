<!-- eslint-disable vue/multi-word-component-names -- the template keeps its one-word name on every framework -->
<!--
  Smart/Sphere · landing page, for Vue.

  The page itself (markup, CSS, film, events, cleanup) is sphere-core.ts beside
  this file, shared with every framework Praxis generates. This component
  renders the core's markup and mounts the core on it.

  Props: see Props in sphere-core.ts (brand, cta, href, media).
  "action" is emitted for onAction.
-->
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { mount, render, type Mounted, type Props } from "./sphere-core";

// Runtime declarations, so the JavaScript twin keeps them.
const props = defineProps({
  brand: { type: String, default: undefined },
  cta: { type: String, default: undefined },
  href: { type: String, default: undefined },
  media: { type: String, default: undefined },
});
const emit = defineEmits(["action"]);

const current = (): Props => ({ ...props, onAction: (value) => emit("action", value) });
// The markup is written once; later props reach the core through update().
const html = render(current());
const host = ref<HTMLDivElement | null>(null);
let page: Mounted | undefined;

onMounted(() => {
  page = mount(host.value!, current());
});
watch(() => ({ ...props }), () => page?.update(current()));
onBeforeUnmount(() => {
  page?.destroy();
  page = undefined;
});
</script>

<template>
  <div ref="host" v-html="html" />
</template>
