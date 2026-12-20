<script setup>
defineOptions({ inheritAttrs: false });
</script>

<template>
  <button
    v-bind="$attrs"
    class="inline-flex min-h-11 items-center justify-center rounded-control bg-primary px-5 py-2.5 type-label-md text-primary-foreground transition-colors duration-(--duration-state-change) ease-state-change motion-reduce:transition-none hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
  >
    <slot />
  </button>
</template>
