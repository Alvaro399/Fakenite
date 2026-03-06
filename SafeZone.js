// ============================================================
// server/SafeZone.js - Lógica de la zona segura
// ============================================================

const PHASES = [
  { wait: 60,  shrink: 45, targetRadius: 400, dps: 1  },  // Fase 0: 800→400
  { wait: 45,  shrink: 35, targetRadius: 220, dps: 3  },  // Fase 1
  { wait: 35,  shrink: 25, targetRadius: 110, dps: 7  },  // Fase 2
  { wait: 25,  shrink: 20, targetRadius: 50,  dps: 15 },  // Fase 3
  { wait: 15,  shrink: 15, targetRadius: 15,  dps: 30 },  // Fase 4 - Final
];

class SafeZone {
  constructor() {
    this.currentRadius = 800;   // radio inicial
    this.targetRadius  = 800;
    this.currentCenter = { x: 0, z: 0 };
    this.targetCenter  = { x: 0, z: 0 };

    this.phaseIndex  = -1;  // -1 = no iniciado
    this.isShrinking = false;
    this.isWaiting   = false;
    this.started     = false;

    this.shrinkProgress = 0;   // 0-1
    this.phaseTimer     = 0;   // segundos
    this.phaseDuration  = 0;

    // Para interpolación
    this._startRadius = 800;
    this._startCenter = { x: 0, z: 0 };
  }

  start() {
    this.started = true;
    this.phaseIndex = 0;
    this._beginWait();
  }

  _beginWait() {
    const phase = PHASES[this.phaseIndex];
    this.isWaiting   = true;
    this.isShrinking = false;
    this.phaseTimer  = 0;
    this.phaseDuration = phase.wait;

    // Calcular nuevo centro con anticipación (para mostrar en HUD)
    this.targetRadius = phase.targetRadius;
    this.targetCenter = this._calcNewCenter(phase.targetRadius);
  }

  _beginShrink() {
    this.isWaiting    = false;
    this.isShrinking  = true;
    this.shrinkProgress = 0;
    this.phaseTimer   = 0;
    this.phaseDuration = PHASES[this.phaseIndex].shrink;
    this._startRadius = this.currentRadius;
    this._startCenter = { ...this.currentCenter };
  }

  // Calcula un nuevo centro que quepa dentro del círculo actual
  _calcNewCenter(newRadius) {
    const maxOffset = Math.max(0, this.currentRadius - newRadius) * 0.55;
    const angle  = Math.random() * Math.PI * 2;
    const offset = Math.random() * maxOffset;
    return {
      x: this.currentCenter.x + Math.cos(angle) * offset,
      z: this.currentCenter.z + Math.sin(angle) * offset
    };
  }

  // Llamado cada tick del servidor (dt en segundos)
  update(dt) {
    if (!this.started) return;

    this.phaseTimer += dt;

    if (this.isWaiting) {
      if (this.phaseTimer >= this.phaseDuration) {
        this._beginShrink();
      }
    } else if (this.isShrinking) {
      this.shrinkProgress = Math.min(1, this.phaseTimer / this.phaseDuration);

      // Ease in-out cubic
      const t = this.shrinkProgress;
      const smooth = t < 0.5 ? 4*t*t*t : 1 - Math.pow(-2*t+2, 3)/2;

      this.currentRadius = this._lerp(this._startRadius, this.targetRadius, smooth);
      this.currentCenter.x = this._lerp(this._startCenter.x, this.targetCenter.x, smooth);
      this.currentCenter.z = this._lerp(this._startCenter.z, this.targetCenter.z, smooth);

      if (this.shrinkProgress >= 1) {
        this.currentRadius = this.targetRadius;
        this.currentCenter = { ...this.targetCenter };
        this.isShrinking   = false;

        // Avanzar a la siguiente fase
        this.phaseIndex++;
        if (this.phaseIndex < PHASES.length) {
          this._beginWait();
        }
        // else: zona completamente cerrada
      }
    }
  }

  _lerp(a, b, t) { return a + (b - a) * t; }

  isInside(x, z) {
    const dx = x - this.currentCenter.x;
    const dz = z - this.currentCenter.z;
    return Math.sqrt(dx*dx + dz*dz) <= this.currentRadius;
  }

  getDistanceOutside(x, z) {
    const dx = x - this.currentCenter.x;
    const dz = z - this.currentCenter.z;
    return Math.max(0, Math.sqrt(dx*dx + dz*dz) - this.currentRadius);
  }

  getCurrentDPS() {
    if (!this.started || this.phaseIndex < 0) return 0;
    const idx = Math.min(this.phaseIndex, PHASES.length - 1);
    return PHASES[idx].dps;
  }

  getTimeRemaining() {
    return Math.max(0, this.phaseDuration - this.phaseTimer);
  }

  getState() {
    return {
      currentRadius:  this.currentRadius,
      targetRadius:   this.targetRadius,
      currentCenter:  this.currentCenter,
      targetCenter:   this.targetCenter,
      phaseIndex:     this.phaseIndex,
      isShrinking:    this.isShrinking,
      isWaiting:      this.isWaiting,
      timeRemaining:  this.getTimeRemaining(),
      phaseDuration:  this.phaseDuration,
      shrinkProgress: this.shrinkProgress,
      currentDPS:     this.getCurrentDPS()
    };
  }
}

module.exports = SafeZone;
