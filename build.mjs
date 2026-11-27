import { mkdir, readFile, writeFile } from "node:fs/promises";

const path = file => new URL(file, import.meta.url);
const source = file => readFile(path(file), "utf8");
const [html, css, audio, clips, main] = await Promise.all(
  ["index.html", "src/style.css", "src/audio.js", "src/clips.js", "src/main.js"].map(source)
);
const inlineScript = code => `<script>\n${code.replace(/<\/script/gi, "<\\/script")}\n</script>`;
const assetPattern = /src\/[a-z-]+\.(?:webp|wav)/g;
const assets = new Set(html.match(assetPattern) || []);
const inlineAssets = new Map(await Promise.all([...assets].map(async file => {
  const contents = await readFile(path(file));
  const type = file.endsWith(".wav") ? "audio/wav" : "image/webp";
  return [file, "data:" + type + ";base64," + contents.toString("base64")];
})));
const build = html
  .replace(/<link rel="stylesheet" href="src\/style\.css\?v=\d+">/, () => `<style>\n${css}\n</style>`)
  .replace(/  <script defer src="src\/[^"]+"><\/script>\n/g, "")
  .replace(assetPattern, file => inlineAssets.get(file))
  .replace("</body>", () => [audio, clips, main].map(inlineScript).join("\n") + "\n</body>");
await mkdir(path("dist/"), { recursive: true });
await writeFile(path("dist/index.html"), build);
