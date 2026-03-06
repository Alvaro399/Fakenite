// ============================================================
// client/js/Game.js - Motor principal del juego
// ============================================================

class Game {
  constructor() {
    // ── Motor Three.js ────────────────────────────────────
    this.renderer = new THREE.WebGLRenderer({
      canvas:    document.getElementById('game-canvas'),
      antialias: true
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type    = THREE.PCFSoftShadowMap;
    this.renderer.outputEncoding    = THREE.sRGBEncoding;
    this.renderer.toneMapping       = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    this.scene  = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(80, window.innerWidth / window.innerHeight, 0.1, 2000);

    // ── Sistemas ─────────────────────────────────────────
    this.audio   = new AudioSystem();
    this.hud     = new HUD();
    this.net     = new Network();
    this.map     = new BRMap(this.scene);
    this.weapons = null;  // init tras cargar

    // ── Estado del jugador local ──────────────────────────
    this.myId        = null;
    this.myName      = '';
    this.health      = 100;
    this.shield      = 0;
    this.alive       = false;
    this.kills       = 0;
    this.damage      = 0;
    this.grenades    = 1;

    // ── Movimiento ────────────────────────────────────────
    this.velocity    = new THREE.Vector3();
    this.onGround    = true;
    this.isCrouching = false;
    this.isSprinting = false;
    this.isAiming    = false;
    this.moveDir     = { f:0, b:0, l:0, r:0 };

    // ── Física simple ─────────────────────────────────────
    this.GRAVITY      = -22;
    this.WALK_SPEED   = 12;
    this.SPRINT_SPEED = 20;
    this.CROUCH_SPEED = 6;
    this.JUMP_FORCE   = 10;

    // ── Zona ─────────────────────────────────────────────
    this.zoneState    = null;
    this.inZoneDamage = false;

    // ── Loot en el mundo ──────────────────────────────────
    this.lootMeshes   = new Map();  // itemId → { mesh, data }
    this.nearbyLoot   = null;

    // ── Jugadores remotos ─────────────────────────────────
    this.remotePlayers = new Map();

    // ── Zona visual (círculo azul) ─────────────────────────
    this.zoneRing     = null;
    this._buildZoneRing();

    // ── Input ─────────────────────────────────────────────
    this.keys         = {};
    this.mouseX       = 0;
    this.mouseY       = 0;
    this.mouseLocked  = false;
    this.shooting     = false;

    // ── Timing ────────────────────────────────────────────
    this.lastTime     = performance.now();
    this.sendMoveTimer = 0;

    // ── Footstep timer ────────────────────────────────────
    this.footstepTimer = 0;

    // ── Disparos en cola para visualizar ─────────────────
    this.shotQueue     = [];

    this._setupInput();
    this._setupNetwork();
    this._setupResize();
  }

  // ── Inicializar el juego ─────────────────────────────────
  init() {
    this.map.build();
    this.weapons = new WeaponSystem(this.scene, this.camera, this.audio);
    this.net.connect();
    this._loop();
  }

  join(name) {
    this.myName = name;
    this.net.join(name);
  }

  // ── Game loop ─────────────────────────────────────────────
  _loop() {
    requestAnimationFrame(() => this._loop());
    const now = performance.now();
    const dt  = Math.min((now - this.lastTime) / 1000, 0.05); // Max 50ms
    this.lastTime = now;

    if (this.alive) {
      this._updateMovement(dt);
      this._updateShooting(dt);
      this._updateLootProximity();
      this._sendMoveUpdate(dt);
      this.weapons?.update(dt,
        new THREE.Vector3(this.velocity.x, 0, this.velocity.z).length(),
        this.isAiming
      );
    }

    this._updateRemotePlayers(dt);
    this._updateLootMeshes(dt);
    this._updateZoneVisual();
    this._updateHUD();
    this.map.update(dt);
    this._processShotQueue();

    this.renderer.render(this.scene, this.camera);
  }

  // ── Movimiento del jugador ────────────────────────────────
  _updateMovement(dt) {
    if (!this.alive) return;

    // Dirección desde input
    const forward = new THREE.Vector3(-Math.sin(this.camera.rotation.y), 0, -Math.cos(this.camera.rotation.y));
    const right   = new THREE.Vector3(Math.cos(this.camera.rotation.y), 0, -Math.sin(this.camera.rotation.y));

    const moveVec = new THREE.Vector3();
    if (this.keys['KeyW'] || this.keys['ArrowUp'])    moveVec.add(forward);
    if (this.keys['KeyS'] || this.keys['ArrowDown'])  moveVec.sub(forward);
    if (this.keys['KeyA'] || this.keys['ArrowLeft'])  moveVec.sub(right);
    if (this.keys['KeyD'] || this.keys['ArrowRight']) moveVec.add(right);
    if (moveVec.length() > 0) moveVec.normalize();

    // Sprint
    this.isSprinting = this.keys['ShiftLeft'] && moveVec.length() > 0 && !this.isCrouching;

    // Velocidad según estado
    const speed = this.isCrouching ? this.CROUCH_SPEED
                : this.isSprinting ? this.SPRINT_SPEED
                : this.WALK_SPEED;

    this.velocity.x = moveVec.x * speed;
    this.velocity.z = moveVec.z * speed;

    // Gravedad
    if (!this.onGround) {
      this.velocity.y += this.GRAVITY * dt;
    } else {
      this.velocity.y = 0;
    }

    // Aplicar movimiento
    this.camera.position.x += this.velocity.x * dt;
    this.camera.position.y += this.velocity.y * dt;
    this.camera.position.z += this.velocity.z * dt;

    // Colisión con el suelo (función del terreno)
    const groundH = this.map.getGroundHeight(this.camera.position.x, this.camera.position.z);
    const eyeH    = this.isCrouching ? 0.9 : 1.7;
    const minY    = groundH + eyeH;

    if (this.camera.position.y <= minY) {
      this.camera.position.y = minY;
      this.velocity.y  = 0;
      this.onGround    = true;
    } else {
      this.onGround = false;
    }

    // Límites del mapa
    const LIMIT = 990;
    this.camera.position.x = Math.max(-LIMIT, Math.min(LIMIT, this.camera.position.x));
    this.camera.position.z = Math.max(-LIMIT, Math.min(LIMIT, this.camera.position.z));

    // Footsteps
    const moving = moveVec.length() > 0 && this.onGround;
    if (moving) {
      this.footstepTimer -= dt;
      if (this.footstepTimer <= 0) {
        this.audio.playFootstep(this.isSprinting);
        this.footstepTimer = this.isSprinting ? 0.3 : 0.45;
      }
    }
  }

  // ── Salto ────────────────────────────────────────────────
  _jump() {
    if (this.onGround && this.alive) {
      this.velocity.y = this.JUMP_FORCE;
      this.onGround   = false;
    }
  }

  // ── Disparo ──────────────────────────────────────────────
  _updateShooting(dt) {
    if (!this.mouseLocked || !this.alive) return;
    const def = this.weapons?.getDef();
    if (!def) return;

    // Auto-fire
    if (this.shooting && (def.type === 'auto')) {
      this._fireSingleShot();
    }
  }

  _fireSingleShot() {
    if (!this.weapons || !this.alive) return;

    const result = this.weapons.tryFire(this.camera);
    if (!result) return;

    // Crosshair spread
    this.hud.setCrosshairSpread(true);
    setTimeout(() => this.hud.setCrosshairSpread(false), 100);

    // Raycast en el cliente para detectar hits
    const raycaster = new THREE.Raycaster(result.origin, result.direction.clone().normalize(), 0.1, 2000);
    const targets   = [];

    // Chequear jugadores remotos
    let bestHit    = null;
    let bestDist   = Infinity;
    let hitPlayer  = null;

    for (const [id, rp] of this.remotePlayers) {
      if (!rp.alive) continue;
      // Crear bounding box temporal del jugador remoto
      const box = new THREE.Box3(
        new THREE.Vector3(rp.currentPos.x - 0.4, rp.currentPos.y - 0.1, rp.currentPos.z - 0.4),
        new THREE.Vector3(rp.currentPos.x + 0.4, rp.currentPos.y + 2.1, rp.currentPos.z + 0.4)
      );

      const intersect = new THREE.Vector3();
      if (raycaster.ray.intersectsBox(box, intersect)) {
        const dist = result.origin.distanceTo(intersect);
        if (dist < bestDist) {
          bestDist   = dist;
          bestHit    = intersect;
          hitPlayer  = id;
          // Aproximar headshot: si el Y del impacto está en el rango de la cabeza
        }
      }
    }

    // Tracer de bala
    const traceEnd = bestHit
      ? bestHit.clone()
      : result.origin.clone().add(result.direction.clone().multiplyScalar(800));
    this.weapons.spawnTracer(result.origin, traceEnd);

    // Enviar al servidor
    const hitData = hitPlayer ? {
      playerId:    hitPlayer,
      bone:        (bestHit && bestHit.y > this.remotePlayers.get(hitPlayer)?.currentPos.y + 1.5) ? 'head' : 'body',
      position:    { x: bestHit.x, y: bestHit.y, z: bestHit.z }
    } : null;

    this.net.sendShoot(result.origin, result.direction, hitData);

    // Decal en superficie si no golpea jugador
    if (!hitPlayer) {
      const terrainRay = new THREE.Raycaster(result.origin, result.direction, 0.1, 1000);
      // Simple impacto visual al final del trazador
      this.weapons.spawnImpact(traceEnd, new THREE.Vector3(0, 1, 0));
    }
  }

  // ── Cola de disparos remotos ─────────────────────────────
  _processShotQueue() {
    for (const shot of this.shotQueue) {
      const rp = this.remotePlayers.get(shot.shooterId);
      if (!rp) continue;
      // Sonido 3D atenuado
      const dist = this.camera.position.distanceTo(new THREE.Vector3(rp.currentPos.x, rp.currentPos.y, rp.currentPos.z));
      this.audio.playShot3D(shot.weaponId, dist);

      // Tracer del disparo remoto
      if (this.weapons && dist < 400) {
        const origin = new THREE.Vector3(rp.currentPos.x, rp.currentPos.y + 1.4, rp.currentPos.z);
        const dir    = new THREE.Vector3(shot.direction.x, shot.direction.y, shot.direction.z);
        const end    = origin.clone().add(dir.clone().multiplyScalar(200));
        this.weapons.spawnTracer(origin, end);
      }
    }
    this.shotQueue = [];
  }

  // ── Loot: proximidad y visuals ───────────────────────────
  _updateLootProximity() {
    let closest = null;
    let closestDist = Infinity;

    for (const [id, entry] of this.lootMeshes) {
      const dx = this.camera.position.x - entry.data.position.x;
      const dz = this.camera.position.z - entry.data.position.z;
      const d  = Math.sqrt(dx*dx + dz*dz);
      if (d < 4 && d < closestDist) {
        closestDist = d;
        closest     = entry;
      }
    }

    if (closest) {
      this.nearbyLoot = closest;
      this.hud.showPickupPrompt(closest.data.name || 'Objeto');
    } else {
      this.nearbyLoot = null;
      this.hud.hidePickupPrompt();
    }
  }

  _updateLootMeshes(dt) {
    // Animación de rotación y flotación del loot
    for (const [id, entry] of this.lootMeshes) {
      if (entry.mesh) {
        entry.mesh.rotation.y += dt * 1.5;
        entry.floatTime = (entry.floatTime || 0) + dt;
        entry.mesh.position.y = entry.baseY + Math.sin(entry.floatTime * 2) * 0.15;
      }
    }
  }

  // ── Zona visual (anillo azul) ─────────────────────────────
  _buildZoneRing() {
    const geo  = new THREE.RingGeometry(0.98, 1.0, 64);
    geo.rotateX(-Math.PI / 2);
    const mat  = new THREE.MeshBasicMaterial({ color: 0x0088ff, transparent: true, opacity: 0.4, side: THREE.DoubleSide });
    this.zoneRing = new THREE.Mesh(geo, mat);
    this.zoneRing.position.y = 0.2;
    this.scene.add(this.zoneRing);
  }

  _updateZoneVisual() {
    if (!this.zoneState || !this.zoneRing) return;
    const r  = this.zoneState.currentRadius;
    const cx = this.zoneState.currentCenter?.x || 0;
    const cz = this.zoneState.currentCenter?.z || 0;
    this.zoneRing.scale.set(r, 1, r);
    this.zoneRing.position.set(cx, 0.2, cz);

    // Pulsación
    const p = (Date.now() % 2000) / 2000;
    this.zoneRing.material.opacity = 0.2 + Math.sin(p * Math.PI * 2) * 0.15;
  }

  // ── HUD actualización ────────────────────────────────────
  _updateHUD() {
    if (!this.alive) return;
    this.hud.updateHealth(this.health, this.shield);
    this.hud.updateAmmo(
      this.weapons?.ammo || 0,
      this.weapons?.reserve || 0,
      this.weapons?.getDef()?.name || '',
      this.weapons?.isReloading
    );
    if (this.weapons?.isReloading) {
      this.hud.updateReload(this.weapons.getReloadProgress());
    }
    if (this.zoneState) {
      this.hud.updateZone(this.zoneState);
    }
    // Minimap
    if (this.zoneState?.currentCenter) {
      this.hud.updateMinimap(
        { x: this.camera.position.x, z: this.camera.position.z },
        this.zoneState.currentCenter,
        this.zoneState.currentRadius,
        this.remotePlayers
      );
    }

    // Daño de zona
    const inZone = this.zoneState ? this.zoneState.currentRadius > 0 &&
      Math.sqrt(
        Math.pow(this.camera.position.x - (this.zoneState.currentCenter?.x||0), 2) +
        Math.pow(this.camera.position.z - (this.zoneState.currentCenter?.z||0), 2)
      ) > this.zoneState.currentRadius : false;
    this.hud.showZoneDamage(inZone);
  }

  // ── Actualizar jugadores remotos ─────────────────────────
  _updateRemotePlayers(dt) {
    for (const [id, rp] of this.remotePlayers) {
      rp.tick(dt);
    }
  }

  // ── Enviar posición al servidor ──────────────────────────
  _sendMoveUpdate(dt) {
    this.sendMoveTimer += dt;
    if (this.sendMoveTimer < 1/20) return; // 20 Hz
    this.sendMoveTimer = 0;

    this.net.sendMove(
      { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z },
      { x: this.camera.rotation.x, y: this.camera.rotation.y }
    );
  }

  // ── Loot: agregar al mundo ────────────────────────────────
  spawnLootMesh(item) {
    let geo, mat;
    if (item.type === 'weapon') {
      geo = new THREE.BoxGeometry(0.5, 0.12, 0.12);
      mat = new THREE.MeshLambertMaterial({ color: 0xffaa00 });
    } else if (item.type === 'heal') {
      geo = new THREE.BoxGeometry(0.25, 0.25, 0.25);
      mat = new THREE.MeshLambertMaterial({ color: 0x22ee66 });
    } else if (item.type === 'shield') {
      geo = new THREE.SphereGeometry(0.15, 8, 6);
      mat = new THREE.MeshLambertMaterial({ color: 0x00aaff });
    } else if (item.type === 'ammo') {
      geo = new THREE.BoxGeometry(0.2, 0.1, 0.12);
      mat = new THREE.MeshLambertMaterial({ color: 0xeeee00 });
    } else if (item.type === 'grenade') {
      geo = new THREE.SphereGeometry(0.12, 8, 6);
      mat = new THREE.MeshLambertMaterial({ color: 0x555500 });
    } else {
      geo = new THREE.BoxGeometry(0.2, 0.2, 0.2);
      mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    }

    const mesh = new THREE.Mesh(geo, mat);
    const groundY = this.map.getGroundHeight(item.position.x, item.position.z);
    const y = groundY + 0.8;
    mesh.position.set(item.position.x, y, item.position.z);
    mesh.castShadow = true;

    // Glow suave (punto de luz encima del item)
    const light = new THREE.PointLight(mat.color, 0.4, 4);
    light.position.copy(mesh.position).y += 0.5;
    this.scene.add(light);

    this.scene.add(mesh);
    this.lootMeshes.set(item.id, { mesh, data: item, baseY: y, floatTime: 0, light });
  }

  removeLootMesh(itemId) {
    const entry = this.lootMeshes.get(itemId);
    if (entry) {
      this.scene.remove(entry.mesh);
      if (entry.light) this.scene.remove(entry.light);
      this.lootMeshes.delete(itemId);
    }
  }

  // ── Input setup ──────────────────────────────────────────
  _setupInput() {
    document.addEventListener('keydown', e => {
      this.keys[e.code] = true;

      if (e.code === 'Space')      this._jump();
      if (e.code === 'ControlLeft') this.isCrouching = true;
      if (e.code === 'KeyR')        this._reloadWeapon();
      if (e.code === 'KeyE')        this._interactNearby();
      if (e.code === 'KeyG')        this._throwGrenade();
    });

    document.addEventListener('keyup', e => {
      this.keys[e.code] = false;
      if (e.code === 'ControlLeft') this.isCrouching = false;
    });

    // Pointer lock (captura del ratón)
    const canvas = document.getElementById('game-canvas');
    canvas.addEventListener('click', () => {
      if (!this.mouseLocked && this.alive) {
        canvas.requestPointerLock();
      }
    });

    document.addEventListener('pointerlockchange', () => {
      this.mouseLocked = document.pointerLockElement === canvas;
      this.hud.setCrosshairVisible(this.mouseLocked);
    });

    document.addEventListener('mousemove', e => {
      if (!this.mouseLocked || !this.alive) return;
      const sensX = 0.002;
      const sensY = 0.002;
      this.camera.rotation.y -= e.movementX * sensX;
      this.camera.rotation.x -= e.movementY * sensY;
      this.camera.rotation.x = Math.max(-Math.PI/2.2, Math.min(Math.PI/2.2, this.camera.rotation.x));
    });

    document.addEventListener('mousedown', e => {
      if (!this.mouseLocked || !this.alive) return;
      if (e.button === 0) {
        this.shooting = true;
        this._fireSingleShot();
      }
      if (e.button === 2) {
        this.isAiming = true;
        this.hud.setCrosshairVisible(false);
      }
    });

    document.addEventListener('mouseup', e => {
      if (e.button === 0) this.shooting = false;
      if (e.button === 2) {
        this.isAiming = false;
        this.hud.setCrosshairVisible(this.mouseLocked);
      }
    });

    document.addEventListener('contextmenu', e => e.preventDefault());
  }

  _reloadWeapon() {
    if (!this.weapons?.isReloading) {
      this.net.sendReload();
    }
  }

  _interactNearby() {
    if (this.nearbyLoot) {
      this.net.sendPickup(this.nearbyLoot.data.id);
      this.audio.playPickup();
    }
  }

  _throwGrenade() {
    if (this.grenades <= 0) return;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const pos = this.camera.position.clone().add(dir.clone().multiplyScalar(2));
    pos.y += 0.5;

    // Visual local de la explosión
    this.net.sendGrenade(pos);
  }

  _setupResize() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  // ── Configurar red ────────────────────────────────────────
  _setupNetwork() {
    const net = this.net;
    const hud = this.hud;

    net.on('connect', () => {
      console.log('[GAME] Conectado al servidor');
    });

    net.on('game:init', (data) => {
      this.myId = data.playerId;
      hud.setPlayerId(this.myId);

      // Spawnear jugadores existentes
      for (const p of (data.allPlayers || [])) {
        if (p.id !== this.myId) {
          const rp = new RemotePlayer(this.scene, p);
          this.remotePlayers.set(p.id, rp);
        }
      }

      // Spawnear loot
      for (const item of (data.loot || [])) {
        this.spawnLootMesh(item);
      }

      this.zoneState = data.zone;

      // Mostrar lobby
      this._showLobby();
    });

    net.on('lobby:timer', (data) => {
      document.getElementById('lobby-players-count').textContent = `${data.players} / 100`;
      if (data.players < data.needed) {
        document.getElementById('lobby-timer-text').textContent = `Esperando jugadores (mín. ${data.needed})...`;
      } else {
        document.getElementById('lobby-timer-text').textContent = `Iniciando en ${data.time}s...`;
      }
    });

    net.on('player:joined', (data) => {
      const p = data.player;
      if (p.id === this.myId) return;
      if (!this.remotePlayers.has(p.id)) {
        const rp = new RemotePlayer(this.scene, p);
        this.remotePlayers.set(p.id, rp);
      }
      // Actualizar lista del lobby
      this._updateLobbyList(p, false);
    });

    net.on('player:left', (data) => {
      const rp = this.remotePlayers.get(data.id);
      if (rp) { rp.destroy(); this.remotePlayers.delete(data.id); }
    });

    net.on('match:start', (data) => {
      this._startMatch(data);
    });

    net.on('player:moved', (data) => {
      const rp = this.remotePlayers.get(data.id);
      if (rp) rp.update(data);
    });

    net.on('player:correct', (data) => {
      // Corrección del servidor
      this.camera.position.set(data.position.x, data.position.y, data.position.z);
    });

    net.on('shot:fired', (data) => {
      if (data.shooterId !== this.myId) {
        this.shotQueue.push(data);
      }
    });

    net.on('hit:confirmed', (data) => {
      // Nuestro disparo confirmado
      hud.showHitmarker(data.isHeadshot);
      // Calcular posición en pantalla para número de daño
      const rp = this.remotePlayers.get(data.targetId);
      if (rp) {
        const screenPos = this._worldToScreen(new THREE.Vector3(rp.currentPos.x, rp.currentPos.y + 1.5, rp.currentPos.z));
        if (screenPos) hud.spawnDamageNumber(data.damage, screenPos.x, screenPos.y, data.isHeadshot);
      }
      if (data.targetDead) {
        const rp2 = this.remotePlayers.get(data.targetId);
        if (rp2) rp2.die();
      }
    });

    net.on('hit:received', (data) => {
      this.health = data.health;
      this.shield = data.shield;
      hud.showDamageFlash();
      hud.showDamageDirection(data.fromDir || { x: 0, z: -1 });
      this.audio.playHit();
    });

    net.on('weapon:reloading', (data) => {
      this.weapons?.startReload(data.time);
    });

    net.on('weapon:reloaded', (data) => {
      this.weapons?.finishReload(data.ammo, data.reserve);
    });

    net.on('weapon:empty', () => {
      // Sonido de clic vacío
      this.audio.playHit();
    });

    net.on('player:stats', (data) => {
      this.health   = data.health;
      this.shield   = data.shield;
      this.grenades = data.grenades;
      if (data.weapon) {
        this.weapons?.switchWeapon(data.weapon.id, data.weapon.ammo, data.weapon.reserve);
      }
      hud.updateGrenades(this.grenades);
    });

    net.on('loot:removed', (data) => {
      this.removeLootMesh(data.id);
    });

    net.on('zone:state', (data) => {
      this.zoneState = data;
    });

    net.on('zone:damage', (data) => {
      this.health = data.health;
      this.shield = data.shield;
      this.audio.playZoneDamage();
    });

    net.on('kill:feed', (data) => {
      const isMe = data.killer === this.myName;
      hud.addKillFeed(data.killer, data.victim, data.weapon, isMe);
    });

    net.on('kill:confirmed', (data) => {
      this.kills++;
      hud.showKillNotification(data.victim);
    });

    net.on('players:alive', (n) => {
      hud.updatePlayersAlive(n);
    });

    net.on('player:eliminated', (data) => {
      this.alive = false;
      document.exitPointerLock();
      hud.hide();
      hud.showEliminated(data.killerName || '?', this.kills, this.damage);
      document.getElementById('screen-eliminated').style.display = 'flex';
    });

    net.on('match:ended', (data) => {
      hud.hide();
      document.exitPointerLock();
      const allStats = data.allStats || [];
      hud.showEndScreen(data.winner, allStats);
    });

    net.on('match:reset', (data) => {
      // Resetear estado local
      this.health = 100; this.shield = 0; this.alive = false; this.kills = 0;
      // Limpiar loot anterior
      for (const [id] of this.lootMeshes) this.removeLootMesh(id);
      // Respawnear loot
      for (const item of (data.loot || [])) this.spawnLootMesh(item);
      this.zoneState = data.zone;

      // Resetear jugadores remotos
      for (const p of (data.players || [])) {
        if (p.id === this.myId) continue;
        let rp = this.remotePlayers.get(p.id);
        if (rp) { rp.destroy(); this.remotePlayers.delete(p.id); }
        const newRp = new RemotePlayer(this.scene, p);
        this.remotePlayers.set(p.id, newRp);
      }

      // Ocultar pantallas de fin
      document.getElementById('screen-end').style.display = 'none';
      document.getElementById('screen-eliminated').style.display = 'none';
      this._showLobby();
    });

    net.on('grenade:explode', (data) => {
      this._visualExplosion(new THREE.Vector3(data.position.x, data.position.y, data.position.z));
      this.audio.playExplosion();
    });
  }

  _startMatch(data) {
    // Ocultar lobby
    document.getElementById('screen-lobby').style.display = 'none';

    // Posición inicial
    const me = data.players?.find(p => p.id === this.myId);
    if (me) {
      this.camera.position.set(me.position.x, me.position.y, me.position.z);
    }

    this.alive  = true;
    this.health = 100;
    this.shield = 0;
    this.zoneState = data.zone;

    this.hud.show();
    this.hud.updatePlayersAlive(data.players?.filter(p => p.alive).length || 0);

    // Actualizar remotos
    for (const p of (data.players || [])) {
      if (p.id === this.myId) continue;
      let rp = this.remotePlayers.get(p.id);
      if (rp) rp.update(p);
      else {
        const newRp = new RemotePlayer(this.scene, p);
        this.remotePlayers.set(p.id, newRp);
      }
    }

    // Solicitar captura del puntero
    setTimeout(() => {
      document.getElementById('game-canvas').requestPointerLock();
    }, 100);
  }

  _showLobby() {
    document.getElementById('screen-menu').style.display = 'none';
    const lobby = document.getElementById('screen-lobby');
    lobby.style.display = 'flex';
    lobby.classList.add('active');
  }

  _updateLobbyList(player, isMe) {
    const list = document.getElementById('lobby-player-list');
    const el   = document.createElement('div');
    el.className    = 'lobby-player-item' + (isMe ? ' me' : '');
    el.textContent  = player.name;
    el.dataset.pid  = player.id;
    list.appendChild(el);
  }

  _worldToScreen(worldPos) {
    const pos = worldPos.clone().project(this.camera);
    if (pos.z > 1) return null;
    return {
      x: (pos.x * 0.5 + 0.5) * window.innerWidth,
      y: (-pos.y * 0.5 + 0.5) * window.innerHeight
    };
  }

  _visualExplosion(pos) {
    const geo  = new THREE.SphereGeometry(0.5, 8, 6);
    const mat  = new THREE.MeshBasicMaterial({ color: 0xff8800 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    this.scene.add(mesh);

    // Expandir y desaparecer
    let scale = 1;
    const expand = () => {
      scale += 0.5;
      mesh.scale.set(scale, scale, scale);
      mat.opacity = Math.max(0, 1 - scale / 20);
      if (scale < 20) requestAnimationFrame(expand);
      else this.scene.remove(mesh);
    };
    expand();
  }
}
