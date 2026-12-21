export default async (H) => {
  await H.skipDialogs(3, 3000);
  const before = await H.ev(() => ({ x: __game.ranger.position.x, z: __game.ranger.position.z }));
  await H.ev(() => {
    const el = document.getElementById('touch');
    el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, pointerType: 'touch', clientX: 90, clientY: 700, bubbles: true, isPrimary: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, pointerType: 'touch', clientX: 90, clientY: 630, bubbles: true }));
  });
  await H.wait(5000);
  await H.shot('walk');
  const after = await H.ev(() => ({ x: __game.ranger.position.x, z: __game.ranger.position.z, sp: __game.ranger.speed }));
  H.logs.push('joystick ' + JSON.stringify(before) + ' -> ' + JSON.stringify(after));
  await H.ev(() => window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7, pointerType: 'touch', bubbles: true })));
  await H.ev(() => { const g = window.__game; g.ranger.place(-1, 112.5, Math.PI); g.cam.snapBehind(g.ranger); });
  for (let i = 0; i < 40; i++) {
    await H.wait(2000);
    const st = await H.ev(() => ({ shot: !!__game.cam.shot, t: __game.cam.shot?.t ?? -1, dlg: !document.getElementById('dialog').classList.contains('hidden') }));
    if (st.dlg) break;
  }
  await H.shot('rv-end');
  await H.skipDialogs(5, 3000);
  await H.wait(4000);
  await H.shot('rv-after');
  H.logs.push('obj ' + await H.ev(() => window.__game.state.progress.objective + ' mode ' + window.__game.mode));
};
