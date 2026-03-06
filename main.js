// ============================================================
// client/js/main.js - Punto de entrada del juego
// ============================================================

let game = null;

window.addEventListener('DOMContentLoaded', () => {

  // ── Crear instancia del juego ──────────────────────────
  game = new Game();
  game.init();

  // ── Menú principal ─────────────────────────────────────
  const btnPlay   = document.getElementById('btn-play');
  const inputName = document.getElementById('input-name');

  // Nombre guardado
  const saved = localStorage.getItem('br_player_name');
  if (saved) inputName.value = saved;

  // Click JUGAR
  btnPlay.addEventListener('click', () => {
    const name = inputName.value.trim() || `Player_${Math.random().toString(36).slice(2,6).toUpperCase()}`;
    localStorage.setItem('br_player_name', name);

    // Ocultar menú
    document.getElementById('screen-menu').style.display = 'none';

    // Conectar y unirse al lobby
    game.join(name);
  });

  // Enter en el input
  inputName.addEventListener('keydown', e => {
    if (e.key === 'Enter') btnPlay.click();
  });

  // ── Botón volver al menú (pantalla de fin) ──────────────
  document.getElementById('btn-menu')?.addEventListener('click', () => {
    document.getElementById('screen-end').style.display = 'none';
    document.getElementById('screen-menu').style.display = 'flex';
    document.getElementById('screen-menu').classList.add('active');
  });

  // ── Botón espectador / menú tras eliminación ────────────
  document.getElementById('btn-spectate')?.addEventListener('click', () => {
    document.getElementById('screen-eliminated').style.display = 'none';
    // En este prototipo volvemos al menú (puedes implementar espectador)
    document.getElementById('screen-menu').style.display = 'flex';
  });

  // ── Tecla Escape para salir del pointer lock ────────────
  document.addEventListener('keydown', e => {
    if (e.code === 'Escape' && document.pointerLockElement) {
      document.exitPointerLock();
    }
  });

  // ── Info del juego en consola ───────────────────────────
  console.log('%c BATTLE ROYALE FPS ', 'background:#e8ff00;color:#000;font-size:18px;font-weight:bold;padding:4px 12px;');
  console.log('%c Controls:', 'color:#aaa;font-size:12px;');
  console.log('%c WASD = Move | Shift = Sprint | Space = Jump', 'color:#666;font-size:11px;');
  console.log('%c Ctrl = Crouch | R = Reload | E = Pickup | G = Grenade', 'color:#666;font-size:11px;');
  console.log('%c Click = Shoot | Right Click = Aim | Mouse = Look', 'color:#666;font-size:11px;');
});
