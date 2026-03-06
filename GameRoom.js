// ============================================================
// server/GameRoom.js - Sala de juego con toda la lógica
// ============================================================
const Player      = require('./Player');
const SafeZone    = require('./SafeZone');
const LootManager = require('./LootManager');

const TICK_RATE      = 20;   // Hz del servidor
const TICK_MS        = 1000 / TICK_RATE;
const MAX_PLAYERS    = 100;
const MIN_TO_START   = 2;
const LOBBY_WAIT     = 15;   // segundos en lobby
const ZONE_START     = 60;   // segundos hasta primera zona

class GameRoom {
  constructor(io) {
    this.io       = io;
    this.players  = new Map();
    this.safeZone = new SafeZone();
    this.loot     = new LootManager();

    this.phase    = 'lobby';  // lobby | countdown | playing | ended
    this.lobbyTimer   = LOBBY_WAIT;
    this.zoneTimer    = ZONE_START;
    this.matchStarted = false;
    this.lastTick     = Date.now();
    this.matchId      = Date.now();
    this.killFeed     = [];

    this._startLoop();
  }

  // ── Conexión de jugador ──────────────────────────────────
  addPlayer(socketId, playerName) {
    const p = new Player(socketId, playerName);
    // Spread spawn aleatorio en círculo
    const angle = Math.random() * Math.PI * 2;
    const r = 50 + Math.random() * 200;
    p.position = {
      x: Math.cos(angle) * r,
      y: 2,
      z: Math.sin(angle) * r
    };
    this.players.set(socketId, p);

    // Enviar estado inicial al jugador
    const socket = this.io.sockets.sockets.get(socketId);
    if (socket) {
      socket.emit('game:init', {
        playerId:     socketId,
        playerName:   p.name,
        allPlayers:   this._getPublicPlayers(),
        loot:         this.loot.getAll(),
        zone:         this.safeZone.getState(),
        phase:        this.phase,
        weapons:      this.loot.getAllWeaponDefs()
      });
    }

    this._broadcast('player:joined', {
      player: p.toPublic(),
      count:  this.players.size
    });

    console.log(`[+] ${p.name} conectado. Total: ${this.players.size}`);
  }

  removePlayer(socketId) {
    const p = this.players.get(socketId);
    if (!p) return;
    this.players.delete(socketId);
    this._broadcast('player:left', { id: socketId, count: this.players.size });
    console.log(`[-] ${p.name} desconectado. Total: ${this.players.size}`);

    if (this.phase === 'playing') this._checkWinCondition();
  }

  // ── Movimiento ──────────────────────────────────────────
  handleMove(socketId, data) {
    const p = this.players.get(socketId);
    if (!p || !p.alive) return;

    const now = Date.now();
    const dt  = (now - p.lastMoveTime) / 1000;
    p.lastMoveTime = now;

    // Anti-cheat de velocidad básico
    if (!p.validateMove(data.position, dt)) {
      // Corregir posición al servidor
      const socket = this.io.sockets.sockets.get(socketId);
      if (socket) socket.emit('player:correct', { position: p.position });
      return;
    }

    p.position = data.position;
    p.rotation = data.rotation;

    // Broadcast a todos EXCEPTO al emisor (ya tiene predicción local)
    this.io.sockets.sockets.get(socketId)?.broadcast.emit('player:moved', {
      id:       socketId,
      position: p.position,
      rotation: p.rotation
    });
  }

  // ── Disparo ─────────────────────────────────────────────
  handleShoot(socketId, data) {
    const shooter = this.players.get(socketId);
    if (!shooter || !shooter.alive) return;
    if (this.phase !== 'playing') return;

    const wDef = this.loot.getWeaponDef(shooter.weapon.id);
    if (!wDef) return;

    // Rate limiting por arma
    const now = Date.now();
    if (now - shooter.lastShotTime < wDef.fireRate * 0.85) return; // 15% tolerancia
    shooter.lastShotTime = now;

    // Verificar munición
    if (shooter.weapon.ammo <= 0) {
      const socket = this.io.sockets.sockets.get(socketId);
      if (socket) socket.emit('weapon:empty');
      return;
    }
    shooter.weapon.ammo--;

    // Reproducir sonido/efecto para todos
    this._broadcast('shot:fired', {
      shooterId: socketId,
      origin:    data.origin,
      direction: data.direction,
      weaponId:  shooter.weapon.id
    });

    // Raycast simple en servidor
    if (data.hit && data.hit.playerId) {
      const target = this.players.get(data.hit.playerId);
      if (!target || !target.alive) return;

      // Validar que el objetivo existe y está en rango aproximado
      const dist = this._dist3D(shooter.position, target.position);
      if (dist > wDef.range * 1.3) return; // Tolerancia de lag

      // Calcular daño
      const isHeadshot = data.hit.bone === 'head';
      let dmg = wDef.damage * (isHeadshot ? 2.0 : 1.0);

      // Caída de daño por distancia
      if (dist > wDef.range * 0.5) {
        const falloff = 1 - ((dist - wDef.range*0.5) / (wDef.range*0.5));
        dmg *= Math.max(0.3, falloff);
      }

      // Escopeta: dividir daño entre perdigones
      if (wDef.pellets) dmg = dmg * (data.hit.pelletsHit || 1) / wDef.pellets * 2;

      const actual = target.applyDamage(Math.round(dmg), socketId);
      shooter.damage += actual;

      // Notificar al atacante (número de daño)
      const shooterSocket = this.io.sockets.sockets.get(socketId);
      if (shooterSocket) {
        shooterSocket.emit('hit:confirmed', {
          targetId:   data.hit.playerId,
          damage:     actual,
          isHeadshot: isHeadshot,
          targetDead: !target.alive
        });
      }

      // Notificar al golpeado
      const targetSocket = this.io.sockets.sockets.get(data.hit.playerId);
      if (targetSocket) {
        targetSocket.emit('hit:received', {
          damage:    actual,
          fromDir:   { x: shooter.position.x - target.position.x, z: shooter.position.z - target.position.z },
          health:    target.health,
          shield:    target.shield
        });
      }

      if (!target.alive) this._handleKill(socketId, data.hit.playerId);
    }

    // Auto-reload al vaciar
    if (shooter.weapon.ammo <= 0 && shooter.weapon.reserve > 0) {
      this._triggerReload(socketId);
    }
  }

  // ── Explosivo ────────────────────────────────────────────
  handleGrenade(socketId, data) {
    const p = this.players.get(socketId);
    if (!p || !p.alive || p.grenades <= 0) return;
    p.grenades--;

    this._broadcast('grenade:explode', {
      position:  data.position,
      throwerId: socketId
    });

    // Daño en área
    for (const [pid, target] of this.players) {
      if (!target.alive) continue;
      const dist = this._dist3D(data.position, target.position);
      if (dist < 10) {
        const dmg = Math.round(120 * (1 - dist/10));
        target.applyDamage(dmg, socketId);
        if (!target.alive) this._handleKill(socketId, pid);
      }
    }
  }

  // ── Reload ───────────────────────────────────────────────
  handleReload(socketId) {
    this._triggerReload(socketId);
  }

  _triggerReload(socketId) {
    const p = this.players.get(socketId);
    if (!p || p.weapon.reloading || p.weapon.reserve <= 0) return;
    if (p.weapon.ammo >= this.loot.getWeaponDef(p.weapon.id)?.magSize) return;

    const wDef = this.loot.getWeaponDef(p.weapon.id);
    if (!wDef) return;

    p.weapon.reloading  = true;
    p.weapon.reloadStart = Date.now();

    const socket = this.io.sockets.sockets.get(socketId);
    if (socket) socket.emit('weapon:reloading', { time: wDef.reload });

    setTimeout(() => {
      if (!this.players.has(socketId)) return;
      const needed  = wDef.magSize - p.weapon.ammo;
      const toAdd   = Math.min(needed, p.weapon.reserve);
      p.weapon.ammo   += toAdd;
      p.weapon.reserve -= toAdd;
      p.weapon.reloading = false;

      const s = this.io.sockets.sockets.get(socketId);
      if (s) s.emit('weapon:reloaded', { ammo: p.weapon.ammo, reserve: p.weapon.reserve });
    }, wDef.reload * 1000);
  }

  // ── Recoger loot ─────────────────────────────────────────
  handlePickup(socketId, itemId) {
    const p    = this.players.get(socketId);
    const item = this.loot.getById(itemId);
    if (!p || !p.alive || !item) return;

    const dist = this._dist3D(p.position, item.position);
    if (dist > 5) return; // Demasiado lejos

    let picked = false;

    if (item.type === 'weapon') {
      // Asignar arma al jugador
      p.weapon = {
        id:        item.weaponId,
        ammo:      item.ammo,
        reserve:   item.reserve,
        reloading: false
      };
      picked = true;

    } else if (item.type === 'heal') {
      if (p.health < 100) {
        p.heal(item.value);
        picked = true;
      }
    } else if (item.type === 'shield') {
      if (p.shield < 100) {
        p.addShield(item.value);
        picked = true;
      }
    } else if (item.type === 'grenade') {
      p.grenades = Math.min(5, p.grenades + 1);
      picked = true;
    } else if (item.type === 'ammo') {
      if (p.weapon.id === item.weapon) {
        p.weapon.reserve = Math.min(999, p.weapon.reserve + item.amount);
        picked = true;
      }
    }

    if (picked) {
      this.loot.remove(itemId);
      this._broadcast('loot:removed', { id: itemId });

      const socket = this.io.sockets.sockets.get(socketId);
      if (socket) {
        socket.emit('player:stats', {
          health:  p.health,
          shield:  p.shield,
          weapon:  p.weapon,
          grenades: p.grenades
        });
      }
    }
  }

  // ── Kill ─────────────────────────────────────────────────
  _handleKill(killerId, victimId) {
    const killer = this.players.get(killerId);
    const victim = this.players.get(victimId);
    if (!victim) return;

    victim.placement = this._getAlivePlayers().length + 1;

    if (killer) {
      killer.kills++;
      const ks = this.io.sockets.sockets.get(killerId);
      if (ks) ks.emit('kill:confirmed', { victim: victim.name, totalKills: killer.kills });
    }

    const entry = {
      killer: killer?.name || 'Zona',
      victim: victim.name,
      weapon: killer?.weapon?.id || 'zone',
      time:   Date.now()
    };
    this.killFeed.unshift(entry);
    if (this.killFeed.length > 10) this.killFeed.pop();

    // Notificar al eliminado
    const vs = this.io.sockets.sockets.get(victimId);
    if (vs) vs.emit('player:eliminated', { killerName: killer?.name || 'Zona', placement: victim.placement });

    this._broadcast('kill:feed', entry);
    this._checkWinCondition();
  }

  // ── Condición de victoria ─────────────────────────────────
  _checkWinCondition() {
    if (this.phase !== 'playing') return;
    const alive = this._getAlivePlayers();
    if (alive.length <= 1) {
      this.phase = 'ended';
      const winner = alive[0];
      if (winner) winner.placement = 1;

      this._broadcast('match:ended', {
        winner:    winner ? { id: winner.id, name: winner.name, kills: winner.kills } : null,
        allStats:  this._getPublicPlayers()
      });
      console.log(`[MATCH] Fin. Ganador: ${winner?.name || 'Nadie'}`);

      // Resetear después de 15s
      setTimeout(() => this._resetMatch(), 15000);
    }
  }

  _resetMatch() {
    this.safeZone    = new SafeZone();
    this.loot        = new LootManager();
    this.phase       = 'lobby';
    this.lobbyTimer  = LOBBY_WAIT;
    this.zoneTimer   = ZONE_START;
    this.matchStarted = false;
    this.killFeed    = [];
    this.matchId     = Date.now();

    // Revivir y reposicionar a todos
    for (const [id, p] of this.players) {
      const angle = Math.random() * Math.PI * 2;
      const r = 50 + Math.random() * 200;
      p.position = { x: Math.cos(angle) * r, y: 2, z: Math.sin(angle) * r };
      p.health = 100; p.shield = 0; p.alive = true;
      p.kills = 0; p.damage = 0; p.grenades = 1;
      p.weapon = { id:'pistol', ammo:12, reserve:60, reloading:false };
    }

    this._broadcast('match:reset', {
      loot:    this.loot.getAll(),
      zone:    this.safeZone.getState(),
      players: this._getPublicPlayers(),
      phase:   this.phase
    });
  }

  // ── Game loop ─────────────────────────────────────────────
  _startLoop() {
    setInterval(() => this._tick(), TICK_MS);
  }

  _tick() {
    const now = Date.now();
    const dt  = (now - this.lastTick) / 1000;
    this.lastTick = now;

    if (this.phase === 'lobby') {
      this.lobbyTimer -= dt;
      if (this.players.size >= MIN_TO_START && this.lobbyTimer <= 0) {
        this._startMatch();
      }
      // Broadcast contador cada segundo aprox
      if (Math.floor((this.lobbyTimer + dt) * 2) !== Math.floor(this.lobbyTimer * 2)) {
        this._broadcast('lobby:timer', {
          time:    Math.max(0, Math.ceil(this.lobbyTimer)),
          players: this.players.size,
          needed:  MIN_TO_START
        });
      }
    }

    if (this.phase === 'playing') {
      // Iniciar zona después del delay
      if (!this.safeZone.started) {
        this.zoneTimer -= dt;
        if (this.zoneTimer <= 0) this.safeZone.start();
      }

      // Actualizar zona
      this.safeZone.update(dt);

      // Daño de zona cada segundo
      const dps = this.safeZone.getCurrentDPS();
      if (dps > 0) {
        for (const [id, p] of this.players) {
          if (!p.alive) continue;
          if (!this.safeZone.isInside(p.position.x, p.position.z)) {
            const zoneDmg = dps * dt;
            p.applyDamage(zoneDmg, 'zone');
            if (!p.alive) this._handleKill('zone', id);

            const s = this.io.sockets.sockets.get(id);
            if (s) s.emit('zone:damage', { health: p.health, shield: p.shield });
          }
        }
      }

      // Broadcast del estado de la zona cada 500ms aprox
      this._broadcast('zone:state', this.safeZone.getState());

      // Broadcast de stats de jugadores vivos
      this._broadcast('players:alive', this._getAlivePlayers().length);
    }
  }

  _startMatch() {
    this.phase        = 'playing';
    this.matchStarted = true;

    // Reposicionar jugadores alrededor del mapa
    let i = 0;
    for (const [id, p] of this.players) {
      const angle = (i / this.players.size) * Math.PI * 2;
      const r = 300 + Math.random() * 200;
      p.position = { x: Math.cos(angle) * r, y: 30, z: Math.sin(angle) * r }; // y=30 para paracaídas
      p.alive = true;
      i++;
    }

    this._broadcast('match:start', {
      players: this._getPublicPlayers(),
      loot:    this.loot.getAll(),
      zone:    this.safeZone.getState()
    });
    console.log(`[MATCH] ¡Partida iniciada! ${this.players.size} jugadores`);
  }

  // ── Helpers ───────────────────────────────────────────────
  _getAlivePlayers() {
    return Array.from(this.players.values()).filter(p => p.alive);
  }

  _getPublicPlayers() {
    return Array.from(this.players.values()).map(p => p.toPublic());
  }

  _broadcast(event, data) {
    this.io.emit(event, data);
  }

  _dist3D(a, b) {
    const dx = a.x - b.x, dy = (a.y||0) - (b.y||0), dz = a.z - b.z;
    return Math.sqrt(dx*dx + dy*dy + dz*dz);
  }
}

module.exports = GameRoom;
