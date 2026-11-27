import { mkdir, readFile, writeFile } from "node:fs/promises";

const path = file => new URL(file, import.meta.url);
const source = file => readFile(path(file), "utf8");
const [html, css, audio, main] = await Promise.all(
  ["index.html", "src/style.css", "src/audio.js", "src/main.js"].map(source)
);
const inlineScript = code => `<script>\n${code.replace(/<\/script/gi, "<\\/script")}\n</script>`;
const portraits = new Set(html.match(/src\/[a-z-]+\.webp/g) || []);
const images = new Map(await Promise.all([...portraits].map(async file => {
  const image = await readFile(path(file));
  return [file, "data:image/webp;base64," + image.toString("base64")];
})));
const build = html
  .replace(/<link rel="stylesheet" href="src\/style\.css\?v=\d+">/, () => `<style>\n${css}\n</style>`)
  .replace(/  <script defer src="src\/[^"]+"><\/script>\n/g, "")
  .replace(/src\/[a-z-]+\.webp/g, file => images.get(file))
  .replace("</body>", () => [audio, main].map(inlineScript).join("\n") + "\n</body>");
await mkdir(path("dist/"), { recursive: true });
await writeFile(path("dist/index.html"), build);
