# 🎮 BATTLE ROYALE FPS

> Three.js + Socket.io · Multijugador online real · Abre directamente en VS Code

---

## ⚡ INICIO RÁPIDO (3 pasos)

```bash
# 1. Abre esta carpeta en VS Code
code .

# 2. Instala dependencias (solo la primera vez)
npm install

# 3. Arranca el servidor
npm start
```

Luego abre tu navegador en **http://localhost:3000**

Para probar multijugador en local: abre varias pestañas del navegador.

---

## 📁 ESTRUCTURA DEL PROYECTO

```
BattleRoyale-VSCode/
├── server/
│   ├── index.js          ← Servidor Express + Socket.io (ENTRY POINT)
│   ├── GameRoom.js        ← Lógica del juego (partida, disparos, zona)
│   ├── Player.js          ← Estado del jugador + anti-cheat básico
│   ├── SafeZone.js        ← 5 fases de contracción de zona
│   └── LootManager.js     ← Sistema de loot ponderado
├── client/
│   ├── index.html         ← Interfaz completa del juego
│   ├── css/hud.css        ← Estilos del HUD y todas las pantallas
│   └── js/
│       ├── main.js        ← Punto de entrada del cliente
│       ├── Game.js        ← Motor principal (loop, física, red)
│       ├── Map.js         ← Mapa 3D: ciudad, bosque, militar, montañas
│       ├── Weapons.js     ← Sistema de armas (6 tipos, raycast, retroceso)
│       ├── RemotePlayer.js← Renderizado de otros jugadores con animación
│       ├── HUD.js         ← HUD completo: salud, arma, zona, minimap
│       ├── Audio.js       ← Audio 3D con Web Audio API (síntesis procedural)
│       └── Network.js     ← Cliente Socket.io (20 Hz, rate limiting)
├── .vscode/
│   └── launch.json        ← Config de debug VS Code (F5 para lanzar)
└── package.json
```

---

## 🎮 CONTROLES

| Tecla | Acción |
|---|---|
| WASD | Moverse |
| Shift | Sprint |
| Space | Saltar |
| Ctrl | Agacharse |
| Click izq. | Disparar |
| Click der. | Apuntar (ADS) |
| R | Recargar |
| E | Recoger objeto |
| G | Lanzar granada |
| Mouse | Mirar |
| Esc | Salir del modo juego |

---

## 🌐 MULTIJUGADOR

### LAN (red local)
1. Lanza el servidor: `npm start`
2. Otros jugadores se conectan a `http://TU_IP:3000`
3. Encuentra tu IP: `ipconfig` (Windows) / `hostname -I` (Linux)

### Internet (ngrok)
```bash
# Exponer el servidor a internet gratis:
npx ngrok http 3000
# Comparte la URL que te da ngrok (ej: https://abc123.ngrok.io)
```

### VPS/Servidor dedicado
```bash
# En tu servidor:
git clone <repo> && cd BattleRoyale-VSCode
npm install
PORT=3000 node server/index.js

# Con PM2 (producción):
npm install -g pm2
pm2 start server/index.js --name "battle-royale"
pm2 save
```

---

## 🔫 ARMAS INCLUIDAS

| Arma | Daño | Fire Rate | Cargador | Tipo |
|---|---|---|---|---|
| Pistola M9 | 22 | 400ms | 12 | Semi-auto |
| MP5 SMG | 18 | 120ms | 30 | Auto |
| M4 Assault Rifle | 33 | 150ms | 30 | Auto |
| SPAS-12 Shotgun | 16×8 | 700ms | 8 | Semi-auto |
| AWM Sniper | 100 | 1400ms | 5 | Bolt-action |
| Lanzagranadas | 120 (AoE) | 2000ms | 1 | Explosivo |

---

## ➕ CÓMO AÑADIR UNA NUEVA ARMA

### 1. En `server/LootManager.js`:
```js
// Añadir en WEAPONS:
minigun: {
  id: 'minigun', name: 'Minigun',
  damage: 12, fireRate: 80, magSize: 100,
  reload: 5.0, range: 400, type: 'auto'
}

// Añadir en WEAPON_LOOT_TABLE:
{ weapon: 'minigun', weight: 2 }
```

### 2. En `client/js/Weapons.js`:
```js
// Añadir en WEAPON_DEFS:
minigun: {
  name: 'Minigun', damage: 12, fireRate: 80,
  magSize: 100, reload: 5.0, range: 400,
  type: 'auto', recoil: 0.2, spread: 0.06,
  color: 0x556644
}
```

¡Listo! El sistema de loot spawneará la nueva arma automáticamente.

---

## 🗺️ CÓMO MODIFICAR EL MAPA

Edita `client/js/Map.js`:

```js
// Añadir un nuevo edificio en _buildCity():
this._makeBuilding(200, 100, 30, 20, 40, 0x998877);

// Añadir una zona nueva:
_buildBeach() {
  // Tu código aquí
}
// Y llamarla desde build():
this._buildBeach();
```

---

## 🔧 CONFIGURACIÓN

En `server/GameRoom.js` (líneas 10-14):
```js
const TICK_RATE    = 20;   // Hz del servidor (20-60)
const MAX_PLAYERS  = 100;  // Máximo de jugadores
const MIN_TO_START = 2;    // Mínimo para iniciar
const LOBBY_WAIT   = 15;   // Segundos en lobby
const ZONE_START   = 60;   // Segundos hasta primera zona
```

---

## 🛠️ DEBUG EN VS CODE

1. Abre la carpeta en VS Code
2. Ve a **Run & Debug** (Ctrl+Shift+D)
3. Selecciona **"Iniciar Servidor Battle Royale"**
4. Pulsa **F5** o el botón ▶
5. El servidor arranca con auto-restart al guardar cambios
6. Abre http://localhost:3000 en el navegador

Para logs del servidor en tiempo real, usa la terminal integrada de VS Code.

---

## 📦 DEPENDENCIAS

```json
{
  "express":   "^4.18",  // Servidor HTTP
  "socket.io": "^4.7",   // WebSockets tiempo real
  "uuid":      "^9.0"    // IDs únicos para el loot
}
```

**Sin dependencias de cliente** — Three.js se carga desde CDN automáticamente.

---

*Stack: Node.js + Three.js r128 + Socket.io 4 · ~2000 líneas de código*
