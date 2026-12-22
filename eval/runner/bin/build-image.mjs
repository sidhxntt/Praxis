#!/usr/bin/env node
// Builds the container image every agent session runs in.
//
// Usage:
//   node runner/bin/build-image.mjs
//
// The runner builds it itself before the first session, so this is only a way
// to warm the cache: in CI, or on a machine where the first run should not pay
// for the build out of its wall-clock budget. The tag carries the pinned Claude
// Code version, so a new version is a new image.

import { IMAGE_TAG, buildImage } from "../src/sandbox.mjs";

try {
  await buildImage({ log: (message) => process.stderr.write(`[build-image] ${message}\n`) });
  process.stdout.write(`${IMAGE_TAG}\n`);
} catch (error) {
  process.stderr.write(`${error?.message ?? error}\n`);
  process.exit(1);
}
