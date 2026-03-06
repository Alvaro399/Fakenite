// ============================================================
// client/js/Network.js - Comunicación cliente con el servidor
// ============================================================

class Network {
  constructor() {
    this.socket    = null;
    this.latency   = 0;
    this.connected = false;
    this._pingInterval = null;
    this._lastPingTime = 0;
    this.handlers  = {};
  }

  connect() {
    this.socket = io({ transports: ['websocket', 'polling'] });

    this.socket.on('connect', () => {
      this.connected = true;
      console.log('[NET] Conectado al servidor:', this.socket.id);
      this._startPing();
      this._trigger('connect');
    });

    this.socket.on('disconnect', (reason) => {
      this.connected = false;
      console.warn('[NET] Desconectado:', reason);
      this._stopPing();
      this._trigger('disconnect', reason);
    });

    this.socket.on('connect_error', (err) => {
      console.error('[NET] Error de conexión:', err);
      this._trigger('error', err);
    });

    // ── Eventos del juego ──────────────────────────────
    const events = [
      'game:init', 'lobby:timer', 'match:start', 'match:ended', 'match:reset',
      'player:joined', 'player:left', 'player:moved', 'player:correct',
      'player:eliminated', 'player:stats',
      'shot:fired', 'hit:confirmed', 'hit:received',
      'weapon:reloading', 'weapon:reloaded', 'weapon:empty',
      'loot:removed', 'kill:feed', 'kill:confirmed',
      'zone:state', 'zone:damage',
      'players:alive', 'grenade:explode', 'ping:response'
    ];

    for (const ev of events) {
      this.socket.on(ev, (data) => this._trigger(ev, data));
    }
  }

  // ── Envío de eventos ────────────────────────────────────
  join(playerName) {
    this.socket?.emit('player:join', { name: playerName });
  }

  sendMove(position, rotation) {
    this.socket?.emit('player:move', { position, rotation });
  }

  sendShoot(origin, direction, hit) {
    this.socket?.emit('player:shoot', {
      origin:    { x: origin.x, y: origin.y, z: origin.z },
      direction: { x: direction.x, y: direction.y, z: direction.z },
      hit
    });
  }

  sendReload() {
    this.socket?.emit('weapon:reload');
  }

  sendPickup(itemId) {
    this.socket?.emit('loot:pickup', { itemId });
  }

  sendGrenade(position) {
    this.socket?.emit('player:grenade', {
      position: { x: position.x, y: position.y, z: position.z }
    });
  }

  // ── Sistema de ping ─────────────────────────────────────
  _startPing() {
    this._pingInterval = setInterval(() => {
      this._lastPingTime = Date.now();
      this.socket?.emit('ping:request');
    }, 3000);
  }

  _stopPing() {
    clearInterval(this._pingInterval);
  }

  // ── Handler de eventos ───────────────────────────────────
  on(event, fn) {
    if (!this.handlers[event]) this.handlers[event] = [];
    this.handlers[event].push(fn);
  }

  _trigger(event, data) {
    for (const fn of (this.handlers[event] || [])) fn(data);
  }

  getPing() { return this.latency; }
  getSocketId() { return this.socket?.id || null; }
  isConnected()  { return this.connected; }
}
