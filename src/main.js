"use strict";

const pitchNames = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const scales = { free: [0, 2, 4, 7, 9, 12, 14, 16, 19, 21], piano: [0, 2, 4, 5, 7, 9, 11, 12] };
const banks = {
  critters: { labels: ["呜 · WOO", "呱 · KWA"], syllables: ["呜", "呱"] },
  space: { labels: ["啵 · BLIP", "嘀 · BEEP"], syllables: ["啵", "嘀"] },
  bells: { labels: ["当 · DONG", "叮 · DING"], syllables: ["当", "叮"] },
  clips: { titles: ["大狗叫", "哈基米"], syllables: ["大狗", "哈基米"] }
};
const defaults = { octave: 4, bank: "clips", piano: false, grid: false, snap: true, sound: true, bpm: 128 };
const storageKey = "pocket-chorus.preferences.v3";
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const noteName = midi => pitchNames[midi % 12] + (Math.floor(midi / 12) - 1);
const prefs = getPreferences();
const stage = document.querySelector("#stage");
const pads = [...stage.querySelectorAll(".pad")];
const portraits = pads.map(pad => pad.querySelector(".portrait"));
const effects = pads.map(pad => pad.querySelector(".touch-effects"));
const grids = pads.map(pad => pad.querySelector(".grid"));
const noteLabels = pads.map(pad => pad.querySelector(".note"));
const padTitles = pads.map(pad => pad.querySelector(".pad-heading strong"));
const originalTitles = ["狐狸", "青蛙"];
const clipFields = ["a", "b"].map(id => ({
  input: document.querySelector("#clip-" + id),
  choose: document.querySelector("#choose-" + id),
  clear: document.querySelector("#clear-" + id),
  name: document.querySelector("#clip-name-" + id),
  builtInUrl: document.querySelector('meta[name="voice-' + id + '"]').content,
  busy: true,
  record: null,
  builtIn: null,
  pendingHit: null
}));
const clipStatus = document.querySelector("#clip-status");
const timbres = [document.querySelector("#left-timbre"), document.querySelector("#right-timbre")];
const beatLights = [...document.querySelectorAll(".beat-lights i")];
const dialog = document.querySelector("#settings");
const musicButton = document.querySelector("#music");
const soundButton = document.querySelector("#sound");
const octaveDown = document.querySelector("#oct-down");
const octaveUp = document.querySelector("#oct-up");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const synth = new ChorusAudio();
const hits = pads.map(() => ({ at: -Infinity, row: -1 }));
const fingers = new Map();
const keyboard = ["asdfghjk", "qweruiop"];
const keysToSide = new Map(keyboard.flatMap((row, side) => [...row].map((key, index) => [key, [side, index]])));
let playing = true;
let lastBeat = -2;
let scale;

function getPreferences() {
  try {
    const current = localStorage.getItem(storageKey);
    const previous = localStorage.getItem("pocket-chorus.preferences.v2");
    const saved = JSON.parse(current || previous || localStorage.getItem("pocket-chorus.preferences.v1")) || {};
    const savedBpm = !current && !previous && saved.bpm === 104 ? defaults.bpm : saved.bpm;
    return {
      octave: [3, 4, 5, 6].includes(saved.octave) ? saved.octave : defaults.octave,
      bank: current && Object.hasOwn(banks, saved.bank) ? saved.bank : defaults.bank,
      bpm: Number.isInteger(savedBpm) ? clamp(savedBpm, 72, 152) : defaults.bpm,
      piano: saved.piano === true,
      grid: saved.grid === true,
      snap: current || previous ? saved.snap !== false : defaults.snap,
      sound: saved.sound !== false
    };
  } catch {
    return { ...defaults };
  }
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(prefs));
  } catch {
    // The instrument remains usable when storage is disabled.
  }
}

function renderSettings() {
  for (const option of dialog.querySelectorAll("[name=bank]")) option.checked = option.value === prefs.bank;
  document.querySelector("#clip-settings").hidden = prefs.bank !== "clips";
  document.querySelector("#piano").checked = prefs.piano;
  document.querySelector("#show-grid").checked = prefs.grid;
  document.querySelector("#snap").checked = prefs.snap;
  document.querySelector("#tempo").value = prefs.bpm;
  document.querySelector("#tempo-value").value = prefs.bpm;
}

function renderInstrument() {
  scale = prefs.piano ? scales.piano : scales.free;
  document.querySelector("#play-hint").textContent = prefs.snap ? "随时点，自动踩拍。" : "点一下，唱一声。";
  document.querySelector("#mode-label").textContent = prefs.piano ? "钢琴音阶" : prefs.snap ? "自动踩拍" : "自由演奏";
  document.querySelector("#bpm").textContent = prefs.bpm;
  document.querySelector("#octave").value = "C" + prefs.octave;
  octaveDown.disabled = prefs.octave === 3;
  octaveUp.disabled = prefs.octave === 6;
  stage.classList.toggle("show-grid", prefs.grid);
  soundButton.setAttribute("aria-pressed", String(prefs.sound));
  const tonic = (prefs.octave + 1) * 12;
  const useClips = prefs.bank === "clips";
  pads.forEach((pad, side) => {
    const title = useClips ? banks.clips.titles[side] : originalTitles[side];
    const field = clipFields[side];
    padTitles[side].textContent = title;
    pad.setAttribute("aria-label", title + "声部，按 Enter 演奏");
    timbres[side].textContent = useClips ? clipLabel(field) : banks[prefs.bank].labels[side];
    hits[side].row = -1;
    grids[side].replaceChildren(...[...scale].reverse().map(semitones => {
      const row = document.createElement("i");
      row.textContent = noteName(tonic + semitones);
      return row;
    }));
  });
}

function clipLabel(field) {
  if (field.record) return "本机采样";
  if (field.builtIn) return "内置配音";
  return field.busy ? "加载中…" : "音频不可用";
}

function renderClipField(side) {
  const field = clipFields[side];
  const record = field.record;
  field.choose.disabled = field.busy;
  field.choose.textContent = record ? "替换" : "选择";
  field.clear.disabled = field.busy;
  field.clear.hidden = !record;
  field.name.textContent = field.busy ? "处理中…" : record?.name || clipLabel(field);
  field.name.title = record?.name || "";
}

async function loadBuiltInClip(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("无法加载内置配音。");
  const sample = await synth.decodeClip(await response.arrayBuffer());
  return { ...sample, offset: 0, speech: true };
}

async function loadSavedClip(side) {
  const stored = await useClipStore("readonly", store => store.get(side));
  if (!stored) return null;
  return { name: stored.name, sample: await synth.decodeClip(stored.bytes), persisted: true };
}

async function restoreClip(side) {
  const field = clipFields[side];
  const [builtIn, saved] = await Promise.allSettled([
    loadBuiltInClip(field.builtInUrl),
    loadSavedClip(side)
  ]);
  field.builtIn = builtIn.status === "fulfilled" ? builtIn.value : null;
  field.record = saved.status === "fulfilled" ? saved.value : null;
  field.busy = false;
  renderClipField(side);
  if (prefs.bank === "clips") {
    renderInstrument();
    if (field.pendingHit) play(side, ...field.pendingHit);
  }
  field.pendingHit = null;
}

async function updateClip(side, file) {
  const field = clipFields[side];
  if (field.busy) return;
  field.busy = true;
  renderClipField(side);
  try {
    if (file) {
      if (file.size > 12 * 1024 * 1024) throw new Error("请选择 12 MB 以内的音频片段。");
      const bytes = await file.arrayBuffer();
      const sample = await synth.decodeClip(bytes);
      let persisted = true;
      try {
        await useClipStore("readwrite", store => store.put({ name: file.name, bytes }, side));
      } catch {
        persisted = false;
      }
      synth.clearClip(side);
      field.record = { name: file.name, sample, persisted: persisted || Boolean(field.record?.persisted) };
      clipStatus.textContent = persisted ? "音频已导入并保存在当前浏览器。" : "音频已导入，本次打开期间可用。";
    } else {
      if (field.record?.persisted) {
        try {
          await useClipStore("readwrite", store => store.delete(side));
        } catch {
          throw new Error("浏览器未能移除已保存的音频。");
        }
      }
      synth.clearClip(side);
      field.record = null;
      clipStatus.textContent = field.builtIn ? "已恢复内置配音。" : "本机音频已移除。";
    }
  } catch (error) {
    clipStatus.textContent = error.message;
  } finally {
    field.busy = false;
    renderClipField(side);
    if (prefs.bank === "clips") renderInstrument();
  }
}

function startAudio(resume = true) {
  const isNew = !synth.timer;
  if (!synth.startClock(prefs.bpm, resume)) return false;
  if (isNew) {
    synth.setMusic(playing);
    synth.muteNotes(!prefs.sound);
  }
  return true;
}

function play(side, row, x, y) {
  const useClips = prefs.bank === "clips";
  const field = clipFields[side];
  const clip = useClips ? field.record?.sample || field.builtIn : null;
  if (useClips && !clip && field.busy) {
    if (startAudio()) {
      field.pendingHit = [row, x, y];
      addEffect(side, x, y, "tap-orbit");
      return;
    }
  }
  const note = {
    side, x, y,
    midi: (prefs.octave + 1) * 12 + scale[row],
    bank: prefs.bank,
    clip,
    audible: prefs.sound && (!useClips || Boolean(clip))
  };
  if (!startAudio()) {
    drawHit(note, performance.now());
    return;
  }
  if (prefs.snap) addEffect(side, x, y, "tap-orbit");
  synth.queueVoice(note, prefs.snap);
  if (!prefs.snap) drawHit(note, performance.now());
}

function drawHit({ side, midi, x, y, bank }, at) {
  const grid = grids[side].children;
  grid[hits[side].row]?.classList.remove("hit");
  const index = scale.indexOf(midi - (prefs.octave + 1) * 12);
  const row = index < 0 ? -1 : scale.length - index - 1;
  grid[row]?.classList.add("hit");
  hits[side] = { at, row };
  pads[side].classList.add("singing");
  noteLabels[side].textContent = noteName(midi);
  addEffect(side, x, y, "tap-orbit on-beat");
  const gutter = bank === "clips" ? 0.29 : 0.12;
  addEffect(side, clamp(x, gutter, 1 - gutter), clamp(y, 0.12, 0.91), "note-pop", banks[bank].syllables[side]);
}

function addEffect(side, x, y, className, glyph = "") {
  if (reducedMotion.matches) return;
  const layer = effects[side];
  if (layer.children.length >= 16) layer.firstElementChild.remove();
  const effect = document.createElement("span");
  effect.className = className;
  effect.style.left = x * 100 + "%";
  effect.style.top = y * 100 + "%";
  effect.textContent = glyph;
  effect.addEventListener("animationend", () => effect.remove(), { once: true });
  layer.append(effect);
}

function frame(now) {
  const clock = synth.outputTime();
  while (synth.committed.length && synth.committed[0].at <= clock + 0.004) {
    drawHit(synth.committed.shift(), now);
  }
  pads.forEach((pad, side) => {
    if (now - hits[side].at > 310 && pad.classList.contains("singing")) {
      pad.classList.remove("singing");
      grids[side].children[hits[side].row]?.classList.remove("hit");
    }
  });
  const position = (clock - synth.firstStep) / (60 / prefs.bpm);
  const beat = playing && position >= 0 ? Math.floor(position) % 4 : -1;
  if (beat !== lastBeat) {
    beatLights.forEach((light, index) => light.classList.toggle("current", index === beat));
    if (beat >= 0 && !reducedMotion.matches) {
      for (const portrait of portraits) {
        portrait.animate?.([
          { transform: "translateY(-7px) scale(1.025, .98)" },
          { transform: "translateY(0) scale(1, 1)" }
        ], { duration: 205, easing: "ease-out" });
      }
    }
    lastBeat = beat;
  }
  requestAnimationFrame(frame);
}

function pointerNote(event, track, initial = false) {
  const box = stage.getBoundingClientRect();
  if (!initial && (event.clientX < box.left || event.clientX > box.right ||
      event.clientY < box.top || event.clientY > box.bottom)) {
    track.side = -1;
    return;
  }
  const side = event.clientX < box.left + box.width / 2 ? 0 : 1;
  const pad = pads[side].getBoundingClientRect();
  const x = clamp((event.clientX - pad.left) / pad.width, 0, 1);
  const y = clamp((event.clientY - pad.top) / pad.height, 0, 1);
  const row = scale.length - 1 - Math.min(scale.length - 1, Math.floor(y * scale.length));
  const column = Math.min(5, Math.floor(x * 6));
  const now = performance.now();
  if (!initial && (now - track.at < 36 || (side === track.side && row === track.row && column === track.column))) return;
  Object.assign(track, { at: now, side, row, column });
  play(side, row, x, y);
}

function setAccompaniment(audible) {
  playing = audible;
  synth.setMusic(audible);
  musicButton.setAttribute("aria-pressed", String(audible));
  if (!audible) beatLights.forEach(light => light.classList.remove("current"));
}

function toggleMusic() {
  setAccompaniment(!playing);
  if (playing) startAudio();
}

function changeOctave(delta) {
  prefs.octave = clamp(prefs.octave + delta, 3, 6);
  save();
  renderInstrument();
}

stage.addEventListener("pointerdown", event => {
  if (event.button !== 0 || !event.target.closest(".pad")) return;
  const track = {};
  fingers.set(event.pointerId, track);
  try {
    stage.setPointerCapture(event.pointerId);
  } catch {
    // Pointer events inside the pad still work when capture is unavailable.
  }
  pointerNote(event, track, true);
});
stage.addEventListener("pointermove", event => {
  const track = fingers.get(event.pointerId);
  if (track) pointerNote(event, track);
});
for (const end of ["pointerup", "pointercancel", "lostpointercapture"]) {
  document.addEventListener(end, event => fingers.delete(event.pointerId));
}
stage.addEventListener("contextmenu", event => event.preventDefault());
pads.forEach((pad, side) => {
  pad.addEventListener("click", event => {
    if (event.detail === 0) play(side, 0, 0.5, 1 - 0.5 / scale.length);
  });
});

document.addEventListener("keydown", event => {
  if (dialog.open || event.defaultPrevented || event.metaKey || event.altKey || event.ctrlKey || event.isComposing) return;
  if (event.code === "Space" && !event.target.closest("button:not(.pad), a, input")) {
    event.preventDefault();
    if (!event.repeat) toggleMusic();
    return;
  }
  if (event.key === "[" || event.key === "]") {
    if (!event.repeat) changeOctave(event.key === "[" ? -1 : 1);
    return;
  }
  const mapping = keysToSide.get(event.key.toLowerCase());
  if (!mapping || event.repeat) return;
  const [side, index] = mapping;
  const row = prefs.piano ? index : Math.round(index * (scale.length - 1) / 7);
  play(side, row, 0.48, 1 - (row + 0.5) / scale.length);
});

musicButton.addEventListener("click", toggleMusic);
soundButton.addEventListener("click", () => {
  prefs.sound = !prefs.sound;
  soundButton.setAttribute("aria-pressed", String(prefs.sound));
  synth.muteNotes(!prefs.sound);
  save();
});
octaveDown.addEventListener("click", () => changeOctave(-1));
octaveUp.addEventListener("click", () => changeOctave(1));
document.querySelector("#open-settings").addEventListener("click", () => {
  renderSettings();
  dialog.showModal();
});
dialog.addEventListener("click", event => {
  if (event.target !== dialog) return;
  const rect = dialog.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
});
dialog.addEventListener("change", event => {
  const field = event.target;
  if (field.type === "file") return;
  if (field.name === "bank") {
    if (prefs.bank === "clips") {
      clipFields.forEach((clipField, side) => {
        clipField.pendingHit = null;
        synth.clearClip(side);
      });
    }
    prefs.bank = field.value;
    document.querySelector("#clip-settings").hidden = prefs.bank !== "clips";
  }
  if (field.id === "piano") prefs.piano = field.checked;
  if (field.id === "show-grid") prefs.grid = field.checked;
  if (field.id === "snap") {
    prefs.snap = field.checked;
    if (!prefs.snap) {
      synth.pending.length = 0;
      effects.forEach(layer => layer.replaceChildren());
    }
  }
  if (field.id === "tempo") {
    prefs.bpm = Number(field.value);
    if (synth.timer) synth.setTempo(prefs.bpm);
  }
  save();
  renderInstrument();
});
document.querySelector("#tempo").addEventListener("input", event => {
  document.querySelector("#tempo-value").value = event.target.value;
});

clipFields.forEach((field, side) => {
  field.choose.addEventListener("click", () => field.input.click());
  field.clear.addEventListener("click", () => updateClip(side, null));
  field.input.addEventListener("change", () => {
    const file = field.input.files[0];
    field.input.value = "";
    if (file) updateClip(side, file);
  });
  renderClipField(side);
  restoreClip(side);
});
renderSettings();
renderInstrument();
// Touch activation is available on release in browsers that block audio on pointerdown.
for (const type of ["pointerup", "click"]) {
  document.addEventListener(type, event => {
    if ((synth.timer || playing) && synth.context?.state !== "running" && !event.target.closest("#music")) {
      startAudio();
    }
  }, { capture: true, passive: true });
}
startAudio(false);
requestAnimationFrame(frame);
