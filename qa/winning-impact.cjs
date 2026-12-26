const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const live = process.env.PH_GUANGZHOU === '1';
  const server = live ? null : await (await import('../tencent/server.mjs')).startServer({
    port:0, host:'127.0.0.1', staticDir:path.resolve(__dirname,'..'), dbFile:':memory:', selfApi:true
  });
  const origin = live ? 'https://106.52.182.254' : 'http://127.0.0.1:'+server.port;
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
  try {
    for (const m of ['duel','t3']) {
      const pg = await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'no-preference',serviceWorkers:'block'});
      const errors = [];
      pg.on('pageerror', e => errors.push(e.message));
      await pg.route('**/*', r => ['GET','HEAD'].includes(r.request().method()) && new URL(r.request().url()).origin===origin ? r.continue() : r.abort());
      await pg.routeWebSocket('**/*', ws => ws.close());
      await pg.addInitScript(() => localStorage.setItem('ph_autofs','off'));
      await pg.goto(origin+'/?opening=0&form=0&menu='+m,{waitUntil:'domcontentloaded',timeout:60000});
      await pg.locator('#btn-start').click();
      await pg.waitForFunction(()=>PH.game.G.state==='play');
      await pg.addScriptTag({path:path.join(__dirname,'winning-shot-slow.cjs')});
      await pg.addScriptTag({path:path.join(__dirname,'winning-dunk-slow.cjs')});
      const fx = await pg.evaluate(async mode => {
        await document.fonts.ready;
        advanceTime(1000/60);
        // 实际进球的每个音源必须使用同一个 AudioContext 时刻，出字不得再次播放。
        const play = PH.audio.play, buffer = AudioBufferSourceNode.prototype, osc = OscillatorNode.prototype;
        const fromBuffer = buffer.start, fromOsc = osc.start, events = [];
        let event;
        PH.audio.play = function(name) {
          if (!['winSwish','winDunk','winImpact','swish','dunk'].includes(name)) return play(name);
          event = { name, times: [], impacts: 0, scoring: PH.game.G.net === 1 && PH.game.G.ball.dead };
          events.push(event);
          try { return play(name); } finally { event = null; }
        };
        buffer.start = function(...args) {
          if (event && this.context.state === 'running') {
            event.times.push(args[0]);
            if (Math.abs(this.buffer.duration - .644) < .001) event.impacts++;
          }
          return fromBuffer.apply(this, args);
        };
        osc.start = function(...args) {
          if (event) event.times.push(args[0]);
          return fromOsc.apply(this, args);
        };
        try {
          for (const run of [WinningShotQA, WinningDunkQA]) {
            run.play(PH, mode, run === WinningShotQA ? 2058 : 7);
            for (let i=0;i<46;i++) advanceTime(1000/60);
          }
        } finally {
          PH.audio.play = play;
          buffer.start = fromBuffer;
          osc.start = fromOsc;
        }
        const hero = document.querySelector('#hero');
        for (const a of hero.getAnimations({subtree:true})) { a.pause(); a.currentTime=760; }
        const shards = [...hero.querySelectorAll('.win-shard')];
        return {events, api:window.__API_BASE__, count:shards.filter(el=>+getComputedStyle(el).opacity>.5).length};
      },m);
      console.log(m, JSON.stringify(fx));
      assert.deepEqual(fx.events.map(e => e.name), ['winSwish','winDunk']);
      for (const e of fx.events) {
        assert(e.scoring && e.impacts === 1);
        assert.equal(e.times.length, e.name === 'winSwish' ? 2 : 5);
        assert(e.times.every(t => Number.isFinite(t) && t === e.times[0]));
      }
      assert.equal(fx.api,origin);
      assert.equal(fx.count,96);
      if (process.env.PH_SHOTS) await pg.screenshot({path:path.join(process.env.PH_SHOTS,'impact-'+m+'.png')});
      if (m === 'duel') {
        const mix = await pg.evaluate(async () => {
          const audio = PH.audio;
          const render = name => audio.mixRender('sfx',name,.65);
          const rms = samples => Math.sqrt(samples.reduce((sum,v)=>sum+v*v,0)/samples.length);
          const samples = await render('winImpact'), old = await render('drawImpact');
          const peak = a => Math.max(...a.map(Math.abs));
          const level = (a,b) => rms(samples.slice(Math.round(a*48000),Math.round(b*48000)));
          audio.setMix('master',1.6); audio.setMix('sfx',1);
          const peaks = async () => {
            const values = [];
            for (const name of ['winSwish','winDunk','interceptGood','interceptBad','reboundGood','reboundBad']) {
              values.push(peak(await render(name)));
            }
            return values;
          };
          const loud = await peaks();
          audio.setMix('sfx',0);
          return {old:rms(old), rms:rms(samples), first:level(0,.08), second:level(.09,.17),
            tail:level(.19,.36), max:Math.max(...loud), mute:Math.max(...await peaks())};
        });
        console.log(mix);
        assert(mix.first>.04 && mix.second>.04 && mix.tail>.01 && mix.max<1 && mix.mute===0);
      }
      assert.deepEqual(errors,[]);
      await pg.close();
    }
  } finally {await browser.close(); await server?.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
