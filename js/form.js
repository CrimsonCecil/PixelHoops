// Common to the game and the pre-publication report. No network or rendering here.
(function () {
  const labels = { three: '三分', close: '近投', blk: '盖帽', stl: '抢断', oreb: '前场板', dreb: '后场板', pac: '5V5传球' };
  const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  const date = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
  const dict = x => !!x && typeof x === 'object' && !Array.isArray(x);

  function valid(PH, issue) {
    const { ARCH } = PH.game;
    const player = k => Object.hasOwn(ARCH,k) && ARCH[k].team && ARCH[k].team !== 'LEG';
    const steps = d => dict(d) && Object.entries(d).every(([f,n]) => Object.hasOwn(labels,f) && integer(n,-2,2));
    if (issue?.schema !== 1 || issue.base !== PH.RX.season.asOf || !date(issue.end) ||
        issue.end < PH.RX.recent.end || !integer(issue.games,30,240) || !dict(issue.players) || !dict(issue.previous)) return false;
    const old = Object.entries(issue.previous);
    if (issue.previousEnd == null ? old.length > 0 : !date(issue.previousEnd) || issue.previousEnd >= issue.end) return false;
    const current = Object.entries(issue.players);
    return current.length >= 200 && old.every(([k,d]) => player(k) && steps(d)) &&
      current.every(([k,r]) => player(k) && Array.isArray(r) && r.length === 3 && integer(r[0],1,14) &&
        integer(r[1],0,r[0]*72) && steps(r[2]) && (!Object.keys(r[2]).length || r[0] >= 3 && r[1] >= 48));
  }

  function apply(PH, issue) {
    if (issue && !valid(PH, issue)) throw Error('Invalid player form snapshot');
    const { ARCH, ROSTER } = PH.game, { score, apply, fields } = PH.formRatings;
    const { end, games, players, previous = {}, previousEnd = null } = issue || PH.RX.recent;
    const rows = [];
    // 包括上期有加减、本期恢复基准的球员。只统计卡面确实变化的分值。
    for (const key of ROSTER) {
      const a = ARCH[key];
      if (!a.team || a.team === 'LEG') continue;
      const row = players[key], changes = [];
      if (issue) apply(a,row);
      for (const f of fields) {
        const before = score(a,f,previous[key]?.[f]), after = score(a,f,row?.[2][f]);
        if (before !== after) changes.push({ field:f, before, after, delta:after-before });
      }
      if (!changes.length) continue;
      changes.sort((a,b) => Math.abs(b.delta)-Math.abs(a.delta));
      rows.push({ key, name:a.name, team:a.team, ovr:a.ovr, changes });
    }
    if (issue) PH.RX.recent = { end, games, players };
    // 先看球星总评，同档优先变化明显的球员。每期从真实变动名单重新选取。
    const rank = r => r.ovr + 2 * Math.abs(r.changes[0].delta) + Math.min(3,r.changes.length);
    rows.sort((a,b) => rank(b)-rank(a) || b.ovr-a.ovr || a.key.localeCompare(b.key,'en'));
    return { end, previousEnd, games, rows };
  }
  const api = { labels, valid, apply };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.PH.form = api;
})();
