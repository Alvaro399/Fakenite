// ============================================================
// server/index.js - Servidor principal (Express + Socket.io)
// Ejecutar: node server/index.js
// ============================================================
const express    = require('express');
const http       = require('http');
const { Server } = require('socket.io');
const path       = require('path');
const GameRoom   = require('./GameRoom');

const PORT = process.env.PORT || 3000;
const app    = express();
const server = http.createServer(app);

// ── Socket.io con opciones de optimización ──────────────────
const io = new Server(server, {
  cors: { origin: '*' },
  pingInterval:  10000,
  pingTimeout:   20000,
  transports:    ['websocket', 'polling'],
  maxHttpBufferSize: 1e6
});

// ── Servir archivos estáticos del cliente ───────────────────
app.use(express.static(path.join(__dirname, '../client')));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../client/index.html'));
});

// ── Sala de juego global ────────────────────────────────────
const game = new GameRoom(io);

// ── Manejo de conexiones ────────────────────────────────────
io.on('connection', (socket) => {
  console.log(`[NET] Conexión: ${socket.id} (IP: ${socket.handshake.address})`);

  // Rate limiting básico por socket
  const actionTimes = {};
  const rateLimit = (action, minMs) => {
    const now = Date.now();
    if (actionTimes[action] && now - actionTimes[action] < minMs) return false;
    actionTimes[action] = now;
    return true;
  };

  // ── Unirse al juego ────────────────────────────────────
  socket.on('player:join', (data) => {
    if (!rateLimit('join', 5000)) return;
    const name = (data?.name || '').slice(0, 20).replace(/[<>]/g, '') || null;
    game.addPlayer(socket.id, name);
  });

  // ── Movimiento (20 Hz) ─────────────────────────────────
  socket.on('player:move', (data) => {
    if (!rateLimit('move', 30)) return; // Max 33 Hz
    if (!data?.position || !data?.rotation) return;
    game.handleMove(socket.id, data);
  });

  // ── Disparo ─────────────────────────────────────────────
  socket.on('player:shoot', (data) => {
    if (!data) return;
    game.handleShoot(socket.id, data);
  });

  // ── Recarga ─────────────────────────────────────────────
  socket.on('weapon:reload', () => {
    if (!rateLimit('reload', 500)) return;
    game.handleReload(socket.id);
  });

  // ── Recoger objeto ───────────────────────────────────────
  socket.on('loot:pickup', (data) => {
    if (!rateLimit('pickup', 200)) return;
    if (!data?.itemId) return;
    game.handlePickup(socket.id, data.itemId);
  });

  // ── Granada ──────────────────────────────────────────────
  socket.on('player:grenade', (data) => {
    if (!rateLimit('grenade', 1500)) return;
    if (!data?.position) return;
    game.handleGrenade(socket.id, data);
  });

  // ── Ping ─────────────────────────────────────────────────
  socket.on('ping:request', () => {
    socket.emit('ping:response', { time: Date.now() });
  });

  // ── Desconexión ──────────────────────────────────────────
  socket.on('disconnect', (reason) => {
    console.log(`[NET] Desconexión: ${socket.id} (${reason})`);
    game.removePlayer(socket.id);
  });
});

// ── Iniciar servidor ────────────────────────────────────────
server.listen(PORT, () => {
  console.log('');
  console.log('╔═══════════════════════════════════════════╗');
  console.log('║     BATTLE ROYALE FPS - Servidor Activo   ║');
  console.log(`║  → Abre tu navegador en:                  ║`);
  console.log(`║  → http://localhost:${PORT}                  ║`);
  console.log('║  → Para multijugador: comparte tu IP      ║');
  console.log('╚═══════════════════════════════════════════╝');
  console.log('');
});

// ── Estadísticas del servidor cada 30s ──────────────────────
setInterval(() => {
  const memMB = (process.memoryUsage().heapUsed / 1024 / 1024).toFixed(1);
  console.log(`[STATS] Jugadores: ${io.engine.clientsCount} | RAM: ${memMB}MB`);
}, 30000);
