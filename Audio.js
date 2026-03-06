// ============================================================
// client/js/Audio.js - Sistema de audio 3D con Web Audio API
// ============================================================

class AudioSystem {
  constructor() {
    this.ctx      = null;
    this.enabled  = true;
    this.masterGain = null;
    this.sfxGain    = null;
    this._init();
  }

  _init() {
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.7;
      this.masterGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 1.0;
      this.sfxGain.connect(this.masterGain);
    } catch(e) {
      console.warn('Web Audio API no disponible:', e);
      this.enabled = false;
    }
  }

  _resume() {
    if (this.ctx?.state === 'suspended') this.ctx.resume();
  }

  // ── Síntesis procedural de sonidos ───────────────────────

  playShot(weaponId) {
    if (!this.enabled) return;
    this._resume();
    const params = {
      pistol:  { freq:180, decay:0.15, noise:0.6, gain:0.5  },
      smg:     { freq:220, decay:0.10, noise:0.5, gain:0.45 },
      rifle:   { freq:160, decay:0.18, noise:0.7, gain:0.6  },
      shotgun: { freq:100, decay:0.25, noise:0.9, gain:0.8  },
      sniper:  { freq:130, decay:0.35, noise:0.5, gain:0.9  },
      rpg:     { freq:60,  decay:0.5,  noise:1.0, gain:1.0  },
    }[weaponId] || { freq:180, decay:0.15, noise:0.6, gain:0.5 };

    this._synthesizeGunshot(params);
  }

  _synthesizeGunshot(p) {
    const now = this.ctx.currentTime;

    // Onda principal (boom)
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(p.freq, now);
    osc.frequency.exponentialRampToValueAtTime(p.freq * 0.1, now + p.decay);

    // Ruido blanco
    const bufSize = this.ctx.sampleRate * p.decay;
    const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * p.noise;
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;

    // Filtro para el ruido
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = p.freq * 2;
    filter.Q.value = 0.5;
    noise.connect(filter);

    // Gain envelope
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(p.gain, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + p.decay * 1.5);

    osc.connect(gain);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    osc.start(now);
    osc.stop(now + p.decay * 1.5);
    noise.start(now);
    noise.stop(now + p.decay * 1.5);
  }

  playShot3D(weaponId, distance) {
    // Sonido atenuado por distancia para disparos de otros jugadores
    if (!this.enabled) return;
    this._resume();
    const vol = Math.max(0, 1 - distance / 500);
    if (vol < 0.02) return;

    const p = { freq:140, decay:0.12, noise:0.4, gain: vol * 0.3 };
    this._synthesizeGunshot(p);
  }

  playReload(weaponId) {
    if (!this.enabled) return;
    this._resume();
    const now = this.ctx.currentTime;

    // Clic metálico
    const buf  = this.ctx.createBuffer(1, 512, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < 512; i++) data[i] = (Math.random() * 2 - 1) * (1 - i/512);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.3;
    src.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);

    // Segundo clic al final
    const src2 = this.ctx.createBufferSource();
    src2.buffer = buf;
    const gain2 = this.ctx.createGain();
    gain2.gain.value = 0.25;
    src2.connect(gain2);
    gain2.connect(this.sfxGain);
    src2.start(now + 0.4);
  }

  playHit() {
    if (!this.enabled) return;
    this._resume();
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.frequency.value = 800;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  playPickup() {
    if (!this.enabled) return;
    this._resume();
    const now = this.ctx.currentTime;
    [600, 900].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      osc.frequency.value = f;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.15, now + i*0.08);
      g.gain.exponentialRampToValueAtTime(0.001, now + i*0.08 + 0.1);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + i*0.08);
      osc.stop(now + i*0.08 + 0.1);
    });
  }

  playFootstep(isSprint) {
    if (!this.enabled) return;
    this._resume();
    const now = this.ctx.currentTime;
    const bufSize = Math.floor(this.ctx.sampleRate * 0.05);
    const buf  = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = (Math.random()*2-1) * Math.pow(1-i/bufSize, 2);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type      = 'lowpass';
    filter.frequency.value = 300;

    const gain = this.ctx.createGain();
    gain.gain.value = isSprint ? 0.18 : 0.1;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
  }

  playZoneDamage() {
    if (!this.enabled) return;
    this._resume();
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 60;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.15, now + 0.1);
    gain.gain.linearRampToValueAtTime(0, now + 0.3);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  playExplosion() {
    if (!this.enabled) return;
    this._resume();
    this._synthesizeGunshot({ freq: 50, decay: 0.8, noise: 1.0, gain: 1.0 });
  }

  setVolume(vol) {
    if (this.masterGain) this.masterGain.gain.value = Math.max(0, Math.min(1, vol));
  }
}
