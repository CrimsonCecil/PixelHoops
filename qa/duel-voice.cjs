// Two real WebRTC audio endpoints with simulated devices. Never request the tester's microphone.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium, devices } = require(process.env.PH_PLAYWRIGHT || 'playwright');
(async () => {
  const {startServer} = await import('../tencent/server.mjs');
  const server = await startServer({port:0,host:'127.0.0.1',dbFile:':memory:',staticDir:path.resolve(__dirname,'..')});
  const origin='http://127.0.0.1:'+server.port;
  const errors=[];
  let browser;
  try {
    browser=await chromium.launch({executablePath:process.env.CHROME_PATH || undefined,
      args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--allow-loopback-in-peer-connection']});
    async function client(mobile) {
      const p=await browser.newPage({viewport:mobile?{width:844,height:390}:{width:1260,height:720},
        userAgent:mobile ? devices['iPhone 13'].userAgent : undefined, isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
      p.on('pageerror',e=>{console.error(e.stack);errors.push(e.message);});
      p.setDefaultTimeout(9000);
      await p.addInitScript(()=>{
        localStorage.setItem('ph_autofs','off');
        window.mics=[];window.links=[];
        const media=navigator.mediaDevices, get=media.getUserMedia.bind(media);
        media.getUserMedia=async opts=>{
          if(window.deny) throw new DOMException('Denied','NotAllowedError');
          const stream=await get(opts); mics.push(...stream.getTracks());return stream;
        };
        window.RTCPeerConnection=class extends RTCPeerConnection {
          constructor(opts) {super({...opts,iceServers:[]});links.push(this);}
        };
      });
      // Only the synthetic device in this isolated browser can be used. Allow host
      // candidates so this local test needs neither a public STUN server nor mDNS.
      await p.context().grantPermissions(['microphone'],{origin});
      await p.goto(origin+'/?form=0&opening=0');
      return mobile ? require('./mobile-frame.cjs')(p) : p;
    }
    const a=await client(true),b=await client(false);
    await a.tap('#front-solo');await a.tap('#btn-start');
    await a.waitForSelector('#touch');
    assert(!await a.isVisible('#btn-mic'));
    await a.tap('#btn-pause');await a.tap('#btn-quit');
    await a.tap('#front-online');await a.tap('#btn-start');
    await a.waitForFunction(()=>!!PH.rooms.room.code);
    await b.click('#front-online');await b.click('#front-quick');await b.click('#btn-start');
    for(const p of [a,b]){
      await p.waitForSelector('#btn-mic');
      assert.equal(await p.getAttribute('#btn-mic','aria-pressed'),'false');
      assert.equal(await p.evaluate(()=>mics.length),0);
    }
    async function streamOK(p) {
      await p.waitForFunction(()=>document.getElementById('btn-mic').title.includes('已连接'));
      // ICE can connect before DTLS. Wait for this microphone's peer, not the game data channel.
      await p.waitForFunction(() => links.some(l => l.connectionState === 'connected' &&
        l.getSenders().some(s => s.track === mics.at(-1))));
      // Resolve the asynchronous stats report before checking the number of received bytes.
      const bytes=await p.evaluate(async()=>{
        const audio=document.getElementById('voice-remote');
        const link=links.find(l=>l.connectionState==='connected' && l.getSenders().some(s=>s.track===mics.at(-1)));
        if(!link) return 0;
        const deadline=performance.now()+4500;
        while(performance.now()<deadline){
          const rtp=Array.from((await link.getStats()).values()).find(s=>s.type==='inbound-rtp' && s.kind==='audio');
          if(rtp?.bytesReceived>0 && !audio.paused && audio.srcObject?.getAudioTracks()[0]?.readyState==='live') return rtp.bytesReceived;
          await new Promise(r=>setTimeout(r,60));
        }
        return 0;
      });
      assert(bytes>0,'expected received audio on the current connection');
      return bytes;
    }
    const stopped=p=>p.waitForFunction(()=>mics.every(t=>t.readyState==='ended')&&!document.getElementById('voice-remote').srcObject);
    await a.evaluate(()=>window.deny=true);await a.tap('#btn-mic');await a.waitForSelector('#net-toast');
    assert.match(await a.textContent('#net-toast'),/权限/);
    await a.evaluate(()=>window.deny=false);
    await a.tap('#btn-mic');await b.waitForSelector('#btn-mic.invited');
    assert.equal(await b.evaluate(()=>mics.length),0);
    await b.click('#btn-mic');
    console.log('Received audio bytes per peer',await Promise.all([streamOK(a),streamOK(b)]));
    if(process.env.PH_SHOTS) await a.screenshot({path:path.join(process.env.PH_SHOTS,'voice.png'),animations:'disabled'});
    await a.tap('#btn-mic');
    await Promise.all([stopped(a),stopped(b)]);
    await b.click('#btn-mic');await a.waitForSelector('#btn-mic.invited');await a.tap('#btn-mic');
    await Promise.all([streamOK(a),streamOK(b)]);
    await a.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
    await Promise.all([stopped(a),stopped(b)]);
    await a.tap('#btn-mic');await b.waitForSelector('#btn-mic.invited');await b.click('#btn-mic');
    await Promise.all([streamOK(a),streamOK(b)]);
    await b.click('#btn-pause');await b.click('#btn-quit');
    await Promise.all([stopped(a),stopped(b)]);
    await a.waitForSelector('#front-solo');
    assert.deepEqual(errors,[]);
    console.log('PASS opt-in 1V1 voice, denied permission, two-way audio RTP, mute, background, reconnect and exit cleanup');
  }finally {await browser?.close();await server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
