import { mkdir, readFile, writeFile } from "node:fs/promises";

const path = file => new URL(file, import.meta.url);
const source = file => readFile(path(file), "utf8");
const [html, css, ...scripts] = await Promise.all(
  ["index.html", "src/style.css", "src/audio.js", "src/art.js", "src/main.js"].map(source)
);
const inlineScript = code => `<script>\n${code.replace(/<\/script/gi, "<\\/script")}\n</script>`;
const build = html
  .replace(/<link rel="stylesheet" href="src\/style\.css">/, () => `<style>\n${css}\n</style>`)
  .replace(/  <script defer src="src\/[^"]+"><\/script>\n/g, "")
  .replace("</body>", () => scripts.map(inlineScript).join("\n") + "\n</body>");
await mkdir(path("dist/"), { recursive: true });
await writeFile(path("dist/index.html"), build);
