// All sound is made here in the browser: no audio files.
// An original devotional hip-hop beat in Raga Bhairav: a sitar hook, recorded choir (FluidR3 GM, CC BY 3.0), a clean 808, dhol, tabla,
// a conch, an Om pad, a choir and rap claps and hats over a tanpura-style drone, wind that rises with scroll speed,
// a rush of air at each chapter, a deep hit at the end, and a soft tick on the chapter list.
export class Sound {
  constructor() { this.ctx = null; this.on = false; this.onchange = null; this.level = 0.95; this.sec = 0; this.lastSub = 0; }

  // the arrangement follows the chapters: a quiet intro on the hero, the drop when you enter chapter 1
  section(c) {
    const was = this.sec; this.sec = c;
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime;
    if (was === 0 && c >= 1) { this.conchAt(t + 0.05, 0.8); this.impact(t + 0.05); }
    if (c !== was && !this.hasTrack) this.choirS(t + 0.05, this.chordAt(this.bar, 0), 'aa', 0.9, 3);
  }
  impact(t) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(34, t + 0.4);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 0.01); g.gain.setTargetAtTime(0.0001, t + 0.5, 0.4);
    o.connect(g).connect(this.low); o.start(t); o.stop(t + 3);
  }

  start(on) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { this.set(false); return; }
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.01; comp.release.value = 0.2;
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -4; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.1;
    const trim = ctx.createGain(); trim.gain.value = 0.62;
    this.master.connect(trim).connect(comp).connect(lim).connect(ctx.destination);
    this.out = lim;

    // a short buffer of noise, reused for wind and whooshes
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), data = buf.getChannelData(0);
    let b = 0; for (let i = 0; i < len; i++) { b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); data[i] = b * 6; }
    this.noise = buf;

    // a room: a generated reverb tail for the conch, bells and flute
    this.verb = ctx.createConvolver();
    { const L = ctx.sampleRate * 3, ir = ctx.createBuffer(2, L, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < L; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / L, 3.2); }
      this.verb.buffer = ir; }
    const vg = ctx.createGain(); vg.gain.value = 0.32; this.verb.connect(vg).connect(this.master);
    // everything soft ducks under the kick, so the low end punches through
    this.duck = ctx.createGain(); this.duck.connect(this.master);
    // warm saturation for the low end
    this.shaper = ctx.createWaveShaper();
    { const n = 1024, cv = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; cv[i] = Math.tanh(x * 1.3) / Math.tanh(1.3); } this.shaper.curve = cv; this.shaper.oversample = '2x'; }

    // drone: two slightly detuned saws and a sub, through a low-pass filter
    this.drone = ctx.createBiquadFilter(); this.drone.type = 'lowpass'; this.drone.frequency.value = 220; this.drone.Q.value = 3;
    const dg = ctx.createGain(); dg.gain.value = 0.1;
    this.oscs = [73.42, 73.8, 36.71, 110].map((f, i) => {
      const o = ctx.createOscillator(); o.type = i === 2 ? 'sine' : 'sawtooth'; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.value = [0.3, 0.3, 0.8, 0.14][i]; o.connect(g).connect(this.drone); o.start(); return o;
    });
    // a slow tremble on the filter so the drone breathes
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.09; lg.gain.value = 60;
    lfo.connect(lg).connect(this.drone.frequency); lfo.start();
    this.drone.connect(dg).connect(this.duck);

    // Om: three low voices through vowel filters, swelling slowly
    this.padG = ctx.createGain(); this.padG.gain.value = 0.0;
    const f1 = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter(), plp = ctx.createBiquadFilter();
    f1.type = 'bandpass'; f1.frequency.value = 420; f1.Q.value = 5; f2.type = 'bandpass'; f2.frequency.value = 780; f2.Q.value = 6;
    plp.type = 'lowpass'; plp.frequency.value = 1400;
    [73.42, 110.0, 146.83, 73.7].forEach((f, i) => {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = (i - 1.5) * 6;
      const v = ctx.createOscillator(), vgn = ctx.createGain(); v.frequency.value = 4.6 + i * 0.3; vgn.gain.value = 5; v.connect(vgn).connect(o.detune); v.start();
      o.connect(f1); o.connect(f2); o.start();
    });
    f1.connect(plp); f2.connect(plp); plp.connect(this.padG).connect(this.duck);
    const sw = ctx.createOscillator(), swg = ctx.createGain(); sw.frequency.value = 0.06; swg.gain.value = 0.035; sw.connect(swg).connect(this.padG.gain); sw.start();

    // wind: filtered noise whose loudness follows scroll speed
    const wind = ctx.createBufferSource(); wind.buffer = buf; wind.loop = true;
    this.windF = ctx.createBiquadFilter(); this.windF.type = 'bandpass'; this.windF.frequency.value = 500; this.windF.Q.value = 0.8;
    this.windG = ctx.createGain(); this.windG.gain.value = 0.02;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) { const pl = ctx.createOscillator(), pg = ctx.createGain(); pl.frequency.value = 0.13; pg.gain.value = 0.5; pl.connect(pg).connect(pan.pan); pl.start(); }
    wind.connect(this.windF).connect(this.windG);
    (pan ? this.windG.connect(pan) : this.windG).connect(this.duck);
    wind.start();

    // the beat: an original devotional hip-hop loop in Raga Bhairav, written here, no recordings
    this.music = ctx.createGain(); this.music.gain.value = 0.55;
    const shelf = ctx.createBiquadFilter(); shelf.type = 'lowshelf'; shelf.frequency.value = 100; shelf.gain.value = 5;
    this.music.connect(shelf).connect(this.master);
    this.low = ctx.createGain(); this.low.gain.value = 1.0;
    const lowPost = ctx.createGain(); lowPost.gain.value = 0.85;
    const sub = ctx.createBiquadFilter(); sub.type = 'peaking'; sub.frequency.value = 55; sub.Q.value = 1.1; sub.gain.value = 3;   // weight in the sub
    this.low.connect(this.shaper).connect(sub).connect(lowPost).connect(this.music);
    this.prog = 0; this.step = 0; this.bar = 0; this.next = ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 25);
    this.loadTrack();
    this.loadSamples();

    this.set(on);
  }

  // a full song with real vocals, if one is supplied as media/track.mp3, takes over from the built-in beat
  async loadTrack() {
    try {
      const meta = document.querySelector('meta[name="vv-track"]');   // add <meta name="vv-track" content="media/track.mp3"> to use a song file
      if (!meta) return;
      const r = await fetch(meta.content, { cache: 'no-store' });
      if (!r.ok) return;
      const buf = await this.ctx.decodeAudioData(await r.arrayBuffer());
      const src = this.ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const g = this.ctx.createGain(); g.gain.value = 0.9; src.connect(g).connect(this.master);
      src.start(); this.track = src; this.hasTrack = true;
      if (this.padG) this.padG.gain.setTargetAtTime(0, this.ctx.currentTime, 0.5);
    } catch (e) { /* no track: the built-in beat keeps playing */ }
  }

  /* ---------- recorded samples: choir aahs and oohs, sitar (FluidR3 GM, CC BY 3.0) ---------- */
  async loadSamples() {
    const list = {
      choir_aahs: ['D2', 'Eb2', 'G2', 'A2', 'D3', 'Eb3', 'G3', 'A3', 'Bb3', 'D4', 'Eb4', 'Gb4', 'G4'],
      voice_oohs: ['D3', 'Eb3', 'G3', 'A3', 'Bb3', 'D4', 'Gb4', 'G4'],
      sitar: ['D4', 'Eb4', 'Gb4', 'G4', 'A4', 'Bb4', 'Db5', 'D5']
    };
    this.smp = {};
    const jobs = [];
    Object.entries(list).forEach(([inst, notes]) => notes.forEach((n) => jobs.push(
      fetch('media/samples/' + inst + '-' + n + '.mp3').then((r) => r.arrayBuffer()).then((b) => this.ctx.decodeAudioData(b)).then((buf) => { this.smp[inst + ':' + n] = buf; }).catch(() => {})
    )));
    await Promise.all(jobs);
  }
  sample(inst, note, t, gain, dest, fadeIn, hold) {
    const buf = this.smp && this.smp[inst + ':' + note]; if (!buf) return;
    const c = this.ctx, src = c.createBufferSource(), g = c.createGain();
    src.buffer = buf;
    const end = t + Math.min(buf.duration, hold || buf.duration);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + (fadeIn || 0.005));
    if (hold) { g.gain.setValueAtTime(gain, Math.max(t + (fadeIn || 0.005), end - 0.45)); g.gain.exponentialRampToValueAtTime(0.0001, end); }
    src.connect(g); (Array.isArray(dest) ? dest : [dest]).forEach((d) => g.connect(d));
    src.start(t); src.stop(end + 0.05);
  }
  // the choir: every voice of the chord, stacked, into the room; a deep male voice holds the root underneath
  choirS(t, chord, vowel, level, hold) {
    const inst = vowel === 'oo' ? 'voice_oohs' : 'choir_aahs';
    chord.notes.forEach((n) => this.sample(inst, n, t, 0.55 * level, [this.duck, this.verb], 0.35, hold));
    this.sample('choir_aahs', chord.deep, t, 0.75 * level, [this.duck, this.verb], 0.4, hold);
  }

  /* ---------- the beat: 90 BPM, swung, a sitar hook over a choir and a clean 808 ---------- */
  schedule() {
    const ctx = this.ctx; if (!ctx || ctx.state !== 'running' || this.hasTrack) return;
    const s16 = 60 / 90 / 4;
    while (this.next < ctx.currentTime + 0.12) {
      this.play(this.step, this.next);
      this.next += s16 * (this.step % 2 ? 0.86 : 1.14);       // swing: every second sixteenth lands late
      this.step = (this.step + 1) % 16; if (this.step === 0) this.bar++;
    }
  }
  chordAt(bar, st) {
    // D, Eb, G minor, then Eb into D: Raga Bhairav colours
    const C = {
      D: { notes: ['D3', 'A3', 'D4', 'Gb4'], deep: 'D2', root: 36.71 },
      Eb: { notes: ['Eb3', 'Bb3', 'Eb4', 'G4'], deep: 'Eb2', root: 38.89 },
      Gm: { notes: ['G3', 'Bb3', 'D4', 'G4'], deep: 'G2', root: 49.0 }
    };
    const b = bar % 4;
    return b === 0 ? C.D : b === 1 ? C.Eb : b === 2 ? C.Gm : (st < 8 ? C.Eb : C.D);
  }
  chord(bar) { return [146.83, 220.0, 293.66, 369.99]; }       // kept for the synth choir fallback
  play(st, t) {
    const bar = this.bar, b4 = bar % 4, ch = this.chordAt(bar, st);
    const full = this.sec >= 1;
    // the hook: a four-bar sitar line, sparse in the intro
    const HOOK = [
      { 0: 'D4', 3: 'Gb4', 4: 'G4', 6: 'A4', 10: 'Bb4', 11: 'A4', 12: 'G4', 14: 'Gb4' },
      { 0: 'Eb4', 3: 'G4', 4: 'Bb4', 6: 'A4', 8: 'G4', 12: 'Eb4', 14: 'D4' },
      { 0: 'G4', 2: 'Bb4', 3: 'A4', 4: 'G4', 6: 'Gb4', 8: 'G4', 10: 'A4', 12: 'Bb4', 14: 'Db5' },
      { 0: 'D5', 2: 'Db5', 4: 'Bb4', 6: 'A4', 8: 'G4', 10: 'Gb4', 12: 'Eb4', 14: 'D4' }
    ];
    const note = HOOK[b4][st];
    if (note && (full || bar % 2 === 0)) this.sample('sitar', note, t, (st % 4 === 0 ? 1.4 : 1.0) * (full ? 1 : 1.6), [this.music, this.verb]);
    // the choir enters every bar, overlapping the last so it never breaks
    if (st === 0 || (b4 === 3 && st === 8)) this.choirS(t, ch, full ? 'aa' : 'oo', full ? 1 : 1.5, (b4 === 3 ? 8 : 16) * 60 / 90 / 4 + 0.6);
    if (st === 0 && b4 === 0) this.bell(t);

    if (!full) {                                              // intro: a heartbeat and a whisper of tabla
      if (st === 0) { this.kick(t, 0.85); this.sub808(t, ch.root, 0.9); }
      if (st === 10) this.kick(t, 0.55);
      if (st === 6 || st === 14) this.tabla(t, 0);
      return;
    }
    // drums: a head-nod groove
    if (st === 0 || st === 10 || (st === 7 && bar % 2 === 0) || (st === 13 && bar % 2 === 1)) this.kick(t, st === 0 ? 1 : 0.85);
    if (st === 4 || st === 12) { this.snare(t, 1); this.clap(t); }
    if (st === 9) this.snare(t, 0.22);                          // ghost note
    if (st === 15 && b4 === 3) this.snare(t, 0.35);
    if (st % 2 === 0) this.hat(t, [0.09, 0.04, 0.07, 0.04][(st / 2) % 4]);
    if (b4 === 3 && st >= 12) { const d = 60 / 90 / 4 / 3; this.hat(t + d, 0.05); this.hat(t + 2 * d, 0.06); }
    if (st === 6) this.openHat(t);
    if (st === 3 || st === 11) this.tabla(t, st === 11 ? 1 : 0);
    if (bar % 8 === 7 && st >= 12) this.dhol(t, st);
    // clean 808: holds the root, bounces on 7 and 10, slides into the next chord on 14
    const sub = { 0: [ch.root, 1.1], 7: [ch.root, 0.25], 10: [ch.root * 2, 0.3], 14: [this.chordAt(bar + 1, 0).root, 0.45] };
    if (sub[st]) this.sub808(t, sub[st][0], sub[st][1]);
  }
  env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  kick(t, v = 1) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(155, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.08);
    this.env(g, t, 0.002, 1.05 * v, 0.5); o.connect(g).connect(this.low); o.start(t); o.stop(t + 0.7);
    const n = c.createBufferSource(), hp = c.createBiquadFilter(), ng = c.createGain();             // the click
    n.buffer = this.noise; hp.type = 'highpass'; hp.frequency.value = 3000; this.env(ng, t, 0.001, 0.28 * v, 0.015);
    n.connect(hp).connect(ng).connect(this.music); n.start(t, Math.random()); n.stop(t + 0.03);
    this.duck.gain.cancelScheduledValues(t); this.duck.gain.setValueAtTime(0.45, t); this.duck.gain.setTargetAtTime(1, t + 0.03, 0.14);
  }
  sub808(t, f, len) {
    const c = this.ctx, o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), g2 = c.createGain();
    const from = this.lastSub && this.lastSub !== f ? this.lastSub : f * 1.5;
    o.type = 'sine'; o2.type = 'sine';
    o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.09);
    o2.frequency.setValueAtTime(from * 2, t); o2.frequency.exponentialRampToValueAtTime(f * 2, t + 0.09);
    this.lastSub = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 0.008); g.gain.setTargetAtTime(0.0001, t + len * 0.75, len * 0.3);
    g2.gain.value = 0.18;
    o.connect(g); o2.connect(g2).connect(g); g.connect(this.low);
    o.start(t); o2.start(t); o.stop(t + len * 2 + 0.4); o2.stop(t + len * 2 + 0.4);
  }
  choir(t, notes, dur, vowel, level) {
    // a choir: several voices per note, each slightly out of tune with the next, shaped by vowel filters into a big room
    const c = this.ctx;
    const F = vowel === 'oo' ? [[320, 6, 1], [800, 8, 0.45], [2400, 10, 0.12]] : [[730, 6, 1], [1090, 8, 0.6], [2440, 10, 0.25]];
    const bus = c.createGain(), out = c.createGain(), lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 3800;
    F.forEach(([f, q, g]) => { const b = c.createBiquadFilter(), bg = c.createGain(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; bg.gain.value = g; bus.connect(b).connect(bg).connect(lp); });
    lp.connect(out); out.connect(this.duck); out.connect(this.verb); out.connect(this.verb);
    out.gain.setValueAtTime(0.0001, t); out.gain.exponentialRampToValueAtTime(0.3 * level, t + 0.7);
    out.gain.setTargetAtTime(0.0001, t + dur - 0.4, 0.5);
    notes.forEach((f) => [-9, 0, 8].forEach((cents, k) => {
      const o = c.createOscillator(), v = c.createOscillator(), vg = c.createGain(), g = c.createGain();
      o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = cents;
      v.frequency.value = 4.6 + k * 0.45 + Math.random() * 0.3; vg.gain.value = 7; v.connect(vg).connect(o.detune);
      g.gain.value = 0.22; o.connect(g).connect(bus);
      o.start(t); v.start(t); o.stop(t + dur + 2.5); v.stop(t + dur + 2.5);
    }));
  }
  clap(t) {
    // the rap clap: three tight bursts and a short tail
    const c = this.ctx;
    [0, 0.011, 0.024].forEach((d, i) => {
      const n = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
      n.buffer = this.noise; bp.type = 'bandpass'; bp.frequency.value = 1350; bp.Q.value = 1.1;
      this.env(g, t + d, 0.001, i === 2 ? 0.8 : 0.6, i === 2 ? 0.16 : 0.012);
      n.connect(bp).connect(g); g.connect(this.music); if (i === 2) g.connect(this.verb);
      n.start(t + d, Math.random()); n.stop(t + d + 0.25);
    });
  }
  openHat(t) { const c = this.ctx, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); n.buffer = this.noise; f.type = 'highpass'; f.frequency.value = 6500; this.env(g, t, 0.002, 0.22, 0.24); n.connect(f).connect(g).connect(this.music); n.start(t, Math.random()); n.stop(t + 0.32); }
  chant(t, hi) {
    // a short shouted "ha": a voice-like tone through vowel filters, into the room
    const c = this.ctx, o = c.createOscillator(), f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter(), g = c.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(hi ? 196 : 165, t); o.frequency.exponentialRampToValueAtTime(hi ? 175 : 147, t + 0.18);
    f1.type = 'bandpass'; f1.frequency.value = 760; f1.Q.value = 7; f2.type = 'bandpass'; f2.frequency.value = 1250; f2.Q.value = 8;
    this.env(g, t, 0.012, 0.5, 0.22); o.connect(f1); o.connect(f2); f1.connect(g); f2.connect(g); g.connect(this.music); g.connect(this.verb);
    const n = c.createBufferSource(), nf = c.createBiquadFilter(), ng = c.createGain();
    n.buffer = this.noise; nf.type = 'bandpass'; nf.frequency.value = 1800; nf.Q.value = 1.5; this.env(ng, t, 0.005, 0.18, 0.12);
    n.connect(nf).connect(ng).connect(this.music); o.start(t); o.stop(t + 0.4); n.start(t, Math.random()); n.stop(t + 0.2);
  }
  dhol(t, st) {
    const c = this.ctx, low = st % 2 === 0, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(low ? 120 : 210, t); o.frequency.exponentialRampToValueAtTime(low ? 62 : 150, t + 0.12);
    this.env(g, t, 0.002, low ? 0.75 : 0.4, low ? 0.32 : 0.14); o.connect(g).connect(low ? this.low : this.music); o.start(t); o.stop(t + 0.4);
    const n = c.createBufferSource(), bp = c.createBiquadFilter(), ng = c.createGain();
    n.buffer = this.noise; bp.type = 'bandpass'; bp.frequency.value = low ? 700 : 2600; bp.Q.value = 1.2; this.env(ng, t, 0.001, 0.25, 0.05);
    n.connect(bp).connect(ng).connect(this.music); n.start(t, Math.random()); n.stop(t + 0.08);
  }
  conch(delay) { if (this.ctx) this.conchAt(this.ctx.currentTime + (delay || 0), 1); }
  conchAt(t, v) {
    // the shankh: a bent, breathy horn tone with a long room
    const c = this.ctx, o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain();
    const b1 = c.createBiquadFilter(), b2 = c.createBiquadFilter(), mix = c.createGain();
    o.type = 'sawtooth'; o2.type = 'sawtooth';
    o.frequency.setValueAtTime(168, t); o.frequency.exponentialRampToValueAtTime(185, t + 0.45); o.frequency.setTargetAtTime(178, t + 2.2, 0.4);
    o2.frequency.setValueAtTime(337, t); o2.frequency.exponentialRampToValueAtTime(370, t + 0.45); o2.frequency.setTargetAtTime(356, t + 2.2, 0.4);
    const vib = c.createOscillator(), vg = c.createGain(); vib.frequency.value = 5.4; vg.gain.value = 3; vib.connect(vg); vg.connect(o.frequency); vg.connect(o2.frequency);
    b1.type = 'bandpass'; b1.frequency.value = 620; b1.Q.value = 2.5; b2.type = 'bandpass'; b2.frequency.value = 1450; b2.Q.value = 3;
    mix.gain.value = 0.5; o.connect(b1); o2.connect(b2); o.connect(b2); b1.connect(mix); b2.connect(mix);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.55 * v, t + 0.5); g.gain.setTargetAtTime(0.42 * v, t + 0.6, 0.4); g.gain.setTargetAtTime(0.0001, t + 2.6, 0.35);
    mix.connect(g); g.connect(this.master); g.connect(this.verb);
    const br = c.createBufferSource(), bf = c.createBiquadFilter(), bg = c.createGain();
    br.buffer = this.noise; br.loop = true; bf.type = 'bandpass'; bf.frequency.value = 1200; bf.Q.value = 2; bg.gain.setValueAtTime(0.0001, t); bg.gain.exponentialRampToValueAtTime(0.06 * v, t + 0.4); bg.gain.setTargetAtTime(0.0001, t + 2.4, 0.3);
    br.connect(bf).connect(bg).connect(this.master);
    [o, o2, vib, br].forEach((n) => { n.start(t); n.stop(t + 4.2); });
  }
  charge(level) {
    if (!this.ctx || !this.on) return;
    const c = this.ctx, t = c.currentTime;
    if (!this.riser) {                                          // built once: a noise sweep and a climbing saw
      const n = c.createBufferSource(); n.buffer = this.noise; n.loop = true;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.2;
      const o = c.createOscillator(); o.type = 'sawtooth'; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
      const g = c.createGain(); g.gain.value = 0; n.connect(bp).connect(g); o.connect(lp).connect(g); g.connect(this.master); g.connect(this.verb);
      n.start(); o.start(); this.riser = { bp, o, g };
    }
    const r = this.riser;
    r.bp.frequency.setTargetAtTime(220 + level * 3400, t, 0.05);
    r.o.frequency.setTargetAtTime(55 * (1 + level * 2), t, 0.05);
    r.g.gain.setTargetAtTime(level * level * 0.22, t, 0.05);
    if (this.padG) this.padG.gain.setTargetAtTime(0.09 + level * 0.12, t, 0.1);
  }
  leap(power) {
    if (!this.ctx || !this.on) return;
    const c = this.ctx, t = c.currentTime + 0.01;
    this.duck.gain.cancelScheduledValues(t); this.duck.gain.setValueAtTime(0.15, t); this.duck.gain.setTargetAtTime(1, t + 0.3, 0.5);
    // the drop: a long saturated sub and a falling impact
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(33, t + 0.35);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1, t + 0.01); g.gain.setTargetAtTime(0.0001, t + 0.9, 0.6);
    o.connect(g).connect(this.low); o.start(t); o.stop(t + 4);
    const n = c.createBufferSource(), lp = c.createBiquadFilter(), ng = c.createGain();
    n.buffer = this.noise; lp.type = 'lowpass'; lp.frequency.setValueAtTime(5000, t); lp.frequency.exponentialRampToValueAtTime(120, t + 1.2);
    this.env(ng, t, 0.005, 0.9 * power, 1.3); n.connect(lp).connect(ng); ng.connect(this.master); ng.connect(this.verb); n.start(t); n.stop(t + 1.5);
    this.bell(t + 0.05);
    this.conchAt(t + 0.15, 0.5 + power * 0.4);
    this.choirS(t + 0.02, { notes: ['D3', 'A3', 'D4', 'Gb4'], deep: 'D2' }, 'aa', 1.3, 3.1);
  }
  snare(t, v = 1) {
    const c = this.ctx, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    n.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 0.8; this.env(g, t, 0.002, 0.8 * v, 0.2); g.connect(this.verb);
    n.connect(f).connect(g).connect(this.music); n.start(t, Math.random()); n.stop(t + 0.25);
    const o = c.createOscillator(), og = c.createGain(); o.frequency.value = 185; this.env(og, t, 0.002, 0.3 * v, 0.1); o.connect(og).connect(this.music); o.start(t); o.stop(t + 0.15);
  }
  hat(t, v) { const c = this.ctx, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); n.buffer = this.noise; f.type = 'highpass'; f.frequency.value = 7200; this.env(g, t, 0.001, v * 4, 0.045); n.connect(f).connect(g).connect(this.music); n.start(t, Math.random()); n.stop(t + 0.07); }
  tabla(t, low) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(low ? 160 : 620, t); o.frequency.exponentialRampToValueAtTime(low ? 95 : 520, t + (low ? 0.25 : 0.06));
    this.env(g, t, 0.002, low ? 0.4 : 0.22, low ? 0.3 : 0.12); o.connect(g).connect(this.music); o.start(t); o.stop(t + 0.4);
  }
  bassNote(t, f, len) {
    const c = this.ctx, o = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain();
    o.type = 'triangle'; o.frequency.value = f; lp.type = 'lowpass'; lp.frequency.value = 420;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.02); g.gain.setTargetAtTime(0.0001, t + len * 0.6, 0.12);
    o.connect(lp).connect(g).connect(this.music); o.start(t); o.stop(t + len + 0.5);
  }
  bell(t) {
    const c = this.ctx;
    [[587.3, 0.16, 3.2], [587.3 * 2.76, 0.07, 1.8], [587.3 * 5.4, 0.035, 0.9], [587.3 * 1.5, 0.05, 2.4]].forEach(([f, v, d]) => {
      const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; this.env(g, t, 0.003, v, d); o.connect(g); g.connect(this.music); g.connect(this.verb); o.start(t); o.stop(t + d + 0.1);
    });
  }
  flute(t, f, len) {
    const c = this.ctx, o = c.createOscillator(), vib = c.createOscillator(), vg = c.createGain(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(f * 0.97, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.08);
    vib.frequency.value = 5.2; vg.gain.value = f * 0.012; vib.connect(vg).connect(o.frequency);
    const breath = c.createBufferSource(), bf = c.createBiquadFilter(), bg = c.createGain();
    breath.buffer = this.noise; bf.type = 'bandpass'; bf.frequency.value = f * 2; bf.Q.value = 6; this.env(bg, t, 0.05, 0.03, len);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.07); g.gain.setTargetAtTime(0.0001, t + len, 0.15);
    o.connect(g); g.connect(this.music); g.connect(this.verb); breath.connect(bf).connect(bg).connect(this.music);
    o.start(t); vib.start(t); breath.start(t, Math.random()); o.stop(t + len + 0.6); vib.stop(t + len + 0.6); breath.stop(t + len + 0.3);
  }

  set(on) {
    this.on = on;
    if (this.ctx) {
      if (on && this.ctx.state === 'suspended') this.ctx.resume();
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(on ? this.level : 0, t, on ? 0.6 : 0.15);
    }
    if (this.onchange) this.onchange(on);
  }
  toggle() { if (!this.ctx) this.start(true); else this.set(!this.on); }
  pause(hidden) { if (!this.ctx) return; if (hidden) this.ctx.suspend(); else if (this.on) this.ctx.resume(); }

  update(prog, speed) {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime;
    this.prog = prog;
    this.drone.frequency.setTargetAtTime(180 + prog * 500 + speed * 900, t, 0.15);
    this.windF.frequency.setTargetAtTime(380 + speed * 2600, t, 0.12);
    this.windG.gain.setTargetAtTime(0.01 + speed * 0.26, t, 0.1);
    this.music.gain.setTargetAtTime(0.8 + prog * 0.3, t, 0.3);
    if (this.padG && !(this.riser && this.riser.g.gain.value > 0.01)) this.padG.gain.setTargetAtTime(0.02, t, 0.5);
  }

  whoosh(amount) {
    if (!this.ctx || !this.on) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4;
    f.frequency.setValueAtTime(240, t); f.frequency.exponentialRampToValueAtTime(2800 * amount + 400, t + 0.55); f.frequency.exponentialRampToValueAtTime(300, t + 1.4);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5 * amount, t + 0.45); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
    src.connect(f).connect(g).connect(this.master); src.start(t, Math.random()); src.stop(t + 1.6);
  }

  hit() {
    if (!this.ctx || !this.on) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.35;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.6);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 2.3);
  }

  tick() {
    if (!this.ctx || !this.on) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 1900;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.07);
  }
}
