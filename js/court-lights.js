// PIXEL HOOPS - 半场光照。按场地坐标烘焙受光和投影，比赛镜头与回放共用。
(function () {
  const PH = window.PH;
  const { abs, floor, round, sin, cos, exp, max, min } = Math;
  const clamp = t => max(0,min(1,t));
  const bell = x => exp(-x*x);
  const TAU = 2*Math.PI;

  // 球场两侧各延伸 4.5 米。每格 6.25 厘米，画布仅在换场时使用。
  const W = 384, H = 288, UNIT = 16;
  function occlusion(scene) {
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const g = canvas.getContext('2d',{willReadFrequently:true});
    g.setTransform(UNIT,0,0,UNIT,W/2,8);
    g.lineCap = g.lineJoin = 'round';
    // 固定种子。换机位、重进比赛和观众起身不改变影子。
    let seed = scene.seed || 317;
    const rand = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
    function stroke(points,width,opacity) {
      g.beginPath(); g.moveTo(...points[0]);
      for(let i=1;i<points.length;i++) g.lineTo(...points[i]);
      g.lineWidth=width; g.globalAlpha=opacity; g.stroke();
    }
    function leaf(x,y,rx,ry,angle,opacity) {
      g.globalAlpha=opacity;
      g.beginPath(); g.ellipse(x,y,rx,ry,angle,0,TAU); g.fill();
    }
    if (scene === PIER || scene.mask==='palms') {
      // 树冠投在球场两翼。每叶一条弧形叶脉和两排逐渐收尖的小叶。
      const dir = scene.cast.dx>0 ? 1 : -1;
      const palms = scene.palms || [[-5.6,8.5,1],[-7.9,13.9,.84],[6,5.3,1.18]];
      for (const [x,y,r] of palms) {
        stroke([[x-dir*4*r,y+5*r],[x-dir*1.2*r,y+2*r],[x,y]],.28*r,.67);
        for (let k=0;k<11;k++) {
          const a=TAU*k/11+rand()*.25, l=r*(1.4+rand()*1.46);
          const frond=[];
          for(let j=0;j<18;j++) {
            const t=j/18, u=x+l*t*cos(a), v=y+l*(t*sin(a)-.39*t*t);
            frond.push([u,v]);
            const spread=.052+.38*sin(t*3.1);
            for (const sign of [-1,1]) {
              const dir=a+sign*.99;
              stroke([[u,v],[u+spread*cos(dir),v+spread*sin(dir)-t*.21]],.055+rand()*.065,.47+rand()*.33);
            }
          }
          stroke(frond,.08,.8);
        }
      }
    } else if (scene === SAKURA || scene.mask==='grove') {
      // 遮挡先画整枝，再由叶簇叠出半影，树隙透光保留在球场中央。
      for (const [x,y,d] of [[-8,14,1],[-9,7,1],[8,15,-1],[9,9,-1],[7,2,-1]]) {
        stroke([[x,y],[x+1.8*d,y-1.4],[x+3.8*d,y-1.85]],.18,.54);
        for(let j=0;j<15;j++) {
          const dx=rand()*4.7, u=x+dx*d, v=y-dx*.46+(rand()-.5)*4.7;
          stroke([[x+dx*d*.62,y-dx*.38],[u,v]],.055,.33);
          leaf(u,v,1,.77,rand(),.18);
          for(let k=0;k<65;k++) {
            const a=rand()*TAU, h=rand()**.56;
            leaf(u+1.42*h*cos(a),v+h*sin(a),.06+rand()*.24,.04+rand()*.13,a,.28+rand()*.36);
          }
        }
      }
    }
    const mask=scene.mask, sign=Math.sign(scene.cast.dx) || 1;
    if (mask==='bamboo') {
      for (const side of [-1,1]) for(let n=0;n<5;n++) {
        const x=side*(6+rand()*2), y=5+n*2.2, d=-side*(1.1+rand()*3);
        stroke([[x,y+2],[x+d,y-4]],.075,.62);
        for(let j=0;j<5;j++) {
          const mid=x+d*j/5, h=y+2-6*j/5, dir=j%2===0?-1:1;
          stroke([[mid,h],[mid+dir*1.2,h-.63]],.04,.6);
          for (let i=0;i<8;i++) leaf(mid+dir*(i/6+.15),h-.078*i,.36,.064,dir*(rand()-.8),.49);
        }
      }
    } else if(mask==='pines') {
      for (let i=0;i<22;i++) {
        const x=(i%2 ? -1:1)*(5.15+rand()*3.3), y=rand()*13+4, h=1.7+rand()*3.4;
        const branch=t=>[x+sign*t*h*.45,y-t*h];
        stroke([[x,y],branch(1)],.072,.42);
        for(let k=1;k<16;k++) {
          const t=k/16, [u,v]=branch(t);
          for(const d of [-1,1]) stroke([[u,v],[u+d*(1-t)*.84,v+rand()*.38]],.13,.49);
        }
      }
    } else if (mask==='mill'||mask==='turbine') {
      const x=mask==='mill' ? -5.6:5.2, y=mask==='mill'?8:10.6;
      stroke([[x-2*sign,16],[x,y]],mask==='mill' ? .43:.14,.48);
      for(let n=0;n<(mask==='mill'?4:3);n++) {
        const a=.53+n*TAU/(mask==='mill'?4:3);
        stroke([[x,y],[x+3.36*cos(a),y+3.12*sin(a)]],.093,.48);
        leaf(x+1.86*cos(a),y+1.72*sin(a),1.53,mask==='mill' ? .28:.14,a,.4);
      }
    } else if(mask==='bridge'||mask==='cable') {
      const line=x=>mask==='bridge' ? 14-.98*x+.12*x*x/3 : 9-x*.47;
      for(const off of [0,.14]) {
        const cable=Array.from({length:40},(_,i)=>[i*.5-10,line(i*.5-10)+off]);
        stroke(cable,.062,.52);
      }
      if(mask==='bridge') {
        for(let i=-1;i<8;i++) stroke([[i,line(i)],[i+4.5,line(i)-5.8]],.068,.46);
        stroke([[2,16.2],[9,7.6]],.29,.48);
      } else for(const i of [-6,4.7]) {
        const y=line(i);
        stroke([[i,y],[i-.45,y-.99]],.082,.44);
        stroke([[i-1,y-.86],[i+.15,y-1.43]],.84,.45);
      }
    } else if (mask==='poles'||mask==='sails'||mask==='cactus') {
      for (const [x,y,h] of [[-7.6,9.4,4.5],[-5.4,15.3,3.2],[7.2,13,4.9],[8.1,6.1,3.7]]) {
        const end=[x+sign*h*.67,y-h];
        stroke([[x,y],end],mask==='cactus' ? .24:.08,.57);
        if (mask==='cactus') for(const d of [-1,1]) {
          const u=x+sign*h*.34, v=y-h*.5;
          stroke([[u,v],[u+.6*d,v],[u+.6*d+sign*.47,v-.84]],.16,.67);
        }
        if (mask==='sails') {
          g.globalAlpha=.38; g.beginPath(); g.moveTo(x,y);
          g.lineTo(...end); g.lineTo(end[0]+1.43*sign,end[1]+.42); g.fill();
        }
      }
    } else if(mask==='airship'||mask==='islands'||mask==='balloons') {
      for(const [x,y,angle] of [[5.9,11,.4],[-6,6,-.37],[-5,15,.1]]) {
        const r=mask==='airship'?2.7:mask==='islands'?2.15:1.05;
        leaf(x,y,r,r*.67,angle,.48);
        if(mask==='airship') leaf(x+r*.85,y+r*.29,.68,.88,angle,.46);
        if(mask==='balloons') stroke([[x-.21,y-.94],[x+.2,y-.94]],.26,.43);
      }
    }
    // 篮架支柱、横臂、玻璃和框各自透光，方向与移动球员一致。
    const { dx,dy } = scene.cast;
    const top = [3.3*dx,15.3+3.3*dy];
    const end = [3.3*dx,PH.render.BOARD_Y+3.3*dy];
    const dim = scene === PIER ? .75 : (scene.board ?? .4);
    stroke([[0,15.3],top,end],.18,dim);
    const glass = [[-.9,2.9],[.9,2.9],[.9,3.95],[-.9,3.95],[-.9,2.9]]
      .map(([x,z])=>[x+z*dx,PH.render.BOARD_Y+z*dy]);
    stroke(glass,.081,dim);
    g.globalAlpha=.18; g.fill();
    const rim=PH.render.HOOP;
    g.globalAlpha=dim; g.lineWidth=.066;
    g.beginPath(); g.arc(rim.x+rim.z*dx,rim.y+rim.z*dy,.23,0,TAU); g.stroke();
    // 后续取相邻格柔化树隙，禁区的线条仍由比赛投影原样绘制。
    return g.getImageData(0,0,W,H).data;
  }

  // 每档为 RGB 漫反射系数和额外的环境反射光。受光的深色表面仍有颜色。
  const PIER = {
    cast:{dx:1.14,dy:-1.18,color:'#231434',alpha:.46},
    rim:'#ffdf82', fill:'#503470', fillAlpha:.12, edge:.78,
    ramp:[
      [.41,.39,.62,15,6,26], [.69,.56,.76,27,9,22],
      [.94,.79,.83,53,22,14], [1,.79,.62,105,48,18], [.86,.75,.56,176,109,54]
    ],
    level(x,y,shade,noise) {
      // 左后侧低太阳，水面高光向场内延伸；棕榈和护栏在暖光中留下冷影。
      const axis=x+4.48-(14-y)*.115;
      const sun=bell(axis/2.66), rail=x+(y-16)*.96;
      const pool=.19+.15*bell((y-11)/8)+.21*sun+.11*bell((x+1)/6);
      const shine=bell(axis/(.63+.057*abs(y-16)))*(.25+.11*noise)*clamp((y-1)/10);
      const post=y>12.9 && abs(rail/1.85-round(rail/1.85))<.062 ? .11 : 0;
      return clamp(pool+shine-.5*shade-post-.12*clamp((abs(x)-6)/3));
    }
  };
  const SAKURA = {
    cast:{dx:-.58,dy:-.67,color:'#38244e',alpha:.31},
    rim:'#fff4c9', fill:'#ffcaca', fillAlpha:.065, edge:.71,
    ramp:[
      [.55,.53,.71,10,9,20], [.71,.68,.86,14,9,16],
      [.97,.88,.95,25,14,13], [.96,.9,.88,59,42,25], [.88,.83,.75,108,87,54]
    ],
    level(x,y,shade,noise) {
      const ray=x-(y-10)*.86;
      const gap=.1*bell((ray-2.1)/1.25)+.12*bell((ray+1.2)/.66)+.06*bell((ray+5.2)/1.4);
      return clamp(.51+.14*bell((x-2)/4)+gap+.022*noise-.53*shade-.07*clamp((abs(x)-5)/2));
    }
  };
  const PEARL = {
    night:true,
    cast:{dx:.18,dy:-.43,color:'#050c2c',alpha:.43},
    rim:'#76faff', opposite:'#ff86da', fill:'#515eca', fillAlpha:.085, edge:.7,
    ramp:[
      [.39,.43,.65,2,4,19], [.58,.65,.9,3,11,23],
      [.72,.85,1,3,37,56], [.54,.92,1.05,11,83,98], [.47,.85,.89,58,139,135]
    ],
    leftRamp:[
      [.39,.43,.65,2,4,19], [.58,.65,.9,3,11,23],
      [.93,.61,.9,42,14,54], [1.06,.48,.89,85,22,97], [1,.6,.89,143,55,120]
    ],
    level(x,y,shade,noise) {
      // 两侧灯带向内渐暗，弧顶保留中性的蓝色环境光。
      const a=abs(x), band=a-5.5+(14-y)*.16;
      const bars=bell(band/.47)+.7*bell((band-.95)/.24)+.42*bell((band+.72)/.22);
      const neon=bell(band/2.4)*(.19+.17*clamp((y-5)/10)) + bars*clamp((y-3)/13)*(.14+.21*noise);
      const edge=.21*bell((a-7.28)/.53)+.19*bell((y-15.8)/.9);
      return clamp(.13+.11*bell((y-8)/6)+clamp(a/2)*(neon+edge)-shade*.26);
    }
  };
  const FORUM = {
    indoor:true,
    cast:{dx:0,dy:-.24,color:'#32162b',alpha:.27},
    rim:'#fff1ca', fill:'#ffdda0', fillAlpha:.045, edge:.65,
    ramp:[
      [.56,.44,.65,9,5,18], [.78,.73,.84,9,5,10], [1,.97,.97,6,5,3],
      [.96,.99,1.08,29,29,25], [.8,.91,1.06,98,108,114]
    ],
    level(x,y,shade,noise) {
      // 体育馆顶灯投在两侧长木板上，用分段亮带表现木纹与清漆的反射。
      const a=abs(x), u=(a-3.95)*.94;
      const plank=floor(x/.28);
      const grain=sin(plank*17.7)*.043;
      const rows=bell((y-11.6)/1.2)+.68*bell((y-6)/1.12);
      const patch=bell(u/.98)*(.11+.28*rows+grain+.03*noise);
      const lamps=.42+.58*bell(((a-.12)%.56-.28)/.145);
      const strip=bell(u/1.12)*lamps*(.33*bell((y-11.5)/.27)+.31*bell((y-6.1)/.21));
      return clamp(.4+.13*bell((y-9)/5)+patch+strip-.17*clamp((a-5)/2.6)-.12*clamp((y-13)/3)-.22*shade);
    }
  };

  // 日场按远景中的光源位置确定投影方向。水光、窗格和护栏均在场地坐标内取样。
  const DAYLIGHT = {
    sea:   ['#204177','#fff6bc','#91ffff'],
    clear: ['#263e78','#fff2bc','#fffbe1'],
    dusk:  ['#39215e','#ffbd6d','#ffe797'],
    rose:  ['#592956','#ffcb93','#ffeed6'],
    snow:  ['#162f70','#cbefff','#fcfcff'],
    mist:  ['#19475f','#fff2bd','#dcfff3'],
    grove: ['#123552','#ffe988','#fffbaa'],
    lilac: ['#3c266e','#ffd4ab','#ffdaed'],
    clay:  ['#462347','#ffac52','#ffda7e']
  };
  const rgb = color => [1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
  const scale = (v,k) => v.map(c=>c*k);
  const signed = (a,step) => a-round(a/step)*step;
  function daylight(id,tint,sunX,reach,mask,kind,settings={}) {
    const [fill,sun,rim]=DAYLIGHT[tint], key=rgb(sun), cool=rgb(fill), hot=rgb(rim);
    const { height=117, spread=1, power=1, wet=0, palms }=settings;
    const drift=sunX<500 ? 1 : -1;
    const dx=drift*reach*.74, dy=-reach;
    const center=id==='rooftop' ? -5.71 : (sunX-500)/26;
    const warm=['dusk','rose','clay'].includes(tint);
    return {
      id,mask,palms,kind,sky:{sunX,height,sun,rim,fill,wet,spread}, board:min(.72,.3+reach*.26),
      cast:{dx,dy,color:fill,alpha:min(.46,.21+reach*.155)},
      fill,fillAlpha:warm ? .092 : .055, rim,edge:.73,
      ramp:[
        [.4,.4,.5,...scale(cool,.26)], [.68,.68,.75,...scale(cool,.19)],
        [.91,.89,.9,...scale(key,.105)], [.94,.87,.8,...scale(key,.255)], [.77,.72,.68,...scale(hot,.53)]
      ],
      level(x,y,shade,noise) {
        const a=abs(x), dist=14-y, beam=x-center-.105*drift*dist;
        const sunPath=bell(beam/(2.48*spread));
        const lane=bell((x+drift*1.2)/5.8)*bell((y-9)/8);
        const stripe=x+.74*drift*(y-12);
        let v=.24+.225*lane+.19*sunPath+.054*bell((y-12)/5)-.092*clamp((a-6)/2);
        // 高光随粗糙度变化。水边是细碎倒影，岩壁和林下保留漫射。
        const glint=bell(beam/((.54+.061*abs(dist))*spread))*clamp((y-1.8)/10);
        v+=glint*power*(.30+.158*noise)+.021*noise;
        if (wet) {
          const wave=sin(y*14+sin(x*5))+sin(x*7+y*12);
          v+=.054*wet*sunPath*wave*clamp((y-3)/10);
        }
        switch (kind) {
          case 'rail':
            if (y>12.2 && abs(signed(stripe,1.9))<.081) v-=.18;
            if (abs(y-12.3)<.06) v-=.09;
            break;
          case 'rays':
            v+=.16*bell((stripe+1.1)/.6)+.086*bell((stripe-2.8)/1.35);
            break;
          case 'mist':
            v+=.18*bell((y-13)/3.1)*(.7+.3*cos(2*x))+.096*bell((stripe-.84)/.6);
            break;
          case 'snow':
            v+=.075+.09*bell((stripe-1.3)/2)+.074*noise*noise;
            break;
          case 'sand':
            v+=.056*sin(.81*y+.21*x+sin(x*.63))+.057*lane;
            break;
          case 'facade': {
            const u=stripe+4.3*drift, h=abs(signed(u,2.45));
            if (u*drift<.85+h*.71) v-=.14;
            if (abs(signed(stripe,3.3))<.22) v+=.074;
            break;
          }
          case 'prism':
            v+=.12*bell((stripe-3.31)/.9)+.1*bell((stripe+2.4)/.61)+.076;
            break;
          case 'mesh': {
            const f=clamp((y-9)*.4)+clamp((a-5)*.6);
            const links=min(abs(signed(stripe+y,.59)),abs(signed(stripe-y,.59)));
            v+=.084-min(1,f)*((links<.054 ? .113 : 0)+(abs(signed(stripe,2.36))<.093 ? .23 : 0));
            break;
          }
          case 'art':
            v=.47+.094*lane+.115*sunPath-.26*clamp((abs(stripe)-3.2)*7);
            if(abs(signed(stripe,4.2))<.24) v-=.093;
            break;
          case 'window': {
            const u=x+(y-11)*.59, glass=abs(signed(u,5.04));
            const pane=clamp((1.54-glass)*11)*clamp((y-3.2)*.55)*clamp((14.6-y)*2);
            v=.346+.069*lane+.025*noise+.232*pane;
            if (glass<1.6 && (abs(glass-.51)<.072 || abs(y-9.9)<.097)) v-=.193*pane;
            v+=.086*bell((y-7.5)/1.4)*pane;
            break;
          }
          case 'roof':
            v+=.25*bell((a-5.85)/1.45)*clamp((y-1)/10);
            if (y>10.7 && abs(signed(stripe,1.31))<.074) v-=.158;
            break;
        }
        return clamp(v-.47*shade);
      }
    };
  }

  // 顺序为球场、光色、主光横坐标、每米投影长度、遮挡物、地面受光方式。
  const DAYS = [
    ['lagoon','sea',618,.73,'palms','rail',{wet:1,palms:[[-6.7,6.3,1.35],[5.85,11,1],[7.6,5.1,.93]]}],
    ['beacon','clear',382,.87,'poles','rail',{wet:.81}],
    ['cyclades','clear',382,.52,null,'facade',{wet:.5,spread:1.3}],
    ['regatta','sea',618,.68,'sails','rays',{wet:1,spread:.81}],
    ['cabana','rose',618,1.08,'palms','sand',{palms:[[-6,10,.85],[5.4,7.2,1.29],[7.3,14,.93]]}],
    ['turbines','sea',382,.8,'turbine','rail',{wet:.7}],
    ['mirror','lilac',382,1.02,'pines','snow',{wet:.88,spread:1.3,power:.84}],
    ['falls','mist',382,.55,'grove','mist',{wet:1.13,power:.7}],
    ['mesa','clay',618,1.32,'cactus','sand',{spread:1.3}],
    ['gondola','snow',618,.82,'cable','rays',{spread:1.5}],
    ['karst','mist',382,.93,'bamboo','mist',{spread:1.4,power:.64}],
    ['floe','snow',618,.53,null,'snow',{wet:1.25,spread:.89}],
    ['oasis','clay',618,1.13,'palms','sand',{wet:.3,palms:[[5.74,10,1.26],[-7.02,6,.98]]}],
    ['violet','lilac',618,.93,'mill','rays',{spread:1.38}],
    ['maple','dusk',618,1.28,'grove','rays',{spread:1.18}],
    ['helios','grove',618,.65,'balloons','rays',{spread:1.4,power:.7}],
    ['birch','snow',618,.84,'pines','snow',{spread:.85}],
    ['ruins','grove',618,1.03,'grove','rays',{spread:.77}],
    ['gate','dusk',382,1.36,'bridge','rail',{wet:.74}],
    ['seine','rose',618,.98,'poles','mist',{wet:.76,spread:1.13}],
    ['quay','sea',618,.56,'sails','rail',{wet:.9}],
    ['oldtown','clear',618,.76,null,'facade',{spread:1.4,power:.74}],
    ['canal','rose',618,1.18,null,'facade',{spread:.85,wet:1.27}],
    ['aerie','mist',382,.66,'islands','mist',{spread:1.25}],
    ['prism','lilac',382,.42,null,'prism',{power:.68,height:99}],
    ['zeppelin','dusk',618,1.4,'airship','sand',{spread:1.21}],
    ['gym','clear',354,.59,null,'window',{height:58}],
    ['street','clear',432,.97,null,'mesh',{height:38,spread:1.54,power:.62}],
    ['rooftop','dusk',250,1.5,null,'roof',{height:94}],
    ['art','lilac',655,.9,null,'art',{height:36}],
    ['bay','sea',645,.95,'palms','rail',{height:69,wet:1}],
    ['sunset','rose',583,1.22,null,'rail',{height:97,wet:.64}]
  ];

  // 夜场的两个光源独立定色，低亮度档完全相同，避免中线出现硬接缝。
  function night(id,left,right,axisL,axisR,dx,dy,kind,mask) {
    const moon=kind==='moon', lava=kind==='lava';
    const fill=lava ? '#531939' : '#162452';
    function ramp(color) {
      const c=rgb(color);
      return [
        [.39,.41,.62,4,5,17],[.67,.71,.93,4,8,21],
        [.82,.84,.98,...scale(c,.17)], [.76,.76,.9,...scale(c,.41)],
        [.64,.62,.79,...scale(c,.69)]
      ];
    }
    return {
      id,kind,mask,night:true,board:moon ? .55 : .28,
      cast:{dx,dy,color:lava ? '#1f1028' : '#090a27',alpha:moon ? .35 : .41},
      fill,fillAlpha:.094,rim:right,opposite:left,edge:.73,
      ramp:ramp(right),leftRamp:ramp(left),
      level(x,y,shade,noise) {
        const a=abs(x), center=x<0 ? axisL : axisR;
        const d=14-y, u=a-center+d*.132, rear=clamp((y-2)/12);
        const halo=bell(u/2.14), reflection=bell(u/(.42+.041*abs(d)));
        const base=.162+.116*bell((y-8)/6)+.022*noise;
        let v=.23*halo+rear*(.173*halo+reflection*(.196+.18*noise));
        switch (kind) {
          case 'moon':
            v*=id==='whale' ? (x>0 ? 1.03 : .44) : (x<0 ? 1.06 : .57);
            v+=.106*halo*rear*sin(y*21+sin(5*x))+.087*bell((y-11)/4);
            break;
          case 'lava': {
            const flow=u+.26*sin(y*2)+.31*sin(.64*y+2);
            v=.28*halo*rear+.27*bell(flow/.68)+.31*bell(flow/.2)*noise;
            v+=.23*bell((y-14.7)/1.34);
            break;
          }
          case 'forest': {
            const sparkle=max(0,cos(x*5.6+sin(y*2))*cos(y*4.6+.7*sin(x)))**8;
            v=.32*bell((a-5.9)/2.64)+.29*halo*rear+.22*sparkle*clamp((a-3)/2);
            break;
          }
          case 'metro':
            v+=.27*bell((y-14.6)/1.54)+.17*bell((u-1.06)/.23)*rear;
            v*=.73+.27*clamp(abs(signed(y-x*.28,2))*4);
            break;
          case 'harbor':
            v+=.13*bell((y-12)/3)*cos(5*x+.4*sin(y))+.11*noise*halo;
            break;
          case 'festival':
            v*=.77;
            v+=bell((y-14.9)/1.83)*(.25+.22*bell(signed(x,1)/.25));
            break;
          case 'rings':
            v=.22*halo+.21*bell((a+cos(y*.33)-5.1)/1.33);
            v+=.26*bell((Math.hypot(x*.8,y-10.8)-4.6)/.174);
            break;
          case 'aurora': {
            const strip=u+sin(.65*y+x*.27)*.82;
            v=.24*halo+.28*bell(strip/.85)+.11*bell((strip-.74)/.32);
            break;
          }
          case 'meteor':
            v=.19*halo+bell((a-4.8-d*.29)/.49)*(.19+.28*rear)+.074*noise**5;
            v+=.18*bell((a-5.9-d*.29)/.21)*rear;
            break;
          case 'gem':
            v+=.144*bell((u-.81)/.22)+.16*bell((u+1.47)/.34)*rear;
            if (signed(x+y*.64,1.7)<-.54) v*=.81;
            break;
          case 'park':
            v=.57*bell((a-4.78)/2.3)*bell((y-9.55)/4.61)+.16*halo;
            v+=.21*bell((a-7.28)/.59)+.25*bell((y-15.33)/.82);
            break;
          case 'lantern':
            v=.18*halo+bell((y-12.1)/4.3)*(.13+.31*bell(signed(u,1.82)/.55));
            v+=.14*bell((y-14.8)/.46)+.12*halo*noise;
            break;
        }
        return clamp(base+clamp(a/1.8)*v-.26*shade);
      }
    };
  }
  // 左右灯色、光斑距中线的米数、主光投影向量和光斑形状。
  const NIGHTS = [
    ['whale','#6698ff','#affbff',5.3,4.6,-.78,-.98,'moon'],
    ['caldera','#ff602c','#ff983e',4.23,6.28,.28,-.7,'lava'],
    ['firefly','#c2fa61','#55ffe2',5.1,4.39,-.2,-.47,'forest','grove'],
    ['lotus','#c7c8ff','#ff88c6',4.74,3.6,.66,-.86,'moon'],
    ['metro','#ff469d','#49eaff',5.6,3.73,-.22,-.43,'metro'],
    ['victoria','#6f99ff','#ffaf59',5.68,4.8,-.5,-.65,'harbor'],
    ['matsuri','#fc77c5','#ffc051',4.4,5.05,.21,-.48,'festival'],
    ['orbit','#ffb374','#60e8ff',4.73,5.7,.48,-.74,'rings'],
    ['nord','#8affc7','#4addff',4.21,5.69,-.21,-.53,'aurora'],
    ['comet','#7baaff','#dcabff',4.78,5.23,.45,-.72,'meteor','pines'],
    ['crystal','#c082ff','#4bdcff',4.83,4.37,.24,-.45,'gem'],
    ['park','#ec68ff','#4ae6ff',5.56,4.6,.16,-.37,'park'],
    ['alpine','#a279ff','#57ffe4',5.68,4.61,-.61,-.83,'aurora','pines'],
    ['lantern','#ff7647','#ffd068',4.61,4.92,-.36,-.51,'lantern']
  ];

  // 室内以白光为主。灯排倾角、间距、光斑宽度和清漆反射随场馆变化。
  function indoor(id,left,right,axis,depth,slope,width,finish) {
    const loft=id==='loft', house=id==='arena';
    function ramp(color) {
      const c=rgb(color);
      return [
        [.49,.4,.54,8,7,20],[.76,.71,.84,6,6,10],[1,.97,.98,5,5,5],
        [.96,.96,1,...c.map(v=>13+v*.145)],[.76,.79,.88,...c.map(v=>52+v*.365)]
      ];
    }
    return {
      id,indoor:true,left,right,finish,board:.23,
      cast:{dx:slope*.41,dy:loft ? -.38 : -.21,color:loft ? '#230a1b' : '#211635',alpha:loft ? .35 : .25},
      rim:loft ? '#ffdda2' : '#fff6dc', fill:loft ? '#ff9033' : '#cebdfa',fillAlpha:.05,edge:.66,
      ramp:ramp(right),leftRamp:ramp(left),
      level(x,y,shade,noise) {
        const a=abs(x), u=a-axis-(y-depth)*slope;
        const side=clamp((a-5.4)/2.12), rim=bell((a-7.16)/.56);
        const parquet=finish==='parquet';
        const grain=parquet && ((floor(a)+floor(y))&1) ? floor(y/.28) : floor(x/.28);
        const varnish=.05*sin(grain*17.7)+.032*(noise-.4);
        const v=y-depth, gap=finish==='spots' ? 4.4 : 5.21;
        const broad=bell(v/1.36)+.79*bell((v+gap)/1.12);
        const row=bell(v/.26)+.78*bell((v+gap)/.29);
        const spots=bell(signed(u,.61)/.19);
        let lit=bell(u/width)*(.094+.24*broad+varnish+row*(.14+.248*spots));
        if (finish==='neon') lit+=.19*bell((u-.94)/.31)+.31*rim+.12*bell((y-14.6)/.64);
        if (finish==='fan') lit+=.176*bell((a-2.58-(14-y)*.32)/.43)*bell((y-10)/4);
        if (finish==='spots') lit+=.092*bell((a-3)/2.83)*broad;
        if (finish==='steel') lit+=.143*bell((u+1.16)/.41)+.081*rim;
        if (parquet) lit+=.048*bell((y-8)/4)*sin(grain*2);
        if (house) lit+=.26*rim*bell((y-8)/6);
        if (loft) lit=.37*bell((a-4.7)/1.69)*broad+.28*row*bell((a-4.7)/1.23)+.1*rim;
        const pool=.392+.14*bell((y-9)/5)-.16*side-.112*clamp((y-13)/3);
        // 木地板最亮的反射也要和白色场线区分开。
        lit=min(.385,lit);
        return clamp(pool+clamp(a/2)*lit-.21*shade);
      }
    };
  }
  const HALLS = [
    ['arena','#91c6ff','#ffdb80',3.83,11.7,.024,1.31,'spots'],
    ['loft','#ff953d','#ffb45e',4.7,10.9,0,1.64,'loft'],
    ['home-bos','#81ffc8','#ffde93',4.18,11.3,.012,1.31,'parquet'],
    ['home-gsw','#84c7ff','#ffce6f',3.84,10.83,-.112,1.17,'fan'],
    ['home-chi','#ff5864','#ffb8ac',4.9,11.9,-.059,1.31,'spots'],
    ['home-nyk','#87caff','#ffa550',4.29,11.28,.136,1.29,'steel'],
    ['home-mia','#ff57a6','#46f0ff',4.28,11.42,-.095,.96,'neon'],
    ['home-phx','#ff9842','#deb6ff',4.56,11.67,.136,1.26,'fan'],
    ['home-mil','#a2ebbd','#fce9bd',4.34,11.28,.085,1.63,'spots'],
    ['home-bkn','#bee2ff','#d3daff',3.97,10.7,-.068,.9,'steel'],
    ['home-den','#ffcf76','#76bfff',4.89,11.52,.134,1.14,'fan'],
    ['home-sas','#51f4e9','#ff729d',4.63,10.54,.094,1.03,'neon'],
    ['home-tor','#ff516d','#ffd1cd',4.03,11.97,-.154,.97,'steel']
  ];

  const SCENES = {pier:PIER,sakura:SAKURA,pearl:PEARL,'home-lal':FORUM};
  for (const [specs,create] of [[DAYS,daylight],[NIGHTS,night],[HALLS,indoor]]) {
    for (const row of specs) {
      const scene=create(...row);
      scene.seed=[...scene.id].reduce((n,c)=>Math.imul(n,31)+c.charCodeAt(0),317);
      SCENES[scene.id]=scene;
    }
  }

  // 亮边单独限幅。只在烘焙时压缩地面高光，保留原来的暗部、遮挡图和人物受光档位。
  for (const scene of Object.values(SCENES)) {
    scene.edge *= .75 * .46;
    // 木地板保留灯排反射，夜场保留彩光。粗糙硬地按街头铁网场试色，彩绘面介于两者之间。
    scene.rolloff = scene.indoor || scene.kind==='window' ? .27 :
      scene.night ? .23 : scene.kind==='mesh' || scene.kind==='roof' ? .39 : .33;
  }

  // 色表的第 0 行保留原色。两组 31 档各有四个基础明度，索引可放进一个字节。
  function bake(scene, map, register) {
    const mask=occlusion(scene);
    const ramps=scene.leftRamp ? [scene.ramp,scene.leftRamp] : [scene.ramp];
    for(let r=0;r<ramps.length;r++) for(let i=0;i<31;i++) {
      // 只压缩亮部的色阶，暗部和遮挡图保持原样，人物受光取样仍用原来的档位。
      const level=i*4/30, t=level-.09*max(0,level-1)-scene.rolloff*max(0,level-1.65);
      const p=min(3,floor(t)), f=t-p, ramp=ramps[r];
      const rgb=ramp[p].map((v,k)=>v+(ramp[p+1][k]-v)*f);
      register((1+i+r*31)*4,rgb);
    }
    const sample=(col,row)=>mask[(row*W+col)*4+3];
    for(let row=0;row<H;row++) for(let col=0;col<W;col++) {
      const x=(col-W/2+.5)/UNIT, y=(row-8+.5)/UNIT;
      const k=row*W+col;
      let shade=sample(col,row);
      if(row>0 && row<H-1 && col>0 && col<W-1) {
        shade=.52*shade+.12*(sample(col-1,row)+sample(col+1,row)+sample(col,row-1)+sample(col,row+1));
      }
      const noise=(Math.imul(k^(k>>>3),2654435761)>>>24)/255;
      const level=scene.level(x,y,shade/255,noise);
      map[k]=4*(1+round(level*30)+(x<0 && scene.leftRamp ? 31 : 0));
    }
  }
  function sample(map,x,y) {
    const u=min(W-1,max(0,(x*UNIT+W/2)|0)), v=min(H-1,max(0,(y*UNIT+8)|0));
    return map[v*W+u];
  }

  // 远景与比赛地面分开烘焙，光晕只落在景物上，不覆盖篮板、球员和提示。
  function backdrop(scene,b,w) {
    function box(x,y,width,height,color) {
      b.fillStyle=color; b.fillRect(round(x),round(y),round(width),round(height));
    }
    function halo(x,y,rx,ry,color,alpha) {
      b.save();
      b.translate(x,y); b.scale(rx,ry);
      b.globalAlpha=alpha*.86;
      const grad=b.createRadialGradient(0,0,0,0,0,1);
      grad.addColorStop(0,color); grad.addColorStop(.42,color+'88'); grad.addColorStop(1,color+'00');
      b.fillStyle=grad; b.fillRect(-1,-1,2,2);
      b.restore();
    }
    function wash(top,bottom,height) {
      const grad=b.createLinearGradient(0,0,0,height);
      grad.addColorStop(0,top); grad.addColorStop(1,bottom);
      box(0,0,w,height,grad);
    }
    // 这些坐标和球场远景使用同一张 1000 × 170 画布，跟随镜头一起平移。
    function glitter(x,y,color,length,amount) {
      for (let k=0;k<amount;k++) {
        const t=(k*17%amount)/amount, u=x+sin(37*k)*(6+t*15);
        box(u-3,y+t*length,2+k%9,1,color+'80');
      }
    }
    function daySky() {
      const {sunX:x,height:y,sun,rim,fill,wet,spread}=scene.sky;
      const { id,kind }=scene;
      if (kind==='window') {
        wash('#0e1b4388','#23436814',142);
        b.globalCompositeOperation='screen';
        for(let u=54;u<w;u+=150) {
          halo(u,58,65,49,'#a2e2ff',.52);
          for (let j=-1;j<=1;j++) PH.COURTS.beam(b,u+j*19,76,66,14,39,'#fff3ce21');
        }
        return;
      }
      wash(fill+'78',fill+'00',144);
      b.globalCompositeOperation='screen';
      // 太阳被楼体、山脊或树冠遮住时，背光留给剪影，避免抹掉地标。
      const occluded=['gate','seine','oldtown','canal','falls','karst','quay','mirror','gondola','ruins','floe','birch','maple'].includes(id);
      halo(x,y,143*spread,79,sun,occluded ? .27 : .39);
      halo(x,y,51,43,rim,occluded ? .24 : .48);
      if (id==='rooftop') {
        for (const u of [250,750]) halo(u,94,106,57,'#ffaa4d',.52);
        return;
      }
      if (id==='art'||id==='street') {
        const step=id==='art'?125:326;
        for(let u=id==='art'?30:106;u<w;u+=step) {
          halo(u,38,90,55,sun,.24);
          PH.COURTS.beam(b,u,40,104,28,id==='art' ? -46 : 72,'#fff6c325');
        }
        return;
      }
      if (wet) {
        const base=id==='bay'?102:id==='sunset'?123:id==='mirror'?140:134;
        halo(x,base+7,41,19,rim,.42*wet);
        if (!['gondola','seine','falls','karst','gate','canal','mirror'].includes(id))
          glitter(x,base,rim,id==='bay'?12:18,21);
      }
      if (id!=='seine' && (kind==='mist'||scene.mask==='grove'||scene.mask==='bamboo')) {
        for (const off of [-72,-21,3,28,87]) {
          const u=x+off, dx=scene.cast.dx;
          PH.COURTS.beam(b,u,70,96,10+abs(off)%21,dx*84,'#fff4be1f');
        }
      }
      if (id==='beacon') for(const u of [147,616,958]) {
        halo(u,82,32,22,'#ffda5a',.61);
        for(let j=0;j<104;j++) {
          b.globalAlpha=(1-j/104)*.25;
          box(u-j,82-j*.11,1,1+j*.21,'#fff9bc');
        }
        b.globalAlpha=1;
      }
      if (id==='falls') for (const u of [64,227,378,576,611,753,924]) halo(u,150,34,18,'#90ffff',.56);
      if (id==='maple') for(const u of [37,341,599,862]) halo(u,123,29,28,'#ffab32',.58);
      if (id==='prism') {
        for (const u of [108,505,911]) {
          for(let j=0;j<6;j++) halo(u-119+48*j,138,48,29,['#ff6357','#ffad53','#fcff79','#62ffce','#80ccff','#dd99ff'][j],.48);
        }
      }
      if (id==='birch'||id==='floe') {
        for(let k=0;k<33;k++) halo((k*271)%w,103+(k*17)%53,9,5,'#c4efff',.51);
      }
    }
    function nightSky() {
      const {id,kind,rim:right,opposite:left}=scene;
      b.globalCompositeOperation='overlay';
      wash('#0e104f95','#0f123d47',170);
      b.globalCompositeOperation='screen';
      if (kind==='moon') {
        const moon=id==='whale'?618:382;
        halo(moon,109,79,68,'#91bfff',.42);
        halo(moon,109,29,29,'#bfffff',.51);
        glitter(moon,140,'#dcfdff',15,24);
        if (id==='whale') halo(377,145,39,18,'#72efff',.49);
        else for(let u=24;u<w;u+=47) halo(u,153,21,9,'#ff80bf',.54);
      } else if (kind==='lava') {
        for(const u of [129,395,678,948]) {
          halo(u,103,58,38,'#ff5524',.66);
          halo(u,138,85,19,'#fa4723',.55);
          glitter(u,142,'#ff9e45',15,27);
        }
      } else if (kind==='metro') {
        for(let u=30;u<w;u+=99) halo(u+22,108,55,30,u%2 ? left : right,.54);
        halo(446,139,165,21,'#ff916b',.37);
      } else if (kind==='park') {
        for(let u=110;u<w;u+=260) {
          const c=u%520===110?right:left;
          halo(u,54,79,63,c,.49);
          halo(u,54,25,13,'#efffff',.8);
          PH.COURTS.beam(b,u,57,84,52,u%520===110 ? 24 : -24,c+'25');
        }
        for(let u=0;u<w;u+=130) halo(u+61,139,86,14,u%260 ? left : right,.49);
      } else if(kind==='lantern'||kind==='festival') {
        const fest=kind==='festival';
        for(let u=0;u<w;u+=fest ? 22 : 48) {
          const y=fest ? 154 : 57+round(24*abs(sin(u*Math.PI/238)));
          halo(u,y,fest ? 22:37,fest ? 13:43,'#ff6c29',.56);
          halo(u,y,12,15,'#ffd756',.59);
        }
        if(fest) for(const u of [339,420,527,657]) halo(u,100,69,45,u%2?left:'#73dfff',.25);
      } else if(kind==='rings') {
        for (const u of [116,385,867]) {
          halo(u-42,109,68,37,left,.43);
          halo(u+52,82,37,29,'#ffd2a3',.43);
        }
        for(const u of [204,642,950]) halo(u-19,126,53,42,right,.63);
      } else if (kind==='aurora') {
        for (let u=0;u<w;u+=22) {
          const y=id==='nord' ? 85+19*sin(u/45)+9*sin(u/21) : 54+13*sin(u/51);
          halo(u,y-8,39,52,sin(u/71)>.44 ? left : right,.25);
        }
        if(id==='nord') for(const u of [95,397,785]) halo(u,148,44,15,'#ffa844',.59);
        else for(let u=116;u<w;u+=268) halo(u,124,39,21,'#ffa355',.56);
      } else if(kind==='meteor') {
        for (const u of [135,610,937]) halo(u,124,56,46,right,.46);
        halo(351,104,135,41,left,.26);
      } else if (kind==='harbor') {
        for(const u of [292,337,381,496,619,663,782]) {
          const c=u<500?left:right;
          halo(u,118,54,54,c,.31);
          glitter(u,141,c,14,17);
        }
      } else {
        // 林间萤火与水晶折射沿地平线稀疏分布，光点不进入比赛画布。
        const forest=kind==='forest';
        for(let k=0;k<(forest?68:21);k++) {
          const u=round(w*(k*.618%1)), y=105+round(42*sin(37*k));
          const c=u<500?left:right;
          halo(u,y,forest ? 14:36,forest ? 14:49,c,.48);
          if(forest) box(u,y,2,2,'#f9ff96');
          else glitter(u,145,c,12,11);
        }
      }
    }

    function arenaSky() {
      const {id,left,right,finish}=scene;
      if (id==='loft') {
        box(0,0,w,142,'#170d2848');
        b.globalCompositeOperation='screen';
        for(let u=75;u<w;u+=170) {
          halo(u,43,75,54,'#ff9e42',.54);
          PH.COURTS.beam(b,u,43,99,61,0,'#ffb46624');
        }
        for(let u=150;u<w;u+=340) halo(u,81,71,51,'#ff4783',.33);
        return;
      }
      const house=id==='arena', step=house ? 110 : 134, y=house ? 86 : 95;
      box(0,0,w,141,finish==='steel' ? '#090b2785':'#0e0c305e');
      box(0,141,w,29,'#09092421');
      b.globalCompositeOperation='screen';
      for(let u=step/2;u<w;u+=step) {
        const color=u<500?left:right;
        const angle=finish==='fan'?(500-u)*.16:0;
        halo(u,y,68,32,color,.44);
        halo(u,y,36,13,'#f6faff',.47);
        for(let j=-3;j<=3;j++) {
          halo(u+j*7,y,7,5,color,.47);
          box(u-2+j*7,y,5,2,'#fafaff');
        }
        PH.COURTS.beam(b,u,y+3,139-y,38,angle,color+'18');
      }
      if(!house) for(let u=53;u<w;u+=190) halo(u,110,42,28,u<500?left:right,.35);
      if(finish==='neon') for(let u=0;u<w;u+=84) {
        halo(u,141,72,14,u<500?left:right,.56);
        halo(u,73,67,11,u<500?left:right,.36);
      }
    }

    b.save();
    if(scene===PIER) {
      wash('#31215caa','#75134512',134);
      box(0,134,w,36,'#33154b32');
      halo(382,118,208,93,'#ff813a',.58);
      halo(382,117,78,60,'#ffbd48',.76);
      halo(382,138,39,22,'#ffe684',.8);
      for(let j=-17;j<=8;j++) {
        const half=round(Math.sqrt(18**2-j*j));
        box(382-half,117+j,2*half,1,j<1?'#ffffd5':'#ffef99');
      }
      for(let j=0;j<52;j++) {
        const y=133+j%28;
        box(376+sin(j*51)*(.5*(y-130)+5),y,2+j%13,1,'#ffed9bcd');
      }
      for (const x of [98,625,900]) {
        for(let j=0;j<12;j++) {
          const a=j/12*TAU, u=x+22*cos(a), v=124+21*sin(a);
          halo(u,v,6,6,'#ffab52',.43);
          box(u-1,v-1,2,2,'#fff6a4');
        }
      }
    } else if(scene===SAKURA) {
      wash('#63449152','#ffe7b51a',150);
      halo(618,115,151,78,'#fff8c4',.72);
      halo(369,112,128,68,'#ffb991',.23);
      for(const x of [279,532,723,939]) {
        halo(x-20,103,57,30,'#fff5de',.46);
        for(let j=0;j<22;j++) {
          const u=x+37*cos(j*13.1), y=79+j*2;
          halo(u,y,5,5,'#ffd2c7',.5);
          box(u,y,2,2,'#fff9dd');
        }
      }
      for(const x of [431,469,585,637,656,802]) {
        for(let j=-24;j<86;j++) {
          b.globalAlpha=clamp((24+j)/51)*clamp((86-j)/32);
          box(x-j*.76,79+j,8+j*.19,1,'#fffce52d');
        }
      }
    } else if(scene===PEARL) {
      // 深蓝只压暗天空和楼体，保留塔身与窗户原有的亮像素。
      b.globalCompositeOperation='overlay';
      wash('#10104d9a','#11134066',170);
      b.globalCompositeOperation='screen';
      for(const x of [55,366,616,650,880]) {
        const cool=x===616||x===650, c=cool?'#30e6ff':'#ff4fbc';
        halo(x,103,54,55,c,.33);
        halo(x,cool ? (x===616 ? 83 : 69) : 74,24,17,c,.46);
        halo(x,142,28,19,c,.61);
        for(let i=0;i<24;i++) box(x-6+12*sin(i*32),140+i%15,4+i%10,1,c+'aa');
      }
      b.globalCompositeOperation='source-over';
      for(let x=0;x<w;x+=62) {
        const color=x<496?'#ff52b9':'#35daff';
        halo(x+31,155,56,9,color,.64);
        box(x+3,155,58,2,color); box(x+4,155,56,1,'#ffffffaa');
      }
    } else if(scene===FORUM) {
      box(0,0,w,141,'#10093362'); box(0,141,w,29,'#08092323');
      for(let x=0;x<w;x+=134) {
        halo(x+22,94,70,32,'#8456ef',.26);
        halo(x+69,96,46,18,'#fff6dc',.46);
        for(let i=0;i<7;i++) {
          halo(x+49+i*7,95,7,6,'#fff4ce',.45);
          box(x+47+i*7,94,5,2,'#fffef3');
        }
        for(let j=0;j<45;j++) {
          const u=x+45+j*(x%268 ? .22 : -.65);
          box(u,97+j,40+j*.82,1,'#fbebff0e');
        }
      }
      for(let x=53;x<w;x+=190) halo(x,108,58,28,'#eab157',.18);
    } else if (scene.indoor) arenaSky();
    else if (scene.night) nightSky();
    else daySky();
    b.restore();
  }

  PH.courtLights = { scenes:SCENES, bake, sample, backdrop, makeMap:()=>new Uint8Array(W*H) };
})();
