// Rebuild both shared packs in memory. An optional output directory gets only the
// regenerated MP3s and a manifest fragment. Never mutate the release in this tool.
const path = require('node:path'), fs = require('node:fs'), assert = require('node:assert/strict');
const crypto = require('node:crypto'), V = require('../vo/manifest.json').voices;
const vo = path.resolve(__dirname,'../vo');
function sharedPacks(out) {
  const packs = {};
  for (const [key, source, reply] of [
    ['drewpeterson','ernestudehjr','jadenbradley'],
    ['tyrekekey','jamareebouyea','alvarado']
  ]) {
    const pack = packs[key] = {voice:V[source].voice, shared:true, lines:{}};
    let frames = 0;
    const parts = [];
    for (const event of ['dom','taunt','make','win','miss','hurt','dunk','block','walk']) {
      const from = V[event==='taunt'?reply:source], clip = from.lines[event][0];
      assert.equal(from.voice,pack.voice);
      pack.lines[event] = [{...clip,o:frames,f:key+'_'+event+'_0.mp3'}];
      parts.push(fs.readFileSync(path.join(vo,from.s)).subarray(clip.o*120,(clip.o+clip.n)*120));
      frames += clip.n;
    }
    const bytes = Buffer.concat(parts);
    pack.s = 'p/'+key+'-'+crypto.createHash('sha256').update(bytes).digest('hex').slice(0,12)+'.mp3';
    pack.frames = frames;
    assert.deepEqual(pack,V[key],key+' shared metadata drift');
    assert(bytes.equals(fs.readFileSync(path.join(vo,pack.s))),key+' shared cuts differ');
    if (out) {
      fs.mkdirSync(path.join(out,'p'),{recursive:true});
      fs.writeFileSync(path.join(out,pack.s),bytes);
    }
  }
  if (out) fs.writeFileSync(path.join(out,'shared-voices.json'),JSON.stringify(packs)+'\n');
}
module.exports = sharedPacks;
if (require.main === module) { sharedPacks(process.argv[2]); console.log('PASS shared casts, 18 clips, byte-identical MP3s and indices'); }
