import { getViteConfig } from "astro/config";

export default getViteConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.{js,ts}"],
  },
});
