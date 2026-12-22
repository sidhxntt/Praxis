// The composition root of a reference application: build the app from the
// route table in src/app.js, run its optional startup hook, then listen.

import { createApp, listen } from "./http.js";
import { routes, start } from "./app.js";

const app = createApp(routes);
await start?.(app);
listen(app);
