import { Game } from './game.js';
const loading = document.getElementById('loading');
try {
  window.game = new Game();
  loading.classList.add('hidden');
  document.getElementById('title').classList.remove('hidden');
} catch (e) {
  loading.innerHTML = `<div style="color:#f88">Failed to start: ${e.message}<br><small>${(e.stack || '').split('\n').slice(0, 4).join('<br>')}</small></div>`;
  console.error(e);
}
