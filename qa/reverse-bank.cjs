// 实际 3V3 按键、手位、飞行和记分。只固定开局，不指定反篮、打板或命中。
const assert = require('node:assert/strict');
const { stage } = require('./brain-teamwork.cjs');
const { game, T3 } = PH, { G } = game;
const rows = [];
function verifyReverse(key, side, seed0) {
  const keys = [key, 'portis', 'strus', 'kgeorge', 'jjj', 'nurkic'];
  const at = [[-3, 11.975, 4.7, 0], [-5.6, 9.1], [5.6, 9.1], [-4, 11.675], [-5.12, 9.6], [5.12, 9.6]];
  stage({ keys, at, attack: 'iso', side, seed0, run() {
    const p = G.players[0], b = G.ball;
    const plane = PH.render.BOARD_Y - PH.render.BALL_R;
    let release, board, shot;
    for (let f = 0; f < 150; f++) {
      T3.tick(1 / 60, {});
      if (!shot && b.shot) {
        shot = b.shot;
        assert.equal(shot.shooter, 0);
        assert.equal(shot.attempt?.v, 'reverse');
        release = { f, body: side * p.x, hand: side * (b.x - b.vx * shot.t) };
        assert(release.body > .44 && release.hand > .55, '球和人需一起过筐');
        assert.equal(shot.mk?.ty, 'bank');
      }
      if (!shot) continue;
      if (shot.mk.i === 0 && shot.mk.t === 0) {
        assert(!board, '只能碰一次板');
        board = { f, x: side * b.x, z: b.z };
        assert.equal(b.y, plane);
        assert(f > release.f && board.x > .10 && board.x <= .90 && b.z > 3.05, '远侧触板点');
      }
      if (f === board?.f + 1) assert(b.y < plane, '触板后向筐反弹');
      if (b.state !== 'shot') {
        assert(board && f > board.f + 1, '实际触板后再结算');
        assert.equal(G.score[0], shot.made ? 4 : 2);
        rows.push({ key, side, seed0, release, board, made: shot.made });
        return;
      }
    }
    assert(false, '反篮没有完成');
  } });
}
for (const side of [1, -1]) for (const key of ['ginobili', 'curry']) verifyReverse(key, side, 721);
// C1 下这一球碰板后未中，分数必须与实际结算一致。
verifyReverse('hrosede01', -1, 12);
console.log(JSON.stringify(rows));
