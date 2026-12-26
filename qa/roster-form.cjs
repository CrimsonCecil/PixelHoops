// Check what the engine actually loads, including two-way players at the end of each bench.
const assert = require('node:assert/strict');
const P = require('./replay-record.cjs').load();
const { ARCH, ROSTER } = P.game;
const { columns, date, fields, ...source } = require('./form/season.json');
const teams = new Map(), espn = new Set(), nba = new Set(), numbers = new Set();
const legends = ROSTER.filter(k => ARCH[k].team === 'LEG');
assert.equal(legends.length, 50);
assert.equal(legends.filter(k => ARCH[k].skill).length, 50);
assert(legends.every(k => !ARCH[k].recent));
assert.equal(new Set(ROSTER).size, 581);
assert.equal(ROSTER.length, 581);
assert.equal(Object.keys(source).length, 531);
assert.equal(P.R5.F[0], 'pac');
let newCards = 0, changed = 0;
for (const [k, row] of Object.entries(source)) {
  const p = Object.fromEntries(columns.map((key, i) => [key, row[i]]));
  const a = ARCH[k];
  assert(ROSTER.includes(k) && a && a.team === p.team && a.num === p.num, k);
  assert(Math.abs(a.h - p.inches * .0254) <= .005, k);
  assert.equal(P.RX.directory[k][0], p.name);
  assert.equal(P.RX.directory[k][1], Number(p.experience === 0 && !p.prior?.length && p.team !== 'FA'));
  assert(!espn.has(p.espn), k);
  espn.add(p.espn);
  assert(Number.isSafeInteger(p.nba) && p.nba > 0 && !nba.has(p.nba), k + ' NBA ID');
  nba.add(p.nba);
  if (a.team === 'FA') assert.equal(a.num, null, k);
  if (!teams.has(a.team)) teams.set(a.team, []);
  teams.get(a.team).push(k);
  if (a.num != null) {
    const pair = a.team + '/' + a.num;
    assert(!numbers.has(pair), pair);
    numbers.add(pair);
  }
  if (p.newCard) {
    newCards++;
    assert.equal(a.full, p.newCard);
    assert.deepEqual(Array.from(P.measurements[k]).slice(0,2), [p.inches, p.pounds]);
  }
  assert(a.ovr >= 72 && a.ovr <= 97, k);
  for (const f of 'three mid close lay dunk spd acc hnd str def lat dcon intD stl blk dreb oreb sta vert ft'.split(' ')) {
    assert(a[f] >= 0 && a[f] <= 1, k + ' ' + f);
  }
  assert.equal(P.R5.P[k].length, P.R5.F.length, k);
  assert.equal(P.R2K.FT[k].length, 2, k);
  assert([...P.R5.P[k], ...P.R2K.FT[k]].every(x => Number.isInteger(x) && x > 0 && x <= 99), k);
  if (!a.recent || !Object.keys(a.recent.changes).length) continue;
  changed++;
  assert(a.recent.games >= 3 && a.recent.minutes >= 48, k);
  for (const [f, d] of Object.entries(a.recent.changes)) {
    assert(['three','close','stl','blk','dreb','oreb','pac'].includes(f), f);
    assert(Number.isInteger(d) && d !== 0 && Math.abs(d) <= 2, k);
  }
}
assert.equal(newCards, 195);
assert.deepEqual(teams.get('FA').sort(), ['akokereke','drewpeterson','kevinmccullarjr','lawsonlovering','orlandorobinson']);
assert.equal(Object.keys(source).filter(k => P.RX.directory[k][1]).length, 73);
for (const [k,team,num] of [['zekennaji','LAC',20], ['shead','TOR',1], ['jonasaidoo','UTA',25]]) {
  assert.deepEqual([ARCH[k].team,ARCH[k].num], [team,num], k);
}
assert.equal(ARCH.garytrentjr.num, null);
teams.delete('FA');
assert.equal(teams.size, 30);
for (const team of ['LAL','MEM']) assert.equal(teams.get(team).length, 18, team);
assert.equal(ARCH.garytrentjr.team, 'POR');
assert.equal(ARCH.tyrekekey.team, 'TOR');
assert.equal(ARCH.drewpeterson.team, 'FA');
assert.equal(P.T5.teamList().length, 30);
assert(!P.T5.teamList().includes('FA'));
assert.equal([...teams.values()].flat().length, 526);
assert.equal(ARCH[P.T5.lineup('BKN').start[4]].pos, '中锋', '前八无人打中锋时也能选到中锋');
assert.deepEqual(Array.from(P.T5.lineup('GSW').start).slice(2,4), ['butler','draymond']);
const codes = [...teams.keys()];
for (let i = 0; i < codes.length; i += 2) {
  P.T5.start({home:codes[i], away:codes[i+1], human:-1});
  for (const team of P.T5.T.tm) {
    const roster = teams.get(team.ab);
    assert(roster.length >= 14 && roster.length <= 20);
    assert.equal(team.on.length, 5);
    assert.equal(new Set(team.on.map(p => p.arch.key)).size, 5);
    assert.deepEqual(Array.from(team.ros, r => r.key).sort(), roster.slice().sort(), team.ab);
  }
}
console.log('PASS', date, teams.size, 'teams,', espn.size, 'players,', newCards, 'added,', changed, 'with recent changes');
