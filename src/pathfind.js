// Grid A* used by creatures that get stuck behind buildings (game-ai skill: coarse graph, cached path,
// no diagonal corner cutting, admissible octile heuristic, capped expansions for unreachable goals).
const SQ2 = Math.SQRT2;
export function octile(dx, dy) { dx = Math.abs(dx); dy = Math.abs(dy); return Math.max(dx, dy) + (SQ2 - 1) * Math.min(dx, dy); }

// blocked(i, j) -> bool for cells in [0,w)x[0,h). Returns { path: [[i,j],...], cost } or null.
export function astar(w, h, start, goal, blocked, opts = {}) {
  const maxExpand = opts.maxExpand ?? 4000, H = opts.heuristic ?? octile;
  const N = w * h, idx = (i, j) => j * w + i;
  const g = new Float64Array(N).fill(Infinity), came = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
  const heap = []; // binary heap of [f, node]
  const push = (f, n) => { heap.push([f, n]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return top; };
  const s = idx(start[0], start[1]), t = idx(goal[0], goal[1]);
  if (blocked(goal[0], goal[1])) return null;
  g[s] = 0; push(H(goal[0] - start[0], goal[1] - start[1]), s);
  let expanded = 0;
  while (heap.length) {
    const [, n] = pop();
    if (closed[n]) continue; closed[n] = 1;
    if (n === t) break;
    if (++expanded > maxExpand) return null;
    const i = n % w, j = (n / w) | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= w || nj >= h || blocked(ni, nj)) continue;
      if (di && dj && (blocked(i + di, j) || blocked(i, j + dj))) continue; // no corner cutting
      const m = idx(ni, nj), ng = g[n] + (di && dj ? SQ2 : 1);
      if (ng < g[m]) { g[m] = ng; came[m] = n; push(ng + H(goal[0] - ni, goal[1] - nj), m); }
    }
  }
  if (!closed[t]) return null;
  const path = []; for (let n = t; n !== -1; n = came[n]) path.push([n % w, (n / w) | 0]);
  return { path: path.reverse(), cost: g[t] };
}
