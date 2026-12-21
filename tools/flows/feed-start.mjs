// Smoke test: stand near the Baby Pen, press Feed, check the walk-in and that the math card opens.
// Run with: node tools/flow.mjs "fresh&obj=feed&maxdt=1" feed 390 844 tools/flows/feed-start.mjs
export default async (H) => {
  for (let i = 0; i < 20; i++) { await H.skipDialogs(1, 1500); if (await H.ev(() => __game.mode === 'play' && __game.input.enabled)) break; }
  await H.ev(() => { const g = __game, f = g.world.props.anchors.feedSpot; g.ranger.place(f.x + 2.2, f.z + 1.5, 0); g.cam.snapBehind(g.ranger); });
  await H.wait(3000);
  const ctx = await H.ev(() => __game.ctx?.id);
  await H.ev(() => __game.action());
  for (let i = 0; i < 30 && !(await H.ev(() => __game.card.isOpen)); i++) await H.skipDialogs(1, 2000);
  await H.shot('feed-card');
  const r = await H.ev(() => { const g = __game, f = g.world.props.anchors.feedSpot, p = g.ranger.position; return { d: +Math.hypot(p.x - f.x, p.z - f.z).toFixed(2), card: g.card.isOpen, mode: g.mode, err: window.__stats.err || null }; });
  H.logs.push('feed ctx=' + ctx + ' ' + JSON.stringify(r));
};
