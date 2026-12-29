// node qa/brain-finish-choice.cjs [--profile C1] [--form 当期近况.json]
// 使用同一次录像收步前的六人站位，仅替换持球人或协防位置，不指定传球、射手或投篮结果。
'use strict';
if (typeof window === 'undefined') {
  require('./brain-teamwork.cjs');
  const form=process.argv.indexOf('--form');
  if (form>=0) require('../js/form.js').apply(PH,JSON.parse(require('node:fs').readFileSync(process.argv[form+1],'utf8')));
}
function verifyFinishChoice(PH,run) {
  const checks=[];
  for (const [key,kind] of [['harden','layup'],['jgreen','dunk'],['pritchard','layup']]) {
    const play=(mode,clock=14)=>run(657,3,{mode,swap:{3:key},clock});
    const open=play(''), wall=play('collapse'), late=play('collapse',2.1);
    for (const r of [open,wall,late]) {
      if (r.events[0]?.[1]!==kind) throw Error('先真实启动原动作 '+JSON.stringify(r));
    }
    for (const r of [open,late]) {
      if (r.pass!=null || r.result?.[0]!==3) throw Error('只剩追防或来不及传时直接完成 '+JSON.stringify(r));
    }
    if (wall.events[1]?.[1]!=='airPass' || wall.events[1][0]<4 || wall.sent<=wall.events[1][0] ||
        !wall.change?.released || wall.change.source!==kind || wall.change.f!==wall.events[1][0] ||
        wall.change.to!==wall.pass || !wall.caught || (wall.pass!==4 && wall.pass!==5))
      throw Error('收步后第二人补到，改传并接稳 '+JSON.stringify(wall));
    checks.push({key,kind,open:open.result[1],commit:wall.events[1][0],sent:wall.sent,to:wall.pass,
      caught:wall.caught,late:late.result[1]});
  }
  PH.T3.stop();
  PH.manager.cancel();
  return checks;
}
if (typeof module!=='undefined') console.log(verifyFinishChoice(PH,require('./brain-drive-reads.cjs')(PH)));
