// node qa/expand-catalog.cjs [--json <file>]。不把赛季卡当作新球员，不把镜像或不同速度重复计为动作。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const PH = require('./replay-record.cjs').load(null,()=>.36,true), g=PH.game;
const base=Object.keys(g.ARCH),keys=base.concat(PH.history.clubIds.flatMap(PH.history.eraRoster));
// 先看基础卡再首次加载赛季卡，核对当季动作资格与无缓存重算一致。
for(const key of base)g.dunkPkg(g.ARCH[key]);
assert.equal(new Set(keys).size,Object.getOwnPropertyNames(g.ARCH).length);
const all = {}, players=new Map(), catalog={}, rows=[], old=Array(9).fill(0);
const panel={};
const newKeys=new Set(['braceOut','hipShift','rockSwitch','gatePull']);
const pairs=Object.entries(g.CB).filter(([,v])=>v.keys);
assert.equal(pairs.length,12);
function count(k,id) {
  if(!all[k])all[k]=new Set();
  all[k].add(id);
}
function assigned(group,list,card) {
  const seen=new Set();
  for(const x of list){
    assert(x && x.id && x.name && x.trigger && !seen.has(x.id),card.key+' / '+group);
    seen.add(x.id);count(group,x.id);
    catalog[x.id]??={name:x.name,trigger:x.trigger,family:x.family,example:card.key};
  }
  return [...seen];
}
for(const key of keys) {
  const a=g.ARCH[key], root=a.baseKey||a.key, s=g.personalShot(a);
  if(a.baseKey){
    const fresh=g.dunkPkg({...a,_dpk:null,_dpkG:null});
    assert.deepEqual(g.dunkPkg(a),fresh,key+' 赛季扣篮包受访问顺序影响');
  }
  assert.equal(key,a.key);
  const eligible=pairs.filter(([,c])=>a.hnd>=c.req).map(([id])=>id);
  const additions=eligible.filter(id=>newKeys.has(id));
  const previous=eligible.length-additions.length;
  old[previous]++;
  assert(additions.includes('braceOut') && additions.includes('hipShift'),key);
  for(const id of additions)count('newPairs',id);
  for(const key of ['plant','drive','air','base','upper','finish','id']){assert(s[key]);count(key,s[key]);}
  count('upperPair',s.upper+'/'+s.finish);
  count('idAndForm',s.id+'/'+a.form);
  const moves=assigned('moving',g.movingShots(a),a);
  const h=assigned('handles',g.personalHandles(a),a);
  const rim=g.personalFinishes(a), lay=assigned('lay',rim.filter(x=>x.type==='layup'),a), dunk=assigned('dunk',rim.filter(x=>x.type==='dunk'),a);
  for(const item of rim)count('finishCommands',item.command);
  assert(h.length>=24 && lay.length===20 && moves.length>=4,key);
  assert.equal(dunk.length,g.dunkPkg(a).S.one?10:0,key+' 单手跑扣门槛');
  const p=players.get(root);
  if(p)assert.equal(s.id,p,key+' 同人跨赛季投篮包');
  players.set(root,s.id);
  for(const [id,n] of Object.entries({handles:h.length,lay:lay.length,dunk:dunk.length,moving:moves.length,newPairs:additions.length,totalPairs:eligible.length})) {
    const values=panel[id]??={};values[n]=(values[n]||0)+1;
  }
  rows.push([key,root,a.full||a.name,a.pos,a.form,s.base,s.upper,s.finish,previous,eligible,h,moves,lay,dunk]);
}
const totals=Object.fromEntries(Object.entries(all).map(([k,set])=>[k,set.size]));
assert.equal(totals.handles,g.handleCatalog.filter(m=>m.added).length);
assert.equal(totals.base,Object.keys(g.personalShotCatalog.base).length);
assert(totals.base>=781 && totals.id>=totals.base);
assert.equal(totals.moving,36);
assert.equal(totals.lay+totals.dunk,180);
assert.equal(totals.finishCommands,20);
assert.equal(totals.newPairs,4);
const stats={cards:keys.length,base:base.length,identities:players.size,season:keys.length-base.length,
  totals,catalog:g.handleCatalog.length,old,allCombos:Object.keys(g.CB).length,panel};
console.log(JSON.stringify(stats,null,2));
if(process.argv.includes('--json'))fs.writeFileSync(process.argv[process.argv.indexOf('--json')+1],
  JSON.stringify({stats,catalog,shots:g.personalShotCatalog,rows}));
