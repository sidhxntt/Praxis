import dotenv from "dotenv";
// The team's .env wins over the shell on purpose: the worst case for keeping a test run away from it.
dotenv.config({ override: true, quiet: true });

const { app } = await import("./app.js");

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => console.log(`listening on ${port}`));
