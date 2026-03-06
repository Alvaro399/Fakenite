// ============================================================
// client/js/RemotePlayer.js - Renderizado de jugadores remotos
// ============================================================

class RemotePlayer {
  constructor(scene, data) {
    this.scene    = scene;
    this.id       = data.id;
    this.name     = data.name;
    this.alive    = data.alive !== false;

    // Interpolación de posición (para movimiento suave)
    this.currentPos  = { ...data.position };
    this.targetPos   = { ...data.position };
    this.currentRot  = { y: data.rotation?.y || 0 };
    this.targetRot   = { y: data.rotation?.y || 0 };

    this.group = new THREE.Group();
    this._build();
    this.scene.add(this.group);

    // Label con el nombre
    this._buildNameTag();

    this.group.position.set(data.position.x, data.position.y, data.position.z);
  }

  _build() {
    // ── Cuerpo ─────────────────────────────────────────
    const bodyGeo = new THREE.BoxGeometry(0.6, 0.9, 0.3);
    const bodyMat = new THREE.MeshLambertMaterial({ color: 0x3366aa });
    this.bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    this.bodyMesh.position.y = 1.2;
    this.bodyMesh.castShadow = true;
    this.group.add(this.bodyMesh);

    // ── Cabeza ─────────────────────────────────────────
    const headGeo = new THREE.BoxGeometry(0.42, 0.42, 0.42);
    const headMat = new THREE.MeshLambertMaterial({ color: 0xffddaa });
    this.headMesh = new THREE.Mesh(headGeo, headMat);
    this.headMesh.position.y = 1.85;
    this.headMesh.castShadow = true;
    this.group.add(this.headMesh);

    // ── Piernas ────────────────────────────────────────
    const legGeo = new THREE.BoxGeometry(0.22, 0.7, 0.22);
    const legMat = new THREE.MeshLambertMaterial({ color: 0x223355 });
    this.legL = new THREE.Mesh(legGeo, legMat);
    this.legL.position.set(-0.15, 0.35, 0);
    this.legL.castShadow = true;
    this.group.add(this.legL);

    this.legR = new THREE.Mesh(legGeo, legMat);
    this.legR.position.set(0.15, 0.35, 0);
    this.legR.castShadow = true;
    this.group.add(this.legR);

    // ── Brazos ─────────────────────────────────────────
    const armGeo = new THREE.BoxGeometry(0.18, 0.7, 0.18);
    this.armL = new THREE.Mesh(armGeo, bodyMat);
    this.armL.position.set(-0.42, 1.2, 0);
    this.group.add(this.armL);

    this.armR = new THREE.Mesh(armGeo, bodyMat);
    this.armR.position.set(0.42, 1.2, 0);
    this.group.add(this.armR);

    // ── Arma en mano derecha ────────────────────────────
    const weaponGeo = new THREE.BoxGeometry(0.08, 0.08, 0.4);
    const weaponMat = new THREE.MeshLambertMaterial({ color: 0x333333 });
    this.weaponMesh3p = new THREE.Mesh(weaponGeo, weaponMat);
    this.weaponMesh3p.position.set(0.5, 1.1, -0.25);
    this.group.add(this.weaponMesh3p);

    // Shadow blob
    const shadowGeo = new THREE.CircleGeometry(0.4, 8);
    const shadowMat = new THREE.MeshBasicMaterial({ color:0x000000, transparent:true, opacity:0.3 });
    this.shadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.01;
    this.group.add(this.shadow);

    // ── Animación de piernas ───────────────────────────
    this.legTime = 0;
    this.isMoving = false;
  }

  _buildNameTag() {
    // Canvas para el nombre del jugador (billboard)
    const canvas = document.createElement('canvas');
    canvas.width  = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.roundRect(4, 4, 248, 56, 8);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px Rajdhani, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.name.slice(0, 16), 128, 32);

    const tex     = new THREE.CanvasTexture(canvas);
    const spriteMat = new THREE.SpriteMaterial({ map: tex, transparent: true });
    this.nameSprite = new THREE.Sprite(spriteMat);
    this.nameSprite.scale.set(2.5, 0.6, 1);
    this.nameSprite.position.y = 2.4;
    this.group.add(this.nameSprite);
  }

  // ── Recibir actualización del servidor ──────────────────
  update(data) {
    if (data.position) this.targetPos = data.position;
    if (data.rotation) this.targetRot = data.rotation;
    this.alive = data.alive !== false;
  }

  // ── Mostrar efecto de disparo recibido ──────────────────
  showHitEffect() {
    // Flash rojo en el cuerpo
    const origColor = this.bodyMesh.material.color.getHex();
    this.bodyMesh.material.color.setHex(0xff4444);
    setTimeout(() => this.bodyMesh.material.color.setHex(origColor), 100);
  }

  // ── Muerte ──────────────────────────────────────────────
  die() {
    this.alive = false;
    // Hacer caer al jugador
    this.group.rotation.z = Math.PI / 2;
    this.group.position.y = -0.3;
    this.nameSprite.visible = false;

    // Eliminar del escenario tras 8 segundos
    setTimeout(() => this.destroy(), 8000);
  }

  // ── Loop de actualización ───────────────────────────────
  tick(dt) {
    if (!this.group) return;

    // Interpolación suave de posición (lerp)
    const lerpSpeed = 12;
    this.currentPos.x += (this.targetPos.x - this.currentPos.x) * dt * lerpSpeed;
    this.currentPos.y += (this.targetPos.y - this.currentPos.y) * dt * lerpSpeed;
    this.currentPos.z += (this.targetPos.z - this.currentPos.z) * dt * lerpSpeed;

    this.group.position.set(this.currentPos.x, this.currentPos.y, this.currentPos.z);

    // Rotación del cuerpo
    const dy = this.targetRot.y - this.currentRot.y;
    this.currentRot.y += dy * dt * 10;
    this.group.rotation.y = this.currentRot.y;

    // Inclinación de la cabeza (pitch)
    if (this.targetRot.x !== undefined) {
      this.headMesh.rotation.x = this.targetRot.x * 0.5;
    }

    // Animación de caminar
    const speed = Math.sqrt(
      Math.pow(this.targetPos.x - this.currentPos.x, 2) +
      Math.pow(this.targetPos.z - this.currentPos.z, 2)
    ) * 20;
    this.isMoving = speed > 0.5;

    if (this.isMoving) {
      this.legTime += dt * Math.min(speed, 12);
      this.legL.rotation.x = Math.sin(this.legTime) * 0.6;
      this.legR.rotation.x = -Math.sin(this.legTime) * 0.6;
      this.armL.rotation.x = -Math.sin(this.legTime) * 0.4;
      this.armR.rotation.x = Math.sin(this.legTime) * 0.4;
    } else {
      this.legL.rotation.x *= 0.9;
      this.legR.rotation.x *= 0.9;
    }

    // Ocultar si muerto
    this.group.visible = this.alive;
  }

  destroy() {
    this.scene.remove(this.group);
  }
}
