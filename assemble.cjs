const fs=require('fs'), {execFileSync:run}=require('child_process');
const order=Object.entries(require('./order.json'));
process.chdir(__dirname);
const ff=args=>run('ffmpeg',['-nostdin','-v','error','-y',...args],{stdio:'inherit'});
const filter=[],args=['-filter_complex_threads','3'];
let names='',total=0;
order.forEach(([name,len],i)=>{
 for(let j=0;j<len;j++)fs.accessSync('f/'+name+String(j).padStart(3,'0')+'.png');
 total+=len;
 args.push('-threads','2','-framerate','30','-i','f/'+name+'%03d.png');
 filter.push('['+i+':v]trim=end_frame='+len+',setpts=PTS-STARTPTS,scale=960:540:flags=neighbor:out_color_matrix=bt709,setsar=1,format=yuv420p[v'+i+']');
 names+='[v'+i+']';
});
if(total!==1800||fs.statSync('opening.pcm').size!==total*1600*4)throw Error('timeline');
filter.push(names+'concat=n='+order.length+':v=1:a=0[v]');
filter.push('['+order.length+':a]volume=5.8dB,lowpass=f=15400,aresample=192000,alimiter=limit=.68:attack=5:release=80:level=0:latency=1,aresample=48000[a]');
args.push('-f','s16le','-ar','48000','-ac','2','-i','opening.pcm','-filter_complex',filter.join(';'),'-map','[v]','-map','[a]','-fps_mode','cfr','-r','30',
 '-c:v','libx264','-crf',process.env.CRF||'19','-preset','slow','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-g','60',
 '-c:a','aac','-b:a','160k','-movflags','+faststart','-t',String(total/30),'opening.mp4');
ff(args);
fs.copyFileSync('f/tip000.png','opening-cover.png');
const marks=[37,84,150,212,304,391,496,543,608,727,870,969,1039,1117,1227,1376,1538,1604,1656,1718,1779];
ff(['-i','opening.mp4','-vf',"select='"+marks.map(n=>'eq(n,'+n+')').join('+')+"',scale=480:270:flags=neighbor,tile=3x7:padding=4:color=0x131d2c",'-frames:v','1','preview.png']);
