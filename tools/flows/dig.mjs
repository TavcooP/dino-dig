// Dig Site: stand at the dig, press Dig, answer 6 problems (problem 2 wrong first, to see the hints),
// then watch the fossil reveal and check the game returns to free play.
// Run with: node tools/flow.mjs "fresh&obj=dig&maxdt=1" dig 390 844 tools/flows/dig.mjs [webgl]
export default async (H) => {
  const { page } = H;
  const click = (sel) => page.locator(sel).first().click({ timeout: 90000 });
  const type = async (v) => {
    for (const ch of String(Number.isInteger(v) ? v : Number(v.toFixed(6)))) {
      if (ch === '.') await click('#card [data-k="dot"]');
      else if (/\d/.test(ch)) await click(`#card [data-n="${ch}"]`);
    }
  };
  const dialogOpen = () => H.ev(() => !document.getElementById('dialog').classList.contains('hidden'));
  for (let i = 0; i < 20; i++) { await H.skipDialogs(1, 1500); if (await H.ev(() => __game.mode === 'play' && __game.input.enabled)) break; }
  await H.ev(() => { const g = __game, d = g.world.props.anchors.digSpot; g.ranger.place(d.x + 2.2, d.z + 1.5, 0); g.cam.snapBehind(g.ranger); });
  await H.wait(3000);
  H.logs.push('dig ctx=' + (await H.ev(() => __game.ctx?.id)));
  await H.ev(() => __game.action());
  const results = [];
  for (let i = 0; i < 6; i++) {
    let got = false;
    for (let k = 0; k < 90 && !got; k++) {
      got = await H.ev(() => { const g = __game; return g.card.isOpen && !!g.card.current && g.card.current !== window.__last && !!document.querySelector('#card [data-k="check"], #card [data-choice]'); });
      if (!got) { if (await dialogOpen()) await click('#sayNext').catch(() => {}); await H.wait(2000); }
    }
    if (!got) { H.logs.push(`problem ${i + 1} never appeared`); break; }
    const p = await H.ev(() => { const c = __game.card.current; window.__last = c; return { skill: c.skill, text: c.text, correct: c.correct ?? null, choices: !!c.choices, fields: c.fields?.map((f) => f.value) ?? null }; });
    await H.wait(800);
    if (i === 0) await H.shot('card');
    const wrong = i === 1;
    if (p.choices) {
      if (wrong) { await click(`#card [data-choice="${p.correct === 0 ? 1 : 0}"]`); await H.wait(700); await click('#card [data-k="hint"]').catch(() => {}); await H.wait(900); await H.shot('hint'); }
      await click(`#card [data-choice="${p.correct}"]`);
    } else {
      for (let f = 0; f < p.fields.length; f++) { await click(`#card [data-slot="${f}"]`); await type(wrong && f === 0 ? p.fields[0] + 1 : p.fields[f]); }
      if (wrong) {
        await click('#card [data-k="check"]'); await H.wait(700);
        await click('#card [data-k="hint"]').catch(() => {}); await H.wait(700);
        await click('#card [data-k="hint"]').catch(() => {}); await H.wait(900);
        await H.shot('hint');
        await click('#card [data-slot="0"]');
        for (let k = 0; k < 9; k++) await click('#card [data-k="del"]');
        await type(p.fields[0]);
      }
      await click('#card [data-k="check"]');
    }
    await page.locator('#card [data-k="next"]').first().waitFor({ timeout: 90000 });
    const good = await page.locator('#card .feedback.good').count();
    results.push(`${p.skill}:${good ? 'ok' : 'NO-CHECK'}`);
    await click('#card [data-k="next"]');
    if (i === 2) { await H.wait(1500); await H.shot('tiles'); }
  }
  for (let k = 0; k < 30 && (await H.ev(() => __game.card.isOpen)); k++) await H.wait(1000);
  await H.wait(3000);
  await H.shot('fossil');
  for (let k = 0; k < 90 && !(await H.ev(() => __game.mode === 'play' && !__game.busy)); k++) { if (await dialogOpen()) await click('#sayNext').catch(() => {}); await H.wait(2000); }
  await H.wait(2000);
  await H.shot('after');
  const s = await H.ev(() => { const g = __game, st = g.state; return { mode: g.mode, busy: !!g.busy, obj: st?.progress?.objective, digs: st?.progress?.digs, fossils: st?.progress?.fossils?.length ?? st?.progress?.fossils, err: window.__stats.err || null }; });
  H.logs.push('dig results ' + results.join(' ') + ' ' + JSON.stringify(s));
};
