// ============================================================
// server/Player.js - Estado del jugador (lado servidor)
// ============================================================
class Player {
  constructor(id, name) {
    this.id       = id;
    this.name     = name || `Player_${id.slice(0, 4).toUpperCase()}`;
    this.position = { x: (Math.random()-0.5)*800, y: 2, z: (Math.random()-0.5)*800 };
    this.rotation = { y: 0, x: 0 };
    this.health   = 100;
    this.shield   = 0;
    this.alive    = true;
    this.kills    = 0;
    this.placement = 0;
    this.lastShotTime  = 0;
    this.lastMoveTime  = Date.now();
    this.lastPosition  = { ...this.position };
    this.speedViolations = 0;

    // Arma inicial
    this.weapon = {
      id: 'pistol',
      ammo: 12,
      reserve: 60,
      reloading: false,
      reloadStart: 0
    };

    this.items     = [];  // ['healthpack', 'shield', ...]
    this.grenades  = 1;
    this.team      = null;
  }

  /* ── Daño ── */
  applyDamage(amount, sourceId) {
    if (!this.alive || amount <= 0) return 0;

    let dmg = amount;

    // Escudo absorbe primero
    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, dmg);
      this.shield -= absorbed;
      dmg         -= absorbed;
    }

    this.health = Math.max(0, this.health - dmg);
    if (this.health <= 0) this.alive = false;

    return amount;
  }

  heal(amount)     { this.health = Math.min(100, this.health + amount); }
  addShield(amt)   { this.shield = Math.min(100, this.shield + amt); }

  /* ── Anti-cheat básico: validar velocidad ── */
  validateMove(newPos, dt) {
    const MAX_SPEED = 30; // unidades/s (sprint ~20 + tolerancia de red)
    const dx = newPos.x - this.position.x;
    const dz = newPos.z - this.position.z;
    const dist = Math.sqrt(dx*dx + dz*dz);
    const speed = dist / Math.max(dt, 0.016);

    if (speed > MAX_SPEED) {
      this.speedViolations++;
      return false;
    }
    return true;
  }

  /* ── Datos públicos enviados a otros jugadores ── */
  toPublic() {
    return {
      id:       this.id,
      name:     this.name,
      position: this.position,
      rotation: this.rotation,
      health:   this.health,
      shield:   this.shield,
      alive:    this.alive,
      kills:    this.kills,
      weapon:   this.weapon.id,
      grenades: this.grenades
    };
  }
}

module.exports = Player;
