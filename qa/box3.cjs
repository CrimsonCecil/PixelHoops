// 3V3 结算面板：Box / 9-Cat / 11-Cat / 高阶，两队各一段 + 头像 + 合计 + MVP
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout: () => {} });
ctx.window = ctx;
vm.runInContext('let seed = 7; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'game', 'team3']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
}
const { game, T3 } = ctx.PH, G = game.G;
game.seed(7);
T3.start({ slots: ['curry', 'edwards', 'jokic', 'lebron', 'durant', 'giannis'].map((arch) => ({ arch, role: 'cpu' })), target: 11, clock: 14, replay: false });
for (let i = 0; i < 60 * 900 && G.phase !== 'over'; i++) T3.tick(1 / 60, {});
assert.equal(G.phase, 'over', '3V3 game should finish');

const el = () => ({ classList: { toggle() {} }, dataset: {}, innerHTML: '', textContent: '', addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
const E = { over: el(), 'over-stats': el(), 'bx-note': el(), 'bx-bar': el(), n0: el(), n1: el() };
const painted = [];
Object.assign(ctx, { $: (id) => E[id], GM: game, G, circuitMatch: null, managerMatch:null, managerBox:false, show() {}, localSlot: 0, A99: v => Math.round(v * 99), portrait: (cv) => painted.push(cv),
  document: { querySelectorAll: () => [...E['over-stats'].innerHTML.matchAll(/data-pid="(\d)"/g), ...E['bx-note'].innerHTML.matchAll(/data-pid="(\d)"/g)].map((m) => ({ getAttribute: () => m[1] })) },
  escH: (x) => String(x == null ? '' : x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
  PH: Object.assign(ctx.PH, { audio: { play() {} } }) });
const main = fs.readFileSync(path.join(__dirname, '../js/main.js'), 'utf8');
vm.runInContext(main.slice(main.indexOf('  const BX ='), main.indexOf('  function showOver')) + '\nthis.BX = BX; this.renderBox = renderBox; this.box3Data = box3Data;', ctx);

ctx.renderBox();
let h = E['over-stats'].innerHTML;
const headers = (html) => [...html.slice(0, html.indexOf('</thead>')).matchAll(/<th\b[^>]*>([^<]+)<\/th>/g)].map(m => m[1]);
const rowOf = (html, id) => html.match(new RegExp('data-testid="b3-row-' + id + '"[\\s\\S]*?</tr>'))[0];
const cellOf = (row, stat) => row.match(new RegExp('<td data-stat="' + stat + '"[^>]*>([^<]*)</td>'))?.[1];
assert.equal((h.match(/data-testid="b3-row-/g) || []).length, 6, 'six player rows');
assert.match(h, /b3-team-0[\s\S]*b3-team-1/, 'home section before away');
assert.equal(painted.length, 6, 'only the six row avatars are painted');
assert.equal(E['bx-note'].textContent, '', 'no repeated MVP footer');
const D = ctx.box3Data();
for (const t of [0, 1]) {
  assert.equal(D.tot[t].pts, G.score[t], 'team ' + t + ' total points match score');
  assert.equal(D.tm[t].reduce((s, p) => s + D.P[p.id].pts, 0), G.score[t]);
}
assert.equal(D.mvp.tm, G.winner, 'MVP comes from the winning team');
assert.match(rowOf(h, D.mvp.id), /data-testid="b3-mvp"/);
assert.doesNotMatch(h, /胜项/, 'Box view has no category column');
const hasAlley = G.stats.some(s => s.alleyPass || s.alleyFga);
assert.deepEqual(headers(h), ['球员', '得分', '篮板', '前板', '助攻', '助失比', '投篮', '三分', '罚球', '抢断', '盖帽', '失误', '犯规', ...(hasAlley ? ['空接'] : [])]);
assert.doesNotMatch(h, /<small|<br|能力|>评分</);
for (const tm of [0, 1]) for (const k of ['ftm', 'fta', 'pf']) {
  assert.equal(D.tot[tm][k], D.tm[tm].reduce((n, p) => n + (G.stats[p.id][k] || 0), 0));
}
// 确认列重排没有串位，尤其是篮板、助攻、罚球。
for (const pl of G.players) {
  const row = rowOf(h, pl.id), s = G.stats[pl.id];
  assert.equal(cellOf(row, 'REB'), String(s.reb));
  assert.equal(cellOf(row, 'OREB'), String(s.oreb));
  assert.equal(cellOf(row, 'FT'), (s.ftm || 0) + '/' + (s.fta || 0));
  assert.equal(cellOf(row, 'AST'), String(s.ast || 0));
}
// GmSc 含 0.7×助攻，MVP 按此选出
for (const p of G.players) {
  const x = G.stats[p.id], want = (x.pts || 0) + 0.4 * x.fg - 0.7 * x.fga - 0.4 * ((x.fta || 0) - (x.ftm || 0)) + 0.7 * x.oreb + 0.3 * x.dreb + x.stl + 0.7 * x.blk - 0.4 * (x.pf || 0) - x.tov + 0.7 * (x.ast || 0);
  assert.ok(Math.abs(D.P[p.id].gms - want) < 1e-9, 'GmSc includes 0.7 per assist for ' + p.arch.name);
}
const best = D.tm[D.win].reduce((b, p) => (!b || D.P[p.id].gms > D.P[b.id].gms ? p : b), null);
assert.equal(D.mvp, best, 'MVP is the winning-team GmSc leader');
G.fouls = false; ctx.renderBox();
assert.doesNotMatch(E['over-stats'].innerHTML, />罚球<|>犯规</, 'no foul columns when the rule is off');
const s = G.stats[0];
Object.assign(s, { alleyFga: 3, alley: 2, alleyDunk: 1, alleyLay: 1, alleyCatch: 2, alleyTarget: 3, alleyTimed: 1 });
ctx.renderBox(); h = E['over-stats'].innerHTML;
assert.equal(headers(h).at(-1), '空接', 'special play follows core stats');
assert.equal(cellOf(rowOf(h, 0), 'OOP'), '2/3');
ctx.BX.adv = true; ctx.renderBox(); h = E['over-stats'].innerHTML;
const adv = rowOf(h, 0);
assert.equal(headers(h).filter(v => v === '前板').length, 1, 'advanced toggle does not duplicate offensive rebounds');
for (const [k, v] of [['OREB', String(s.oreb)], ['OOPD', '1'], ['OOPL', '1'], ['OOPT', '1'], ['OOPC', '2/3'], ['GmSc', D.P[0].gms.toFixed(1)]]) assert.equal(cellOf(adv, k), v, 'advanced column ' + k);
console.log('PASS: key stats first, compact cells, optional fouls/alley and intact advanced stats; team totals match the score (' + G.score.join(':') + ').');

ctx.BX.view = '11cat'; ctx.BX.adv = true; ctx.renderBox();
h = E['over-stats'].innerHTML;
const yahoo = ['投篮%', '罚球%', '三分命中', '得分', '前板', '篮板', '助攻', '抢断', '盖帽', '失误', '助失比'];
assert.deepEqual(headers(h).slice(1, 12), yahoo);
assert.doesNotMatch(h, /不计胜项|>晃倒<|>扣篮<|>3P%</);
for (const c of ['TS%', 'USG%', '评分', '胜项']) assert.ok(h.includes('>' + c + '<'), '11-Cat + 高阶 column ' + c);
ctx.BX.view = '9cat'; ctx.BX.adv = false; ctx.renderBox();
h = E['over-stats'].innerHTML;
for (const c of ['FG%', '3P%', '3PM', '得分', '篮板', '助攻', '抢断', '盖帽', '失误', '胜项']) assert.ok(h.includes('>' + c + '<'), '9-Cat column ' + c);
assert.equal((h.slice(0, h.indexOf('</thead>')).match(/<th[\s>]/g) || []).length, 12, '9-Cat is player column + 9 categories + 助失比 + 胜项');
const usg = D.tm[0].reduce((s, p) => s + (D.P[p.id].usg || 0), 0);
assert.ok(Math.abs(usg - 1) < 1e-9 || D.tot[0].fga + D.tot[0].tov === 0, 'team USG% sums to 100%');
console.log('PASS: 3V3 11-Cat + 高阶 shows category wins and advanced columns; team USG% sums to 100%.');

ctx.BX.view = 'totals'; ctx.renderBox();
h = E['over-stats'].innerHTML;
assert.match(h.slice(0, h.indexOf('</thead>')), /蓝队[\s\S]*本场对比[\s\S]*红队/);
const metrics = [...h.matchAll(/<th scope="row"[^>]*>([^<]+)<\/th>/g)].map(m => m[1]);
assert.deepEqual(metrics, ['得分', '篮板', '前板', '助攻', '助失比', '投篮', '三分', '抢断', '盖帽', '失误', '空接']);
assert.doesNotMatch(h, /b3-row-|b3-team-run|<canvas/, 'ordinary 3V3 overview has no player or circuit rows');
for (const [k, want] of [['PTS', G.score], ['REB', D.tot.map(t => t.reb)], ['OREB', D.tot.map(t => t.oreb)]]) {
  const row = h.match(new RegExp('<tr data-stat="' + k + '">[\\s\\S]*?</tr>'))[0];
  assert.deepEqual([...row.matchAll(/<td[^>]*><span>([^<]+)<\/span>/g)].map(m => +m[1]), [...want], 'each metric reads blue vs red');
}
console.log('PASS: the vertical team overview compares the same stat in both columns, including offensive rebounds.');

// 两队都投得差时，命中率较高的一边仍应标占优；一次出手的满分不参与评级或比较。
for (const p of G.players) for (const k of ['fg', 'fga', 'tp', 'tpa', 'ftm', 'fta', 'reb', 'tov']) G.stats[p.id][k] = 0;
Object.assign(G.stats[D.tm[0][0].id], { fg: 5, fga: 18, tp: 1, tpa: 1, ftm: 2, fta: 2, reb: 10, tov: 2 });
Object.assign(G.stats[D.tm[1][0].id], { fg: 6, fga: 18, tp: 4, tpa: 8, reb: 10, tov: 9 });
G.fouls = true; G.target = 21;
const statRow = (k) => E['over-stats'].innerHTML.match(new RegExp('<tr data-stat="' + k + '">[\\s\\S]*?</tr>'))[0];
const mark = (k) => statRow(k).match(/data-advantage="([01])"/)?.[1];
const grade = (k) => [...statRow(k).matchAll(/<td class="b3-team-val([^"]*)"/g)].map(m => m[1].trim());
ctx.BX.heat = true; ctx.renderBox();
assert.equal(mark('FG'), '1');
assert.deepEqual(grade('FG'), ['b2', 'b1'], 'both shooting percentages can be poor even with a leader');
assert.equal(mark('TO'), '0', 'fewer turnovers is better');
assert.deepEqual(grade('TO'), ['g2', 'b2']);
assert.equal(mark('REB'), undefined, 'ties have no leader');
assert.deepEqual(grade('REB'), ['g2', 'g2'], 'both teams can earn the same good grade');
assert.equal(mark('3P'), undefined);
assert.deepEqual(grade('3P'), ['', 'g3'], 'one shot cannot earn a grade or outrank a qualified rate');
assert.equal(mark('FT'), undefined);
assert.deepEqual(grade('FT'), ['', '']);
ctx.BX.heat = false; ctx.renderBox();
assert.equal(mark('FG'), undefined);
assert.deepEqual(grade('FG'), ['', ''], 'highlights can be disabled on the overview');
console.log('PASS: team advantages and performance shades are independent, ties and small shot samples stay neutral, and fewer turnovers leads.');

// 先合计再求比值；插在助攻后的参考列不影响后续统计项的胜负。
for (const s of G.stats) { s.ast = 0; s.tov = 0; s.blk = 0; }
Object.assign(G.stats[0], {ast:5,tov:2,blk:2});
Object.assign(G.stats[1], {ast:2,tov:0});
Object.assign(G.stats[2], {ast:0,tov:1});
Object.assign(G.stats[3], {ast:1,tov:4});
ctx.BX.heat = true;
for (const [view,n] of [['box',0],['9cat',9],['11cat',11]]) for (const advanced of [false,true]) {
  ctx.BX.view = view; ctx.BX.adv = advanced; ctx.renderBox();
  const html = E['over-stats'].innerHTML;
  const cols = headers(html);
  if (n === 11) {
    assert.deepEqual(cols.slice(1, 12), yahoo);
    assert.equal(cols.filter(k => k === '前板').length, 1);
    if (!advanced) assert.deepEqual(cols, ['球员', ...yahoo, '胜项']);
  } else assert.equal(cols[cols.indexOf('助攻')+1], '助失比');
  assert.equal(cols.filter(c=>c==='助失比').length, 1);
  assert.deepEqual([0,1,2,3,4].map(i=>cellOf(rowOf(html,i),'ASTTO')), ['2.5','∞','0.0','0.3','—']);
  const total = html.match(/<tr class="b3s">[\s\S]*?<\/tr>/)[0];
  assert.equal(cellOf(total,'ASTTO'),'2.3');
  if (n) {
    assert.match(total,/data-stat="BLK" class="cwin"/);
    assert.equal(/data-stat="ASTTO" class="cwin"/.test(total), n === 11);
    const tally = total.match(/class="cw"><b>(\d+)<\/b><small>-(\d+)(?:-(\d+))?/);
    assert.equal(tally.slice(1).reduce((sum,x)=>sum+Number(x||0),0), n);
  }
}
ctx.BX.view='totals'; ctx.renderBox();
assert.equal(mark('ASTTO'),'0');
for(const x of G.stats) x.tov=0;
G.stats[3].ast=2;
ctx.renderBox();
assert.equal(mark('ASTTO'),undefined);
assert.equal((statRow('ASTTO').match(/>∞</g)||[]).length,2);
ctx.PH.circuit={team:()=>({name:'主队'}), gamesPlayed:()=>3, rules:{target:21}};
ctx.PH.BXH.renderCircuitTotals(E['over-stats'],{stage:2,teamTotals:{games:3,stats:{ast:11,tov:5}}});
assert.match(statRow('ASTTO'),/>2\.2</);
console.log('PASS 助失比的零失误、无数据、球队累计、分类赛胜项及高阶切换。');

// 全队先合计再相除。两队均有助攻且零失误时不能把胜项判给后者。
ctx.BX.view = '11cat';
for (const st of G.stats) Object.assign(st, { fg:0, fga:0, ftm:0, fta:0, tp:0, tpa:0, pts:0, oreb:0, reb:0, ast:0, stl:0, blk:0, tov:0 });
Object.assign(G.stats[0], {fg:1,fga:1,ftm:1,fta:1,tp:1,tpa:1,pts:4,oreb:1,reb:2,ast:3});
Object.assign(G.stats[1], {fg:1,fga:4,ftm:1,fta:3,pts:3});
Object.assign(G.stats[3], {fg:1,fga:2,ftm:1,fta:3,pts:3,reb:2,ast:1,stl:1});
ctx.BX.adv = false;
ctx.renderBox();
const totalRows = () => E['over-stats'].innerHTML.match(/<tr class="b3s">[\s\S]*?<\/tr>/g);
const [blue,red] = totalRows();
assert.equal(cellOf(blue,'FG%'),'40.0%');
assert.equal(cellOf(blue,'FT%'),'50.0%');
assert.equal(cellOf(blue,'3PM'),'1');
assert.match(blue,/data-stat="FT%" class="cwin"/);
assert.match(blue,/data-stat="OREB" class="cwin"/);
assert.match(red,/data-stat="FG%" class="cwin"/);
for (const row of [blue,red]) assert.match(row,/data-stat="ASTTO" class="">∞/);
assert.match(blue, /class="cw"><b>5<\/b><small>-2-4/);
for (const st of G.stats) Object.assign(st, { ftm:0, fta:0, ast:0 });
ctx.renderBox();
for (const row of totalRows()) for (const key of ['FT%', 'ASTTO']) assert.equal(cellOf(row,key), '—');
// 7/3 和 9/4 都显示 2.3，按原始比值判给前者。
Object.assign(G.stats[0], { ast:7, tov:3 });
Object.assign(G.stats[3], { ast:9, tov:4 });
ctx.renderBox();
const [higher, lower] = totalRows();
assert.match(higher, /data-stat="ASTTO" class="cwin">2\.3</);
assert.match(lower, /data-stat="ASTTO" class="">2\.3</);
console.log('PASS Yahoo 11 项的命中率、合计、平局与空数据。');
