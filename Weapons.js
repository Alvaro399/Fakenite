// ============================================================
// client/js/Weapons.js - Sistema de armas lado cliente
// ============================================================

const WEAPON_DEFS = {
  pistol:  { name:'Pistola M9',      damage:22, fireRate:400, magSize:12, reload:1.5, range:300, type:'semi',  recoil:0.4, spread:0.02, color:0x888888 },
  smg:     { name:'MP5',             damage:18, fireRate:120, magSize:30, reload:2.0, range:400, type:'auto',  recoil:0.3, spread:0.04, color:0x555566 },
  rifle:   { name:'M4 Assault Rifle',damage:33, fireRate:150, magSize:30, reload:2.3, range:800, type:'auto',  recoil:0.5, spread:0.015,color:0x445544 },
  shotgun: { name:'SPAS-12',         damage:16, fireRate:700, magSize:8,  reload:3.0, range:150, type:'semi',  recoil:1.2, spread:0.12, color:0x776655 },
  sniper:  { name:'AWM Sniper',      damage:100,fireRate:1400,magSize:5,  reload:3.8, range:2000,type:'bolt',  recoil:2.5, spread:0.005,color:0x334455 },
  rpg:     { name:'Lanzagranadas',   damage:120,fireRate:2000,magSize:1,  reload:4.0, range:600, type:'explo', recoil:2.0, spread:0.02, color:0x445533 },
};

class WeaponSystem {
  constructor(scene, camera, audio) {
    this.scene    = scene;
    this.camera   = camera;
    this.audio    = audio;

    this.currentWeapon = 'pistol';
    this.ammo          = 12;
    this.reserve       = 60;
    this.isReloading   = false;
    this.reloadStart   = 0;
    this.reloadDuration = 0;

    this.lastShotTime  = 0;
    this.isFiring      = false;
    this.recoilAmount  = 0;    // retroceso acumulado
    this.spread        = 0;

    // Mesh del arma en primera persona (brazo + arma)
    this.weaponMesh = null;
    this.weaponGroup = new THREE.Group();
    this.camera.add(this.weaponGroup);
    this._buildWeaponMesh('pistol');

    // Muzzle flash
    this.muzzleFlash = this._createMuzzleFlash();

    // Partículas de casquillos
    this.shells = [];
    this.shellGeometry = new THREE.CylinderGeometry(0.02, 0.02, 0.08, 6);
    this.shellMaterial = new THREE.MeshLambertMaterial({ color: 0xddaa00 });

    // Línea de trazador de bala
    this.tracerMat = new THREE.LineBasicMaterial({ color: 0xffee88, transparent: true, opacity: 0.6 });

    // Decals de impacto
    this.impactMeshes = [];
    this.impactGeo  = new THREE.CircleGeometry(0.1, 6);
    this.impactMat  = new THREE.MeshBasicMaterial({ color: 0x111111, depthWrite: false });

    // Animación de la cámara
    this.bobTime     = 0;
    this.swayX       = 0;
    this.swayY       = 0;
    this.targetSwayX = 0;
    this.targetSwayY = 0;
  }

  // ── Construir mesh del arma ──────────────────────────────
  _buildWeaponMesh(weaponId) {
    // Limpiar mesh anterior
    while (this.weaponGroup.children.length > 0) {
      this.weaponGroup.remove(this.weaponGroup.children[0]);
    }

    const def  = WEAPON_DEFS[weaponId] || WEAPON_DEFS.pistol;
    const group = new THREE.Group();

    // Dimensiones según tipo
    const dims = {
      pistol:  {l:0.25, h:0.14, w:0.07},
      smg:     {l:0.42, h:0.12, w:0.07},
      rifle:   {l:0.55, h:0.10, w:0.07},
      shotgun: {l:0.50, h:0.12, w:0.09},
      sniper:  {l:0.70, h:0.09, w:0.07},
      rpg:     {l:0.65, h:0.12, w:0.12},
    }[weaponId] || {l:0.4, h:0.1, w:0.07};

    // Cuerpo del arma
    const bodyGeo = new THREE.BoxGeometry(dims.l, dims.h, dims.w);
    const bodyMat = new THREE.MeshLambertMaterial({ color: def.color });
    const body    = new THREE.Mesh(bodyGeo, bodyMat);
    group.add(body);

    // Cañón
    const barrelGeo = new THREE.CylinderGeometry(0.018, 0.018, dims.l * 0.6, 8);
    barrelGeo.rotateZ(Math.PI / 2);
    const barrel = new THREE.Mesh(barrelGeo, bodyMat);
    barrel.position.set(dims.l * 0.35, dims.h * 0.1, 0);
    group.add(barrel);

    // Mira
    if (weaponId === 'sniper') {
      const scopeGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.15, 8);
      scopeGeo.rotateZ(Math.PI / 2);
      const scope = new THREE.Mesh(scopeGeo, bodyMat);
      scope.position.set(0, dims.h * 0.5, 0);
      group.add(scope);
    }

    // Cargador
    const magGeo = new THREE.BoxGeometry(dims.l * 0.12, dims.h * 0.8, dims.w * 0.9);
    const magMat = new THREE.MeshLambertMaterial({ color: 0x333333 });
    const mag = new THREE.Mesh(magGeo, magMat);
    mag.position.set(-dims.l * 0.1, -dims.h * 0.65, 0);
    group.add(mag);

    // Posición en cámara (mano derecha abajo)
    group.position.set(0.2, -0.18, -0.35);
    group.rotation.y = Math.PI;

    this.weaponGroup.add(group);
    this.weaponMesh = group;

    // Guardar referencia al punto de disparo
    this.muzzlePoint = new THREE.Vector3(dims.l * 0.5, dims.h * 0.1, 0);
  }

  _createMuzzleFlash() {
    const geo  = new THREE.SphereGeometry(0.06, 6, 4);
    const mat  = new THREE.MeshBasicMaterial({ color: 0xffaa00, transparent: true, opacity: 0 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0.28, -0.15, -0.45);
    this.camera.add(mesh);
    return mesh;
  }

  // ── Cambiar arma ─────────────────────────────────────────
  switchWeapon(weaponId, ammo, reserve) {
    if (!WEAPON_DEFS[weaponId]) return;
    this.currentWeapon  = weaponId;
    this.ammo           = ammo;
    this.reserve        = reserve;
    this.isReloading    = false;
    this.recoilAmount   = 0;
    this._buildWeaponMesh(weaponId);
  }

  getDef() {
    return WEAPON_DEFS[this.currentWeapon] || WEAPON_DEFS.pistol;
  }

  // ── Disparo cliente (predicción visual) ──────────────────
  tryFire(camera) {
    const def = this.getDef();
    const now = Date.now();
    if (this.isReloading || this.ammo <= 0) return null;
    if (now - this.lastShotTime < def.fireRate) return null;

    this.lastShotTime = now;
    this.ammo--;

    // Retroceso
    this.recoilAmount += def.recoil;
    this.spread += def.spread * 3;

    // Efecto de muzzle flash
    this._showMuzzleFlash();

    // Expulsar casquillo
    this._ejectShell();

    // Audio
    this.audio?.playShot(this.currentWeapon);

    // Calcular dirección con dispersión
    const spread = this.spread;
    const dir = new THREE.Vector3(0, 0, -1)
      .applyQuaternion(camera.quaternion)
      .normalize();

    // Aplicar spread
    dir.x += (Math.random() - 0.5) * spread;
    dir.y += (Math.random() - 0.5) * spread * 0.5;
    dir.normalize();

    return {
      origin:    camera.position.clone(),
      direction: dir
    };
  }

  _showMuzzleFlash() {
    this.muzzleFlash.material.opacity = 1;
    setTimeout(() => { this.muzzleFlash.material.opacity = 0; }, 40);
  }

  _ejectShell() {
    if (this.shells.length > 30) {
      const old = this.shells.shift();
      this.scene.remove(old.mesh);
    }

    const shell = new THREE.Mesh(this.shellGeometry, this.shellMaterial);
    const worldPos = new THREE.Vector3();
    this.camera.getWorldPosition(worldPos);
    shell.position.copy(worldPos);
    shell.position.x += (Math.random() - 0.5) * 0.3;

    const vel = {
      x: (Math.random() - 0.5) * 4,
      y: 2 + Math.random() * 3,
      z: (Math.random() - 0.5) * 4
    };

    this.scene.add(shell);
    this.shells.push({ mesh: shell, vel, life: 2 });
  }

  // ── Trazador de bala ─────────────────────────────────────
  spawnTracer(origin, end) {
    const points = [origin.clone(), end.clone()];
    const geo    = new THREE.BufferGeometry().setFromPoints(points);
    const line   = new THREE.Line(geo, this.tracerMat.clone());
    this.scene.add(line);
    setTimeout(() => this.scene.remove(line), 80);
  }

  // ── Decal de impacto en pared ────────────────────────────
  spawnImpact(position, normal) {
    const mesh = new THREE.Mesh(this.impactGeo, this.impactMat.clone());
    mesh.position.copy(position).addScaledVector(normal, 0.02);
    mesh.lookAt(position.clone().add(normal));
    this.scene.add(mesh);
    this.impactMeshes.push({ mesh, life: 15 });
    if (this.impactMeshes.length > 50) {
      const old = this.impactMeshes.shift();
      this.scene.remove(old.mesh);
    }
  }

  // ── Recarga ──────────────────────────────────────────────
  startReload(duration) {
    if (this.isReloading || this.ammo >= this.getDef().magSize) return;
    if (this.reserve <= 0) return;
    this.isReloading    = true;
    this.reloadStart    = Date.now();
    this.reloadDuration = duration;
    this.audio?.playReload(this.currentWeapon);
  }

  finishReload(ammo, reserve) {
    this.isReloading = false;
    this.ammo        = ammo;
    this.reserve     = reserve;
  }

  getReloadProgress() {
    if (!this.isReloading) return 1;
    return Math.min(1, (Date.now() - this.reloadStart) / (this.reloadDuration * 1000));
  }

  // ── Update loop ──────────────────────────────────────────
  update(dt, speed, isAiming) {
    // Recuperación del retroceso
    this.recoilAmount = Math.max(0, this.recoilAmount - dt * 8);
    this.spread       = Math.max(0, this.spread - dt * 3);

    // Bob del arma al caminar
    if (speed > 1) {
      this.bobTime += dt * (speed > 15 ? 12 : 8);
      const bobX = Math.sin(this.bobTime) * 0.008;
      const bobY = Math.abs(Math.sin(this.bobTime * 2)) * 0.006;
      if (this.weaponMesh) {
        this.weaponMesh.position.x = 0.2 + bobX;
        this.weaponMesh.position.y = -0.18 - bobY;
      }
    }

    // ADS (apuntar)
    const adsZ = isAiming ? -0.22 : -0.35;
    const adsX = isAiming ?  0.0  :  0.2;
    if (this.weaponMesh) {
      this.weaponMesh.position.z += (adsZ - this.weaponMesh.position.z) * dt * 15;
      this.weaponMesh.position.x += (adsX - this.weaponMesh.position.x) * dt * 15;
    }

    // Actualizar casquillos
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.life -= dt;
      s.vel.y -= 9.8 * dt;
      s.mesh.position.x += s.vel.x * dt;
      s.mesh.position.y += s.vel.y * dt;
      s.mesh.position.z += s.vel.z * dt;
      s.mesh.rotation.x += dt * 10;
      if (s.mesh.position.y < 0 || s.life <= 0) {
        this.scene.remove(s.mesh);
        this.shells.splice(i, 1);
      }
    }
  }
}
