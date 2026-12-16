(function () {
  const PH = window.PH;
  if (!PH.mobile) return;
  const T = PH.TUNE, $ = id => document.getElementById(id);
  const key = 'ph_mobile_camera_v1', endpoint = '/api/mobile-camera';
  const fragment = new URLSearchParams(location.hash.slice(1));
  let admin = fragment.get('camera');
  if (admin) {
    history.replaceState(history.state,'',location.pathname + location.search);
    try { sessionStorage.setItem('ph_camera_editor',admin); } catch {}
  } else {
    try { admin = sessionStorage.getItem('ph_camera_editor'); } catch {}
  }
  let shared = {}, mine = {}, keys, loaded = false, busy = false;
  try { mine = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
  const draft = new Map();
  const personalized = () => keys.some(k => Number.isFinite(mine[k]));
  const values = () => Object.fromEntries(keys.map(k => [k,T.get(k)]));
  const note = text => { $('cam-feedback').textContent = text; };
  function apply() {
    const preset = {};
    for (const k of keys) {
      const v = draft.get(k) ?? mine[k] ?? shared[k];
      preset[k] = Number.isFinite(v) ? v : null;
    }
    T.cameraSet(preset);
    $('cam-inherit').hidden = !personalized();
  }
  function status() {
    note(draft.size ? '正在预览 · 尚未保存' : personalized() ? '已使用本机默认' : '跟随手机版默认');
  }
  function edit(k,v) {
    if (!keys.includes(k)) return;
    T.cameraSet({[k]:v}); draft.set(k,T.get(k)); status();
  }
  async function publish() {
    if (!admin || busy || !confirm('将比赛、入场和精彩回放镜头设为本站手机版默认？其他手机下次打开时生效，已保存本机默认的玩家不受影响。')) return;
    busy = $('cam-publish').disabled = true;
    note('保存中…');
    const snapshot = values();
    try {
      const r = await fetch(endpoint,{method:'PUT',headers:{'Content-Type':'application/json',Authorization:'Bearer '+admin},
        body:JSON.stringify(snapshot), redirect:'error'});
      if (!r.ok) throw Error();
      shared = await r.json();
      for (const [k,v] of draft) if (shared[k] === v) draft.delete(k);
      note('已设为手机版默认' + (personalized() ? ' · 本机默认仍优先' : ''));
    } catch { note('保存失败，请重新打开管理入口'); }
    finally { busy = $('cam-publish').disabled = false; }
  }
  function init(list,redraw) {
    keys = [...new Set(list.filter(k => T.has(k)))];
    $('cam-mobile').hidden = false;
    $('cam-publish').hidden = !admin;
    $('cam-publish').onclick = publish;
    $('cam-local').onclick = () => {
      const next = values();
      try { localStorage.setItem(key,JSON.stringify(next)); }
      catch { note('浏览器禁止存储，未能保存'); return; }
      mine = next; draft.clear(); $('cam-inherit').hidden = false; note('已保存 · 仅限此浏览器');
    };
    $('cam-inherit').onclick = () => {
      try { localStorage.removeItem(key); } catch { note('未能取消本机默认'); return; }
      mine = {}; draft.clear(); apply(); status(); redraw();
    };
    apply(); status();
    return fetch(endpoint,{cache:'no-store'}).then(r => r.ok ? r.json() : {}).then(data => {
      shared = data || {}; loaded = true;
      apply(); status(); redraw();
    }).catch(() => { if (!loaded && !personalized()) note('暂时无法读取手机版默认'); });
  }
  PH.mobileCamera = {init,edit};
})();
