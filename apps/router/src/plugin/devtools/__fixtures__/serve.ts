// Runs the devtools plugin the way the dev server does, under Bun, until stdin closes.
import { devtoolsPlugin } from "../index";

const port = Number(process.argv[2]);
const plugin = devtoolsPlugin({ root: process.cwd(), platform: "ios", mode: "development" }, { port });
await (plugin.buildStart as () => Promise<void>)();
console.log("ready");
process.stdin.resume();
process.stdin.on("end", async () => {
  await (plugin.closeWatcher as () => Promise<void>)();
  console.log("closed");
});
