// Runs the devtools plugin the way the dev server does, under Bun, until stdin closes.
import { publishCatalog } from "../catalog";
import { devtoolsPlugin } from "../index";

const port = Number(process.argv[2]);
const plugin = devtoolsPlugin({ root: process.cwd(), platform: "ios", mode: "development" }, { port });
// Rolldown passes a plugin context; `warn` is the part the server uses.
const context = { warn: (message: string) => console.log(`warn: ${message}`) };
await (plugin.buildStart as (this: typeof context) => Promise<void>).call(context);
// What the route generator and the env plugin publish in the same bundler process.
publishCatalog({ routes: [{ id: "/notes/$id", files: { shared: "src/routes/notes/$id.tsx" } }] });
publishCatalog({ env: [{ name: "PUBLIC_API_URL", value: "https://api.example.com", source: ".env" }] });
console.log("ready");
process.stdin.resume();
process.stdin.on("end", async () => {
  await (plugin.closeWatcher as () => Promise<void>)();
  console.log("closed");
});
