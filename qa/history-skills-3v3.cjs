// Reuse the production 3v3 paired runner without editing its original fixtures or its stored samples.
// From qa/history-skills.cjs --engine /tmp/history-trials 3 4.
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');

function sample(sources, keys, out, count, jobs) {
  assert(keys.length && new Set(keys).size === keys.length);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'history-skills-'));
  let revision;
  try {
    for (const [name, text] of Object.entries(sources)) fs.writeFileSync(path.join(tmp, name + '.js'), text);
    // Some 11-point games run for more than 400 simulated seconds. Extend only the watchdog
    // on our private runner copy, preserving the seed, 60 Hz tick and real win condition.
    const runner = path.join(tmp, 'audit-skill.cjs');
    const original = fs.readFileSync(path.join(__dirname, 'audit-skill.cjs'), 'utf8');
    assert.equal(original.split('f<24000').length, 2, 'review the upstream watchdog');
    fs.writeFileSync(runner, original.replace('f<24000','f<72000'));
    const log = execFileSync(process.execPath, [runner, out, String(count), String(jobs)], {
      env: { ...process.env, PH_SNAPSHOT: tmp, PH_KEYS: keys.join(','), PH_OFFSET: '0', PH_REPORT: '', PH_TRACE: '', PH_HASH: '' },
      encoding: 'utf8'
    });
    revision = /revision: '([a-f0-9]+)'/.exec(log)?.[1];
    assert(revision, log);
  } finally {
    fs.rmSync(tmp, {recursive: true, force: true});
  }

  const result = [];
  for (const k of keys) {
    const rows = [];
    for (let j = 0; j < count; j++) {
      const file = path.join(out, 'skill-samples', revision, k + '-' + j + '.jsonl');
      const batch = fs.readFileSync(file, 'utf8').trim().split('\n').map(x => JSON.parse(x));
      assert.equal(batch.length, 4, file);
      batch.forEach((r,i) => {
        assert.equal(r.revision, revision);
        assert.equal(r.key, k);
        assert.equal(r.pair, j);
        assert.equal(r.seed, batch[0].seed);
        assert.equal(r.on, i % 2 === 0);
        assert.equal(r.side, Math.floor(i / 2));
        assert.deepEqual(r.players, batch[i & 2].players);
        if (!r.on) assert.equal(r.sk, 0, k);
      });
      assert.deepEqual(batch[0].players, batch[2].players.slice(3).concat(batch[2].players.slice(0,3)));
      rows.push(...batch);
    }
    const on = rows.filter(r => r.on), off = rows.filter(r => !r.on);
    const wins = rs => rs.filter(r => r.winner === r.side).length;
    const labels = {};
    for (const r of on) for (const [name,n] of Object.entries(r.labels)) labels[name] = (labels[name] || 0) + n;
    result.push({key: k, games: on.length, seen: on.filter(r => r.sk > 0).length, casts: on.reduce((v,r) => v + r.sk,0),
      enabledWins: wins(on), lockedWins: wins(off), labels});
  }
  return { revision, results: result };
}
module.exports = { sample };
