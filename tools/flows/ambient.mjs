// Ambient life check: fireflies on the jungle trail, birds over the valley from the overlook.
// Run with: node tools/flow.mjs "fresh&obj=free&maxdt=1" amb 390 844 tools/flows/ambient.mjs [webgl]
export default async (H) => {
  for (let i = 0; i < 20; i++) { await H.skipDialogs(1, 1500); if (await H.ev(() => __game.mode === 'play' && __game.input.enabled)) break; }
  await H.ev(() => { const g = __game; g.ranger.place(1, 150, Math.PI); g.cam.snapBehind(g.ranger); });
  await H.wait(9000);
  await H.shot('fireflies');
  const f = await H.ev(() => { const a = __game.world.ambient; return { live: a.flies.filter((x) => x.live).length, gain: +a.gain.value.toFixed(2) }; });
  H.logs.push('fireflies ' + JSON.stringify(f));
  // Birds: freeze two flocks in view of the overlook (far), then bring one close to check the shape.
  await H.ev(() => { const g = __game, A = g.world.ambient; g.ranger.place(-3, 99, Math.PI); g.cam.snapBehind(g.ranger);
    A.flocks[0].speed = 0; A.flocks[0].theta = -1.4; A.flocks[2].speed = 0; A.flocks[2].theta = -1.75; });
  await H.wait(6000);
  await H.shot('birds');
  await H.ev(() => { const f = __game.world.ambient.flocks[1]; f.speed = 0; f.cx = -3; f.cz = 70; f.rx = f.rz = 10; f.theta = 0; f.lift = 6; });
  await H.wait(6000);
  await H.shot('birds-near');
  const b = await H.ev(() => { const a = __game.world.ambient; const p = a.birdPos.array; return { gain: +a.gain.value.toFixed(2), n: a.birdCount, y0: +p[1].toFixed(1), err: window.__stats.err || null, calls: window.__stats.calls }; });
  H.logs.push('birds ' + JSON.stringify(b));
};
