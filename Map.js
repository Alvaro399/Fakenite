// ============================================================
// client/js/Map.js - Generación del mapa 3D con Three.js
// ============================================================

class BRMap {
  constructor(scene) {
    this.scene    = scene;
    this.objects  = [];  // objetos con colisión
    this.collidables = []; // BBoxes de colisión
  }

  build() {
    this._buildTerrain();
    this._buildSkyAndLighting();
    this._buildOcean();
    this._buildCity();
    this._buildForest();
    this._buildMilitary();
    this._buildMountains();
    this._buildBoundaries();
  }

  // ── Terreno base ────────────────────────────────────────
  _buildTerrain() {
    const geo = new THREE.PlaneGeometry(2000, 2000, 80, 80);
    geo.rotateX(-Math.PI / 2);

    // Elevar vértices para crear colinas
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      // Combinación de senos para terreno orgánico
      const h = Math.sin(x * 0.008) * 4 +
                Math.sin(z * 0.006) * 3 +
                Math.sin((x + z) * 0.004) * 2 +
                Math.cos(x * 0.015 + z * 0.01) * 1.5;
      pos.setY(i, Math.max(h, 0));
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();

    // Material con color de hierba/tierra
    const mat = new THREE.MeshLambertMaterial({
      color: 0x4a7c3f,
      vertexColors: false
    });

    const terrain = new THREE.Mesh(geo, mat);
    terrain.receiveShadow = true;
    terrain.name = 'terrain';
    this.scene.add(terrain);
  }

  // ── Cielo e iluminación ─────────────────────────────────
  _buildSkyAndLighting() {
    // Fondo del cielo
    this.scene.background = new THREE.Color(0x87CEEB);
    this.scene.fog = new THREE.FogExp2(0x87CEEB, 0.0015);

    // Luz ambiental
    const ambient = new THREE.AmbientLight(0x6699bb, 0.6);
    this.scene.add(ambient);

    // Sol (luz direccional con sombras)
    const sun = new THREE.DirectionalLight(0xfff0cc, 1.2);
    sun.position.set(300, 400, 200);
    sun.castShadow = true;
    sun.shadow.mapSize.width  = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far  = 1500;
    sun.shadow.camera.left = sun.shadow.camera.bottom = -600;
    sun.shadow.camera.right = sun.shadow.camera.top = 600;
    this.scene.add(sun);

    // Luz de relleno
    const fill = new THREE.HemisphereLight(0x87CEEB, 0x3d5a2a, 0.4);
    this.scene.add(fill);

    // Niebla volumétrica simple (plano semi-transparente bajo)
    const fogGeo = new THREE.PlaneGeometry(2000, 2000);
    fogGeo.rotateX(-Math.PI / 2);
    const fogMat = new THREE.MeshBasicMaterial({
      color: 0x88aacc, transparent: true, opacity: 0.08, side: THREE.DoubleSide
    });
    const fogPlane = new THREE.Mesh(fogGeo, fogMat);
    fogPlane.position.y = 0.5;
    this.scene.add(fogPlane);
  }

  // ── Océano ──────────────────────────────────────────────
  _buildOcean() {
    const geo = new THREE.PlaneGeometry(3000, 3000);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshPhongMaterial({
      color: 0x0055aa,
      transparent: true,
      opacity: 0.8,
      shininess: 100,
      specular: 0x44aaff
    });
    const ocean = new THREE.Mesh(geo, mat);
    ocean.position.y = -0.5;
    ocean.receiveShadow = true;
    this.scene.add(ocean);
  }

  // ── Zona urbana (ciudad) ─────────────────────────────────
  _buildCity() {
    const cityCenter = { x: 100, z: -50 };
    const buildingColors = [0x8899aa, 0x778899, 0x99aabb, 0x556677];

    // Calles
    for (let i = -3; i <= 3; i++) {
      this._makeRoad(cityCenter.x + i * 30 - 40, cityCenter.z, 200, 8, false);
      this._makeRoad(cityCenter.x, cityCenter.z + i * 30 - 40, 8, 200, true);
    }

    // Edificios
    const buildingDefs = [
      {x:-60,z:-90,w:18,d:18,h:25}, {x:-30,z:-90,w:14,d:14,h:18},
      {x:0,  z:-90,w:20,d:16,h:30}, {x:32, z:-90,w:16,d:18,h:22},
      {x:60, z:-90,w:18,d:14,h:35},
      {x:-60,z:-55,w:14,d:16,h:15}, {x:-30,z:-55,w:18,d:18,h:20},
      {x:5,  z:-55,w:24,d:20,h:28}, {x:38, z:-55,w:16,d:16,h:18},
      {x:-60,z:-20,w:20,d:18,h:20}, {x:-25,z:-20,w:16,d:16,h:12},
      {x:10, z:-20,w:20,d:20,h:40}, {x:45, z:-20,w:14,d:18,h:22},
      {x:-55,z:15, w:18,d:14,h:18}, {x:-20,z:15, w:16,d:16,h:25},
      {x:15, z:15, w:20,d:18,h:15}, {x:50, z:15, w:18,d:16,h:20},
    ];

    for (const b of buildingDefs) {
      const color = buildingColors[Math.floor(Math.random() * buildingColors.length)];
      this._makeBuilding(cityCenter.x + b.x, b.z, b.w, b.d, b.h, color);
    }
  }

  _makeBuilding(x, z, width, depth, height, color) {
    const geo = new THREE.BoxGeometry(width, height, depth);
    const mat = new THREE.MeshLambertMaterial({ color });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, height / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.collidables.push(new THREE.Box3().setFromObject(mesh));

    // Techo
    const roofGeo = new THREE.BoxGeometry(width + 0.4, 0.5, depth + 0.4);
    const roofMat = new THREE.MeshLambertMaterial({ color: 0x445566 });
    const roof    = new THREE.Mesh(roofGeo, roofMat);
    roof.position.set(x, height + 0.25, z);
    this.scene.add(roof);

    // Ventanas (sprite simulado con pequeñas cajas)
    const wMat = new THREE.MeshBasicMaterial({ color: 0xffeeaa, transparent: true, opacity: 0.7 });
    for (let floor = 1; floor < Math.floor(height / 4); floor++) {
      for (let w = 0; w < Math.floor(width / 4); w++) {
        const wGeo = new THREE.BoxGeometry(1.2, 1.5, 0.05);
        const wMesh = new THREE.Mesh(wGeo, wMat);
        wMesh.position.set(x - width/2 + 2 + w*4, floor * 4, z + depth/2 + 0.02);
        this.scene.add(wMesh);
      }
    }
  }

  _makeRoad(x, z, width, depth, isHorizontal) {
    const geo = new THREE.BoxGeometry(isHorizontal ? depth : width, 0.1, isHorizontal ? width : depth);
    const mat = new THREE.MeshLambertMaterial({ color: 0x333344 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, 0.05, z);
    this.scene.add(mesh);
  }

  // ── Bosque ───────────────────────────────────────────────
  _buildForest() {
    const treePositions = [];
    for (let i = 0; i < 200; i++) {
      const angle = Math.random() * Math.PI * 2;
      const r = 200 + Math.random() * 300;
      treePositions.push({
        x: Math.cos(angle) * r - 200,
        z: Math.sin(angle) * r + 100
      });
    }

    for (const p of treePositions) {
      this._makeTree(p.x, p.z);
    }

    // Arbustos
    for (let i = 0; i < 60; i++) {
      const angle = Math.random() * Math.PI * 2;
      const r = 150 + Math.random() * 250;
      this._makeBush(Math.cos(angle) * r - 150, Math.sin(angle) * r + 80);
    }
  }

  _makeTree(x, z) {
    const height = 6 + Math.random() * 8;
    const trunkH = height * 0.35;

    // Tronco
    const trunkGeo = new THREE.CylinderGeometry(0.3, 0.45, trunkH, 6);
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5c3d1a });
    const trunk    = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.set(x, trunkH/2, z);
    trunk.castShadow = true;
    this.scene.add(trunk);

    // Copa (3 capas de conos)
    const greenShade = [0x2d6e2d, 0x3a8a2d, 0x228822];
    for (let l = 0; l < 3; l++) {
      const coneH = height * 0.4;
      const coneGeo = new THREE.ConeGeometry(2.5 - l * 0.4, coneH, 7);
      const coneMat = new THREE.MeshLambertMaterial({ color: greenShade[l] });
      const cone    = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(x, trunkH + l * coneH * 0.55, z);
      cone.castShadow = true;
      this.scene.add(cone);
    }

    // Colisión del tronco
    const box = new THREE.Box3(
      new THREE.Vector3(x-0.5, 0, z-0.5),
      new THREE.Vector3(x+0.5, trunkH, z+0.5)
    );
    this.collidables.push(box);
  }

  _makeBush(x, z) {
    const geo = new THREE.SphereGeometry(1 + Math.random() * 0.8, 5, 4);
    const mat = new THREE.MeshLambertMaterial({ color: 0x1a5c1a });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.scale.y = 0.7;
    mesh.position.set(x, 0.7, z);
    mesh.castShadow = true;
    this.scene.add(mesh);
  }

  // ── Base militar ─────────────────────────────────────────
  _buildMilitary() {
    const mx = -250, mz = -150;

    // Bunkers
    const bunkerPositions = [
      {x:0,z:0,w:20,d:15,h:4}, {x:30,z:10,w:16,d:12,h:4},
      {x:-25,z:20,w:20,d:16,h:4}, {x:10,z:35,w:30,d:20,h:5}
    ];
    for (const b of bunkerPositions) {
      this._makeBunker(mx + b.x, mz + b.z, b.w, b.d, b.h);
    }

    // Torre de guardia
    this._makeTower(mx + 50, mz - 20);
    this._makeTower(mx - 30, mz - 20);

    // Vallas
    for (let i = -80; i < 80; i += 4) {
      this._makeFence(mx + i, mz - 60);
      this._makeFence(mx + i, mz + 70);
    }
    for (let i = -60; i < 70; i += 4) {
      this._makeFence(mx - 80, mz + i);
      this._makeFence(mx + 80, mz + i);
    }
  }

  _makeBunker(x, z, w, d, h) {
    // Cuerpo del bunker
    const geo = new THREE.BoxGeometry(w, h, d);
    const mat = new THREE.MeshLambertMaterial({ color: 0x7a8a6a });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, h/2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.collidables.push(new THREE.Box3().setFromObject(mesh));

    // Sacos de arena alrededor
    for (let i = 0; i < 6; i++) {
      const bagGeo = new THREE.SphereGeometry(0.6, 5, 4);
      const bagMat = new THREE.MeshLambertMaterial({ color: 0x8B7355 });
      const bag = new THREE.Mesh(bagGeo, bagMat);
      bag.scale.y = 0.5;
      bag.position.set(x - w/2 + i * (w/5), h, z + d/2);
      this.scene.add(bag);
    }
  }

  _makeTower(x, z) {
    // Pilar
    const pGeo = new THREE.BoxGeometry(2, 12, 2);
    const pMat = new THREE.MeshLambertMaterial({ color: 0x666655 });
    const pillar = new THREE.Mesh(pGeo, pMat);
    pillar.position.set(x, 6, z);
    pillar.castShadow = true;
    this.scene.add(pillar);
    // Plataforma
    const platGeo = new THREE.BoxGeometry(5, 0.5, 5);
    const plat = new THREE.Mesh(platGeo, pMat);
    plat.position.set(x, 12, z);
    this.scene.add(plat);
    this.collidables.push(new THREE.Box3().setFromObject(plat));
  }

  _makeFence(x, z) {
    const pGeo = new THREE.BoxGeometry(0.2, 2, 0.2);
    const mat  = new THREE.MeshLambertMaterial({ color: 0x555544 });
    const post = new THREE.Mesh(pGeo, mat);
    post.position.set(x, 1, z);
    this.scene.add(post);
  }

  // ── Montañas ─────────────────────────────────────────────
  _buildMountains() {
    const mountainPositions = [
      {x:400, z:-300, r:80, h:120},
      {x:350, z:-200, r:60, h:90},
      {x:450, z:-350, r:50, h:70},
      {x:-400,z:300, r:70, h:100},
      {x:-350,z:350, r:55, h:80},
    ];

    for (const m of mountainPositions) {
      const geo = new THREE.ConeGeometry(m.r, m.h, 10);
      const mat = new THREE.MeshLambertMaterial({ color: 0x777766 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(m.x, m.h/2 - 5, m.z);
      mesh.castShadow = true;
      this.scene.add(mesh);

      // Capa de nieve
      const snowGeo = new THREE.ConeGeometry(m.r * 0.3, m.h * 0.35, 8);
      const snowMat = new THREE.MeshLambertMaterial({ color: 0xeeeeff });
      const snow = new THREE.Mesh(snowGeo, snowMat);
      snow.position.set(m.x, m.h * 0.82, m.z);
      this.scene.add(snow);
    }
  }

  // ── Límites del mapa ─────────────────────────────────────
  _buildBoundaries() {
    // Muros invisibles en los bordes del mapa (1000m de radio)
    const wallH = 50, wallT = 2, wallL = 2000;
    const walls = [
      {x:0,    z:-1000, rx:0,  ry:0},
      {x:0,    z:1000,  rx:0,  ry:Math.PI},
      {x:-1000,z:0,     rx:0,  ry:Math.PI/2},
      {x:1000, z:0,     rx:0,  ry:-Math.PI/2},
    ];

    for (const w of walls) {
      const geo = new THREE.BoxGeometry(wallL, wallH, wallT);
      const mat = new THREE.MeshBasicMaterial({ visible: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(w.x, wallH/2, w.z);
      mesh.rotation.y = w.ry;
      this.scene.add(mesh);
      this.collidables.push(new THREE.Box3().setFromObject(mesh));
    }
  }

  // ── Colisión con el terreno (raycast hacia abajo) ─────────
  getGroundHeight(x, z) {
    // Aproximación con la función del terreno
    const h = Math.sin(x * 0.008) * 4 +
              Math.sin(z * 0.006) * 3 +
              Math.sin((x + z) * 0.004) * 2 +
              Math.cos(x * 0.015 + z * 0.01) * 1.5;
    return Math.max(h, 0);
  }

  // ── Decoraciones animadas ────────────────────────────────
  update(dt) {
    // (animaciones del mapa como agua, nubes, etc. - pendiente ampliar)
  }
}
