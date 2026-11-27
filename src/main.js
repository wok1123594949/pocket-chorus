"use strict";

const pitchNames = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const scales = { free: [0, 2, 4, 7, 9, 12, 14, 16, 19, 21], piano: [0, 2, 4, 5, 7, 9, 11, 12] };
const banks = {
  critters: { labels: ["呜 · WOO", "呱 · KWA"], syllables: ["呜", "呱"] },
  space: { labels: ["啵 · BLIP", "嘀 · BEEP"], syllables: ["啵", "嘀"] },
  bells: { labels: ["当 · DONG", "叮 · DING"], syllables: ["当", "叮"] }
};
const defaults = { octave: 4, bank: "critters", piano: false, grid: false, snap: true, sound: true, bpm: 128 };
const storageKey = "pocket-chorus.preferences.v2";
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const noteName = midi => pitchNames[midi % 12] + (Math.floor(midi / 12) - 1);
const prefs = getPreferences();
const stage = document.querySelector("#stage");
const effects = document.querySelector("#effects");
const effectContext = effects.getContext("2d");
const pads = [...stage.querySelectorAll(".pad")];
const portraitCanvases = pads.map(pad => pad.querySelector(".portrait"));
const portraitContexts = portraitCanvases.map(canvas => canvas.getContext("2d"));
const grids = pads.map(pad => pad.querySelector(".grid"));
const noteLabels = pads.map(pad => pad.querySelector(".note"));
const timbres = [document.querySelector("#left-timbre"), document.querySelector("#right-timbre")];
const beatLights = [...document.querySelectorAll(".beat-lights i")];
const dialog = document.querySelector("#settings");
const musicButton = document.querySelector("#music");
const soundButton = document.querySelector("#sound");
const octaveDown = document.querySelector("#oct-down");
const octaveUp = document.querySelector("#oct-up");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const synth = new ChorusAudio();
const hits = pads.map(() => ({ at: -Infinity, x: 0.5, y: 0.5, row: -1 }));
const bursts = [];
const cues = pads.map(() => null);
const fingers = new Map();
const keyboard = ["asdfghjk", "qweruiop"];
const keysToSide = new Map(keyboard.flatMap((row, side) => [...row].map((key, index) => [key, [side, index]])));
let playing = false;
let choseAccompaniment = false;
let lastBeat = -2;
let scale;
let portraitSizes = [];
let effectSize;

function getPreferences() {
  try {
    const current = localStorage.getItem(storageKey);
    const saved = JSON.parse(current || localStorage.getItem("pocket-chorus.preferences.v1")) || {};
    const savedBpm = !current && saved.bpm === 104 ? defaults.bpm : saved.bpm;
    return {
      octave: [3, 4, 5, 6].includes(saved.octave) ? saved.octave : defaults.octave,
      bank: Object.hasOwn(banks, saved.bank) ? saved.bank : defaults.bank,
      bpm: Number.isInteger(savedBpm) ? clamp(savedBpm, 72, 152) : defaults.bpm,
      piano: saved.piano === true,
      grid: saved.grid === true,
      snap: current ? saved.snap !== false : defaults.snap,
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
  pads.forEach((pad, side) => {
    timbres[side].textContent = banks[prefs.bank].labels[side];
    hits[side].row = -1;
    grids[side].replaceChildren(...[...scale].reverse().map(semitones => {
      const row = document.createElement("i");
      row.textContent = noteName(tonic + semitones);
      return row;
    }));
  });
}

function resizeCanvas(canvas, context) {
  const { width, height } = canvas.getBoundingClientRect();
  const density = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(width * density);
  canvas.height = Math.round(height * density);
  context.setTransform(density, 0, 0, density, 0, 0);
  return { width, height };
}

function resize() {
  portraitSizes = portraitCanvases.map((canvas, side) => resizeCanvas(canvas, portraitContexts[side]));
  effectSize = resizeCanvas(effects, effectContext);
  bursts.length = 0;
}

function play(side, row, x, y) {
  const note = {
    side, x, y, gesture: performance.now(),
    midi: (prefs.octave + 1) * 12 + scale[row],
    bank: prefs.bank,
    audible: prefs.sound
  };
  if (!synth.startClock(prefs.bpm)) {
    drawHit(note, performance.now());
    return;
  }
  if (!choseAccompaniment) {
    choseAccompaniment = true;
    setAccompaniment(true);
  }
  if (prefs.snap) cues[side] = { at: note.gesture, x, y };
  synth.queueVoice(note, prefs.snap);
  if (!prefs.snap) drawHit(note, performance.now());
}

function drawHit({ side, midi, x, y, bank, gesture }, at) {
  if (hits[side].row >= 0) grids[side].children[hits[side].row]?.classList.remove("hit");
  const gridIndex = scale.indexOf(midi - (prefs.octave + 1) * 12);
  const gridRow = gridIndex >= 0 ? scale.length - gridIndex - 1 : -1;
  if (gridRow >= 0) grids[side].children[gridRow].classList.add("hit");
  hits[side] = { at, x, y, row: gridRow };
  if (cues[side]?.at === gesture) cues[side] = null;
  pads[side].classList.add("singing");
  noteLabels[side].textContent = noteName(midi);
  addBurst(side, x, y, at, banks[bank].syllables[side]);
}

function addBurst(side, x, y, at, glyph) {
  if (reducedMotion.matches) return;
  const padBox = pads[side].getBoundingClientRect();
  const stageBox = stage.getBoundingClientRect();
  const px = padBox.left - stageBox.left + x * padBox.width;
  const py = padBox.top - stageBox.top + y * padBox.height;
  bursts.push({
    at, x: px, y: py, side, glyph,
    size: 29 + Math.random() * 15,
    angle: (Math.random() - 0.5) * 0.32,
    phase: Math.random() * Math.PI * 2
  });
  if (bursts.length > 36) bursts.shift();
}

function paintBursts(now) {
  const ctx = effectContext;
  ctx.clearRect(0, 0, effectSize.width, effectSize.height);
  while (bursts.length && now - bursts[0].at >= 610) bursts.shift();
  cues.forEach((cue, side) => {
    if (!cue || reducedMotion.matches) return;
    const age = (now - cue.at) / 245;
    if (age >= 1) return;
    const pad = pads[side];
    const x = pad.offsetLeft + cue.x * pad.clientWidth;
    const y = cue.y * pad.clientHeight;
    ctx.save();
    ctx.globalAlpha = (1 - age) * 0.9;
    ctx.strokeStyle = side ? "#174937" : "#63332b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 11 + 13 * age, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  });
  for (const burst of bursts) {
    const t = clamp((now - burst.at) / 610, 0, 1);
    const ease = 1 - (1 - t) ** 2;
    const outline = burst.side ? "#20483d" : "#552832";
    const fill = burst.side ? "#f5ffe1" : "#fff3cb";
    ctx.save();
    ctx.translate(burst.x, burst.y);
    ctx.strokeStyle = fill;
    ctx.lineWidth = 3 * (1 - t) + 0.5;
    ctx.globalAlpha = 0.85 * (1 - t);
    ctx.beginPath();
    ctx.arc(0, 0, 8 + ease * 70, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 4 + ease * 47, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 7; i++) {
      const angle = burst.phase + i / 7 * Math.PI * 2;
      const distance = 18 + ease * (52 + (i % 3) * 10);
      ellipse(ctx, Math.cos(angle) * distance, Math.sin(angle) * distance, 2 + (i % 3) - t, 2, i % 2 ? outline : fill);
    }
    const textX = clamp(burst.x, 24, effectSize.width - 24) - burst.x;
    const textY = clamp(burst.y - 17 - ease * 35, 25, effectSize.height - 25) - burst.y;
    ctx.translate(textX, textY);
    ctx.rotate(burst.angle);
    ctx.globalAlpha = Math.min(1, (1 - t) * 2.8);
    ctx.font = "900 " + burst.size + "px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.fillStyle = fill;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 4;
    ctx.strokeText(burst.glyph, 0, 0);
    ctx.fillText(burst.glyph, 0, 0);
    ctx.restore();
  }
}

function frame(now) {
  const clock = synth.outputTime();
  while (synth.committed.length && synth.committed[0].at <= clock + 0.004) {
    drawHit(synth.committed.shift(), now);
  }
  const position = (clock - (synth.firstStep || 0)) / (60 / prefs.bpm);
  const pulse = playing && position >= 0 ? (1 - position % 1) ** 3 : 0;
  pads.forEach((pad, side) => {
    const elapsed = now - hits[side].at;
    if (elapsed > 310 && pad.classList.contains("singing")) {
      pad.classList.remove("singing");
      if (hits[side].row >= 0) grids[side].children[hits[side].row]?.classList.remove("hit");
    }
    const { width, height } = portraitSizes[side];
    drawPortrait(portraitContexts[side], side, width, height, now, hits[side], pulse, reducedMotion.matches);
  });
  paintBursts(now);
  const beat = playing && position >= 0 ? Math.floor(position) % 4 : -1;
  if (beat !== lastBeat) {
    beatLights.forEach((light, index) => light.classList.toggle("current", index === beat));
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
  if (!synth.startClock(prefs.bpm)) return;
  choseAccompaniment = true;
  setAccompaniment(!playing);
}

function changeOctave(delta) {
  prefs.octave = clamp(prefs.octave + delta, 3, 6);
  save();
  renderInstrument();
}

stage.addEventListener("pointerdown", event => {
  if (event.button !== 0 || !event.target.closest(".pad")) return;
  event.preventDefault();
  const track = {};
  fingers.set(event.pointerId, track);
  stage.setPointerCapture(event.pointerId);
  pointerNote(event, track, true);
});
stage.addEventListener("pointermove", event => {
  const track = fingers.get(event.pointerId);
  if (track) pointerNote(event, track);
});
for (const end of ["pointerup", "pointercancel", "lostpointercapture"]) {
  stage.addEventListener(end, event => fingers.delete(event.pointerId));
}
stage.addEventListener("contextmenu", event => event.preventDefault());
pads.forEach((pad, side) => {
  pad.addEventListener("click", event => {
    if (event.detail === 0) play(side, 0, 0.5, 1 - 0.5 / scale.length);
  });
});

document.addEventListener("keydown", event => {
  if (dialog.open || event.defaultPrevented || event.metaKey || event.altKey || event.ctrlKey || event.isComposing) return;
  if (event.code === "Space" && !event.target.closest("button, a, input")) {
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
  if (field.name === "bank") prefs.bank = field.value;
  if (field.id === "piano") prefs.piano = field.checked;
  if (field.id === "show-grid") prefs.grid = field.checked;
  if (field.id === "snap") {
    prefs.snap = field.checked;
    if (!prefs.snap) {
      synth.pending.length = 0;
      cues.fill(null);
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

renderSettings();
renderInstrument();
resize();
new ResizeObserver(resize).observe(stage);
requestAnimationFrame(frame);
