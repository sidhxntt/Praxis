<script setup lang="ts">
// Catches an error thrown while the app renders or runs a handler, and shows
// a message instead of a broken page. Reloading starts the app again.
import { onErrorCaptured, ref } from "vue";

const failed = ref(false);

onErrorCaptured((error) => {
  // Report it here (Sentry, your logging endpoint).
  console.error(error);
  failed.value = true;
  return false;
});

function reload() {
  window.location.reload();
}
</script>

<template>
  <main v-if="failed" role="alert" class="grid min-h-screen place-items-center bg-background px-gutter text-foreground">
    <div class="max-w-xl text-center">
      <h1 class="type-headline-lg">Something went wrong</h1>
      <p class="mt-4 type-body-lg text-muted-foreground">The page could not be shown. Reload it, or come back later.</p>
      <button type="button" class="mt-8 type-label-md underline underline-offset-4" @click="reload">Reload</button>
    </div>
  </main>
  <slot v-else />
</template>
