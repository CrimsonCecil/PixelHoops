// 历史球员使用已听过的普通话共用句。索引只指向现有切片，不追加音频或复制台词。
// 每行依次为入场、开场、回应、同包六句、三分、抢断、变向。后三项下划线后为录音序号。
(function () {
  const PH = (window.PH = window.PH || {});
  const bank = {
    achird: ['hakeem baylor jerrywest', 'dorianfinneysmith gp2 ggjackson', 'ggjackson joshminott dorianfinneysmith', 'joshminott', 'kgeorge_1', 'ament_2', 'trejohnson_0'],
    algenib: ['barkley russell drexler', 'jalenpickett tyusjones terancemann', 'brycemcgowens terancemann jahmaimashack', 'russell', 'dort_1', 'mrobinson_0', 'diabate_0'],
    algieba: ['bird yao moses', 'kobebrown willriley larrynancejr', 'codywilliams willriley kobebrown', 'norchadomier', 'pwilliams_1', 'kyshawn_0', 'pjw_0'],
    alnilam: ['hyland jerichosims pettit', 'jetthoward jerichosims oliviermaxenceprosper', 'oliviermaxenceprosper jetthoward hyland', 'harrisoningram', 'burries_1', 'burries_0', 'burries_0'],
    charon: ['garnett havlicek sensabaugh', 'dominickbarlow garza patspencer', 'garza dominickbarlow jalenslawson', 'sensabaugh', 'zubac_2', 'strus_1', 'mwagner_0'],
    enceladus: ['mutombo', 'brandencarlson hield levert marcussasser', 'hield levert brandencarlson', 'brandencarlson', 'blopez_2', 'wcj_0', 'queta_0'],
    fenrir: ['frazier duncan vucevic', 'cthomas jordanhawkins anthonygill', 'maximeraynaud cthomas jordanhawkins', 'duncan', 'sexton_0', 'sexton_0', 'bogdan_0'],
    iapetus: ['magicjohnson cason cardwell', 'tbryant nurkic cardwell', 'strawther tbryant cason', 'cardwell', 'bridges_1', 'coward_0', 'spencerj_1'],
    orus: ['krismurray erving', 'bitadze rayanrupert krismurray', 'kyleanderson bitadze rayanrupert', 'drewpeterson', 'tyson_1', 'oubre_2', 'vassell_2'],
    puck: ['kidd mchale karlmalone', 'brandonwilliams holland daeqwonplowden', 'brandonwilliams alvarado holland', 'tyrekekey', 'hayes_0', 'dosunmu_0', 'fox_1'],
    rasalgethi: ['kevinporterjr melo', 'sadams kennard bensimmons', 'kennard bensimmons tidjanesalaun', 'tidjanesalaun', 'conwell_0', 'markkanen_0', 'okoro_1'],
    sadachbia: ['pippen_sr mathurin kispert', 'kispert mathurin craigporterjr', 'mathurin kispert conley', 'pacomedadiet', 'wiggins_0', 'clowney_0', 'podz_0'],
    sadaltager: ['wade wilkins dontedivincenzo', 'micahpeavy jaylinwilliams mosesmoody', 'hendricks jaylinwilliams niqueclifford', 'bassey', 'missi_0', 'franz_2', 'hauser_0'],
    schedar: ['dirk admiral aldama', 'aldama middleton dirk', 'aldama middleton drusmith', 'dirk', 'giddey_1', 'reaves_1', 'white_0'],
    umbriel: ['gervin stockton shaedonsharpe', 'jordanmiller grantw shaedonsharpe', 'grantw jordanmiller ljcryer', 'shaedonsharpe', 'delarrea_2', 'kyrie_1', 'delarrea_1'],
    zubenelgenubi: ['jordan oscar drakepowell', 'mohameddiawara drakepowell jalenwilson', 'jalenwilson drakepowell mohameddiawara', 'jordan', 'djenkins_2', 'merrill_0', 'traore_1'],
  };
  // 位置兼顾身高。矮个后卫优先明快声线，长人优先厚实声线。球员标识固定选择，换队不换声。
  const guards = ['achird', 'puck', 'fenrir', 'umbriel', 'orus', 'rasalgethi', 'sadachbia'];
  const wings = ['iapetus', 'schedar', 'alnilam', 'zubenelgenubi', 'achird', 'orus', 'sadaltager', 'rasalgethi'];
  const bigs = ['algenib', 'algieba', 'enceladus', 'charon', 'alnilam', 'sadaltager', 'schedar'];
  const core = ['make','win','miss','hurt','dunk','block'];
  // 同声线中个别胜利录音发音不清，改用已核听的同事件切片。其余五句仍来自原包。
  const winners = { umbriel:'gervin', zubenelgenubi:'oscar' };
  function group(a) {
    if (a.h >= 2.11 || a.pos === '中锋') return bigs;
    if (a.h <= 1.90 || a.pos === '控球后卫') return guards;
    if (a.pos === '大前锋' && a.h >= 2.03) return bigs;
    return a.pos === '得分后卫' && a.h < 1.97 ? guards : wings;
  }
  // 延迟到第一次取某个历史球员时才解析音色。所有球员共用有限组排列，不按人数展开清单。
  PH.historyVoice = function (recordings, index) {
    const templates = new Map(), packs = new Map();
    function template(voice) {
      if (templates.has(voice)) return templates.get(voice);
      const [walk,dom,taunt,source,...specific] = bank[voice], result = {};
      function clip(k,event,n = 0) {
        const entry = index[k + '_' + event + '_' + n + '.mp3'];
        return entry?.voice === voice ? entry.it : null;
      }
      for (const [ev,keys] of Object.entries({walk,dom,taunt})) {
        result[ev] = keys.split(' ').map(k => clip(k,ev)).filter(Boolean);
      }
      for (const ev of core) result[ev] = [clip(ev === 'win' && winners[voice] || source,ev)].filter(Boolean);
      ['three','steal','ankle'].forEach((ev,i) => {
        const id = specific[i], sep = id.lastIndexOf('_');
        result[ev] = [clip(id.slice(0,sep),ev,id.slice(sep+1))].filter(Boolean);
      });
      templates.set(voice,result);
      return result;
    }
    function resolve(key, a) {
      let h = 2166136261;
      for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
      const voices = group(a), voice = voices[(h >>> 0) % voices.length];
      const base = template(voice);
      const i = (h >>> 8) % (base.walk.length || 1);
      const j = (h >>> 16) % (base.dom.length || 1);
      const k = (h >>> 24) % (base.taunt.length || 1);
      const id = voice + ':' + i + j + k;
      if (!packs.has(id)) {
        const rotate = (list,n) => list.slice(n).concat(list.slice(0,n));
        const lines = { ...base, walk:rotate(base.walk,i), dom:rotate(base.dom,j), taunt:rotate(base.taunt,k) };
        packs.set(id,{ voice, lines, sharedHistory:true });
      }
      return packs.get(id);
    }
    // 旧包和旧索引保持原样。遍历清单时也不会枚举历史球员。
    return new Proxy(recordings, {
      get(target,key) {
        if (typeof key !== 'string' || key in target) return target[key];
        const a = PH.game?.ARCH?.[key];
        return a?.historical === true ? resolve(key,a) : undefined;
      }
    });
  };
})();
