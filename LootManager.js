// ============================================================
// server/LootManager.js - Gestión del loot en el mapa
// ============================================================
const { v4: uuidv4 } = require('uuid');

// Definición de armas
const WEAPONS = {
  pistol:    { id:'pistol',   name:'Pistola M9',     damage:22, fireRate:400, magSize:12, reload:1.5, range:300, type:'semi'  },
  smg:       { id:'smg',      name:'MP5',             damage:18, fireRate:120, magSize:30, reload:2.0, range:400, type:'auto'  },
  rifle:     { id:'rifle',    name:'M4 Assault Rifle',damage:33, fireRate:150, magSize:30, reload:2.3, range:800, type:'auto'  },
  shotgun:   { id:'shotgun',  name:'SPAS-12',         damage:16, fireRate:700, magSize:8,  reload:3.0, range:150, type:'semi', pellets:8 },
  sniper:    { id:'sniper',   name:'AWM Sniper',       damage:100,fireRate:1400,magSize:5,  reload:3.8, range:2000,type:'bolt'  },
  rpg:       { id:'rpg',      name:'Lanzagranadas',   damage:120,fireRate:2000,magSize:1,  reload:4.0, range:600, type:'explosive', splash:8 },
};

const ITEMS = [
  { id:'healthpack',   name:'Botiquín',     weight:3, type:'heal',    value:50  },
  { id:'bandage',      name:'Venda',        weight:5, type:'heal',    value:15  },
  { id:'medkit',       name:'MedKit',       weight:1, type:'heal',    value:100 },
  { id:'shield_sm',   name:'Mini-Escudo',  weight:4, type:'shield',  value:25  },
  { id:'shield_lg',   name:'Escudo',       weight:2, type:'shield',  value:75  },
  { id:'grenade',     name:'Granada',      weight:3, type:'grenade', value:1   },
  { id:'ammo_rifle',  name:'Munición AR',  weight:5, type:'ammo',    weapon:'rifle',   amount:30 },
  { id:'ammo_shotgun',name:'Munición SG',  weight:4, type:'ammo',    weapon:'shotgun', amount:16 },
  { id:'ammo_sniper', name:'Munición SNP', weight:2, type:'ammo',    weapon:'sniper',  amount:10 },
];

// Tabla de loot por zona del mapa
const WEAPON_LOOT_TABLE = [
  { weapon:'pistol',  weight:30 },
  { weapon:'smg',     weight:20 },
  { weapon:'rifle',   weight:15 },
  { weapon:'shotgun', weight:12 },
  { weapon:'sniper',  weight:5  },
  { weapon:'rpg',     weight:3  },
];

class LootManager {
  constructor() {
    this.items   = new Map();  // id → loot item
    this._spawnInitial();
  }

  _spawnInitial() {
    // Spawn de armas
    for (let i = 0; i < 80; i++) {
      this._spawnWeaponRandom();
    }
    // Spawn de consumibles
    for (let i = 0; i < 120; i++) {
      this._spawnItemRandom();
    }
  }

  _randomMapPos() {
    const angle = Math.random() * Math.PI * 2;
    const r = Math.random() * 750;
    return {
      x: Math.cos(angle) * r,
      y: 0.5,
      z: Math.sin(angle) * r
    };
  }

  _pickWeighted(table) {
    const total = table.reduce((s, e) => s + e.weight, 0);
    let rand = Math.random() * total;
    for (const entry of table) {
      rand -= entry.weight;
      if (rand <= 0) return entry;
    }
    return table[0];
  }

  _spawnWeaponRandom() {
    const entry  = this._pickWeighted(WEAPON_LOOT_TABLE);
    const wDef   = WEAPONS[entry.weapon];
    const id     = uuidv4();
    const pos    = this._randomMapPos();

    this.items.set(id, {
      id,
      type:    'weapon',
      weaponId: wDef.id,
      name:    wDef.name,
      ammo:    wDef.magSize,
      reserve: wDef.magSize * 3,
      position: pos
    });
  }

  _spawnItemRandom() {
    const totalWeight = ITEMS.reduce((s, i) => s + i.weight, 0);
    let rand = Math.random() * totalWeight;
    let item = ITEMS[0];
    for (const it of ITEMS) {
      rand -= it.weight;
      if (rand <= 0) { item = it; break; }
    }
    const id  = uuidv4();
    const pos = this._randomMapPos();

    this.items.set(id, {
      id,
      type:     item.type,
      itemId:   item.id,
      name:     item.name,
      value:    item.value,
      weapon:   item.weapon,   // para ammo
      amount:   item.amount,
      position: pos
    });
  }

  getAll() {
    return Array.from(this.items.values());
  }

  getById(id) {
    return this.items.get(id) || null;
  }

  remove(id) {
    this.items.delete(id);
  }

  getWeaponDef(weaponId) {
    return WEAPONS[weaponId] || null;
  }

  getAllWeaponDefs() {
    return WEAPONS;
  }
}

module.exports = LootManager;
