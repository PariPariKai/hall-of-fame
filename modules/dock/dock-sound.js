// Стыковка: весь звук синтезируется в браузере, файлов нет. Голос компьютера — русский голос Windows или браузера.
export function makeSound(volume = 0.8) {
  let ac = null, master, out, hum, humGain, noiseBuf, padGain, muted = false, beepAt = 0, radioAt = 12, voice = null;
  const now = () => ac.currentTime;

  function start() {
    if (ac) { ac.resume(); return; }
    ac = new AudioContext();
    master = ac.createGain(); master.gain.value = muted ? 0 : volume;
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; master.connect(comp).connect(ac.destination);
    out = ac.createGain(); out.connect(master);
    const n = ac.sampleRate * 3; noiseBuf = ac.createBuffer(1, n, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); let b = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b = (b + 0.03 * w) / 1.03; d[i] = w * 0.25 + b * 4; }

    // гул корабля
    humGain = ac.createGain(); humGain.gain.value = 0; humGain.connect(out);
    const ns = ac.createBufferSource(); ns.buffer = noiseBuf; ns.loop = true; hum = ac.createBiquadFilter(); hum.type = 'lowpass'; hum.frequency.value = 160; ns.connect(hum).connect(humGain); ns.start();
    [48, 72.4, 96.5].forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = i ? 'sine' : 'triangle'; o.frequency.value = f; g.gain.value = 0.16 / (i + 1); o.connect(g).connect(humGain); o.start(); });
    humGain.gain.linearRampToValueAtTime(0.3, now() + 3);

    // тихая музыка: четыре аккорда по кругу
    padGain = ac.createGain(); padGain.gain.value = 0; const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 620; lp.Q.value = 0.6;
    const echo = ac.createDelay(1); echo.delayTime.value = 0.52; const fb = ac.createGain(); fb.gain.value = 0.42; lp.connect(padGain).connect(out); padGain.connect(echo); echo.connect(fb).connect(echo); fb.connect(out);
    padGain.gain.linearRampToValueAtTime(0.11, now() + 8);
    const CHORDS = [[110, 164.8, 220, 261.6, 329.6], [87.3, 130.8, 220, 261.6, 349.2], [130.8, 196, 246.9, 329.6, 392], [98, 146.8, 196, 293.7, 329.6]];
    const voices = CHORDS[0].map((f, i) => [-5, 5].map(det => { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det + i; g.gain.value = 0.2; o.connect(g).connect(lp); o.start(); return o; }));
    let k = 0; setInterval(() => { k = (k + 1) % CHORDS.length; voices.forEach((pair, i) => pair.forEach(o => o.frequency.setTargetAtTime(CHORDS[k][i], now(), 0.9))); }, 9000);
  }

  // шум через фильтр: толчки, удары, шипение
  function noise({ type = 'bandpass', from = 800, to = from, q = 1, gain = 0.3, attack = 0.01, len = 0.4, pan = 0, when = 0 }) {
    if (!ac) return; const t = now() + when, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), p = ac.createStereoPanner();
    s.buffer = noiseBuf; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0005, t + len); p.pan.value = pan;
    s.connect(f).connect(g).connect(p).connect(out); s.start(t, Math.random() * 2, len + 0.1);
  }
  function tone(freq, { to = freq, len = 0.15, gain = 0.15, type = 'sine', when = 0, attack = 0.005 } = {}) {
    if (!ac) return; const t = now() + when, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0005, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.05);
  }
  // далёкие переговоры: слов не разобрать, но в эфире кто-то есть
  function radio() {
    tone(2525, { len: 0.22, gain: 0.03 }); let w = 0.35; const words = 5 + Math.floor(Math.random() * 8);
    for (let i = 0; i < words; i++) { const len = 0.07 + Math.random() * 0.15, f = 110 + Math.random() * 50; [1, 5 + Math.random() * 4, 14 + Math.random() * 6].forEach((m, j) => tone(f * m, { to: f * m * (0.85 + Math.random() * 0.3), len, gain: 0.028 / (j + 1), type: 'square', when: w })); w += len + (Math.random() < 0.25 ? 0.18 : 0.02); }
    noise({ from: 1800, q: 0.8, gain: 0.03, attack: 0.05, len: w + 0.1 }); tone(2475, { len: 0.22, gain: 0.03, when: w + 0.1 });
  }

  const fx = {
    push(cmd, k = 1) { noise({ from: cmd === 'plus' ? 320 : 1500, to: cmd === 'plus' ? 700 : 480, q: 0.7, gain: 0.1 + 0.14 * k, attack: 0.02, len: 0.55, pan: { left: 0.7, right: -0.7 }[cmd] || 0 }); },
    join() { tone(660, { len: 0.12, gain: 0.05 }); tone(990, { len: 0.16, gain: 0.05, when: 0.09 }); },
    alarm() { [0, 0.34, 0.68].forEach(w => { tone(740, { len: 0.16, gain: 0.11, type: 'square', when: w }); tone(560, { len: 0.16, gain: 0.11, type: 'square', when: w + 0.17 }); }); },
    whoosh(sec, pan) { noise({ from: 200, to: 1700, q: 1.6, gain: 0.34, attack: sec * 0.92, len: sec + 0.08, pan: pan * 0.8 }); },
    hit() { noise({ type: 'lowpass', from: 900, to: 60, gain: 0.9, len: 0.8 }); tone(82, { to: 36, len: 0.7, gain: 0.5, type: 'triangle' }); [430, 713, 1190].forEach(f => tone(f, { len: 0.9, gain: 0.05 })); },
    off() { tone(420, { to: 40, len: 1.1, gain: 0.2, type: 'sawtooth' }); },
    on() { tone(60, { to: 480, len: 0.7, gain: 0.12, type: 'sawtooth' }); },
    dock() { noise({ type: 'lowpass', from: 1400, to: 50, gain: 1, len: 1.1 }); tone(64, { to: 40, len: 1.2, gain: 0.6, type: 'triangle' }); [0.9, 1.25, 1.6].forEach(w => { noise({ type: 'bandpass', from: 2200, to: 300, gain: 0.4, len: 0.16, when: w }); tone(150, { to: 70, len: 0.2, gain: 0.3, type: 'triangle', when: w }); }); noise({ type: 'highpass', from: 3000, to: 5200, gain: 0.16, attack: 0.3, len: 3.2, when: 2 }); },
    win() { [[261.6, 0], [329.6, 0.16], [392, 0.32], [523.3, 0.48], [659.3, 0.9], [784, 0.9]].forEach(([f, w]) => { tone(f, { len: 2.4, gain: 0.12, type: 'triangle', when: w }); tone(f * 2, { len: 1.5, gain: 0.03, when: w }); }); },
    boom() { noise({ type: 'lowpass', from: 2600, to: 40, gain: 1.6, len: 3.4, attack: 0.005 }); noise({ type: 'bandpass', from: 500, to: 90, gain: 0.9, len: 1.8 }); tone(58, { to: 24, len: 2.6, gain: 0.9, type: 'triangle' }); },
    static(sec) { noise({ type: 'highpass', from: 900, to: 1400, gain: 0.16, attack: 0.05, len: sec }); },
  };

  function pickVoice() { const ru = speechSynthesis.getVoices().filter(v => /^ru/i.test(v.lang)); voice = ru.find(v => /google/i.test(v.name)) || ru[0] || null; }
  if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.addEventListener?.('voiceschanged', pickVoice); }

  return {
    start, fx,
    get on() { return !!ac && !muted; },
    toggle() { muted = !muted; if (ac) master.gain.setTargetAtTime(muted ? 0 : volume, now(), 0.05); if (muted) window.speechSynthesis?.cancel(); return !muted; },
    say(text, urgent) {
      if (!ac || muted || !voice) return;
      if (speechSynthesis.speaking && !urgent) return;
      if (urgent) speechSynthesis.cancel();
      tone(1240, { len: 0.07, gain: 0.07 });
      const u = new SpeechSynthesisUtterance(text); u.voice = voice; u.lang = voice.lang; u.rate = 1.02; u.pitch = 0.75; u.volume = Math.min(1, volume); speechSynthesis.speak(u);
    },
    tick(dt, { flying = false, z = 999, speed = 0, dark = false }) {
      if (!ac) return;
      hum.frequency.setTargetAtTime(130 + speed * 26, now(), 0.4); humGain.gain.setTargetAtTime(dark ? 0.07 : 0.24 + speed * 0.016, now(), 0.3);
      if (flying && z < 260 && !dark) { beepAt -= dt; if (beepAt <= 0) { tone(z < 60 ? 1320 : 990, { len: 0.07, gain: 0.07 }); beepAt = 0.16 + z / 170; } }
      radioAt -= dt; if (radioAt <= 0) { radio(); radioAt = 24 + Math.random() * 26; }
    },
  };
}
