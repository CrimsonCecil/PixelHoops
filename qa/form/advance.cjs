// Convert confirmed performance directions into one week's cumulative card offsets.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const form = require('../../js/form.js');

function advance(PH, {before, end, gameIds, evidence}) {
  form.apply(PH,before);
  const {ARCH, ROSTER} = PH.game;
  const {fields, score} = PH.formRatings;
  const players = {}, previous = {};
  for (const key of ROSTER) {
    const a = ARCH[key];
    if (!a.team || a.team === 'LEG') continue;
    // Migrate the first release from the actual card, including rounding and floors.
    const old = a.recent?.changes || {};
    const carried = Object.keys(old).length > 0;
    if (!evidence[key] && !carried) continue;
    if (carried) previous[key] = old;
    const [games,minutes,directions] = evidence[key] || [0,0,{}];
    const next = {...old};
    for (const [f,dir] of Object.entries(directions)) {
      assert(fields.includes(f) && [-1,0,1].includes(dir));
      const current = old[f] || 0;
      // Missing means hold. Confirmed neutral moves a single point back toward zero.
      const step = dir || -Math.sign(current);
      const wanted = Math.max(-6, Math.min(6,current + step));
      const delta = score(a,f,wanted,true) - score(a,f,0);
      if (delta) next[f] = delta;
      else delete next[f];
    }
    players[key] = [games,minutes,next];
  }
  const next = {schema:2, base:before.base, end, games:gameIds.length, gameIds, players, previousEnd:before.end, previous};
  assert(form.valid(PH,next),'Invalid weekly player ratings');
  return next;
}

if (require.main === module) {
  const PH = require('../replay-record.cjs').load();
  const input = JSON.parse(fs.readFileSync(0,'utf8'));
  process.stdout.write(JSON.stringify(advance(PH,input)));
}
module.exports = advance;
