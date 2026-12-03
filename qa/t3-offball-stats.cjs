// 3V3 无球进攻统计：电脑对电脑批量模拟，输出助攻、接球就投、空位出手、空切 / 掩护 / 要球的使用和回报、间距与抖动，以及各球员类型的出手分布
// 用法：node qa/t3-offball-stats.cjs [--games 48] [--seed 1] [--shards 6] [--profile c1.json] [--set k=v,k=v] [--root 仓库目录] [--json]
// 只读比赛状态，不改任何玩法；--root 可指向另一份代码（改前 / 改后对比），--profile 传调参配置（如线上 C1 的导出），--set 临时覆盖个别调参
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');

const argv = process.argv.slice(2), opt = {};
for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) { const k = argv[i].slice(2); opt[k] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true; }
const ROOT = path.resolve(opt.root || path.join(__dirname, '..'));
const GAMES = +(opt.games || 48), SEED = +(opt.seed || 1), SHARDS = Math.max(1, Math.min(+(opt.shards || 1), GAMES));
const profile = opt.profile ? JSON.parse(fs.readFileSync(opt.profile, 'utf8')) : {};
const SET = {};
if (typeof opt.set === 'string') for (const kv of opt.set.split(',')) { const [k, v] = kv.split('='); SET[k] = +v; }

const SRC = ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'r2k', 'game', 'b5', 'team5', 'team3'].map((n) => ({ n, code: fs.readFileSync(path.join(ROOT, 'js', n + '.js'), 'utf8') }));
function load(seed) {
  let s = seed >>> 0;
  const math = Object.create(Math); math.random = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const ctx = vm.createContext({ console: { log() {}, warn() {}, error() {} }, Math: math, Date: class extends Date { static now() { return 7; } }, performance: { now: () => 0 }, setTimeout() {}, clearTimeout() {} });
  ctx.window = ctx; ctx.PH = { input: { read: () => ({}), read5: () => ({}), endTick() {}, introPressed: () => false } };
  for (const f of SRC) vm.runInContext(f.code, ctx, { filename: f.n + '.js' });
  // --set 写玩法代码里的短键名（如 t3KickP）即可：调参台里这些键带 l1_ 前缀
  const TU = ctx.PH.TUNE, over = {};
  for (const k in SET) over[!TU.meta(k) && TU.meta('l1_' + k) ? 'l1_' + k : k] = SET[k];
  TU.load(Object.assign({}, profile, over)); ctx.PH.game.seed(seed * 2 + 1);
  return ctx;
}
const rngOf = (seed) => { let s = (seed * 2654435761) >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); };

// 球员类型归成四类无球打法（其余算「其他」）
const GROUP = { sniper: '射手', threeD: '射手', stretch: '射手', slasher: '切入', lob: '切入', post: '内线', rim: '内线', glass: '内线', pointC: '内线', playmaker: '持球', creator: '持球', allstar: '持球' };
// 口径：「空位」= 出手时的干扰值（比赛自己算的 contest）低于 0.2；「接球就投」= 接到传球后 1.6 秒内出手
const OPEN = 0.2, CS_T = 1.6, DT = 1 / 60;
const zero = () => ({ games: 0, sec: 0, pts: 0, fga: 0, fgm: 0, ast: 0, tov: 0, stl: 0, blk: 0, pass: 0, air: 0,
  z: { three: [0, 0, 0], mid: [0, 0, 0], rim: [0, 0, 0] }, cs: 0, csOpen: 0, csMade: 0, csJump: 0, csJumpOpen: 0, csJumpTight: 0, open: 0, forced: 0, forcedMissOpen: 0,
  cuts: 0, passCut: 0, picks: 0, pickOff: 0, pickHit: 0, passRoll: 0, passCurl: 0, calls: 0, callAns: 0,
  offT: 0, offStill: 0, offClose: 0, pairT: 0, offLane: 0, turns: 0, retarget: 0, grp: {},
  // 归因：每次接球按「接球时空不空、是不是自己的好位置」分组，记接下来做了什么；另记「线外射手空着」的窗口有多少被喂到
  at: {}, win: 0, winPass: 0, winT: 0, winEnd: { 被补上: 0, 自己走开: 0, 球去了别处: 0 } });
const OPEN_GAP = 2, WIN_GAP = 2.5;
function merge(a, b) { for (const k in b) { if (typeof b[k] === 'number') a[k] = (a[k] || 0) + b[k]; else if (b[k] && typeof b[k] === 'object') a[k] = merge(a[k] || (Array.isArray(b[k]) ? [] : {}), b[k]); } return a; }

function play(seed, S) {
  const ctx = load(seed), PH = ctx.PH, gm = PH.game, G = gm.G, A = gm.t5, T3 = PH.T3, T = T3.T, rnd = rngOf(seed);
  const keys = vm.runInContext('Object.keys(PH.game.ARCH)', ctx), pick = [];
  while (pick.length < 6) { const k = keys[Math.floor(rnd() * keys.length)]; if (!pick.includes(k)) pick.push(k); }
  T3.start({ slots: pick.map((a) => ({ arch: a, role: 'cpu' })), target: 21, clock: 24, replay: false });
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), hoop = A.HOOP;
  const gap = (p) => Math.min(...G.players.filter((q) => q.tm !== p.tm).map((q) => dist(p, q)));
  const grp = (p) => GROUP[(PH.PT.of(p.arch) || {}).id] || '其他';
  const gs = (p) => S.grp[grp(p)] || (S.grp[grp(p)] = { n: 0, fga: 0, three: 0, mid: 0, rim: 0, cs: 0, open: 0, made: 0, hold: 0, catch: 0, scr: 0 });
  for (const p of G.players) gs(p).n++;
  const shots = [], cut = {}, callAt = {}, callSeen = {}, dir = {}, tgt = {}, seenCatch = {}, win = {};
  let cur = null;
  const atOf = (k) => S.at[k] || (S.at[k] = { n: 0, cs: 0, csOpen: 0, csT: 0, late: 0, lateT: 0, pass: 0, passT: 0, lost: 0 });
  const endWin = (q, why) => { const w = win[q.id]; if (!w) return; win[q.id] = null; const d = G.time - w.t; if (why === 'pass' || d >= 0.4) { S.win++; S.winT += d; if (why === 'pass') S.winPass++; else S.winEnd[why]++; } };
  let lastShot = G.lastShot, lastPass = null, lastPick = null;
  for (let i = 0; i < 60 * 900 && G.phase !== 'over'; i++) {
    T3.tick(DT, {});
    if (G.phase !== 'live') continue;
    const h = T3.holder();
    if (h) {
      gs(h).hold += DT;
      const off = G.players.filter((q) => q.tm === h.tm && q !== h);
      const lx = hoop.x - h.x, ly = hoop.y - h.y, ll = Math.hypot(lx, ly) || 1;
      for (const q of off) {
        S.offT += DT;
        const v = Math.hypot(q.vx, q.vy);
        if (v < 0.5) S.offStill += DT;
        // 站在持球人到篮筐的通道里（两侧 0.75 米内、不在掩护中）
        const u = ((q.x - h.x) * lx + (q.y - h.y) * ly) / ll, w = Math.abs((q.x - h.x) * ly - (q.y - h.y) * lx) / ll;
        if (u > 0.5 && u < ll - 0.5 && w < 0.75 && !(T.pick && T.pick.s === q)) S.offLane += DT;
        // 抖动：跑动中突然掉头（方向变化超过 120°）
        if (v > 1) { const d = dir[q.id]; if (d && d.x * q.vx + d.y * q.vy < -0.5 * v) S.turns++; dir[q.id] = { x: q.vx / v, y: q.vy / v }; }
        // 换目标点（新无球逻辑会写 p.o3.spot；旧逻辑没有，记 0）
        const sp = q.o3 && q.o3.spot; if (sp != null && tgt[q.id] != null && tgt[q.id] !== sp) S.retarget++; tgt[q.id] = sp == null ? null : sp;
        if (q.ctrl === 'cpu' && q.callT != null && q.callT !== callSeen[q.id]) { callSeen[q.id] = q.callT; callAt[q.id] = G.time; S.calls++; }
        if (q.cutUntil > G.time) { if (!cut[q.id]) { cut[q.id] = 1; S.cuts++; } } else cut[q.id] = 0;
      }
      // 线外射手空着的窗口：三分能力 0.7 以上、站在线外、最近防守人 2.5 米以外，持续 0.4 秒以上才算；看窗口是被传球喂到还是白白过去
      for (const q of off) {
        const ok = !G.needClear && !T.pass && h.hasBall && !(h.action && h.action.type !== 'move') && A.isThree(q.x, q.y) && q.r.three > 0.7 && gap(q) >= WIN_GAP;
        if (ok && !win[q.id]) win[q.id] = { t: G.time, h };
        else if (win[q.id] && (!ok || win[q.id].h !== h) && !(T.pass && T.pass.to === q)) endWin(q, win[q.id].h !== h || T.pass || G.needClear ? '球去了别处' : !A.isThree(q.x, q.y) ? '自己走开' : '被补上');
      }
      if (off.length === 2) { S.pairT += DT; if (dist(off[0], off[1]) < 3 && !(T.pick && off.includes(T.pick.s))) S.offClose += DT; }
    }
    const P = T.pass;
    if (P && P !== lastPass) {
      lastPass = P; S.pass++; if (P.air) S.air++;
      const to = P.to, K = T.pick;
      if (to.cutUntil > G.time) S.passCut++;
      if (K && K.s === to && K.phase === 'roll') S.passRoll++;
      if (K && K.offball && K.h === to) S.passCurl++;
      if (callAt[to.id] != null && G.time - callAt[to.id] < 1.2) { S.callAns++; callAt[to.id] = null; }
      gs(to).catch++;
      if (win[to.id]) endWin(to, 'pass');
      if (cur && cur.p === P.from) { const a = atOf(cur.k); a.pass++; a.passT += G.time - cur.t; cur = null; }
    }
    for (const q of G.players) if (q.hasBall && q.catchT != null && q.catchT !== seenCatch[q.id]) {
      seenCatch[q.id] = q.catchT;
      const three = A.isThree(q.x, q.y), near = A.distHoop(q) < 3, good = (three ? q.r.three : near ? Math.max(q.r.lay, q.r.dunk) : q.r.mid) > 0.7, g0 = gap(q);
      cur = { p: q, t: G.time, k: G.needClear ? '要先带出线' : (g0 >= OPEN_GAP ? '空位' : g0 >= 1.2 ? '半空' : '被贴') + (three ? '·线外' : near ? '·篮下' : '·中距离') + (good ? '·擅长' : '·不擅长') };
      atOf(cur.k).n++;
    }
    if (cur && !cur.p.hasBall && !cur.p.action && !(T.pass && T.pass.from === cur.p) && G.ball.state !== 'shot') { if (cur.gone == null) cur.gone = G.time; else if (G.time - cur.gone > 0.5) { atOf(cur.k).lost++; cur = null; } }
    const K = T.pick;
    if (K && K !== lastPick) { lastPick = K; S.picks++; if (K.offball) S.pickOff++; gs(K.s).scr++; }
    if (K && K.hit && !K.__st) { K.__st = 1; S.pickHit++; }
    const L = G.lastShot;
    if (L && L !== lastShot) {
      lastShot = L;
      const p = G.players[L.who], zone = L.pts === 3 ? 'three' : L.dist < 3 ? 'rim' : 'mid';
      const open = L.contest < OPEN, cs = p.catchT != null && G.time - p.catchT < CS_T;
      shots.push({ L, p, zone, open, cs });
      if (cur && cur.p === p) { const a = atOf(cur.k), d = G.time - cur.t; if (cs) { a.cs++; a.csT += d; if (open) a.csOpen++; } else { a.late++; a.lateT += d; } cur = null; }
      if (!open && !cs) { S.forced++; if (G.players.some((q) => q.tm === p.tm && q !== p && gap(q) > 2.5)) S.forcedMissOpen++; }
    }
  }
  for (const s of shots) {
    const g = gs(s.p), made = s.L.made ? 1 : 0;
    S.fga++; S.fgm += made; S.z[s.zone][0]++; S.z[s.zone][1] += made; if (s.open) { S.open++; S.z[s.zone][2]++; }
    if (s.cs) { S.cs++; S.csMade += made; if (s.open) S.csOpen++; }
    if (s.cs && (s.L.zone === 'mid' || s.L.zone === 'three')) { S.csJump++; if (s.open) S.csJumpOpen++; if (s.L.contest >= 0.5) S.csJumpTight++; }
    g.fga++; g[s.zone]++; g.made += made; if (s.cs) g.cs++; if (s.open) g.open++;
  }
  S.games++; S.sec += G.time; S.pts += G.score[0] + G.score[1];
  for (const st of G.stats) { S.ast += st.ast || 0; S.tov += st.tov || 0; S.stl += st.stl || 0; S.blk += st.blk || 0; }
  T3.stop();
}

function report(S) {
  const r = (x, n = 3) => (isFinite(x) ? +x.toFixed(n) : null), pct = (a, b) => (b ? r(100 * a / b, 1) : null), g = S.games;
  const out = {
    场数: g, 每场秒数: r(S.sec / g, 1), 每场得分: r(S.pts / g, 1), 每场出手: r(S.fga / g, 1), '命中率%': pct(S.fgm, S.fga),
    每场助攻: r(S.ast / g, 2), '助攻占进球%': pct(S.ast, S.fgm), 每场传球: r(S.pass / g, 1), 每次出手传球数: r(S.pass / S.fga, 2), 每场空中分球: r(S.air / g, 2),
    每场失误: r(S.tov / g, 2), 每场抢断: r(S.stl / g, 2), '盖帽占出手%': pct(S.blk, S.fga),
    '三分出手占比%': pct(S.z.three[0], S.fga), '中距离占比%': pct(S.z.mid[0], S.fga), '篮下占比%': pct(S.z.rim[0], S.fga),
    '三分命中率%': pct(S.z.three[1], S.z.three[0]), '中距离命中率%': pct(S.z.mid[1], S.z.mid[0]), '篮下命中率%': pct(S.z.rim[1], S.z.rim[0]),
    '空位出手占比%': pct(S.open, S.fga), '接球就投占出手%': pct(S.cs, S.fga), '空位接球就投占出手%': pct(S.csOpen, S.fga), '接球就投空位%': pct(S.csOpen, S.cs), '接球就投命中率%': pct(S.csMade, S.cs),
    接球后快速跳投总数: S.csJump, 其中空位: S.csJumpOpen, 其中重防: S.csJumpTight, '快速跳投空位%': pct(S.csJumpOpen, S.csJump),
    '强投时队友空着%': pct(S.forcedMissOpen, S.forced),
    每场空切: r(S.cuts / g, 1), '空切拿到传球%': pct(S.passCut, S.cuts),
    每场掩护: r(S.picks / g, 2), '掩护卡到人%': pct(S.pickHit, S.picks), 每场无球掩护: r(S.pickOff / g, 2), 每场喂顺下外弹: r(S.passRoll / g, 2), 每场喂绕掩护: r(S.passCurl / g, 2),
    每场电脑要球: r(S.calls / g, 1), '要球后 1.2 秒内拿到球%': pct(S.callAns, S.calls),
    '无球人站着不动%': pct(S.offStill, S.offT), '两个无球人相距不足 3 米%': pct(S.offClose, S.pairT), '无球人挡在突破通道%': pct(S.offLane, S.offT),
    无球人每秒掉头次数: r(S.turns / S.offT, 3), 无球人每秒换目标次数: r(S.retarget / S.offT, 3),
    每场线外射手空位窗口: r(S.win / g, 1), '窗口被喂到%': pct(S.winPass, S.win), 窗口平均秒数: r(S.winT / S.win, 2),
    '窗口没喂到的原因%': { 被补上: pct(S.winEnd.被补上, S.win), 自己走开: pct(S.winEnd.自己走开, S.win), 球去了别处: pct(S.winEnd.球去了别处, S.win) },
    接球归因: {}, 球员类型: {}
  };
  // 接球归因：每场次数；之后 1.6 秒内出手 / 更晚才自己出手 / 传走 / 丢球各占多少；接球就投里出手时仍是空位的比例；接球到出手的平均秒数
  for (const k of Object.keys(S.at).sort((a, b) => S.at[b].n - S.at[a].n)) { const a = S.at[k];
    out.接球归因[k] = { 每场: r(a.n / g, 2), '接球就投%': pct(a.cs, a.n), '晚出手%': pct(a.late, a.n), '传走%': pct(a.pass, a.n), '丢球%': pct(a.lost, a.n), '就投仍空位%': pct(a.csOpen, a.cs), 就投用时: r(a.csT / a.cs, 2), 晚出手用时: r(a.lateT / a.late, 2), 传走用时: r(a.passT / a.pass, 2) }; }
  for (const k of ['射手', '切入', '内线', '持球', '其他']) {
    const q = S.grp[k]; if (!q || !q.n) continue;
    out.球员类型[k] = { 人次: q.n, 每人每场出手: r(q.fga / q.n, 1), '三分%': pct(q.three, q.fga), '中距离%': pct(q.mid, q.fga), '篮下%': pct(q.rim, q.fga), '接球就投%': pct(q.cs, q.fga), '空位%': pct(q.open, q.fga), '命中率%': pct(q.made, q.fga),
      每人每场持球秒: r(q.hold / q.n, 1), 每人每场接球: r(q.catch / q.n, 1), 每人每场掩护: r(q.scr / q.n, 2) };
  }
  return out;
}

async function main() {
  let S = zero();
  if (opt.raw) { for (let i = 0; i < GAMES; i++) play(SEED + i, S); fs.writeSync(1, JSON.stringify(S)); return; }
  if (SHARDS > 1) {
    const per = Math.ceil(GAMES / SHARDS), jobs = [];
    for (let i = 0, left = GAMES; i < SHARDS && left > 0; i++, left -= per) {
      const args = [__filename, '--raw', '--root', ROOT, '--games', String(Math.min(per, left)), '--seed', String(SEED + i * per)];
      if (opt.profile) args.push('--profile', opt.profile);
      if (typeof opt.set === 'string') args.push('--set', opt.set);
      jobs.push(new Promise((res, rej) => { let o = ''; const c = spawn(process.execPath, args); c.stdout.on('data', (d) => { o += d; }); c.stderr.on('data', (d) => process.stderr.write(d)); c.on('close', (code) => (code ? rej(new Error('分片退出码 ' + code)) : res(JSON.parse(o)))); }));
    }
    for (const x of await Promise.all(jobs)) S = merge(S, x);
  } else for (let i = 0; i < GAMES; i++) play(SEED + i, S);
  const R = report(S);
  if (opt.json) { console.log(JSON.stringify(R)); return; }
  for (const k in R) {
    if (k === '接球归因') { console.log('— 接球归因（接球时的情况 → 之后做了什么）—'); for (const t in R[k]) console.log(t + '  ' + Object.entries(R[k][t]).map(([a, b]) => a + ' ' + b).join('，')); continue; }
    if (k === '窗口没喂到的原因%') { console.log(k + ' ' + Object.entries(R[k]).map(([a, b]) => a + ' ' + b).join('，')); continue; }
    if (k !== '球员类型') { console.log(k.padEnd(18, '　') + ' ' + R[k]); continue; }
    console.log('— 按球员类型 —');
    for (const t in R[k]) console.log(t + '  ' + Object.entries(R[k][t]).map(([a, b]) => a + ' ' + b).join('，'));
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
