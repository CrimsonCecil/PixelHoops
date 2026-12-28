// 用游戏实际的动作包入口逐个检查。加 --tsv 时，仅向标准输出写入全员表。
const assert = require('node:assert/strict');
const PH = require('./replay-record.cjs').load(null, () => .36, true);
const { ARCH, moveSet } = PH.game;
const carry = new Set(PH.game.handleCatalog.filter(x=>x.family==='普通控球').map(x=>x.id));
const shown = new Set();
const output = process.argv.includes('--tsv');
// 赛季卡为不可枚举的惰性 getter。在测试中显式加载，比赛启动仍按需取用。
const seasonKeys = PH.history.clubIds.flatMap(PH.history.eraRoster);
const cards = Object.keys(ARCH).concat(seasonKeys).map(key => {
  const a = ARCH[key];
  assert(a && a.key === key, key);
  const m = moveSet({ arch:a, r:a });
  const ids = m.pk.control.map(x=>x.id);
  assert.equal(new Set(ids).size,ids.length,key);
  assert.equal(ids.filter(id=>['sideV','rocker','pound'].includes(id)).length,1,key);
  assert(ids.includes('carryX') && ids.includes('escape') && ids.includes('pocket'),key);
  for(const x of m.pk.control){
    assert(x.name && x.trigger && carry.has(x.id),key);
    shown.add(x.id);
  }
  const inout = m.mv.find(x=>x[3]==='inout' && x[1]);
  assert(m.pk.shot && m.pk.lay && m.pk.name && (!inout || inout[6]), a.key);
  return {
    key:a.key, name:a.name, group:a.edition?'赛季版':PH.history.active(a)?'在队':a.team==='LEG'?'历史':'其他',
    pos:a.pos, h:Math.round(a.h*100), hand:a.lefty?'左':'右', form:a.form, shot:m.pk.shot, lay:m.pk.lay,
    handle:m.pk.name, inout:inout ? inout[6].split('。')[0] : '—'
  };
});
const counts = (list,k) => list.reduce((o,c)=>{ o[c[k]]=(o[c[k]]||0)+1; return o; },{});
assert.equal(new Set(cards.map(c=>c.key)).size, Object.getOwnPropertyNames(ARCH).length);
assert.deepEqual(shown,carry);
for (const group of ['基础卡','在队','历史','其他','赛季版']) {
  const groupCards = cards.filter(c=>group==='基础卡'?c.group!=='赛季版':c.group===group);
  if (!groupCards.length) continue;
  const shots = counts(groupCards,'shot'), lays = counts(groupCards,'lay');
  const pairs = new Set(groupCards.map(c=>c.shot+c.lay)).size;
  console.error(group, groupCards.length, shots, lays, pairs, counts(groupCards,'inout'));
  if (group !== '其他') {
    assert.equal(Object.keys(shots).length,5);
    assert.equal(Object.keys(lays).length,5);
    assert(pairs>=15);
  }
}
for (const [key,shot,lay] of [
  ['curry','窄步快提','高举轻放'],['durant','直起高举','长臂探篮'],['sga','错步急停','绕臂挑篮'],
  ['lebron','沉髋后坐','抱球强起'],['shaq','宽架蹬伸','抱球强起'],['klay','窄步快提','跨步托篮']
]) {
  const c = cards.find(c=>c.key===key);
  assert.deepEqual([c.shot,c.lay], [shot,lay], key);
}
if (output) {
  console.log('标识\t球员\t类别\t位置\t身高厘米\t投篮手\t原投篮包\t起手\t普通上篮\t运球包\t空位内外晃');
  for (const row of cards) console.log(Object.values(row).join('\t'));
}
