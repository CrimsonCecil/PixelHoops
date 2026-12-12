// Validate the candidate in the real roster engine before making it visible.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const form = require('../../js/form.js');
const PH = require('../replay-record.cjs').load();
const input = JSON.parse(fs.readFileSync(0,'utf8'));
const { ARCH, ROSTER } = PH.game;
const fixed = ROSTER.filter(k=>ARCH[k].team==='LEG').map(k=>JSON.stringify(ARCH[k]));
const totals = ROSTER.map(k=>ARCH[k].ovr);
const report = form.apply(PH,input);
assert.deepEqual(ROSTER.map(k=>ARCH[k].ovr), totals);
assert.deepEqual(ROSTER.filter(k=>ARCH[k].team==='LEG').map(k=>JSON.stringify(ARCH[k])), fixed);
assert.equal(ROSTER.length-fixed.length,529);
for (const { key, changes } of report.rows) {
  for (const {field,before,after,delta} of changes) {
    const value = field === 'pac' ? PH.R5.P[key][0] : Math.round(ARCH[key][field]*99);
    assert.equal(value,after);
    assert(before >= 1 && after >= 1 && before <= 99 && after <= 99);
    assert(Math.abs(delta) <= (input.schema === 2 ? 1 : 2));
  }
}
const lines = [
  '# 球星调整 · ' + report.end, '',
  '统计近 14 天的 ' + report.games + ' 场常规赛。与' + (report.previousEnd ? report.previousEnd+' 期' : '赛季基准') +
    '相比，' + report.rows.length + ' 名现役球员的能力有变化。', '',
  ...(input.schema === 2 ? ['每项每周最多变化 1 分，相对赛季基准最多增减 6 分。样本不足时保留上期数值。',''] : []),
  '| 球员 | 球队 | 能力调整 |', '|---|---|---|'
];
for (const r of report.rows) {
  const stats = r.changes.map(s=>form.labels[s.field]+' '+s.before+' → '+s.after+' ('+(s.delta>0?'+':'')+s.delta+')');
  lines.push('| '+ARCH[r.key].full+' | '+r.team+' | '+stats.join('、')+' |');
}
process.stdout.write(lines.join('\n')+'\n');
