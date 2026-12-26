// Run with node qa/audit-face.cjs OUTPUT [PlayerFormLab/work]. Keep photo sheets local.
// Uses the game's live default dress and head renderer, never the fallback portrait.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const {chromium} = require(process.env.PH_PLAYWRIGHT || 'playwright');
const measured = require('./face-measurements.json').faces;
const root = path.resolve(__dirname,'..'), lab = process.argv[3];
if (!process.argv[2]) throw Error('Supply a local output directory');
const out = path.resolve(process.argv[2]);
fs.mkdirSync(path.join(out,'faces'), {recursive:true});
const save = (name,bytes) => fs.writeFileSync(path.join(out,name),bytes);
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const files = new Map(), records = lab ? JSON.parse(fs.readFileSync(path.join(lab,'hoops/measured.json'))) : {};
if (lab) for (const src of ['hoops','real']) {
  const dir = path.join(lab,src);
  for (const f of fs.readdirSync(dir).filter(f=>/\.(png|jpe?g)$/i.test(f))) {
    const file = path.join(dir,f);
    files.set(hash(fs.readFileSync(file)),file);
  }
}

const priority=new Set('tmurphy traore nesmith rdunn kenrich kmurray ament ware sengun cthomas jaylinwilliams tackofall camwhitmore clowney rsheppard jamirwatkins'.split(' '));

function audit() {
  const {render:R, game:G, boundRoster:B, boundInk:I} = PH;
  R.init(document.querySelector('#court'));
  const cv=document.createElement('canvas'), N=64;
  cv.width=cv.height=N;
  const c=cv.getContext('2d',{willReadFrequently:true}), data={}, groups={};
  const fromHex = h => parseInt(h.slice(1),16);
  const group = (name,token,key) => {
    const dict = groups[name] ??= new Map();
    if (!dict.has(token)) dict.set(token,[]);
    dict.get(token).push(key);
  };
  for (const key of G.ROSTER) {
    const a=G.ARCH[key], p=G.t5.makePlayer(0,key,'human');
    G.dress(p);
    const col=p.col, face=I.profile(col), mark=I.details(col), traits=B.traits[key];
    const issues=[], row=data[key]={name:a.full,team:a.team,art:B.defaults[key] || '',style:col.style,
      color:mark?.hair || col.hair,beard:mark?.beard || col.beard || '',traits,issues,front:{}};
    if (col.inkKey!==key || !face || face!==(B.variants[key]?.[B.defaults[key]] || B.fitted[key])
        || !B.forms[key] || !traits || !col.style) issues.push('绑定不全');
    group('profileTwin',JSON.stringify(face),key);
    group('hairCurve',JSON.stringify(face.slice(12,19)),key);
    const nose = fromHex(I.noseInk(col.skin[1]));
    const strength = key==='lebron' ? .89 : Math.min(.89,Math.max(.54,
      .54+.34*(face[21]??face[3])+traits[4]*.045-(col.face==='youthful'?.1:0)));
    const brow = [1,3,5].reduce((rgb,i)=>rgb*256+Math.round(
      parseInt(col.skin[1].slice(i,i+2),16)*(1-strength)+parseInt('#180e17'.slice(i,i+2),16)*strength),0);
    const checks=[6,8,9,12,15,17,20,28];
    for (const z of checks) for (const angle of [-1.56,-.91,-.31,0,.31,.91,1.56]) {
      c.clearRect(0,0,N,N);
      R.drawHead(c,col,N/2,N/2,z,angle-Math.PI/2);
      const pixels=c.getImageData(0,0,N,N).data, eyes=[], colors=new Map(), pattern=[];
      let noseY=-1, browPixels=0, hairPixels=0;
      const columns=new Map();
      for (let i=0;i<pixels.length;i+=4) if (pixels[i+3]) {
        const rgb=pixels[i]<<16|pixels[i+1]<<8|pixels[i+2], x=i/4%N, y=Math.floor(i/(4*N));
        if (rgb===0x21151a) {
          if (!columns.has(x)) columns.set(x,[]);
          columns.get(x).push(y);
        }
        if (rgb===nose) noseY=y;
        if (rgb===brow && y<32) browPixels++;
        if (rgb===fromHex(row.color) && y<32) hairPixels++;
        if (!angle) {
          if (!colors.has(rgb)) colors.set(rgb,colors.size);
          pattern.push(i/4,colors.get(rgb));
        }
      }
      for (const x of [...columns.keys()].sort((a,b)=>a-b)) {
        if (!eyes.length || eyes.at(-1).r<x-1) eyes.push({l:x,r:x,t:N,b:-1});
        const e=eyes.at(-1);
        e.r=x; e.t=Math.min(e.t,...columns.get(x)); e.b=Math.max(e.b,...columns.get(x));
      }
      const [l,r]=eyes, front=Math.abs(angle)<.32;
      if (!l || eyes.length>2 || l.b-l.t>2 || front && (!r || l.t!==r.t || l.b!==r.b ||
        Math.abs((l.r-l.l)-(r.r-r.l))>1 || z>=8 && noseY<=l.b)) issues.push('眉眼鼻 '+z+'/'+angle);
      if (!angle) {
        group('identical'+z,cv.toDataURL(),key);
        group('layout'+z,String.fromCharCode(...pattern),key);
        row.front[z]={pupils:eyes.length,height:l?l.b-l.t+1:0,span:r?r.r-l.l+1:0,
          noseBelowEye:l && noseY>l.b,browPixels,hairPixels};
        if (z===28) {
          row.digest=cv.toDataURL();
          if (!browPixels) issues.push('近景眉色待查');
          if (l && !col.mask && !mark?.goggles && eyes.some(e=>{
            for (let x=e.l;x<=e.r;x++) if (columns.get(x).length!==e.b-e.t+1) return true;
          })) issues.push('瞳孔有缺口');
        }
      }
    }
  }
  const summary={};
  for (const [feature,dict] of Object.entries(groups)) {
    const repeats=[...dict.values()].filter(g=>g.length>1);
    summary[feature]={distinct:dict.size,players:repeats.flat().length,max:Math.max(1,...repeats.map(g=>g.length))};
    for (const keys of repeats) for (const k of keys) {
      if (feature==='hairCurve') data[k].sharedCurve=keys.length;
      else data[k][feature]=keys.filter(id=>id!==k);
    }
  }
  return {data,summary};
}

async function sheet({keys,refs,title,counts,cols}) {
  const {render:R,game:G,boundRoster:B}=PH;
  const cv=document.createElement('canvas'), width=384, height=203;
  cv.width=width*cols; cv.height=74+Math.ceil(keys.length/cols)*height;
  const c=cv.getContext('2d');
  const rect=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h)};
  const label=(text,x,y,size,color='#f0f4fc',w=350)=>{
    c.fillStyle=color;c.font='600 '+size+'px "PingFang SC",sans-serif';c.fillText(text,x,y,w);
  };
  rect(0,0,cv.width,cv.height,'#101a29');
  label(title,15,30,21,'#ffc16c',800);
  label('本地定妆照      /      正面 28      /      侧转 45°      /      正面 12、8     ·     各档均按整数倍放大',15,55,14,'#a9bbd0',980);
  const buffer=document.createElement('canvas');
  buffer.width=buffer.height=64;
  const b=buffer.getContext('2d');
  for (const [i,key] of keys.entries()) {
    const p=G.t5.makePlayer(0,key,'human');G.dress(p);
    const x=i%cols*width,y=74+Math.floor(i/cols)*height;
    rect(x+4,y,width-8,height-6,'#203047');
    if (refs[key]) {
      const img=new Image(); img.src=refs[key]; await img.decode();
      const ratio=Math.min(140/img.width,105/img.height);
      c.imageSmoothingEnabled=true;
      c.drawImage(img,x+74-img.width*ratio/2,y+80-img.height*ratio/2,img.width*ratio,img.height*ratio);
    } else label(['drewpeterson','tyrekekey'].includes(key)?'参考见报告链接':'无有效参考',x+28,y+84,13,'#edaa73');
    c.imageSmoothingEnabled=false;
    for (const [z,angle,dx,dy,zoom] of [[28,0,192,81,3],[20,Math.PI/4,282,81,3],[12,0,348,57,3],[8,0,348,113,3]]) {
      b.clearRect(0,0,64,64);
      R.drawHead(b,p.col,32,32,z,angle-Math.PI/2);
      c.drawImage(buffer,x+dx-32*zoom,y+dy-32*zoom,64*zoom,64*zoom);
    }
    label(G.ARCH[key].full,x+10,y+184,14,undefined,210);
    label(key+'   '+(B.defaults[key] || (counts[key]?'拟合':'测量')),x+224,y+184,12,'#99ddd6',145);
  }
  return cv.toDataURL().split(',')[1];
}

async function run() {
  const browser=await chromium.launch({headless:true,executablePath:process.env.PH_CHROME || undefined});
  try {
    const page=await browser.newPage(), errors=[];
    page.on('pageerror', e=>errors.push(e.message));
    await page.setContent('<canvas id="court"></canvas>');
    const load = n=>page.addScriptTag({path:path.join(root,'js',n+'.js')});
    for (const n of ['tune','ptype','courts','bound-defaults','bound-ink','render','roster','measurements','r5','game','b5','team5']) await load(n);
    const {data,summary}=await page.evaluate(audit);
    const keys=Object.keys(data);
    // Count optional offline art separately, without swapping the runtime renderer.
    const offline=await browser.newPage(); await offline.addScriptTag({path:path.join(root,'js/bound-roster.js')});
    const counts=await offline.evaluate(()=>Object.fromEntries(Object.entries(PH.boundRoster.variants).map(([k,v])=>[k,Object.keys(v).length])));
    const groups={}, references=new Set(), issues=[];
    for (const [key,row] of Object.entries(data)) {
      const photo = records[key];
      row.reference=photo?.url || null; row.hasMeasurement=!!measured[key];
      row.referenceHash=photo?.sha256 || null;
      row.verifiedFile=!!photo && files.has(photo.sha256);
      row.digest=hash(Buffer.from(row.digest.split(',')[1],'base64'));
      row.candidates=counts[key]||0;
      if (row.verifiedFile) references.add(photo.sha256);
      if (row.profileTwin || row.identical28) row.issues.push('近景或配置重复');
      if (row.issues.length) issues.push([key,row.issues]);
      (groups[row.team]??=[]).push(key);
    }
    const sheets={};
    for (const [team,list] of Object.entries(groups).sort()) {
      for (let i=0;i<list.length;i+=21) sheets[team+(list.length>21?'-'+(1+i/21):'')]=list.slice(i,i+21);
    }
    const teams=Object.keys(sheets);
    const suspects=[...priority].filter(k=>data[k]);
    if (suspects.length) sheets.priority=suspects;
    const pairs=keys.flatMap(k=>(data[k].identical8 || []).filter(id=>id>k && data[id].team===data[k].team).flatMap(id=>[k,id]));
    if (pairs.length) sheets.same8=pairs;
    sheets.newcomers=['drewpeterson','tyrekekey'].filter(k=>data[k]);
    if (!sheets.newcomers.length) delete sheets.newcomers;
    sheets.focus=['tmac','lebron','curry','shaq','kobe','wemby','iverson','rodman','yao','kareem','bwallace','erving'].filter(k=>data[k]);
    for (const [id,list] of Object.entries(sheets)) {
      const refs={};
      for (const key of list) {
        const row=data[key];
        if (teams.includes(id)) row.sheet='faces/'+id+'.png';
        if (row.verifiedFile) {
          const file=files.get(row.referenceHash);
          refs[key]='data:image/'+(/png$/i.test(file)?'png':'jpeg')+';base64,'+fs.readFileSync(file).toString('base64');
        }
      }
      const png=await page.evaluate(sheet,{keys:list,refs,counts,cols:id==='same8'||id==='newcomers'?2:3,title:'PIXEL HOOPS     /     '+id+'     ·     '+list.length+' 人'});
      save('faces/'+id+'.png',Buffer.from(png,'base64'));
    }
    const diff=await page.evaluate(require('./audit-face-compare.cjs'),{observations:require('./audit-face-observations.json')});
    if (diff) {
      save('faces/changed.png',Buffer.from(diff.png,'base64'));
      save('faces/changed.json',JSON.stringify(diff.summary,null,2));
    }
    if (errors.length) throw Error(errors.join('\n'));
    const report={keys:keys.length,references:references.size,issues,summary,sheets,teams,changes:diff?.summary};
    save('faces/raw.json',JSON.stringify(data,null,2));
    save('faces/summary.json',JSON.stringify(report,null,2));
    console.log(report.keys,report.references,JSON.stringify(issues).slice(0,480),summary);
    return {data,report};
  } finally { await browser.close(); }
}

// Visual observations apply only to the exact portrait and source reviewed.
// New renders are queued for review even if their numeric checks pass.
function publish({data,report}) {
  const observed=require('./audit-face-observations.json'), rows=Object.values(data);
  const anchors=new Set('lebron tmac shaq yao kobe curry wemby harden sga giannis edwards durant luka mccain jokic jordan draymond'.split(' '));

  const collisions=[];
  for (const [key,row] of Object.entries(data)) {
    const item=observed[key], extra=item?.sources;
    if (extra) {
      row.reference=extra[0]; row.secondary=extra[1];
      if (!row.referenceHash) row.referenceHash=item.ref;
    }
    const current=item && row.digest.startsWith(item.version) &&
        (item.ref ? row.referenceHash?.startsWith(item.ref) : !row.referenceHash);
    row.visuallyInspected=!!current;
    row.reviewedSources=current ? extra?.length || (item.ref?1:0) : 0;
    const matches=[9,8,6].find(n=>row['identical'+n]);
    row.status=!current?'待看新图':!row.reviewedSources?'待补照片':extra?(item.previous?'双图修订':'双图初核'):
      priority.has(key)?'优先复核':item.note && !anchors.has(key)?'造型复核':matches>=8?'远景同像':'单图初核';
    const frontal=row.front[28];
    const visual=current ? item.note : '';
    row.note=(visual || (current?'已看正面、侧转与缩小图，需同季比赛照复核。':'需重新逐图核对。'))+
      ' 28 档瞳高 '+frontal.height+' 格，跨度 '+frontal.span+' 格。';
    if (matches) row.note+=' '+matches+' 档同像 '+row['identical'+matches].map(k=>data[k].name).join('、')+'。';
    if (row.issues.length) row.note+=' '+row.issues.join('、')+'。';
    for (const z of [9,8,6]) {
      const same=row['identical'+z]?.filter(k=>row.team===data[k].team && k>key);
      if (same?.length) collisions.push('| '+z+' | '+row.team+' | '+[key,...same].map(k=>data[k].name).join(' / ')+' |');
    }
  }
  const stats=report.summary, by=(field)=>rows.filter(field).length;
  const group=Object.entries(report.sheets).filter(([id])=>report.teams.includes(id));
  const lines=['# 球员面部与发型复核','',
    '静态实机绘制共 '+rows.length+' 人，逐格看过 '+by(r=>r.visuallyInspected)+' 人。'+
    '有一张已核参考的 '+by(r=>r.reviewedSources===1)+' 人，有两张的 '+by(r=>r.reviewedSources===2)+' 人。'+
    '另有 '+by(r=>!r.reviewedSources)+' 人待补图或重审。单张定妆照只作初筛，球季、头带、表情和光照都可能不同，未做多人盲测。','',
    '仍需优先复核的有 '+by(r=>r.status==='优先复核')+' 人。逐人观察写在下方表格，另附[完整记录](face.json)和[默认脸测试数据](faces/summary.json)。本地照片仅供核验，不随游戏发布。','',
    '## 重点样本','','![重点样本](faces/focus.png)','',
    '麦迪看低上睑，詹姆斯看眼距与方颌，库里看较高的眼裂和浅笑。汉密尔顿的面罩覆盖了眉色采样点，双眼仍可见。J 博士沿用 A 稿，缺合格正面照。',''];
  if (report.changes) {
    const changes=Object.entries(report.changes);
    lines.push('## 本轮修订','','复核 '+changes.length+' 人，正面改变 '+changes.filter(([,v])=>v.front).length+' 人。原有样式和现有样式通过同一个绘制函数在相同尺寸下重画。照片存在跨赛季差异，两个网站使用同一张定妆照时只计一次。','','[逐人变化图](faces/changed.png) · [三档变化记录](faces/changed.json)','','| 球员 | 补充资料 | 处理 |','|---|---|---|');
    for (const [k] of changes) {
      const r=data[k];
      lines.push('| '+r.name+' | '+(r.secondary?'[第二参考]('+r.secondary+')':'未找到独立照片')+' | '+r.note+' |');
    }
    lines.push('');
  }
  if (report.sheets.newcomers) {
    lines.push('## 新增球员','','![新增头像](faces/newcomers.png)','');
    for (const k of report.sheets.newcomers) {
      const r=data[k];
      lines.push('**'+r.name+'**　'+r.note+' [NBA 定妆照]('+r.reference+') · [第二参考]('+r.secondary+')','');
    }
  }
  lines.push('## 检查方法','',
    '从正式精简表创建球员并着装，再调用游戏 drawHead。逐人检查 8 个尺寸和 7 个角度，共 '+rows.length*56+' 个默认造型样本。每档均读最终像素，不含比赛中的遮挡、动作、打光和相机效果。尺寸是渲染输入档位，实际脸宽高随头型变化。','',
    '检查瞳孔是否连续、近正面是否有双眼和鼻底，6 档允许简化鼻底。眉色和发色只计对应可见色，不单凭颜色缺失断言器官缺失。面罩、短发渐变、多色染发需看图。','',
    '七点发际基线最多有 '+stats.hairCurve.max+' 人共用。基线之外还会叠加头形、发型和额头高度。无配色比较按颜色第一次出现的顺序编号，位置与编号均相同才算同布局。同像统计的是落入重复组的人数。','',
    '| 正面档位 | 不同图数 | 同像人数 | 去掉配色后同布局人数 |','|---|---:|---:|---:|');
  for(const n of [28,20,17,15,12,9,8,6]) {
    const s=stats['identical'+n];lines.push('| '+[n,s.distinct,s.players,stats['layout'+n].players].join(' | ')+' |');
  }
  lines.push('','同队优先检查 8 档以上。建议先用非对称发梢、辫尾或胡须边缘拉开差异，再查耳侧轮廓，避免统一增大瞳孔。','',
    '| 档位 | 队伍 | 同队同像 |','|---|---|---|',...collisions,'','## 本轮重点样本','');
  if (report.sheets.same8) lines.push('[8 档同队同像配对](faces/same8.png)','');
  if (report.sheets.priority) lines.push('[重点排查图](faces/priority.png)','');
  for(const k of priority) if(data[k]?.status==='优先复核') lines.push('- ['+data[k].name+']('+data[k].sheet+')　'+observed[k].note);
  lines.push('','## 分队记录','',group.map(([id])=>'['+id+'](faces/'+id+'.png)').join(' · '),'',
    '团队图按定妆照、正面 28、侧转 45°、正面 12 与 8 档排列。新增球员原图见上方链接。发型栏使用游戏中的原始样式名。','');
  for (const [team,ids] of group) {
    lines.push('### ['+team+' · '+ids.length+' 人](faces/'+team+'.png)','','| 球员 | 来源 | 发型 | 状态 | 记录 |','|---|---|---|---|---|');
    for (const k of ids) {
      const r=data[k], art=r.art?'选稿 '+r.art:r.candidates?'拟合':'测量';
      lines.push('| '+[r.reference?'['+r.name+']('+r.reference+')':r.name,art,r.style,r.status,r.note].join(' | ')+' |');
    }
    lines.push('');
  }
  save('face.json',JSON.stringify(data,null,2)+'\n');
  save('face.md',lines.join('\n'));
  console.log('Reviewed',by(r=>r.visuallyInspected),'Source 1',by(r=>r.reviewedSources===1),'Source 2',by(r=>r.reviewedSources===2));
}

run().then(publish).catch(e=>{console.error(e);process.exitCode=1});
