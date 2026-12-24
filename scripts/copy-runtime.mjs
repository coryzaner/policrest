import { cpSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

function copyJs(from, to) {
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) {
    const src = join(from, name);
    const dest = join(to, name);
    if (statSync(src).isDirectory()) copyJs(src, dest);
    else if (name.endsWith(".js")) cpSync(src, dest);
  }
}

copyJs("src", "dist");
cpSync("public", "dist/public", { recursive: true });
