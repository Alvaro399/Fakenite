// ============================================================
// client/js/HUD.js - Gestor del HUD y UI del juego
// ============================================================

class HUD {
  constructor() {
    this.$ = id => document.getElementById(id);

    // Referencias cacheadas
    this.els = {
      hud:            this.$('hud'),
      health:         this.$('val-health'),
      shield:         this.$('val-shield'),
      barHealth:      this.$('bar-health'),
      barShield:      this.$('bar-shield'),
      ammoMag:        this.$('hud-ammo-mag'),
      ammoRes:        this.$('hud-ammo-res'),
      weaponName:     this.$('hud-weapon-name'),
      reloadBar:      this.$('hud-reload-bar'),
      reloadFill:     this.$('hud-reload-fill'),
      grenades:       this.$('hud-grenade-count'),
      zoneStatus:     this.$('hud-zone-status'),
      zoneTimer:      this.$('hud-zone-timer'),
      barZone:        this.$('bar-zone'),
      playersAlive:   this.$('hud-players-count'),
      killFeed:       this.$('kill-feed'),
      zoneDmgVig:     this.$('zone-damage-vignette'),
      damageIndicator:this.$('damage-indicator'),
      killNotif:      this.$('kill-notification'),
      killNotifName:  this.$('kill-notif-name'),
      pickupPrompt:   this.$('pickup-prompt'),
      pickupName:     this.$('pickup-name'),
      crosshair:      this.$('crosshair'),
      hitmarker:      this.$('hitmarker'),
      dmgNumbers:     this.$('damage-numbers'),
      minimap:        this.$('minimap'),
    };

    this.minimapCtx = this.els.minimap.getContext('2d');
    this.minimapSize = 180;

    this.killNotifTimer = null;
    this.hitmarkerTimer = null;

    this._myPlayerId = null;
  }

  setPlayerId(id) { this._myPlayerId = id; }

  show()  { this.els.hud.classList.remove('hidden'); }
  hide()  { this.els.hud.classList.add('hidden'); }

  // ── Vida y escudo ────────────────────────────────────────
  updateHealth(health, shield) {
    const h = Math.round(Math.max(0, health));
    const s = Math.round(Math.max(0, shield));

    this.els.health.textContent    = h;
    this.els.shield.textContent    = s;
    this.els.barHealth.style.width = `${h}%`;
    this.els.barShield.style.width = `${s}%`;

    // Color de salud baja
    const hColor = h < 25 ? '#ff4444' : h < 50 ? '#ffaa00' : 'var(--health)';
    this.els.barHealth.style.background = hColor;
    this.els.health.style.color = hColor;
  }

  // ── Munición ─────────────────────────────────────────────
  updateAmmo(ammo, reserve, weaponName, isReloading) {
    this.els.ammoMag.textContent  = ammo;
    this.els.ammoRes.textContent  = reserve;
    this.els.weaponName.textContent = weaponName || '';

    // Rojo al quedarse sin balas
    this.els.ammoMag.className = 'ammo-mag' + (ammo <= 3 ? ' low' : '');

    // Barra de recarga
    if (isReloading) {
      this.els.reloadBar.classList.remove('hidden');
    } else {
      this.els.reloadBar.classList.add('hidden');
    }
  }

  // ── Progreso de recarga ──────────────────────────────────
  updateReload(progress) {
    this.els.reloadFill.style.width = `${progress * 100}%`;
  }

  // ── Granadas ─────────────────────────────────────────────
  updateGrenades(count) {
    this.els.grenades.textContent = count;
  }

  // ── Zona segura ──────────────────────────────────────────
  updateZone(zoneState) {
    if (!zoneState) return;
    const t = zoneState.timeRemaining;
    const mm = Math.floor(t / 60).toString().padStart(2, '0');
    const ss = Math.floor(t % 60).toString().padStart(2, '0');
    this.els.zoneTimer.textContent = `${mm}:${ss}`;

    if (zoneState.isWaiting) {
      this.els.zoneStatus.textContent = `FASE ${(zoneState.phaseIndex || 0) + 1} → en ${Math.ceil(t)}s`;
      this.els.zoneStatus.style.color = 'var(--zone-blue)';
    } else if (zoneState.isShrinking) {
      this.els.zoneStatus.textContent = '⚠ ZONA CERRANDO';
      this.els.zoneStatus.style.color = '#ff8800';
    } else {
      this.els.zoneStatus.textContent = 'Zona estable';
    }

    // Barra de progreso del radio
    const maxRadius = 800;
    const pct = (zoneState.currentRadius / maxRadius) * 100;
    this.els.barZone.style.width = `${pct}%`;
  }

  // ── Flash de daño de zona ─────────────────────────────────
  showZoneDamage(active) {
    if (active) this.els.zoneDmgVig.classList.remove('hidden');
    else        this.els.zoneDmgVig.classList.add('hidden');
  }

  // ── Jugadores vivos ───────────────────────────────────────
  updatePlayersAlive(n) {
    this.els.playersAlive.textContent = n;
  }

  // ── Kill feed ─────────────────────────────────────────────
  addKillFeed(killer, victim, weapon, isMe) {
    const icons = { pistol:'🔫', smg:'🔫', rifle:'🔫', shotgun:'💥', sniper:'🎯', rpg:'🚀', zone:'☠' };
    const icon  = icons[weapon] || '🔫';

    const el = document.createElement('div');
    el.className = 'kill-entry' + (isMe ? ' mine' : '');
    el.innerHTML = `<span class="kill-killer">${killer}</span><span class="kill-icon">${icon}</span><span class="kill-victim">${victim}</span>`;
    this.els.killFeed.prepend(el);

    // Máximo 5 entradas
    while (this.els.killFeed.children.length > 5) {
      this.els.killFeed.removeChild(this.els.killFeed.lastChild);
    }

    // Auto-eliminar tras 5 segundos
    setTimeout(() => el.remove(), 5000);
  }

  // ── Flash de recibir daño ─────────────────────────────────
  showDamageFlash() {
    const el = document.createElement('div');
    el.className = 'damage-flash';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 250);
  }

  // ── Indicador de dirección de daño ───────────────────────
  showDamageDirection(fromWorldDir) {
    // Convertir dirección 3D a ángulo 2D en pantalla
    const angle = Math.atan2(fromWorldDir.x, fromWorldDir.z) * (180 / Math.PI);
    const el = document.createElement('div');
    el.className = 'dmg-dir';
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;
    const r  = Math.min(cx, cy) * 0.35;
    const rad = (angle - 90) * Math.PI / 180;
    el.style.left   = `${cx + Math.cos(rad) * r - 30}px`;
    el.style.top    = `${cy + Math.sin(rad) * r - 30}px`;
    el.style.transform = `rotate(${angle}deg)`;
    this.els.damageIndicator.appendChild(el);
    setTimeout(() => el.remove(), 1000);
  }

  // ── Hitmarker ─────────────────────────────────────────────
  showHitmarker(isHeadshot) {
    clearTimeout(this.hitmarkerTimer);
    this.els.hitmarker.classList.remove('hidden');
    this.els.hitmarker.className = 'hitmarker' + (isHeadshot ? ' headshot' : '');
    this.hitmarkerTimer = setTimeout(() => {
      this.els.hitmarker.classList.add('hidden');
    }, 200);
  }

  // ── Crosshair ─────────────────────────────────────────────
  setCrosshairSpread(active) {
    if (active) this.els.crosshair.classList.add('spread');
    else        this.els.crosshair.classList.remove('spread');
  }

  setCrosshairVisible(v) {
    this.els.crosshair.style.opacity = v ? '1' : '0';
  }

  // ── Número de daño flotante ───────────────────────────────
  spawnDamageNumber(damage, screenX, screenY, isHeadshot) {
    const el = document.createElement('div');
    el.className = 'dmg-number' + (isHeadshot ? ' headshot' : damage >= 50 ? ' critical' : '');
    el.textContent = isHeadshot ? `${Math.round(damage)} HS!` : Math.round(damage);
    el.style.left = `${screenX + (Math.random()-0.5)*40}px`;
    el.style.top  = `${screenY}px`;
    this.els.dmgNumbers.appendChild(el);
    setTimeout(() => el.remove(), 1200);
  }

  // ── Kill notification ─────────────────────────────────────
  showKillNotification(victimName) {
    clearTimeout(this.killNotifTimer);
    this.els.killNotifName.textContent = victimName;
    this.els.killNotif.classList.remove('hidden');
    this.killNotifTimer = setTimeout(() => {
      this.els.killNotif.classList.add('hidden');
    }, 3000);
  }

  // ── Prompt de recoger objeto ──────────────────────────────
  showPickupPrompt(name) {
    this.els.pickupPrompt.classList.remove('hidden');
    this.els.pickupName.textContent = name;
  }

  hidePickupPrompt() {
    this.els.pickupPrompt.classList.add('hidden');
  }

  // ── Minimap ───────────────────────────────────────────────
  updateMinimap(playerPos, zoneCenter, zoneRadius, remotePlayers) {
    const ctx  = this.minimapCtx;
    const size = this.minimapSize;
    const scale = size / 1600; // mapa = 2000 unidades, minimap = 180px → ~8px/100u
    const cx = size / 2, cy = size / 2;

    ctx.clearRect(0, 0, size, size);

    // Fondo circular oscuro
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, size/2, 0, Math.PI*2);
    ctx.clip();
    ctx.fillStyle = 'rgba(0,8,16,0.85)';
    ctx.fillRect(0, 0, size, size);

    // Terreno muy básico (cuadrículas)
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 0.5;
    for (let i = 0; i < size; i += 18) {
      ctx.beginPath(); ctx.moveTo(i,0); ctx.lineTo(i,size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0,i); ctx.lineTo(size,i); ctx.stroke();
    }

    // Zona actual (relleno azul translúcido)
    const zCX = cx + zoneCenter.x * scale;
    const zCY = cy + zoneCenter.z * scale;
    const zR  = zoneRadius * scale;
    ctx.beginPath();
    ctx.arc(zCX, zCY, zR, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0,150,255,0.8)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = 'rgba(0,100,200,0.06)';
    ctx.fill();

    // Jugadores remotos (puntos rojos)
    if (remotePlayers) {
      for (const [id, rp] of remotePlayers) {
        if (!rp.alive) continue;
        const px = cx + rp.currentPos.x * scale;
        const py = cy + rp.currentPos.z * scale;
        ctx.beginPath();
        ctx.arc(px, py, 2.5, 0, Math.PI*2);
        ctx.fillStyle = 'rgba(255,80,80,0.9)';
        ctx.fill();
      }
    }

    // Jugador local (triángulo amarillo orientado)
    const px = cx + playerPos.x * scale;
    const py = cy + playerPos.z * scale;
    ctx.beginPath();
    ctx.arc(px, py, 4, 0, Math.PI*2);
    ctx.fillStyle = 'var(--accent)';
    ctx.fill();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.restore();

    // Borde del minimap
    ctx.beginPath();
    ctx.arc(cx, cy, size/2 - 1, 0, Math.PI*2);
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // ── Pantallas ─────────────────────────────────────────────
  showEliminated(killerName, kills, damage) {
    this.$('screen-eliminated').classList.remove('hidden');
    this.$('screen-eliminated').style.display = 'flex';
    this.$('elim-killer').textContent = killerName;
    this.$('elim-stats').innerHTML = `
      <div class="elim-stat-row">Eliminaciones: <span>${kills}</span></div>
      <div class="elim-stat-row">Daño causado: <span>${Math.round(damage)}</span></div>
    `;
  }

  showEndScreen(winner, allStats) {
    this.$('screen-end').style.display = 'flex';
    this.$('end-title').textContent = winner?.id === this._myPlayerId ? '🏆 ¡VICTORIA ROYALE!' : 'FIN DE PARTIDA';
    this.$('end-winner').textContent = winner ? `Ganador: ${winner.name}` : '';

    const sorted = [...allStats].sort((a,b) => (a.placement||99) - (b.placement||99));
    this.$('end-stats-list').innerHTML = sorted.slice(0,10).map((p,i) => `
      <div class="end-stat-row">
        <span class="rank">#${p.placement || i+1}</span>
        <span class="pname">${p.name}</span>
        <span class="stat">${p.kills} kills</span>
      </div>
    `).join('');
  }
}
