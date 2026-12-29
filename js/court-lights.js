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
    let seed = 317;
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
    if (scene === PIER) {
      // 树冠投在球场两翼。每叶一条弧形叶脉和两排逐渐收尖的小叶。
      for (const [x,y,r] of [[-5.6,8.5,1],[-7.9,13.9,.84],[6,5.3,1.18]]) {
        stroke([[x-4*r,y+5*r],[x-1.2*r,y+2*r],[x,y]],.28*r,.67);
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
    } else if (scene === SAKURA) {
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
    // 篮架支柱、横臂、玻璃和框各自透光，方向与移动球员一致。
    const { dx,dy } = scene.cast;
    const top = [3.3*dx,15.3+3.3*dy];
    const end = [3.3*dx,PH.render.BOARD_Y+3.3*dy];
    const dim = scene === PIER ? .75 : .4;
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

  const SCENES = {pier:PIER,sakura:SAKURA,pearl:PEARL,'home-lal':FORUM};
  // 色表的第 0 行保留原色。两组 31 档各有四个基础明度，索引可放进一个字节。
  function bake(scene, map, register) {
    const mask=occlusion(scene);
    const ramps=scene.leftRamp ? [scene.ramp,scene.leftRamp] : [scene.ramp];
    for(let r=0;r<ramps.length;r++) for(let i=0;i<31;i++) {
      const t=i*4/30, p=min(3,floor(t)), f=t-p, ramp=ramps[r];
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
      b.globalAlpha=alpha;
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
    }
    b.restore();
  }

  PH.courtLights = { scenes:SCENES, bake, sample, backdrop, makeMap:()=>new Uint8Array(W*H) };
})();
