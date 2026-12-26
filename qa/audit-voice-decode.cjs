// Local-only Chromium decoder. Each MP3 segment uses the same byte slice as voBuf.
// Cache measurements by bytes, decoder and voLead source, never by player key.
const path = require('node:path'), fs = require('node:fs'), crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const audio = fs.readFileSync(path.join(root,'js/audio.js'),'utf8');
function inventory() {
  const V = require('../vo/manifest.json').voices, C = require('../vo/requests/catalog.json');
  const files = {}, errors = [], items = {}, unique = {}, padding = [];
  function index(k, s, voice, it, f = it.f, whole = false) {
    if (!files[s]) {
      try { files[s] = fs.readFileSync(path.join(root, 'vo', s)); }
      catch { files[s] = Buffer.alloc(0); }
    }
    const data = files[s], o = whole ? 0 : it.o * 120, end = whole ? data.length : o + it.n * 120;
    const bytes = data.subarray(o, end), digest = sha(bytes);
    const entry = {k, s, f, voice, text:it.t, digest};
    if (!data.length || end <= o || o < 0 || end > data.length || !Number.isInteger(end) ||
        !whole && (!it.t || !Number.isInteger(it.o) || !Number.isInteger(it.n))) entry.error = '索引或文件异常';
    if (!whole && !entry.error) for (let j = 0; j < bytes.length; j += 120) {
      if ((bytes.readUInt32BE(j) >>> 8 & 0xfffffe) !== 0xfff354) { entry.error = 'MP3 帧异常'; break; }
    }
    if (items[f]) errors.push('重复文件名 ' + f);
    items[f] = entry;
    if (entry.error) errors.push(f + ' ' + entry.error);
    else unique[digest] ||= {s, o, end};
  }
  for (const [k,v] of Object.entries(V)) for (const group of [v,v.pick,v.court].filter(Boolean)) {
    if (group.voice !== v.voice) { errors.push(k + ' 战术音色不匹配'); continue; }
    const list = Object.values(group.lines).flat().sort((a,b)=>a.o-b.o);
    let frame = 0;
    for (const it of list) {
      index(k,group.s,v.voice,it);
      if (it.o < frame) errors.push(it.f + ' 帧位置重叠');
      if (it.o > frame) padding.push({file:group.s, before:it.f, frames:it.o-frame});
      frame = it.o + it.n;
    }
    if (frame * 120 < files[group.s]?.length) padding.push({file:group.s, frames:files[group.s].length/120-frame});
    if (frame * 120 > files[group.s]?.length || group.frames != null && frame !== group.frames) errors.push(group.s+' 帧数异常');
  }
  for (const [f,it] of Object.entries(C.clips)) index(null,it.s,it.voice,it,f);
  for (const f of fs.readdirSync(path.join(root,'vo/contact')).filter(x=>x.endsWith('.mp3'))) index(null,'contact/'+f,null,{},'contact/'+f,true);
  return {items, unique, files, errors, padding};
}
async function scan(work) {
  const ctx = new OfflineAudioContext(1, 1, 24000);
  const db = x => Math.round(100 * 10 * Math.log10(Math.max(x,1e-12))) / 100;
  // BS.1770 mono K-weighting at 24 kHz. Drop incomplete 400 ms windows.
  const K = Math.tan(Math.PI * 1681.974450955533 / 24000), Q = .7071752369554196;
  const V = 10 ** (3.999843853973347 / 20), B = V ** .4996667741545416, D = 1 + K/Q + K*K;
  const b0 = (V + B*K/Q + K*K)/D, b1 = 2*(K*K-V)/D, b2 = (V-B*K/Q+K*K)/D;
  const a1 = 2*(K*K-1)/D, a2 = (1-K/Q+K*K)/D;
  const k = Math.tan(Math.PI*38.13547087602444/24000), q = .5003270373238773, d = 1+k/q+k*k;
  const c1 = 2*(k*k-1)/d, c2 = (1-k/q+k*k)/d;
  function measure(buf) {
    const x = buf.getChannelData(0), n = x.length, offset = Math.round(window.voiceLead(buf)*24000);
    let sum = 0, peak = 0, start = 0, end = 0, p1=0,p2=0,r1=0,r2=0,s1=0,s2=0, chunk=0;
    const chunks = [], blocks = [];
    for (let i=0; i<n; i++) {
      const v=x[i], sq=v*v;
      peak = Math.max(peak,Math.abs(v)); sum+=sq;
      if (i>=offset-480 && i<offset) start+=sq;
      if (i>=n-480) end+=sq;
      const r=b0*v+b1*p1+b2*p2-a1*r1-a2*r2, s=r-2*r1+r2-c1*s1-c2*s2;
      p2=p1; p1=v; r2=r1; r1=r; s2=s1; s1=s; chunk+=s*s;
      if ((i+1)%2400===0) {
        chunks.push(chunk); chunk=0;
        if (chunks.length>=4) {
          blocks.push((chunks[0]+chunks[1]+chunks[2]+chunks[3])/9600);
          chunks.shift();
        }
      }
    }
    const mean = a => a.reduce((s,v)=>s+v,0)/a.length;
    const gate=blocks.filter(e=>e>10**((-70+.691)/10)), threshold=mean(gate)/10;
    const power=mean(gate.filter(e=>e>=threshold));
    return {ms:Math.round(1000*buf.duration), channels:buf.numberOfChannels, peak: +peak.toFixed(5),
      rms:db(sum/n), lufs:power ? +(db(power)-.691).toFixed(1) : null,
      offset:offset/24, before:db(start/480), tail:db(end/480)};
  }
  const result = {};
  async function processFile() {
    while (work.length) {
      const [s, clips] = work.pop();
      const data = await (await fetch('/vo/'+s)).arrayBuffer();
      for (const [hash, {o,end}] of clips) {
        try { result[hash]=measure(await ctx.decodeAudioData(data.slice(o,end))); }
        catch (error) { result[hash]={error:String(error)}; }
      }
    }
  }
  await Promise.all(Array.from({length:6}, processFile));
  return result;
}
async function decode(inv,out) {
  const {chromium} = require(process.env.PH_PLAYWRIGHT || 'playwright');
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined,headless:true});
  try {
    const page = await browser.newPage({serviceWorkers:'block'});
    await page.route('**/*', route=>{
      const url=new URL(route.request().url());
      if (url.origin!=='http://127.0.0.1') return route.abort();
      if (url.pathname==='/') return route.fulfill({body:'<!doctype html>',contentType:'text/html'});
      const body=inv.files[url.pathname.slice(4)];
      return body ? route.fulfill({body,contentType:'audio/mpeg'}) : route.fulfill({status:404});
    });
    await page.goto('http://127.0.0.1/');
    await page.addScriptTag({content: audio.replace('PH.audio = {','window.voiceLead=voLead; PH.audio = {')});
    const cacheFile=path.join(out,'voice-measures.json'), id=sha(audio+String(scan)+browser.version());
    let data={};
    if (fs.existsSync(cacheFile)) {
      const old=JSON.parse(fs.readFileSync(cacheFile));
      if (old.id===id) data=old.data;
    }
    const work={};
    for (const [hash,clip] of Object.entries(inv.unique)) if (!data[hash] || data[hash].error) (work[clip.s] ||= []).push([hash,clip]);
    const jobs=Object.entries(work);
    console.log(Object.keys(inv.items).length,'clips,',Object.keys(inv.unique).length,'distinct,',jobs.length,'sprites to decode');
    while (jobs.length) {
      Object.assign(data,await page.evaluate(scan,jobs.splice(0,60)));
      fs.writeFileSync(cacheFile,JSON.stringify({id,version:browser.version(),data}));
      console.log(Object.keys(data).length,'measurements');
    }
    const sfx=await page.evaluate(async()=>{
      const measured={};
      for (const name of PH.audio.sfxNames()) {
        try {
          const x=await PH.audio.mixRender('sfx',name,3);
          let peak=0; for(const v of x) peak=Math.max(peak,Math.abs(v));
          measured[name]=+peak.toFixed(5);
        } catch (err) { measured[name]=String(err); }
      }
      return measured;
    });
    return {data,sfx,version:browser.version()};
  } finally { await browser.close(); }
}
module.exports={inventory,decode,audio};
if(require.main===module) {
  const inv=inventory();
  console.log('issues',inv.errors.length,inv.errors.slice(0,5));
  decode(inv,process.argv[2]).then(({sfx})=>console.log(sfx)).catch(e=>{console.error(e); process.exitCode=1;});
}
