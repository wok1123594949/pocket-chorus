"use strict";

class ChorusAudio {
  constructor() {
    this.samples = new Map();
    this.bpm = 128;
    this.pending = [];
    this.committed = [];
    this.lastVoiceSlot = -1;
  }

  unlock(resume) {
    if (!this.context) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      try {
        this.context = new AudioContext();
      } catch {
        return false;
      }
      const context = this.context;
      this.notes = context.createGain();
      this.music = context.createGain();
      this.music.gain.value = 0;
      const compressor = context.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.ratio.value = 6;
      this.notes.connect(compressor);
      this.music.connect(compressor);
      compressor.connect(context.destination);
      this.noise = this.makeBuffer(0.25, t => (Math.random() * 2 - 1) * Math.exp(-t * 9));
    }
    if (resume && this.context.state !== "running") this.context.resume().catch(() => {});
    return true;
  }

  makeBuffer(duration, wave) {
    const sampleRate = 24000;
    const buffer = this.context.createBuffer(1, Math.ceil(duration * sampleRate), sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = wave(i / sampleRate);
    return buffer;
  }

  sample(bank, side) {
    const key = bank + side;
    if (this.samples.has(key)) return this.samples.get(key);
    const tau = Math.PI * 2;
    const root = 261.626;
    let buffer;
    if (bank === "critters") {
      const formants = side === 0 ? [450, 1030, 2380] : [690, 1480, 2540];
      const harmonics = Array.from({ length: 14 }, (_, index) => {
        const harmonic = index + 1;
        const hz = harmonic * root;
        const resonance = formants.reduce((sum, peak, band) => {
          const width = 155 + band * 115;
          return sum + Math.exp(-0.5 * ((hz - peak) / width) ** 2) / (1 + band * 0.7);
        }, 0);
        return (0.19 + resonance) / harmonic ** 0.72;
      });
      buffer = this.makeBuffer(side === 0 ? 0.27 : 0.21, time => {
        const bent = root * time + (side === 0 ? 1.1 : 2.7) * (1 - Math.exp(-time * 25));
        const phase = tau * bent + 0.10 * Math.sin(tau * 18 * time);
        const voice = harmonics.reduce((sum, gain, index) => sum + gain * Math.sin((index + 1) * phase), 0);
        const envelope = Math.min(1, time * 113) * Math.exp(-time * (side === 0 ? 13 : 20));
        const rasp = (Math.random() * 2 - 1) * Math.exp(-time * 55) * (side === 0 ? 0.08 : 0.20);
        return Math.tanh(voice * 0.65 + rasp) * envelope;
      });
    } else if (bank === "space") {
      buffer = this.makeBuffer(0.32, t => {
        const phase = tau * root * t + (side ? 2.1 : 4.1) * Math.sin(tau * root * (side ? 2.01 : 0.5) * t) * Math.exp(-t * 12);
        const flutter = side ? 0.68 + 0.32 * Math.cos(tau * 26 * t) : 1;
        return Math.sin(phase) * Math.min(t * 125, 1) * Math.exp(-t * 13) * flutter * 0.7;
      });
    } else {
      const partials = side ? [1, 2.48, 4.14, 5.81] : [1, 2, 3.01, 4.17];
      buffer = this.makeBuffer(0.43, t => {
        const bell = partials.reduce((sum, ratio, index) => {
          return sum + Math.sin(tau * root * ratio * t) * Math.exp(-t * (9 + index * 5)) / (1 + index * 1.3);
        }, 0);
        return bell * Math.min(t * 270, 1) * 0.48;
      });
    }
    this.samples.set(key, buffer);
    return buffer;
  }

  queueVoice(note, snap) {
    if (note.audible) this.sample(note.bank, note.side);
    if (!snap) {
      if (note.audible) this.voice(note, this.context.currentTime);
      return;
    }
    const existing = this.pending.findIndex(queued => queued.side === note.side);
    if (existing === -1) this.pending.push(note);
    else this.pending[existing] = note;
    this.commitInputs(this.context.currentTime);
  }

  commitInputs(now) {
    if (!this.pending.length) return;
    const eighth = 30 / this.bpm;
    const nextOpenSlot = Math.ceil((now + 0.012 - this.firstStep) / eighth);
    const slot = Math.max(0, nextOpenSlot, this.lastVoiceSlot + 1);
    const at = this.firstStep + slot * eighth;
    if (at > now + 0.056) return;
    const note = this.pending.shift();
    this.lastVoiceSlot = slot;
    if (note.audible) this.voice(note, at);
    this.committed.push({ ...note, at });
    if (this.committed.length > 8) this.committed.shift();
  }

  voice({ bank, side, midi }, at) {
    const ctx = this.context;
    const source = ctx.createBufferSource();
    source.buffer = this.sample(bank, side);
    source.playbackRate.value = 2 ** ((midi - 60) / 12);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.62, at);
    const length = Math.min(0.202, 27 / this.bpm);
    gain.gain.setValueAtTime(0.62, at + length - 0.048);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    source.connect(gain);
    if (ctx.createStereoPanner) {
      const pan = ctx.createStereoPanner();
      pan.pan.value = side ? 0.21 : -0.21;
      gain.connect(pan).connect(this.notes);
    } else {
      gain.connect(this.notes);
    }
    source.start(at);
    source.stop(at + length + 0.004);
  }

  muteNotes(muted) {
    if (this.context) this.notes.gain.setTargetAtTime(muted ? 0 : 1, this.context.currentTime, 0.008);
  }

  setMusic(audible) {
    if (this.context) this.music.gain.setTargetAtTime(audible ? 0.73 : 0, this.context.currentTime, 0.015);
  }

  startClock(bpm, resume = true) {
    if (!this.unlock(resume)) return false;
    if (!this.timer && (resume || this.context.state === "running")) {
      this.setTempo(bpm);
      this.timer = setInterval(() => this.schedule(), 15);
      this.schedule();
    }
    return true;
  }

  setTempo(bpm) {
    this.bpm = bpm;
    this.step = 0;
    this.firstStep = this.context.currentTime + 0.048;
    this.nextStep = this.firstStep;
    this.lastVoiceSlot = -1;
    this.pending.length = 0;
    this.committed.length = 0;
  }

  outputTime() {
    if (!this.context) return 0;
    const stamp = this.context.getOutputTimestamp?.();
    if (!stamp?.performanceTime) return this.context.currentTime;
    return Math.min(this.context.currentTime, stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000);
  }

  schedule() {
    const now = this.context.currentTime;
    const interval = 15 / this.bpm;
    if (this.nextStep < now + 0.003) {
      const skipped = Math.ceil((now + 0.003 - this.nextStep) / interval);
      this.step += skipped;
      this.nextStep += skipped * interval;
    }
    while (this.nextStep < now + 0.084) {
      this.scheduleStep(this.step, this.nextStep);
      this.step++;
      this.nextStep += interval;
    }
    this.commitInputs(now);
  }

  scheduleStep(step, at) {
    const beat = step % 16;
    const bar = Math.floor(step / 16) % 4;
    const bass = [48, 45, 41, 43][bar];
    const chord = [[0, 7, 9, 16], [0, 7, 10, 15], [0, 7, 11, 14], [0, 7, 12, 14]][bar];

    if (beat % 4 === 0) {
      this.tone("sine", 156, 42, at, 0.153, beat === 0 ? 0.61 : 0.5);
      this.percussion("highpass", 1750, at, 0.016, 0.052);
    }
    if (beat === 4 || beat === 12) {
      this.percussion("bandpass", 1820, at, 0.135, 0.29);
      this.percussion("highpass", 3100, at + 0.016, 0.098, 0.11);
      this.tone("triangle", 185, 112, at, 0.069, 0.10);
    }
    if (beat % 2 === 0 || beat % 4 === 3) {
      const upbeat = beat % 4 === 2;
      this.percussion("highpass", 7900, at, upbeat ? 0.095 : 0.035, upbeat ? 0.16 : 0.064);
    }
    if (beat % 4 === 2 || beat === 15) {
      const hz = this.frequency(bass + (beat === 10 || beat === 15 ? 12 : 0));
      this.tone("triangle", hz, hz, at, beat === 15 ? 0.084 : 0.154, 0.25);
      this.tone("sine", hz / 2, hz / 2, at, 0.143, 0.20);
    }
    if (beat === 2 || beat === 6 || beat === 14) {
      chord.forEach((note, index) => {
        const hz = this.frequency(bass + 12 + note);
        this.tone(index === 0 ? "triangle" : "sine", hz, hz, at, 0.14, 0.064);
      });
    }
  }

  frequency(midi) {
    return 440 * 2 ** ((midi - 69) / 12);
  }

  tone(type, from, to, at, length, volume) {
    const oscillator = this.context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, at);
    if (from !== to) oscillator.frequency.exponentialRampToValueAtTime(to, at + length * 0.65);
    this.emitBeat(oscillator, at, length, volume);
  }

  percussion(type, frequency, at, length, volume) {
    const source = this.context.createBufferSource();
    source.buffer = this.noise;
    const filter = this.context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    this.emitBeat(source, at, length, volume, filter);
  }

  emitBeat(source, at, length, volume, filter) {
    const envelope = this.context.createGain();
    envelope.gain.setValueAtTime(0.0001, at);
    envelope.gain.exponentialRampToValueAtTime(volume, at + 0.007);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + length);
    if (filter) source.connect(filter).connect(envelope);
    else source.connect(envelope);
    envelope.connect(this.music);
    source.start(at);
    source.stop(at + length + 0.002);
  }
}
