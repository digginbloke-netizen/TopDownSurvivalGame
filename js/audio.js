// Tiny procedural sound engine (WebAudio). No audio files needed.
(function () {
  let ctx = null, master = null, noiseBuf = null, muted = false;

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.45;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp); comp.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  function noise(dur, freq, q, vol, type, when, pan) {
    const t = ctx.currentTime + (when || 0);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter();
    f.type = type || 'lowpass'; f.frequency.value = freq; f.Q.value = q || 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g);
    out(g, pan);
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
  }

  function tone(freq, dur, vol, type, when, slide, pan) {
    const t = ctx.currentTime + (when || 0);
    const o = ctx.createOscillator();
    o.type = type || 'square'; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); out(g, pan);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function out(node, pan) {
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
      node.connect(p); p.connect(master);
    } else node.connect(master);
  }

  // vol: 0..1 distance attenuation computed by caller; pan -1..1
  function play(name, vol, pan) {
    if (!ctx || muted) return;
    vol = vol === undefined ? 1 : vol;
    if (vol < 0.02) return;
    switch (name) {
      case 'pistol':
        noise(0.12, 2600, 1, 0.55 * vol, 'lowpass', 0, pan); tone(180, 0.06, 0.18 * vol, 'square', 0, 60, pan); break;
      case 'smg':
        noise(0.09, 3200, 1, 0.45 * vol, 'lowpass', 0, pan); tone(140, 0.05, 0.15 * vol, 'square', 0, 50, pan); break;
      case 'assault':
        noise(0.14, 2400, 1, 0.6 * vol, 'lowpass', 0, pan); tone(110, 0.08, 0.22 * vol, 'sawtooth', 0, 40, pan); break;
      case 'rifle':
        noise(0.35, 1800, 0.8, 0.9 * vol, 'lowpass', 0, pan); noise(0.06, 5000, 1, 0.4 * vol, 'highpass', 0, pan);
        tone(90, 0.18, 0.3 * vol, 'sawtooth', 0, 35, pan); break;
      case 'tankgun':
        noise(0.9, 700, 0.8, 1.0 * vol, 'lowpass', 0, pan); tone(60, 0.5, 0.5 * vol, 'sawtooth', 0, 25, pan); break;
      case 'explosion':
        noise(1.2, 500, 0.6, 1.0 * vol, 'lowpass', 0, pan); noise(0.25, 2500, 0.6, 0.5 * vol, 'lowpass', 0, pan);
        tone(55, 0.7, 0.5 * vol, 'sine', 0, 25, pan); break;
      case 'distant':
        noise(1.6, 220, 0.5, 0.35 * vol, 'lowpass', 0, pan); break;
      case 'bolt':
        tone(1400, 0.03, 0.12 * vol, 'square', 0.0); tone(900, 0.03, 0.12 * vol, 'square', 0.12); break;
      case 'reload':
        tone(700, 0.04, 0.15 * vol, 'square', 0); tone(500, 0.05, 0.15 * vol, 'square', 0.18); break;
      case 'reloadDone':
        tone(1100, 0.04, 0.15 * vol, 'square', 0); tone(1500, 0.04, 0.12 * vol, 'square', 0.06); break;
      case 'empty':
        tone(1800, 0.02, 0.12 * vol, 'square'); break;
      case 'hit':
        noise(0.08, 900, 1, 0.35 * vol, 'bandpass', 0, pan); break;
      case 'hurt':
        noise(0.15, 600, 1, 0.6 * vol, 'lowpass'); tone(160, 0.15, 0.25 * vol, 'sawtooth', 0, 90); break;
      case 'ricochet':
        tone(2200 + Math.random() * 1500, 0.18, 0.06 * vol, 'sine', 0, 900, pan); break;
      case 'pickup':
        tone(660, 0.07, 0.15 * vol, 'triangle'); tone(990, 0.1, 0.15 * vol, 'triangle', 0.07); break;
      case 'throw':
        noise(0.12, 1200, 2, 0.25 * vol, 'bandpass'); break;
      case 'clank':
        tone(2500, 0.05, 0.08 * vol, 'triangle', 0, 0, pan); tone(3300, 0.05, 0.05 * vol, 'triangle', 0.03, 0, pan); break;
      case 'whistle':
        tone(1800, 1.0, 0.07 * vol, 'sine', 0, 500, pan); break;
      case 'wave':
        tone(220, 0.5, 0.18, 'sawtooth', 0, 0); tone(330, 0.5, 0.15, 'sawtooth', 0.15, 0); tone(440, 0.8, 0.15, 'sawtooth', 0.3, 0); break;
      case 'trenchwhistle':
        for (let i = 0; i < 3; i++) { tone(2350, 0.16, 0.12 * vol, 'sine', i * 0.2, 2250); tone(2900, 0.05, 0.05 * vol, 'square', i * 0.2 + 0.08, 2800); }
        tone(2350, 0.6, 0.12 * vol, 'sine', 0.62, 2300); break;
      case 'engine':
        noise(0.4, 160, 0.8, 0.25 * vol, 'lowpass', 0, pan); break;
    }
  }

  // spoken line through the browser's speech engine, if it has one
  function say(text) {
    if (muted || !window.speechSynthesis) return;
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.pitch = 0.6; u.rate = 0.92; u.volume = 1;
      const v = speechSynthesis.getVoices().find((x) => /en[-_]GB/i.test(x.lang) && /male|daniel|george|arthur/i.test(x.name));
      if (v) u.voice = v;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch (e) { /* no speech engine */ }
  }

  window.SFX = {
    init, play, say,
    toggleMute() { muted = !muted; return muted; },
    get muted() { return muted; },
  };
})();
