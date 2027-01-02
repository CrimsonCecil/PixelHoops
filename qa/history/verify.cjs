// Full runtime verification. Baseline-only tools use replay-record.load() without the third argument.
'use strict';
const assert = require('node:assert/strict');
const {load} = require('../replay-record.cjs');
const PH = load(null, null, true), G = PH.game, A = G.ARCH, H = PH.history;
const all = G.ROSTER.map(k=>A[k]), added = all.filter(a=>a.historical), active = all.filter(H.active);
const classic = all.filter(H.legend);
assert.equal(H.current.length,30);
assert.equal(H.clubIds.length,1724);
assert.equal(H.periods.size,80);
assert.equal(added.length,4603);
assert.equal(active.length,526);
assert.equal(all.filter(a=>a.team==='FA').length,5);
assert.equal(classic.length,229);
const classes = Object.groupBy(classic, H.legendGroup);
assert.deepEqual(Object.keys(classes).sort(),Object.keys(H.legendGroups).sort());
for (const [k,group] of Object.entries({hrondora01:'create',hbowenbr01:'perimeter',hroybr01:'pull',hcouside01:'post',hwillibu01:'rebound',hroundda01:'paint',hchambto01:'drive',hstojape01:'shoot'})) {
  assert(H.legend(A[k]) && H.legendGroup(A[k])===group,k);
}
// 三枚原始徽章保持不变，fakes 按校准后的近投与上篮产生，避免因入选传奇再补上 motor。
for (const [k,original] of Object.entries({
  hsprewla01:'clamps tight pick', hblaylmo01:'clamps tight pick',
  hjonesed02:'clamps quick pick', hcheniph01:'tight pick pullup'
})) assert.equal(A[k].badges.join(' '),original+(['hjonesed02','hcheniph01'].includes(k)?' fakes':''),k);
assert.equal(all.length,5184);
assert.equal(H.top.size,76);
assert([...H.top].every(k=>A[k]));
assert.equal(new Set(added.filter(a=>a.legend).map(a=>a.skill.name)).size,179);
assert.equal(H.stops.size,5106);
assert.equal(new Set(all.map(a=>a.key)).size,all.length);
const numeric = ['three','mid','lay','dunk','spd','acc','hnd','str','def','blk','stl','vert','sta','close','sdunk','post','intD','oreb','dreb','lat'];
let pics=0, looks=0, blanks=0, badges=0, seasons=0, numbers=0, names=0;
function check(a) {
  assert(a && a.full?.length && a.pos?.length && a.h>1.4 && a.h<2.4,a?.key);
  assert(a.ovr>=50 && a.ovr<=99,a.key);
  for(const f of numeric) assert(Number.isFinite(a[f]) && a[f]>=0 && a[f]<=1,a.key+' '+f+' '+a[f]);
  const look=G.lookOf(a);
  assert(look.inkKey===(a.baseKey||a.key) && look.style && look.skin,a.key);
  assert(Object.values(look).every(x=>typeof x!=='number'||Number.isFinite(x)),a.key);
  assert(!/[<>&"]/.test(a.full+a.name),a.key);
}
for (const a of added) {
  check(a);
  const src=PH.historyLooks.source(a.key);
  if(src.photo) pics++;
  if(src.art) looks++;
  if(!src.art && !src.photo) blanks++;
  if(a.num!=null) numbers++;
  if(a.full!==a.en) names++;
  if(a.legend) assert(src.art && a.num!=null && a.skill && a.full!==a.en,a.key);
}
const archive = new Set();
const badgeState = a => JSON.stringify([PH.B5.tiersOf(a),a.badges.map(k=>G.btier({arch:a,r:a},k))]);
// Warm base caches before accessing any year. Season results must be independent of prior visits.
for (const a of all) badgeState(a);
for (const id of H.clubIds) {
  const team=G.NBA[id], L=PH.T5.lineup(id), keys=[...L.start,...L.bench];
  assert.equal(L.start.length,5,id);
  assert(team.city && team.name && team.jersey && team.shorts && team.trim,id);
  assert(new Set(keys).size===keys.length && keys.length===H.eraRoster(id).length,id);
  for (const row of PH.historyData.clubs[id]) {
    for (const sort of ['ovr','three','def','spd']) {
      const card=H.editionPreview(A,id,row,sort), a=A[card.key];
      assert.equal(card.pos,a.pos);
      assert.equal(card.ovr,a.ovr);
      assert.equal(card[sort],a[sort],card.key+' '+sort);
    }
  }
  for (const key of keys) {
    const a=A[key], base=A[a.baseKey];
    assert(a.edition===id && a.matchKit===team && a.year===team.year,key);
    assert(base && base.skill===a.skill && base.h===a.h,key);
    check(a);
    if (a.historical && !a.legend && a.peakTeam===base.peakTeam) assert.equal(a.ovr,base.ovr,key);
    assert(!a._b5 && !a._bt,key);
    const actual=badgeState(a), fresh={...a};delete fresh._bt;delete fresh._b5;delete fresh._b5o;
    assert.equal(actual,badgeState(fresh),key);
    if (a.num!=null) seasons++;
    archive.add(key);
    badges++;
  }
}
const postseason = [...archive].filter(key=>A[key].playoffs);
assert.equal(archive.size-postseason.length,28826);
assert.equal(postseason.length,19);
assert.equal(seasons,28476);
assert.equal(blanks,754);
for (const k of ['hrichami01','hvanlino01','hcarrojo01','hgaborbi01','hbarnhle01']) {
  assert(PH.historyLooks.source(k).art,k);
}
assert.equal(A.y1966LAL_hhooveto01.num,null);
assert.equal(A.y2013SAS_tmac.num,'1');
assert.equal(A.y2013SAS_tmac.seasonLine.g,6);
assert.equal(A.y2023LAL_hharrish01.num,'0');
assert.equal(A.y2013GSW_hmachasc01.num,'1');
assert.equal(A.y1953MNL_hschnidi01.num,'24');
for (const key of postseason) {
  const a=A[key];
  assert(H.title(a).includes('季后赛') && a.desc.includes('季后赛'),key);
  assert(!PH.T5.lineup(a.edition).start.includes(key),key);
  assert.equal(a.ovr,72);
}
assert.equal(names,added.length);
assert.equal(A.hvildolu01.num,'6');
assert(A.hvildolu01.playoffs && A.hvildolu01.desc.includes('季后赛'));
assert(!H.legend(A.hvildolu01) && !H.active(A.hvildolu01));
assert.equal(A.y2022MIL_hvildolu01.seasonLine.g,7);
assert.equal(A.y1998PHO_hbrownmi01.seasonLine.pts,0);
assert(!A.y1953PHW_hfleisje01.playoffs && A.y1953NYK_hfleisje01.playoffs);
assert.equal(A.y1953NYK_hfleisje01.seasonLine.ast,7);
assert.equal(A.y1953MNL_hmikange01.num,'99');
assert.equal(Object.keys(A).length,5184);
assert.equal(A.y1996CHI_jordan.seasonLine.pts,2491);
assert.equal(A.y1996CHI_jordan.num,'23');
assert.equal(A.y2001LAL_shaq.num,'34');
assert.equal(A.y2017GSW_curry.num,'30');
assert.equal(A.hwestbru01.num,'0');
assert.equal(A.hparisro01.num,'00');
console.log({people:all.length,active:active.length,clubs:H.clubIds.length,archive:archive.size,badges,added:added.length,names,numbers,seasons,pics,looks,blanks});
G.newGame({mode:'cpu',arch0:'y1996CHI_jordan',arch1:'y2001LAL_kobe',target:99});
for(let i=0;i<600;i++) G.tick(1/60);
assert.equal(G.G.players[0].arch.key,'y1996CHI_jordan');
PH.T3.start({slots:['y1996CHI_jordan','y1996CHI_rodman','y1996CHI_hharpero01','y2001LAL_shaq','y2001LAL_kobe','y2001LAL_hharpero01'].map(arch=>({arch,role:'cpu'})),replay:false,target:99});
for(let i=0;i<900;i++) PH.T3.tick(1/60);
assert.equal(G.G.players.length,6);
for(const [home,away] of [['1996CHI','2001LAL'],['1947TRH','1965BOS'],['2017GSW','CLE']]) {
  PH.T5.start({home,away,human:-1});
  for(let i=0;i<1200;i++) PH.T5.tick(1/60);
  assert.equal(G.G.players.length,10);
  assert.equal(PH.T5.T.tm[0].ab,home);
  assert.equal(PH.T5.T.tm[1].ab,away);
  assert(G.G.players.every(p=>Number.isFinite(p.x+p.y)));
}
console.log('PASS 1v1, 3v3, and classic vs classic, inaugural vs dynasty, classic vs active in 5v5');
