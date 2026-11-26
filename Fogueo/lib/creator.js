// Blankfire · historial del creador de una moneda (con el informe completo de RugCheck).
// Un creador que lanza moneda tras moneda y las deja morir es el rug de manual: vuelve a hacerlo.
// «Muerta» = vale menos de $10K de market cap y salió hace más de 6 h (no le dio tiempo a nada).
export const DEAD_MC = 10000;
export function creatorHistory(report, mint, now = Date.now()) {
  if (!report || typeof report !== 'object') return null;
  const list = Array.isArray(report.creatorTokens) ? report.creatorTokens : [];
  const others = list.filter((t) => t && t.mint && t.mint !== mint);
  let dead = 0, alive = 0, young = 0, best = 0;
  for (const t of others) {
    const mc = Number(t.marketCap) || 0;
    const at = Date.parse(t.createdAt || '') || 0;
    best = Math.max(best, mc);
    if (at && now - at < 6 * 3600e3) { young++; continue; }
    if (mc < DEAD_MC) dead++;
    else if (mc >= 100000) alive++;
  }
  return { creator: typeof report.creator === 'string' ? report.creator : null, total: others.length, dead, alive, young, best, rugged: report.rugged === true };
}
// Nivel para el panel y el bot: 0 muertas = bien, 2–4 = cuidado, 5 o más = evitar (lanza y abandona).
export function creatorLevel(h) {
  if (!h) return 'na';
  if (h.rugged || h.dead >= 5) return 'bad';
  if (h.dead >= 2 || h.young >= 3) return 'warn';
  return 'ok';
}
