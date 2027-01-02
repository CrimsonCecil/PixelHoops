// Full production roster, including legacy representatives and active players' past seasons.
'use strict';
const assert=require('node:assert/strict');
const {load}=require('../replay-record.cjs');
const P=load(null,null,true), G=P.game, A=G.ARCH, D=P.historyData;
const actual=key=>A[key];
const display=(k,f)=>Math.round(A[k][f]*99);
const seen=new Set();
const teamKeys=P.R5.F;
const derived=['spdB','lat','ocon','dcon','agi','hus','dur','rej','leap','hang'];
const base=G.ROSTER.filter(k=>A[k].team==='LEG');
assert.equal(base.length,4653);
const main=load().game;
for(const k of G.ROSTER) if(P.history.active(A[k])) {
  for(const f of ['ovr',...D.fields,...derived]) assert.equal(A[k][f],main.ARCH[k][f],k+' '+f);
}
for(const [id,rows] of Object.entries(D.clubs)) {
  const width=D.fields.length+teamKeys.length;
  assert.equal(D.profiles[id].length,rows.length*width,id);
  for(const [i,row] of rows.entries()) {
    const key='y'+id+'_'+row[0], p=actual(key);
    assert(!seen.has(key)); seen.add(key);
    assert.equal(p.ovr,row[1],key);
    assert(p.ovr>=50 && p.ovr<=99);
    for(const f of [...D.fields,...derived]) assert(p[f]>=0 && p[f]<=1,key+' '+f);
    for(const f of ['hook','flo','fade']) assert.equal(p[f],p.sig[f],key);
    assert.equal(p.badges.length,new Set(p.badges).size,key);
    assert(P.R5.P[key].every(n=>Number.isInteger(n) && n>=25 && n<=99),key);
    assert.notEqual(P.R5.P[key],P.R5.P[row[0]]);
    assert.equal(G.t5.passTend({arch:p}).accuracy,P.R5.P[key][0]/100,key);
    for(const f of ['dunk','three','mid','sdunk','lay','def','post','oreb','dreb']) {
      const card=P.history.editionPreview(A,id,row,f);
      assert.equal(card[f],p[f],key+' '+f);
    }
  }
}
assert.equal(seen.size,28845);
for(const k of base) {
  const p=A[k], club=D.legacy[k]?.[1]||p.peakTeam, key='y'+club+'_'+k;
  for(const f of ['ovr',...D.fields]) assert.equal(p[f],A[key][f],key+' '+f);
  assert.deepEqual(P.R5.P[k],P.R5.P[key],k);
}
const blake='hgriffbl01', det='y2019DET_'+blake, bos='y2023BOS_'+blake;
assert.equal(A[blake].ovr,92);
assert.deepEqual(['dunk','sdunk','vert','str'].map(f=>display(blake,f)),[97,94,96,91]);
for(const key of [blake,'hwestbru01','hkempsh01','hrosede01','hhowardw01']) {
  const {S,cls}=G.dunkPkg(A[key]);
  assert(cls==='ath' && S.tomahawk && S.poster,key);
}
assert(A[blake].dunk>A[det].dunk && A[det].dunk>A[bos].dunk && A[det].three>A[blake].three);
assert(!G.dunkPkg(A[bos]).S.poster);
assert(A.hkorveky01.three>.95 && A.hkorveky01.dunk<.5);
assert(A.hparketo01.flo>.95 && A.haldrila01.mid>.93);
assert(A.hbowenbr01.def>.93 && A.hbowenbr01.stl<.7 && A.hbowenbr01.def>A.hbowenry01.def);
assert(A.hhowardw01.dreb>.94 && A.heatonma01.blk>.97 && A.hmikange01.hook>.95);
assert(A.hpaulch01.hnd>.95 && P.R5.P.hrondora01[2]>=95 && A.hrondora01.three<.65);
assert(A.y2016GSW_curry.three>.97 && A.y2013MIA_lebron.dunk>.95);
console.log('PASS',base.length,'historical representatives,',seen.size,'season cards,',D.fields.length+teamKeys.length,'compiled attributes, active base unchanged');
