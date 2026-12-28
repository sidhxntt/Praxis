// The Chromium every script here drives: Playwright's own, or on a machine
// without it the installed Chrome.
import { chromium } from "playwright";

// WebGL works in headless Chromium without a graphics card.
const args = ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];

export async function launchBrowser() {
  const executablePath = process.env.PRAXIS_CHROME_EXECUTABLE;
  if (executablePath) return chromium.launch({ headless: true, executablePath, args });
  try {
    return await chromium.launch({ headless: true, args });
  } catch (error) {
    try {
      return await chromium.launch({ headless: true, channel: "chrome", args });
    } catch {
      throw error;
    }
  }
}
