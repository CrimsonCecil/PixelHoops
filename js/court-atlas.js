// PIXEL HOOPS - 半场图鉴。按景观分组，远景、球架、场漆共用场地设计，进入球场时才绘制。
(function () {
  const { COURTS } = window.PH;
  const TAU = Math.PI * 2;
  const { sin, cos, abs, floor, round, sqrt } = Math;
  const FONT = "12px 'Fusion Pixel 12px Proportional SC', monospace";
  function mix(a, b, t) {
    let hex = '#';
    for (let i = 1; i <= 5; i += 2) {
      const from = parseInt(a.slice(i, i+2), 16), to = parseInt(b.slice(i, i+2), 16);
      hex += round(from + (to-from)*t).toString(16).padStart(2, '0');
    }
    return hex;
  }

  // 每行的色序为天顶、天际、水面/地景、远山、外场、弧内、禁区、点缀。印花坐标为 32×32。
  const GROUPS = {
    '海岸群岛': [
      ['pier','橘子海岸','wheel','wave','59469a ff966c c55a78 763c6b 405b85 537da0 b64661 ffbc63'],
      ['lagoon','薄荷环礁','palm','isle','348edd bbf8ef 22c4c5 258c9c 267a8b 339e9d e26953 ffd884'],
      ['beacon','白崖灯塔','light','ray','3771b9 ffe1b3 478caf 647c9b 396693 5a8ca8 b53940 ffc950'],
      ['cyclades','蓝顶小镇','dome','tile','287bdd fff2d0 1c94cb 618cbd 3663a1 488db8 224584 f5be65'],
      ['regatta','翡翠帆湾','sail','swell','35a4c7 fff2bb 269c9a 4e9d85 256863 3f978d 285782 f3c055'],
      ['cabana','珊瑚沙滩','shell','foam','d5768c ffdbac 3cbdb4 60879d b76b71 d18871 217a8a ffd496'],
      ['whale','月光鲸湾','tail','swell','0c1649 796abe 36599a 373d84 273f71 395b8f 45357c 72e3eb'],
      ['turbines','风车海峡','wind','ray','2587b6 fcecca 388eb3 5d8894 457b85 57979a 245581 ffc15a']
    ],
    '山川秘境': [
      ['mirror','雪峰镜湖','peak','peak','7359a0 ffc8ac 4f90b5 8885bb 415078 566e96 284666 f3a68c'],
      ['falls','碧潭飞瀑','falls','rill','348f95 d1f2c8 48c5b6 4a9781 226963 338e7b 1f4e63 88e3ba'],
      ['mesa','丹霞峡谷','cactus','mesa','536ca8 ffcc80 d17047 ac4c39 9a4837 bf7051 633446 ffbd67'],
      ['gondola','云海缆车','cable','peak','4e7bc4 ffdcae 81adca 637aaf 446491 558fb1 a73047 ffb76b'],
      ['karst','竹影群峰','bamboo','rill','638f9a f6f2d1 a3cabe 699a97 476966 678b77 24474d e9bb75'],
      ['caldera','熔岩海角','flame','mesa','241839 fa6949 962e39 5b293e 3d3345 614054 932c3a ff914b'],
      ['floe','冰蓝峡湾','flake','shard','3968af dffaf5 428bb8 97badb 325d92 4b89b2 2d4787 8ce9ee'],
      ['oasis','金沙绿洲','pyramid','tile','905278 ffd484 c68650 a86150 aa6344 cc8a56 16676b ffcb65']
    ],
    '花木四季': [
      ['sakura','樱雨河堤','bloom','petal','7e8cdc ffe4d6 78afbd 988fb4 80577e 9e7397 633c64 ffacbc'],
      ['violet','紫野风车','mill','rill','7381cd ffd19d a390d1 7775ab 615492 826fa7 413774 fdc381'],
      ['maple','枫林木屋','leaf','petal','af6376 ffd88f c86e40 a45649 913e38 b35d44 592b37 ffba55'],
      ['firefly','萤火森径','cap','foam','092439 197875 145a52 215450 1d454d 20615a 16344e b7e76b'],
      ['helios','金葵晴丘','sun','ray','2b99d5 fff0ab 91bb59 669a6b 3a7370 599875 99632e ffd24c'],
      ['lotus','荷塘月色','lotus','petal','151840 7968ac 29537e 413d77 334776 476488 1d535b f69bb4'],
      ['birch','白桦初雪','fir','peak','627eba f8d6c9 c9ddf0 819bbc 536885 758fac 963f4a ffd58c'],
      ['ruins','雨林遗迹','steps','tile','2c8b8b fbe6a3 51946a 40836f 335c53 54846c 21473d f2b951']
    ],
    '城市地标': [
      ['pearl','珠江流光','tower','swell','21205e f481a4 563684 4d428a 38427a 505595 262862 68e4dd'],
      ['gate','金门夕照','bridge','rill','614a96 ffaf70 906281 634872 614069 806185 ba4140 ffba62'],
      ['seine','塞纳晨光','paris','tile','968ad2 ffd8ad 77a7b3 a39499 596281 717f9d 334869 efb280'],
      ['metro','霓虹车站','train','shard','191440 e44192 42418d 332567 352959 514486 253061 f661ab'],
      ['quay','海港风帆','opera','wave','2789cf ffe0ab 2889ac 5286a3 286586 4087ac 164a71 f1ce7b'],
      ['victoria','维港夜航','junk','isle','0f1948 74549d 2f4182 39396a 214574 335885 8b3048 ff9562'],
      ['oldtown','红瓦古城','castle','mesa','388dcc ffe6bb 409fbd 7590a4 965341 bb7650 246883 f1b25b'],
      ['canal','水都拱桥','arch','foam','c36c8c ffce9c 528b98 a16e76 376372 598291 85506a f1bb79']
    ],
    '天空奇境': [
      ['matsuri','花火夏夜','gate','petal','101546 805398 433576 352763 313966 52497e a03756 ffbc68'],
      ['aerie','浮空花园','island','rill','319bc8 ffe5b4 79c5cf 81aeae 367580 599e9c 206069 f6c864'],
      ['orbit','星环轨道','saturn','isle','080d2e 65559c 574d9a 3e3476 353160 504b82 293268 f0ab71'],
      ['prism','彩虹云端','rainbow','rainbow','5781db ffcfc4 8ca0db 787abe 635294 9383b9 425e9b ff99a5'],
      ['nord','极夜灯船','boat','wave','061d49 51c8ba 24769a 146185 1f4560 23697c 243662 66edbf'],
      ['comet','流星山台','star','ray','0d1242 8767bc 574791 453769 282f59 414679 243256 e2abff'],
      ['zeppelin','沙海飞艇','ship','swell','753d6e ffd190 ba6344 9c5054 784649 a45a53 48345a f1b057'],
      ['crystal','水晶森林','gem','shard','271654 ed81dc 8548b8 703e98 4a337a 654c99 362564 79e0ed']
    ]
  };

  // 主场按城市取色，图案为原创。木地板、禁区、强调色、边带。
  const ARENAS = [
    ['bos','波士顿绿园','BOSTON','clover','parquet','c18a52 08724c e5b75d 074331'],
    ['lal','洛城紫金','LOS ANGELES','crown','ray','d99f5c 5b3390 ffb92b 301465'],
    ['gsw','金州海湾','GOLDEN STATE','bridge','arc','d9a667 1e53a1 ffbc28 0a3373'],
    ['chi','芝城红焰','CHICAGO','horn','shard','c88d5e b41a38 fa4754 241e26'],
    ['nyk','纽约花园','NEW YORK','empire','tile','d1a075 1e53a2 ff7637 162c63'],
    ['mia','迈城霓彩','MIAMI','palm','swell','b98176 173558 fa609d 23243e'],
    ['phx','凤凰日轮','PHOENIX','sunset','sunset','ce8c56 522d79 ff8c31 2d1859'],
    ['mil','密城松谷','MILWAUKEE','antler','peak','c99d66 1c543c e5d7a2 0b352d'],
    ['bkn','布城黑银','BROOKLYN','nets','parquet','a18d7b 242431 d5d7de 181823'],
    ['den','丹佛高原','DENVER','peak','mesa','bd905f 172e54 f6b738 0d1c3d'],
    ['sas','圣城嘉年华','SAN ANTONIO','spur','fiesta','b89069 282637 39cad2 181727'],
    ['tor','多伦多北境','TORONTO','claw','shard','bc8061 7a1939 ff464f 281929']
  ];

  // 同一枚图章用在禁区和馆内的环屏，外轮廓和镂空统一按奇偶规则填色。
  const BADGES = {
    wheel:'M16 1a15 15 0 1 0 .1 0M16 4a12 12 0 1 0 .1 0M14 5h4v8l7-4 2 4-7 4 7 4-2 3-7-4v8h-4v-8l-7 4-2-3 7-4-7-4 2-4 7 4Z',
    palm:'M11 30Q18 17 15 12Q9 14 8 22Q5 16 8 12L1 17Q2 7 13 9L6 3Q14 2 17 8Q21 1 29 4L21 10Q30 9 31 19L24 14L24 20L18 13Q21 23 18 30Z',
    light:'M8 30L12 12H20L24 30ZM12 21L20 17V21L12 25ZM10 10V6L16 1L22 6V10ZM1 5L8 7V10L1 12ZM31 5L24 7V10L31 12Z',
    dome:'M5 28V17H27V28H19V21H13V28ZM4 15Q4 8 14 5V1H18V5Q28 8 28 15Z',
    sail:'M1 24H31L25 29H7ZM16 21H2Q14 14 16 1ZM19 7Q26 13 30 21H19Z',
    shell:'M13 29Q-6 9 7 8L13 21Q3 3 13 4L16 20L19 4Q29 3 19 21L25 8Q38 9 19 29Z',
    tail:'M16 13Q12 5 1 5Q3 18 12 19L13 26H19L20 19Q29 18 31 5Q20 5 16 13Z',
    wind:'M14 16L1 12L5 8L14 12L18 1L21 5L18 14L31 17L27 21L18 18L12 31L9 26Z',
    peak:'M0 27L13 4L19 13L23 9L32 27ZM8 21L14 16L18 20L13 10Z',
    falls:'M1 5H22Q29 6 29 16V27H23V14L20 11V26H15V14L12 11V23L7 27V13L1 10Z',
    cactus:'M13 30V23Q2 24 2 15V10H7V15Q7 18 13 18V3H19V14Q25 14 25 10V6H30V11Q30 19 19 19V30Z',
    cable:'M0 8L32 1V4L18 7V11H25L29 16V26L25 30H7L3 26V16L7 11H14V8L0 11ZM7 16V23H14V16ZM18 16V23H25V16Z',
    bamboo:'M13 30L16 17Q6 22 1 15Q9 12 16 14L21 2H24L19 16Q26 9 31 11Q29 19 19 19L17 30ZM14 12Q4 8 6 2Q14 4 14 12Z',
    flame:'M16 31Q0 27 6 11L11 16Q9 10 19 1Q17 16 25 13Q33 25 16 31ZM16 27Q22 25 17 17Q9 24 16 27Z',
    flake:'M14 1H18V8L25 4V9L20 13H31V18H20L26 23V28L18 23V31H14V23L6 28V23L12 18H1V13H12L6 9V4L14 8Z',
    pyramid:'M0 28L11 6L23 28ZM11 13V25H18ZM19 14L23 8L32 28H26Z',
    bloom:'M16 9C25-5 33 11 23 14C36 19 26 31 19 23C21 35 9 32 12 22C1 30-3 15 9 14C-1 6 11-1 16 9ZM16 12a4 4 0 1 0 .1 0',
    mill:'M13 13L1 10L5 4L14 10L18 1L24 5L19 13L31 16L27 22L18 16L22 30H10L13 19L7 26L2 22Z',
    leaf:'M15 31V24L6 25L8 22L1 14L6 13L5 8L12 12L10 5L13 7L16 1L19 7L22 5L20 12L27 8L26 13L31 14L24 22L26 25L17 24V31Z',
    cap:'M1 19Q4 2 16 3Q28 2 31 19ZM7 15H12V11H7ZM17 7V12H22V7ZM12 22H20L22 29H10Z',
    sun:'M16 1L20 7L27 5L26 12L32 16L26 20L27 27L20 25L16 32L12 25L5 27L6 20L0 16L6 12L5 5L12 7ZM16 9a7 7 0 1 0 .1 0',
    lotus:'M16 25Q5 16 16 2Q27 16 16 25ZM14 28Q1 25 1 10Q8 13 14 28ZM18 28Q31 25 31 10Q24 13 18 28Z',
    fir:'M13 31V26H2L9 18H5L12 11H8L16 1L24 11H20L27 18H23L30 26H19V31Z',
    steps:'M1 29V24H5V19H9V14H12V6H20V14H23V19H27V24H31V29ZM14 26H18V16H14Z',
    tower:'M6 30Q18 15 10 6L21 3Q15 17 26 30ZM15 26H19L17 16ZM14 0H17V4H14Z',
    bridge:'M1 19L6 11V4H10V10Q16 21 22 10V4H26V11L31 19V23L26 18V28H22V22H10V28H6V18L1 23ZM10 15V19H22V15Q16 21 10 15Z',
    paris:'M2 30Q13 21 15 1H17Q19 21 30 30H23Q16 20 9 30ZM13 19H19L16 11ZM7 11H2V14H7ZM25 11H30V14H25Z',
    train:'M6 2H26L29 7V21L24 25L29 31H23L19 26H13L9 31H3L8 25L3 21V7ZM7 7V15H14V7ZM18 7V15H25V7ZM7 18V21H11V18ZM21 18V21H25V18Z',
    opera:'M0 25L2 29H30L32 25ZM12 22L2 5Q15 8 17 22ZM20 22L13 2Q26 12 24 22ZM26 22L25 14L31 11Z',
    junk:'M0 23H32L25 28H6ZM13 20L10 4L21 1L24 19ZM3 20L1 10L8 8L10 20ZM26 19L24 9L30 7L31 18Z',
    castle:'M2 29V6H6V10H9V6H13V14H19V6H23V10H26V6H30V29H20V22Q16 17 12 22V29Z',
    arch:'M1 16Q16 0 31 16V26H26Q16 6 6 26H1ZM10 27Q16 15 22 27Z',
    gate:'M0 4Q16 8 32 4L29 10H19V13H30V16H25L26 30H21L20 16H12L11 30H6L7 16H2V13H13V10H3Z',
    island:'M0 14H32L17 31ZM12 18H22L16 25ZM4 11Q3 3 10 5Q14-3 19 5Q28 2 28 11Z',
    saturn:'M5 16Q5 1 21 5L24 8L30 6L32 10L0 26L0 22L6 19ZM9 25L27 16Q25 31 9 25Z',
    rainbow:'M0 26C0-5 32-5 32 26H28C28 2 4 2 4 26ZM7 26C7 6 25 6 25 26H21C21 14 11 14 11 26Z',
    boat:'M0 18Q16 25 32 18L27 26L16 30L5 26ZM7 17V4H25V17ZM12 15H15V6H12ZM18 15H21V6H18Z',
    star:'M16 0L20 11L32 12L23 20L26 31L16 25L6 31L9 20L0 12L12 11Z',
    ship:'M4 19Q-4 4 16 3Q33 4 28 18Q22 22 4 19ZM6 13Q16 7 26 13Q20 2 6 13ZM9 23H23L20 29H12Z',
    gem:'M0 11L8 3H24L32 11L16 31ZM5 11H12L15 6H9ZM16 24L20 14H12ZM20 11H27L23 6H17Z',
    clover:'M14 31L16 21C3 31-4 10 10 12C2-1 30-1 22 12C36 10 29 31 18 21L19 31Z',
    crown:'M5 22L1 6L10 13L16 2L22 13L31 6L27 22ZM5 25H27V29H5Z',
    horn:'M1 2Q4 13 14 11L16 14L18 11Q28 13 31 2Q32 14 24 16L20 29H12L8 16Q0 14 1 2ZM11 16L15 21L15 17ZM21 16L17 21L17 17Z',
    empire:'M2 29V14H8V24H11V9H14V2H18V9H21V24H24V14H30V29Z',
    sunset:'M0 15Q16-10 32 15ZM1 18H31V22H1ZM5 25H27L23 29H9Z',
    antler:'M15 31L11 21L3 17L0 4L6 12L8 2L10 16L15 18L12 8L16 13L20 8L17 18L22 16L24 2L26 12L32 4L29 17L21 21L17 31Z',
    nets:'M1 3H31L24 29H8ZM6 7L10 14L14 7ZM18 7L22 14L26 7ZM11 18L16 25L21 18L16 10Z',
    spur:'M1 3H8V14L16 18L24 14V3H31V16L19 23L24 29L16 27L8 29L13 23L1 16Z',
    claw:'M1 5L9 2L4 23ZM10 7L20 2L10 30ZM22 7L32 4L18 27Z'
  };

  // 场漆沿用半场的 16 格/米索引缓存。每次换场只绘一遍，场线仍由投影层最后覆盖。
  function finishFor(c) {
    const { paint, trim, pad, indoor, pattern } = c;
    const colors = [paint, pad, trim, mix(paint, trim, .46), mix(c.woodIn[0], paint, .32),
      mix(c.wood[0], pad, .21), mix(paint, pad, .24), '#ec6583', '#f7a041', '#68cfbf', '#afa0fa'];
    function bake(stencil) {
      const canvas = document.createElement('canvas');
      canvas.width = 256; canvas.height = 272;
      const p = canvas.getContext('2d', { willReadFrequently:true });
      p.setTransform(16, 0, 0, 16, 128, 0);
      const color = n => colors[n-1];
      const badge = new Path2D(BADGES[c.badge]);
      const rect = (n,x,y,w,h) => { p.fillStyle = color(n); p.fillRect(x,y,w,h); };
      function band(fn, width, n) {
        p.beginPath();
        for (let i=0;i<=80;i++) p.lineTo(2.45+i/16, fn(i/16));
        p.strokeStyle = color(n); p.lineWidth = width; p.stroke();
      }
      if (pattern === 'parquet') {
        for (let i=-5;i<5;i++) for (let j=0;j<10;j++) if ((i+j)&1) {
          for (let k=0;k<5;k++) rect(6,i*1.5,j*1.5+k*.3,1.5,.25);
        }
      }
      for (const side of [-1,1]) {
        p.save(); p.scale(side,1);
        p.beginPath(); p.rect(2.45,0,5.05,14); p.clip();
        const f = (i,dy) => {
          switch (pattern) {
            case 'wave': return 10.1-1.55*sin(i*1.38)+dy;
            case 'swell': return 10.1+1.15*sin(i*1.47)+dy;
            case 'isle': return 6.1+sqrt(Math.max(0,23-i*i))+dy;
            case 'foam': return 10.2+.7*cos(i*3.3)+dy;
            case 'rill': return 9+i*.87+dy+.68*sin(i*2.3);
            case 'mesa': return 8.9+floor(i*1.23)*.58+dy;
            case 'peak': return 12.4-abs(i-2.65)*1.5+dy;
            case 'tile': return 10.6+abs(i%2-1)*1.44+dy;
            case 'petal': return 9.1+2.4*sin(i*.75)+dy;
            case 'arc': return 14-sqrt(Math.max(0,10-(i-2.6)**2))+dy;
            case 'shard': return 13.9-1.36*i+dy;
            default: return 8.7+i*.88+dy;
          }
        };
        if (pattern === 'ray') {
          for (let j=0;j<4;j++) {
            const start = j*1.34;
            band(i=>8.2+i*(j*.47-.43)+start,.48,5);
            band(i=>8.2+i*(j*.47-.43)+start+.27,.09,j===2?4:5);
          }
        } else if (pattern === 'sunset') {
          for (let j=0;j<6;j++) rect(j<2?3:j<4?9:8,2.45,13.6-j*.6,5,.45-j*.035);
        } else if (pattern !== 'parquet') {
          band(i=>f(i,0),1.46,5);
          const stripes = pattern === 'rainbow' ? [8,9,3,10,11] : pattern === 'fiesta' ? [8,9,3] : [4,5,5];
          stripes.forEach((n,j)=>band(i=>f(i,(j-1)*.38),j===0 ? .22 : .29,n));
        }
        rect(2,7.25,0,.25,14); rect(4,7.12,0,.09,14);
        p.restore();
      }
      // 图章沿纵深拉长，抵消比赛机位的透视缩短。
      rect(2,-2.45,8.2,4.9,5.8); rect(4,-2.29,8.34,4.58,5.66);
      rect(1,-2.21,8.45,4.42,5.55);
      if (indoor) {
        for (let i=-3;i<=3;i++) rect(7,i*.65-.085,8.45,.17,5.55);
      } else {
        p.fillStyle = color(7);
        p.beginPath(); p.ellipse(0,10.93,2.05,2.34,0,0,TAU); p.fill();
      }
      p.save(); p.translate(-1.68,13.26); p.scale(.105,-.147);
      p.fillStyle = color(3); p.fill(badge,'evenodd'); p.restore();
      rect(2,-7.5,14,15,2.96); rect(3,-7.5,14,15,.13); rect(4,-7.5,16.2,15,.09);
      for (const side of [-1,1]) {
        p.save(); p.translate(side*4.18,15.12); p.scale(1,-1);
        if (indoor) {
          p.font = 'bold 15px monospace'; p.textAlign = 'center'; p.textBaseline = 'middle';
          p.scale(.06,.1); p.fillStyle = color(3); p.fillText(c.city,0,0,86);
        } else {
          for (const sign of [-1,1]) {
            rect(4,sign*.85,-.07,sign*1.82,.14);
            rect(7,sign*.85,.18,sign*1.14,.1);
          }
          p.scale(.042,.052); p.translate(-16,-16);
          p.fillStyle = color(3); p.fill(badge,'evenodd');
        }
        p.restore();
      }
      // 半透明边缘先按覆盖率取舍，再匹配实际颜色，避免混合两个色号时出现无关的第三种亮色。
      const pixels = p.getImageData(0,0,256,272).data;
      const palette = colors.map(hex=>parseInt(hex.slice(1),16));
      const lookup = new Map(palette.map((rgb,i)=>[rgb,i+1]));
      for (let i=0;i<stencil.length;i++) {
        const j=i*4;
        if (pixels[j+3]<128) { stencil[i]=0; continue; }
        const r=pixels[j], g=pixels[j+1], b=pixels[j+2], key=r<<16|g<<8|b;
        let slot=lookup.get(key);
        if (!slot) {
          let closest=Infinity;
          for(let k=0;k<palette.length;k++) {
            const rgb=palette[k], distance=(r-(rgb>>16))**2+(g-(rgb>>8&255))**2+(b-(rgb&255))**2;
            if (distance<closest) { slot=k+1; closest=distance; }
          }
          lookup.set(key,slot);
        }
        stencil[i]=slot;
      }
    }
    return { colors, frame:trim, pad, glass:mix(pad,'#a2d5e8',.61)+'c7', bake };
  }

  // 远景使用 1000×170 离屏图。零度镜头中心为 x=500，主要景物安排在左右两翼的底部 80 行。
  function panorama(b, o, c) {
    let seed = c.seed;
    const random = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0) / 4294967296;
    const rnd = n => floor(random()*n);
    const { BW:w } = o, { id, sky, horizon, water, hill, pad, trim } = c;
    const dark = mix(hill,'#0c1130',.64), white = '#fff8db';
    function box(x,y,a,h,col) {
      b.fillStyle = col; b.fillRect(round(x),round(y),round(a),round(h));
    }
    function line(x,y,u,v,col,d=1) {
      const n = Math.max(1,Math.ceil(Math.max(abs(x-u),abs(y-v))));
      for (let i=0;i<=n;i++) box(x+(u-x)*i/n,y+(v-y)*i/n,d,d,col);
    }
    function oval(x,y,a,h,col) {
      for (let i=-h;i<=h;i++) {
        const dx = round(a*sqrt(1-i*i/(h*h)));
        box(x-dx,y+i,2*dx+1,1,col);
      }
    }
    function poly(col,...pts) {
      // 逐行扫描，斜面保持硬像素边缘。
      const ys = pts.filter((_,i)=>i%2);
      for (let y=Math.ceil(Math.min(...ys));y<Math.max(...ys);y++) {
        const xs = [];
        for (let i=0,j=pts.length-2;i<pts.length;j=i,i+=2) {
          const a=pts[i+1], d=pts[j+1];
          if ((a>y)!==(d>y)) xs.push(pts[i]+(pts[j]-pts[i])*(y-a)/(d-a));
        }
        xs.sort((l,r)=>l-r);
        for (let k=0;k<xs.length;k+=2) box(round(xs[k]),y,round(xs[k+1])-round(xs[k]),1,col);
      }
    }
    function grad(y,end,...cols) {
      for (let j=y;j<end;j++) {
        const v = floor((j-y)/2)*2/(end-y)*(cols.length-1), i = floor(v);
        box(0,j,w,1,mix(cols[i],cols[i+1],v-i));
      }
    }
    function glow(x,y,r,col) {
      const a = b.createRadialGradient(x,y,0,x,y,r);
      a.addColorStop(0,col+'94'); a.addColorStop(1,col+'00');
      box(x-r,y-r,2*r,2*r,a);
    }
    function cloud(x,y,size,col) {
      for (let i=0;i<10;i++) {
        const dx=rnd(size)-size/2, h=round((1-abs(dx)/size*1.8)*(3+rnd(13)));
        oval(x+dx,y-h/2,5+rnd(13),Math.max(1,h),col);
      }
      box(x-size*.59,y+1,size*1.15,4,mix(col,horizon,.46)); box(x-size*.68,y+2,size*1.4,2,col); box(x-size*.57,y+6,size*.42,1,col);
    }
    const night = ['whale','firefly','lotus','pearl','metro','victoria','matsuri','orbit','nord','comet','crystal'].includes(id);
    const sunX = ['beacon','mirror','falls','lotus','gate','cyclades','prism','comet','turbines','pier','karst','aerie','nord'].includes(id) ? 382 : 618;
    function skyLayer() {
      box(0,134,w,36,horizon);
      grad(0,135,sky,mix(sky,horizon,.18),horizon);
      if (night) {
        for (let k=0;k<620;k++) {
          const x=rnd(w), y=rnd(124);
          box(x,y,1,1,k%4?'#ffffff8c':white);
          if (k%31===0) { box(x-1,y,3,1,white); box(x,y-2,1,5,white); }
        }
      }
      if (!['orbit','nord','comet','metro','matsuri','crystal','caldera','prism','firefly'].includes(id)) {
        const y = night ? 109 : 117, r = night ? 14 : 18;
        glow(sunX,y,74,night?'#a3e0ff':'#ffcf71');
        oval(sunX,y,r,r,night?'#fffde6':'#fff2ab');
      }
      for (let i=0;i<20;i++) {
        const x=rnd(w), y=28+rnd(81);
        if (abs(x-sunX)<76) continue;
        cloud(x,y,29+rnd(72),night?mix(sky,horizon,.33):mix(horizon,'#fffde7',.72));
      }
      if (!night) for (let i=0;i<12;i++) {
        const x=rnd(w), y=80+rnd(40);
        line(x-3,y-1,x,y+1,dark); line(x,y+1,x+3,y-1,dark);
      }
    }
    function ridge(y,h,col,scale=1) {
      const phase = random()*9;
      for (let x=0;x<w;x++) {
        const u=x*scale, top=y-h*(.51+.26*sin(u/49+phase)+.17*sin(u/22)+.08*cos(u/9+phase))-rnd(3);
        box(x,top,1,y-top+2,col);
      }
    }
    function sea(y=133,col=water) {
      grad(y,170,mix(col,horizon,.28),col,mix(col,dark,.38));
      box(0,y,w,1,'#fff5c365');
      for (let i=0;i<960;i++) {
        const x=rnd(w), dy=rnd(167-y);
        const glint=abs(x-sunX)<(14+dy*.62)*random();
        box(x,y+1+dy,1+rnd(3+dy*.37),1,glint?'#ffedacb0':i%2?'#e6fffa57':'#1129432b');
      }
    }
    function rail(wood=false) {
      const edge=mix(dark,trim,.54);
      box(0,164,w,6,dark); box(0,164,w,1,edge);
      for (let x=2;x<w;x+=wood?44:62) {
        box(x,wood?151:154,wood?5:2,14,dark); box(x,wood?151:154,1,11,edge);
        if (wood) for (let j=0;j<44;j++) box(x+j,155+4*sin(j/44*Math.PI),1,1,dark);
        else box(x,160,62,1,dark+'93');
      }
      if (!wood) { box(0,155,w,2,dark); box(0,155,w,1,edge); }
    }
    function tree(x,y,h,col) {
      box(x-1,y-h,2,h,col);
      for (let k=0;k<4;k++) {
        const a=h*(.11+.035*k);
        poly(col,x,y-h+h*k*.18,x-a,y-h+h*(.35+k*.19),x+a,y-h+h*(.35+k*.19));
      }
    }
    function grove(x,y,r,col) {
      const lit=mix(col,white,.22), low=mix(col,dark,.33);
      for (let i=0;i<32;i++) {
        const a=rnd(2*r)-r, v=y-rnd(r)+abs(a)*.36, size=2+rnd(r*.46);
        oval(x+a,v,size,size,i%3?col:low);
        box(x+a-size*.5,v-size,size,2,lit);
      }
    }
    function palm(x,y,h,dir=1,col=dark) {
      const top=x+h*.18*dir;
      for (let i=0;i<h;i++) {
        const v=x+h*.18*dir*(i/h)**2;
        box(v,y-i,5-i*3/h,1,col); if (i%5===0) box(v,y-i,2,1,trim+'75');
      }
      for (let j=0;j<10;j++) {
        const len=10+rnd(26), rise=5+rnd(18), drop=10+rnd(20);
        for (let i=0;i<len;i++) {
          const k=i/len, v=y-h-rise*sin(k*2.22)+drop*k*k;
          box(top+(j%2?1:-1)*i,v,2,2+sin(Math.PI*k)*(i%3?5:8),j%3?col:mix(col,water,.34));
        }
      }
    }
    function palms(col) {
      for (const [x,h,d] of [[56,66,1],[216,43,-1],[284,77,1],[316,47,1],[712,65,-1],[743,83,-1],[885,52,1]]) palm(x,165,h,d,col);
    }
    function boat(x,y,size,cloth=white) {
      poly(dark,x-size,y,x+size,y,x+size*.72,y+4,x-size*.65,y+4);
      box(x,y-size*1.8,1,size*1.8,dark);
      poly(cloth,x-1,y-size*1.78,x-1,y-2,x-size*.94,y-2);
      poly(trim,x+2,y-size*1.18,x+2,y-2,x+size*.73,y-2);
      box(x-size,y+5,size*1.6,1,'#fff6c587');
    }

    function home(x,y,size,wall,roof) {
      const v=y-size*.6;
      box(x,v,size,size*.6,wall); box(x+size*.68,v,size*.32,size*.6,'#3b234550');
      poly(roof,x-3,v,x+size*.42,v-size*.41,x+size+3,v);
      line(x-3,v,x+size*.42,v-size*.41,'#ffe7b4');
      for (let i=0;i<3;i++) box(x+size*(.09+.29*i),v+2,size*.15,size*.29,night?'#ffcb73':dark);
    }
    function coast() {
      ridge(134,16,mix(hill,horizon,.38)); sea();
      switch (id) {
        case 'pier':
          for (const x of [98,625,900]) {
            b.save(); b.translate(x,152); b.scale(.73,.71); b.translate(-x,-151);
            line(x-21,143,x,111,dark,3); line(x+20,143,x,111,dark,3);
            for (let i=0;i<144;i++) {
              const a=TAU*i/144, u=x+30*cos(a), y=111+30*sin(a);
              box(u,y,2,2,dark);
              if (i%12===0) {
                line(x,111,u,y,hill); box(u-2,y,6,6,dark); box(u-1,y+1,4,3,trim);
              } else if (i%3===0) box(u,y,1,1,white);
            }
            oval(x,111,4,4,trim);
            box(x-60,142,154,3,dark);
            for (let i=-59;i<93;i+=12) { box(x+i,145,2,11,dark); box(x+i,139,2,2,white); }
            for (let i=0;i<4;i++) home(x+30+i*14,142,13,dark,pad);
            b.restore();
          }
          palms(); break;
        case 'lagoon':
          for (const x of [54,352,710,935]) {
            oval(x,136,77,5,'#ffe6b2'); grove(x,132,26,'#248476'); palm(x-18,134,33,1,'#21716c');
            for (let i=0;i<3;i++) {
              const u=x+21+33*i;
              box(u+3,137,2,14,dark); box(u+22,137,2,14,dark);
              home(u,142,27,'#eeb474','#ae693c'); box(u-4,142,36,2,'#6e4535');
              box(u+3,148,22,1,'#fff5ca');
            }
          }
          boat(598,149,14); palms('#124f59'); break;
        case 'beacon':
          for (const x of [147,616,958]) {
            b.save(); b.translate(x,148); b.scale(.8,.64); b.translate(-x,-146);
            poly('#625565',x-60,147,x-33,133,x-21,122,x+30,120,x+80,147);
            for (let i=-25;i<45;i+=6) box(x+i,126+rnd(8),4,rnd(13),hill);
            home(x+9,124,21,white,'#c8433d');
            poly(white,x-9,125,x-5,87,x+5,87,x+10,125);
            box(x-6,94,13,7,'#e83d3c'); box(x-7,110,15,7,'#e83d3c');
            box(x-7,84,15,4,dark); box(x-5,77,11,7,white);
            poly('#d3423b',x-8,77,x,70,x+8,77);
            glow(x,82,19,'#ffcd60');
            box(x-1,103,3,4,dark); box(x-2,119,4,6,dark); b.restore();
          }
          boat(430,149,12); break;
        case 'cyclades':
          for (const x of [50,250,722,948]) {
            for (let i=0;i<24;i++) {
              const u=x+rnd(242)-120, y=113+i*2;
              const a=16+rnd(20);
              box(u,y,a,160-y,'#fff3d4'); box(u,y,6,160-y,'#adb7cb');
              box(u,y,a,2,'#fefcf4'); box(u+9,y+6,5,9,'#215591');
            }
            oval(x-61,120,21,20,'#2764bb'); oval(x-67,115,13,14,'#367fd3');
            box(x-82,120,43,37,white); box(x-82,120,8,37,'#a8b6d0');
            box(x-65,130,9,15,'#1f578d'); box(x-62,89,2,13,white); box(x-66,93,10,2,white);
            grove(x-77,156,14,'#cc4680');
          }
          boat(406,141,9); break;
        case 'regatta':
          for (const x of [5,182,282,506,699,880]) {
            const h=19+rnd(19);
            poly(hill,x-74,137,x-19,131-h,x,131-h-8,x+23,126-h,x+77,137);
            poly('#2a7476',x-8,125-h,x+22,126-h,x+77,137,x-37,137);
          }
          for (let x=12;x<w;x+=39+rnd(39)) boat(x,135+rnd(15),7+rnd(10),rnd(2)?white:'#ff7049');
          boat(372,152,26); boat(638,151,19,'#ff8355'); break;
        case 'cabana':
          box(0,146,w,22,'#f6d09a'); box(0,145,w,2,white);
          for (let x=20;x<w;x+=90+rnd(38)) {
            oval(x,158,22,2,'#ca8562'); box(x,130,2,27,'#935052');
            for (let i=0;i<6;i++) poly(i%2?white:'#ee5a56',x,117,x-27+i*9,132,x-18+i*9,132);
            line(x-21,145,x-13,154,white,3); box(x-12,154,9,2,white);
          }
          palms('#245256'); break;
        case 'whale':
          for (const x of [116,376,841]) {
            const skin='#1a2b58';
            oval(x,145,39,6,skin);
            poly(skin,x-16,147,x-12,114,x-37,103,x-15,104,x-2,111,x+13,97,x+27,94,x+18,110,x+5,118,x+15,144);
            line(x+6,118,x+14,139,'#72a3d6',2);
            for (let j=0;j<142;j++) {
              const dx=rnd(88)-44;
              box(x+dx,146-random()**3*(18-.32*abs(dx)),1+rnd(3),1+rnd(2),'#d3f9ff');
            }
          }
          boat(669,144,10); break;
        case 'turbines':
          for (const x of [18,262,620,875]) {
            oval(x,142,88,13,'#71645c'); oval(x,134,80,8,'#799048');
            for (let j=0;j<3;j++) {
              const u=x-43+j*44, v=100+rnd(12);
              box(u-1,v,3,134-v,white);
              for (let k=0;k<3;k++) {
                const a=TAU*k/3+j*1.1;
                line(u,v,u+cos(a)*24,v+sin(a)*24,white,2);
                line(u,v,u+cos(a)*9,v+sin(a)*9,white,3);
              }
              box(u,v,2,2,trim);
            }
          }
          boat(427,148,14); break;
      }
      rail(['lagoon','pier','cabana','whale'].includes(id));
    }

    function peaks(y,step,color) {
      for (let x=-20;x<w+90;x+=step+rnd(34)) {
        const h=22+rnd(39), top=y-h;
        poly(color,x-h*1.62,y,x,top,x+h*1.4,y);
        poly(mix(color,dark,.39),x-h*.24,y,x,top,x+h*1.4,y);
        poly(mix(white,horizon,.25),x-h*.8,top+h*.49,x,top,x+h*.77,top+h*.56,
          x+h*.32,top+h*.35,x+h*.22,top+h*.45,x,top+h*.23,x-h*.35,top+h*.5,x-h*.33,top+h*.32);
        line(x,top,x-h*1.62,y,'#fff6e999');
      }
    }
    function desert() {
      for (let j=0;j<4;j++) for (let x=-40;x<w+160;x+=126) {
        const y=132+j*10, h=rnd(20)+7;
        const col=mix(horizon,dark,.17+j*.19);
        poly(col,x-100,y+8,x,y-h,x+107,y+8);
        poly(mix(col,horizon,.28),x,y-h,x+107,y+8,x+16,y+8);
      }
    }
    function cataract(x,y,height) {
      box(x-2,y,23,height,'#8ce1e3');
      for(let i=0;i<21;i++) box(x-2+i,y,1,rnd(height),i%3?'#f6ffff':'#baf2fa');
      for(let i=0;i<29;i++) oval(x-8+rnd(33),y+height-rnd(6),2+rnd(7),2+rnd(5),'#e3ffff');
    }
    function highlands() {
      ridge(139,38,mix(hill,horizon,.47));
      switch (id) {
        case 'mirror': case 'gondola':
          peaks(143,72,hill);
          if (id==='mirror') {
            sea(139);
            // 镜像取自同一张离屏天空，逐行加入小幅水波。
            b.save(); b.globalAlpha=.51;
            for (let y=0;y<26;y++) b.drawImage(b.canvas,0,138-y*2,w,1,rnd(7)-3,139+y,w,1);
            b.restore();
            for (let x=0;x<w;x+=6) if (sin(x/37)>.22) tree(x,155,10+rnd(25),dark);
          } else {
            for (let x=0;x<w;x+=39) cloud(x,151,67,'#f6e2db');
            for (let x=0;x<w;x+=9) tree(x,168,8+rnd(19),dark);
            for (let x=-90;x<w;x+=336) {
              line(x,78,x+218,124,dark); line(x+218,124,x+336,78,dark);
              box(x,78,4,92,dark);
              for (const [u,v] of [[x+135,107],[x+260,108]]) {
                box(u,v,2,10,dark); box(u-13,v+9,28,21,dark); box(u-12,v+10,26,19,'#c33546');
                for (let j=-1;j<=1;j++) box(u-9+j*8+7,v+13,6,9,'#a9e7f3');
                box(u-9,v+26,18,1,white);
              }
            }
          }
          break;
        case 'falls':
          ridge(152,51,hill);
          for(let x=-12;x<w;x+=16) {
            const y=106+rnd(29);
            box(x,y,18,153-y,'#235861'); box(x,y,7,152-y,'#38786d');
            grove(x,y,11,'#459458');
          }
          sea(148);
          for(const x of [64,227,378,576,611,753,924]) cataract(x,103+rnd(8),47);
          for(let x=0;x<w;x+=24) if (sin(x/57)>.35) grove(x,167,19,'#145354');
          break;
        case 'mesa':
          for (let x=0;x<w;x+=75+rnd(50)) {
            const y=96+rnd(34), a=11+rnd(23);
            poly(hill,x-2*a,146,x-a,129,x-.82*a,y,x+a,y,x+1.2*a,133,x+2*a,146);
            box(x-a,y,a*1.8,4,'#ef9b54'); box(x,y+4,a*.88,134-y,'#733543');
            for(let i=0;i<5;i++) box(x-a+rnd(a),y+6,2,9+rnd(17),'#de7245');
          }
          ridge(172,36,'#913f3a');
          for (const x of [42,290,360,678,724,921]) {
            const y=115+rnd(17);
            box(x,y,6,169-y,dark);
            for (const s of [-1,1]) {
              box(x+3,y+21+s*4,s*10,4,dark); box(x+10*s,y+9+s*4,5,14,dark);
            }
          }
          break;
        case 'karst':
          for (let j=0;j<3;j++) {
            for (let x=0;x<w;x+=49+rnd(30)) {
              const h=27+rnd(60)-j*5, top=140+j*7;
              for (let i=0;i<h;i++) {
                const r=round(sqrt(i/h)*26+2*sin(i/3)+i*.11);
                box(x-r,top-h+i,r*2,1,mix(hill,dark,.3*j));
              }
            }
            for (let y=116;y<155;y++) box(0,y, w,1,'rgba(215,238,211,' + ((y-116)/42) + ')');
          }
          sea(137); boat(597,149,8,dark);
          for(const x of [24,241,288,331,684,735,839,962]) {
            const d=x<500?1:-1;
            line(x,166,x+16*d,62,dark,3);
            for(let i=0;i<5;i++) {
              const u=x+i*3*d, y=158-i*20;
              box(u-1,y,6,2,'#508c68');
              for (let j=-2;j<=2;j++) poly('#205548',u,y,u+j*18,y-12+rnd(14),u+j*10,y-1);
            }
          }
          break;
        case 'caldera':
          sea(141);
          for(const x of [129,395,678,948]) {
            glow(x,104,60,'#ff7139');
            poly('#3f2036',x-143,146,x-43,120,x-18,100,x+15,100,x+42,122,x+141,146);
            oval(x,100,18,3,'#fff4aa');
            for(let i=0;i<89;i++) box(x+rnd(74)-37,58+rnd(49),1,1+rnd(3),i%3?trim:white);
            for (let j=-2;j<=2;j++) {
              let u=x+j*6;
              for (let k=0;k<45;k++) {
                u+=j*.58+random()*3-1.5;
                box(u,101+k,5,1,'#f6502f'); box(u+1,101+k,2,1,'#ffcb62');
              }
            }
          }
          break;
        case 'floe':
          peaks(135,52,hill); sea();
          for (let x=0;x<w;x+=44+rnd(44)) {
            const y=141+rnd(15), h=12+rnd(28);
            poly('#eaffff',x-27,y,x-15,y-h,x,y-h*.68,x+16,y-h*1.05,x+31,y);
            poly('#72cfea',x-12,y,x-15,y-h,x,y-h*.68,x+16,y-h*1.05,x+24,y);
            poly('#438bcd',x+4,y,x+16,y-h*1.05,x+30,y);
            box(x-29,y,62,2,white); box(x+2,y+4,27,1,'#9deaff');
          }
          break;
        case 'oasis':
          desert();
          for (const x of [92,360,560,805]) {
            poly('#eabe72',x-65,142,x,92,x+62,142);
            poly('#965545',x+10,142,x,92,x+62,142);
            for (let j=0;j<5;j++) box(x-36+j*6,135-j*6,19,1,'#fce69e');
          }
          sea(143,'#39a49a'); palms('#514038'); break;
      }
      rail(true);
    }

    function span(x,y,r,col) {
      for (let i=-r;i<=r;i++) {
        const v=y-round(16*sqrt(1-(i/r)**2));
        box(x+i,v,1,5,col); box(x+i,v-7,1,1,col); box(x+i,v-8,1,1,trim);
        if (i%7===0) box(x+i,v-7,2,7,col);
        if (abs(i)>r*.74) box(x+i,v,1,y+3-v,col);
      }
    }
    function pagoda(x,y,col) {
      box(x,y-67,2,18,dark);
      for (let j=0;j<4;j++) {
        const a=12+3*j, v=y-51+j*14;
        box(x-a*.59,v,a*1.2,11,col);
        for(let i=-1;i<=1;i++) box(x+i*5-1,v+2,3,6,'#ffca68');
        for(let i=-a;i<=a;i++) {
          const k=abs(i)/a;
          box(x+i,v-8+11*k-6*k**5,1,6,dark);
          box(x+i,v-8+11*k-6*k**5,1,1,trim);
        }
      }
    }
    function train(x,y,col) {
      box(0,y,w,5,dark); box(0,y,w,1,'#ffd389');
      for (let i=0;i<5;i++) {
        const u=x+i*61;
        box(u,y-19,59,17,col); box(u+1,y-20,56,2,white);
        box(u,y-7,59,3,trim);
        for(let j=0;j<6;j++) box(u+3+j*9,y-16,7,j===0||j===5?12:7,j%2?'#ffba66':'#ffe99b');
        box(u+7,y-2,44,2,dark);
      }
    }
    function petalTree(x,y,h,col) {
      const u=x+(x<500?10:-10);
      line(x,y,u,y-h,dark,6);
      for(let k=0;k<8;k++) {
        const dx=rnd(69)-34, v=y-h+rnd(25);
        line(x+5,y-h/2,u+dx,v,dark,3);
        grove(u+dx,v,13+rnd(8),col);
      }
    }
    function gardens() {
      ridge(138,40,mix(hill,horizon,.49)); ridge(154,34,hill);
      switch(id) {
        case 'sakura':
          sea(138);
          for (let x=8;x<w;x+=53) grove(x,138,17,'#e694b7');
          span(394,149,86,'#a83842'); span(862,147,102,'#a83842');
          for (const x of [112,279,532,723,939]) petalTree(x,165,75,'#ffb7ce');
          for (let i=0;i<364;i++) box(rnd(w),93+rnd(72),2,1,'#ffe3e8');
          break;
        case 'violet':
          for(let x=0;x<w;x++) {
            const y=123+sin(x/41)*6;
            box(x,y,1,47,'#8061b1');
            for(let j=0;j<6;j++) {
              const v=y+j*7+1;
              box(x,v,1,5,'#513e85'); box(x,v+rnd(3),1,3,'#b785e0');
              box(x,v+rnd(5),1,1,'#fad8e7');
            }
          }
          for(const x of [143,374,713,960]) {
            poly('#ffdd95',x-17,134,x-9,99,x+9,99,x+17,134);
            poly(dark,x-13,100,x,88,x+14,100);
            box(x-3,122,7,12,dark);
            for(let j=0;j<4;j++) {
              const a=.56+j*TAU/4;
              line(x,105,x+29*cos(a),105+29*sin(a),dark,2);
              line(x+12*cos(a),105+12*sin(a),x+29*cos(a),105+29*sin(a),'#88464b',5);
            }
            oval(x,105,4,4,white);
          }
          break;
        case 'maple':
          ridge(172,40,'#bd5b31');
          for(let x=0;x<w;x+=18) grove(x,136,22,['#cc3929','#ea6f24','#ec9e2f'][rnd(3)]);
          for(const x of [37,341,599,862]) {
            box(x+34,102,7,24,dark); home(x,153,56,'#94513a','#612a30');
            for(let k=0;k<3;k++) box(x+6+k*16,126,7,12,'#ffd479');
            for(let k=0;k<5;k++) oval(x+37+3*k,99-5*k,3+k,3,'#ffebb246');
          }
          for (const x of [104,267,489,709,957]) petalTree(x,161,71,'#d43f20');
          for(let i=0;i<680;i++) box(rnd(w),151+rnd(12),4,2,i%2?'#feaa42':'#e45526');
          break;
        case 'firefly':
          grad(117,170,hill,dark);
          for(let x=0;x<w;x+=17+rnd(23)) {
            const a=rnd(9)+3;
            box(x,0,a,168,dark); line(x,111,x+32,80,dark,4); grove(x,91,23,'#113c44');
          }
          for(let x=0;x<w;x+=11) grove(x,163,12,'#105849');
          for(let x=20;x<w;x+=21+rnd(39)) {
            const r=3+rnd(11), y=158-r*2;
            glow(x,y,r*2,'#31d6de'); box(x-1,y,3,r*2,white);
            oval(x,y,r,round(r*.55),'#39b9ba'); box(x-r,y+1,r*2,2,'#a9ffef');
            box(x-2,y-3,3,2,white);
          }
          for(let i=0;i<128;i++) {
            const x=rnd(w), y=78+rnd(79);
            glow(x,y,6,'#aefa54'); box(x,y,2,2,'#fbff96');
          }
          break;
        case 'helios':
          ridge(172,51,'#659742');
          for (const x of [90,335,394,667,902]) {
            const y=88+rnd(25);
            oval(x,y,14,17,'#e65145'); oval(x,y,7,17,'#ffbf42');
            line(x-8,y+14,x-3,y+22,dark); line(x+8,y+14,x+3,y+22,dark);
            box(x-3,y+21,7,6,'#8b4438');
          }
          for(let i=0;i<3;i++) for(let x=0;x<w;x+=8+i*5) {
            const y=130+i*12+rnd(11)+sin(x/45)*7, r=3+i*2;
            box(x,y,2,170-y,'#357037'); oval(x,y,r,r,'#ffb81c');
            oval(x,y,r-2,r-2,'#733f24'); box(x-1,y-r,3,2,'#fff667');
          }
          break;
        case 'lotus':
          sea(139);
          for(const x of [74,246,584,904]) pagoda(x,139,'#753152');
          for (let x=2;x<w;x+=16+rnd(33)) {
            const y=151+rnd(13);
            oval(x,y,14,3,'#147466');
            for(let j=-1;j<=1;j++) oval(x+j*4,y-6+abs(j)*3,3,5,j?'#e96391':'#ffc6c0');
          }
          break;
        case 'birch':
          for(let x=1;x<w;x+=8) tree(x,144,22+rnd(43),'#577393');
          box(0,141,w,29,'#e5f4ff');
          for(const x of [23,355,694]) train(x,143,'#bd3b3e');
          for(const x of [132,274,311,519,654,729,827,977]) {
            box(x,0,8,161,white); box(x,0,2,161,'#919cb4');
            for(let i=0;i<27;i++) box(x+rnd(5),rnd(158),4,2,dark);
            line(x,118,x-22,85,white,3);
          }
          for(let i=0;i<740;i++) box(rnd(w),rnd(162),2,2,white);
          break;
        case 'ruins':
          for(let x=0;x<w;x+=20) grove(x,153,20,'#1d6352');
          for(const x of [98,382,665,875]) {
            box(x-12,98,24,16,'#d5ac70'); box(x-6,103,12,11,dark);
            for(let j=0;j<7;j++) {
              const a=18+j*6, y=113+j*6;
              box(x-a,y,a*2,6,'#997748'); box(x-a,y,a*2,2,'#d9bb74');
              box(x-8,y,16,6,'#695346'); box(x-8,y,16,1,trim);
            }
          }
          palms('#134538');
          for(let x=0;x<w;x+=14) {
            grove(x,163,11,'#256445');
            if (sin(x/37)>0) {
              const h=65+rnd(52); box(x,0,1,h,dark);
              for(let j=31;j<h;j+=8) oval(x+2,j,3,5,'#1f6845');
            }
          }
          break;
      }
      rail(true);
    }

    function city(base,max,col,lit) {
      for(let x=0;x<w;) {
        const width=10+rnd(22), y=base-8-rnd(max);
        box(x,y,width,base-y,col);
        box(x,y,width*.22,base-y,'#f7e3c62e');
        if (rnd(3)===0) {
          box(x+3,y-5,width-8,5,col); box(x+5,y-12,1,9,col); box(x+5,y-13,1,1,trim);
        }
        for(let j=y+3;j<base;j+=5) for(let i=x+2;i<x+width-2;i+=4) {
          if (rnd(3)!==0) box(i,j,2,2,lit?['#ffda8b','#f69599','#84e1ff',trim][rnd(4)]:dark+'66');
        }
        if (lit && rnd(3)===1) box(x,y,1,base-y,trim);
        x+=width+1;
      }
    }
    function reflections() {
      for(let x=0;x<w;x+=7+rnd(15)) {
        const col=[trim,'#ffbd65','#bfddff','#fe5d91'][rnd(4)];
        for (let j=0;j<11;j++) box(x+rnd(6),141+rnd(20),3+rnd(7),1,col+'8e');
      }
    }
    function skylines() {
      ridge(139,27,mix(hill,horizon,.57));
      if (id==='oldtown' || id==='canal') {
        sea(132);
        for (let x=0;x<w;x+=199) {
          const a=id==='oldtown'?108:146;
          for (let j=0;j<3;j++) for (let k=0;k<a;k+=29) {
            home(x+k+13*j,118+12*j+rnd(6),24+rnd(24),['#fbd4a3','#edb684','#fac98a','#d58267'][rnd(4)],'#b54731');
          }
          const u=x+54;
          box(u,94,22,52,white); box(u+14,94,8,52,'#dc9861'); box(u+7,100,7,11,dark);
          poly('#a6462a',u-3,94,u+11,73,u+25,94);
          if (id==='canal') {
            span(x+172,158,74,'#b48165');
            poly(dark,x+127,144,x+134,151,x+163,151,x+175,143,x+163,155,x+137,155);
            box(x+138,135,2,15,dark); line(x+138,140,x+128,154,dark);
          } else {
            box(x-5,140,172,14,'#d59166');
            for(let j=-5;j<163;j+=12) box(x+j,134,7,6,'#ebbb8b');
            boat(x+177,152,9);
          }
        }
        rail(); return;
      }
      city(138,44,hill,false); sea(139); city(140,26,mix(dark,hill,.48),night);
      if (night) reflections();
      switch(id) {
        case 'pearl':
          for (const x of [55,366,880]) {
            glow(x,103,53,'#af4fde');
            box(x,46,2,35,'#efcaff'); box(x,47,2,2,'#ff485c');
            for(let j=0;j<65;j++) {
              const a=7+(j-28)**2*.011, u=x-4*sin(j/22);
              box(u-a,74+j,a*2,1,['#ae4ecb','#e570ae','#ffab6d','#7a63eb','#42ccee'][floor(j/13)]);
              for(let k=-3;k<=3;k++) box(u+a*cos(k+j*.061),74+j,1,1,'#ffeee6');
            }
            box(x-16,74,31,3,'#b07bf8');
          }
          for (const x of [606,639]) {
            const y=x===606?83:69;
            box(x,y,21,71,dark); box(x+3,y-4,15,4,dark);
            for(let j=y;j<138;j+=4) box(x+2,j,16,2,trim);
            box(x+9,y,3,140-y,dark); glow(x+10,y,17,trim);
          }
          break;
        case 'gate':
          for(let x=-136;x<w;x+=254) {
            const red='#b43432';
            for (let j=0;j<254;j++) {
              const y=116-34*((j-127)/127)**2;
              box(x+j,y,1,2,red); if (j%8===0) box(x+j,y+1,1,125-y,red);
            }
            box(x,125,254,4,red);
            for (let j=-1;j<=1;j+=2) {
              box(x+j*8,77,5,72,red); box(x+j*8,77,1,72,'#ff965b');
              box(x+j*8,76,4,2,white);
            }
            for(let j=86;j<145;j+=14) box(x-4,j,15,4,red);
          }
          boat(362,154,9); break;
        case 'seine':
          for (const x of [142,623,964]) {
            box(x,55,2,19,dark);
            for(let i=0;i<66;i++) {
              const a=2+(i/65)**2*27;
              box(x-a,74+i,3+a*.23,1,dark); box(x+a*.74,74+i,3+a*.23,1,dark);
              if(i%10<2) box(x-a-2,74+i,a*2+6,1,dark);
              box(x+a*sin(i*.28),74+i,2,1,dark);
            }
            box(x-7,83,15,4,dark); box(x-15,113,31,4,dark); box(x-23,125,47,4,dark);
          }
          for (let x=0;x<w;x+=88) span(x,153,44,'#714d54');
          for (let x=0;x<w;x+=27) if(cos(x/41)>.26) grove(x,162,19,'#765263');
          break;
        case 'metro':
          city(169,82,dark,true);
          for (let x=30;x<w;x+=99) {
            const col=x%2?trim:'#62e8ef';
            glow(x,106,32,col); box(x,98,44,20,col); box(x+1,99,42,18,dark);
            b.fillStyle=col; b.font=FONT; b.fillText(x%2?'夜行':'電車',x+9,112);
          }
          for(let x=0;x<w;x+=57) { box(x,149,6,19,dark); line(x,165,x+18,149,dark,3); }
          train(293,148,'#7d5eac'); break;
        case 'quay':
          for(const x of [132,374,806]) {
            for(let i=0;i<4;i++) {
              const u=x+26*i-53, y=95+i*6;
              poly('#fff5d5',u-7,y,u+16,y+6,u+35,120+i*3,u+37,139,u+14,139);
              poly('#97acbc',u-7,y,u+21,118+i*4,u+24,139,u+14,139);
            }
            box(x-53,139,165,5,'#cc8e65');
          }
          boat(607,148,12); break;
        case 'victoria':
          for(const x of [150,632,946]) {
            for(let i=-1;i<=1;i++) {
              const u=x+i*18, y=95+abs(i)*15;
              box(u,y-4,1,57,dark);
              for(let j=y;j<141;j++) {
                const a=7+cos(j/6);
                box(u-a,j,a*2,1,(j-y)%6?'#e44445':'#7f2139');
                box(u+a,j,1,1,'#ffab65');
              }
            }
            poly(dark,x-43,140,x-34,154,x+28,154,x+41,140,x,146);
            box(x-32,149,61,2,'#ffac56'); box(x-28,157,54,1,'#ffb669');
          }
          break;
      }
      rail();
    }

    function dreams() {
      switch (id) {
        case 'matsuri':
          for(let x=20;x<w;x+=78+rnd(68)) {
            const col=['#ff9aac','#ffe89d','#80faff','#cca1ff'][rnd(4)], y=79+rnd(41);
            glow(x,y,38,col);
            for(let j=0;j<26;j++) {
              const a=TAU*j/26, r=13+rnd(23);
              for(let k=5;k<r;k+=2) box(x+cos(a)*k,y+sin(a)*k+k*k*.009,1,k>r-4?2:1,k%3?col:white);
            }
          }
          ridge(149,26,hill); sea(140);
          for(const x of [145,610,928]) {
            for(const s of [-1,1]) line(x+s*19,108,x+s*22,151,'#bf2938',5);
            box(x-31,116,66,4,'#f55735'); box(x-33,105,70,5,'#f55735');
            for(let i=-39;i<=39;i++) box(x+i,102-5*(i/39)**4,1,4,dark);
          }
          for(let x=0;x<w;x+=22) { glow(x,154,11,'#ffa567'); oval(x,154,4,6,'#ff8441'); box(x-1,149,2,10,'#ffe974'); }
          break;
        case 'aerie':
          for(let x=0;x<w;x+=48) cloud(x,143+rnd(26),97,'#ffefda');
          for(let x=36;x<w;x+=121+rnd(41)) {
            const y=111+rnd(19);
            poly('#795566',x-45,y,x+44,y,x+21,y+25,x+3,y+35,x-16,y+19);
            poly('#a26f57',x-44,y,x-18,y,x+3,y+35);
            oval(x,y,44,7,'#70ae56');
            for(let i=0;i<5;i++) tree(x-27+rnd(51),y-2,16+rnd(23),'#226d56');
            home(x-12,y,23,white,'#da6132'); cataract(x+12,y+2,44);
          }
          break;
        case 'orbit':
          for(const x of [116,385,867]) {
            glow(x,98,69,'#9e6aad');
            for(let j=-36;j<=36;j++) {
              const a=round(sqrt(36**2-j*j));
              box(x-a,98+j,a*2,1,mix('#fda27c','#4d3886',.54+j*.009+.12*sin(j*.44)));
            }
            for(let i=0;i<510;i++) {
              const a=TAU*i/510, dx=cos(a)*72;
              if(sin(a)<0&&abs(dx)<35) continue;
              box(x+dx,98-dx*.33+sin(a)*10,1,5,'#d28daf');
              box(x+dx,98-dx*.33+sin(a)*10,1,2,'#ffcf93');
            }
          }
          ridge(172,33,hill); ridge(172,18,dark);
          for(const x of [204,642,950]) {
            poly('#faeacd',x-32,123,x-10,114,x+6,91,x+8,108,x+35,101,x+12,119,x+14,127,x-4,120);
            line(x-23,129,x+27,105,'#80efff',2); glow(x-19,126,18,'#44bbff');
          }
          break;
        case 'prism':
          for (const x of [108,505,911]) {
            const cols=['#f77583','#ffab69','#ffe281','#7bdeab','#65b9ef','#a98be7'];
            for(let j=0;j<6;j++) for (let i=0;i<480;i++) {
              const a=i*Math.PI/480, r=164-j*8;
              box(x+r*cos(a),160-r*.62*sin(a),3,6,cols[j]);
            }
          }
          for(let x=0;x<w;x+=41) cloud(x,145+rnd(29),86,'#ffe8ee');
          for (const x of [238,593,932]) {
            for (let j=-2;j<=2;j++) {
              const u=x+j*16,y=93+abs(j)*13;
              box(u-8,y,16,150-y,white); box(u-8,y,4,150-y,'#cabee7'); box(u-2,y+5,4,9,hill);
              poly('#dd5591',u-10,y,u,y-22,u+10,y);
            }
          }
          for(let x=0;x<w;x+=41) cloud(x,162+rnd(12),58,'#e9d7f2');
          break;
        case 'nord':
          for(let x=0;x<w;x++) {
            const y=85+19*sin(x/45)+9*sin(x/21), h=25+rnd(36);
            for(let j=0;j<7;j++) box(x,y-j*h/7,1,h/7+2,'#58ffd924');
            box(x,y,1,2,'#a3ffce99');
          }
          peaks(141,65,'#36698a'); sea(136);
          for(const x of [95,397,785]) {
            poly(dark,x-43,137,x-29,155,x+31,155,x+45,135,x+24,144,x-33,142);
            box(x,91,2,55,dark); box(x-24,99,48,2,dark);
            for(let i=0;i<7;i++) box(x-19+i*6,101,6,34,i%2?'#b12e52':white);
            for(let i=-3;i<=3;i++) oval(x+i*9,148,3,3,'#fac85a');
          }
          break;
        case 'comet':
          for(let i=0;i<20;i++) {
            const x=rnd(w), y=rnd(106)+12;
            for(let j=0;j<42;j++) box(x+j,y-j*.52,2,1,mix(white,hill,j/42));
            glow(x,y,8,white); oval(x,y,2,2,white);
          }
          ridge(152,38,hill); ridge(172,35,dark);
          for(const x of [135,610,937]) {
            oval(x,132,33,32,'#ad98ce'); oval(x+7,133,25,32,'#6a659e');
            line(x-3,131,x+12,100,dark,8); line(x+6,116,x+34,87,'#b4bfe1',7);
            box(x-35,130,70,24,'#474777'); box(x-36,130,72,2,white);
            for(let i=0;i<5;i++) box(x-25+i*11,136,7,8,'#ffc57d');
          }
          for(let x=0;x<w;x+=10) tree(x,167,12+rnd(25),dark);
          break;
        case 'zeppelin':
          desert();
          for(const x of [95,394,703,948]) {
            const y=97+rnd(14);
            poly(dark,x+29,y+4,x+54,y-24,x+55,y+16);
            line(x-19,y,x-11,y+26,dark); line(x+19,y,x+11,y+26,dark);
            oval(x,y,46,18,'#92433b'); oval(x,y-4,44,13,'#d67734'); oval(x,y-8,39,7,'#fec169');
            for(let k=-2;k<=2;k++) box(x+k*14,y-11,2,24,'#7f4043');
            box(x-16,y+21,32,10,dark);
            for(let j=0;j<6;j++) box(x-13+j*5,y+23,3,4,white);
          }
          break;
        case 'crystal':
          ridge(144,45,hill); sea(140);
          for(let i=0;i<40;i++) {
            const x=rnd(w), y=137+rnd(21), u=x+rnd(33)-16, top=y-10-rnd(54);
            const col=['#8d75ff','#ec82ef','#71e3fb'][rnd(3)];
            glow(u,top+17,25,col);
            poly(col,x-13,y,u-11,top+17,u,top,u+10,top+15,x+9,y);
            poly('#6748ba',x-2,y,u-11,top+17,u,top,x+9,y);
            line(u,top,u-11,top+17,white); line(u-11,top+17,x-13,y,white);
          }
          break;
      }
      rail();
    }

    // 职业馆的两张缓存只改变球迷姿势。镜头压低时还能看到场边字牌和球员通道。
    function stadium() {
      const { paint, city, badge, pattern } = c;
      const deep = mix(pad,'#03071a',.69), lit=mix(paint,white,.32);
      const accent = id==='home-mia'?'#43e1ea':id==='home-sas'?'#f36491':trim;
      const path = new Path2D(BADGES[badge]);
      function crest(x,y,r,col) {
        b.save(); b.translate(x-r,y-r); b.scale(r/16,r/16); b.fillStyle=col;
        b.fill(path,'evenodd'); b.restore();
      }
      box(0,0,w,170,deep);
      const fans = [paint,paint,trim,lit,'#e7dcd1','#9db6c9','#a04b50','#696491'];
      for (let j=0;j<9;j++) {
        const y=26+j*11+(j>=5?20:0), step=j<5?7:9;
        box(0,y,w,step,mix(pad,paint,.22));
        for(let x=1;x<w;x+=step) {
          const u=x+(j%2)*3, v=y+rnd(4);
          const k=.26+j*.06, jersey=o.shade(fans[rnd(fans.length)],k);
          const skin=o.shade(['#e0a674','#ad6746','#f6caa5','#9a563a'][rnd(4)],k);
          const up=rnd(4)!==0 && o.up;
          box(u,v-1,step-2,8,jersey);
          box(u+1,v-(up?7:5),step-4,5,skin); box(u+1,v-(up?8:6),step-4,2,deep);
          if (up) { box(u-1,v-7,2,8,skin); box(u+step-2,v-7,2,8,skin); }
        }
      }
      for(let x=0;x<w;x+=92) {
        box(x,0,86,14,pad);
        for (let j=0;j<5;j++) { box(x+5+j*17,9,13,4,white); glow(x+11+j*17,11,17,'#c1e6ff'); }
        COURTS.beam(b,x+35,16,108,47,x%184?37:-37,'#aecbff14');
      }
      // 旗帜与吊屏分层摆放。
      for(let x=36;x<w;x+=158) {
        for(let j=0;j<3;j++) {
          const u=x+j*25, color=j===1?accent:paint;
          box(u,16,21,39,color);
          poly(color,u,55,u+21,55,u+10,63);
          box(u,18,21,2,white); box(u,50,21,2,white);
          crest(u+10,35,8,j===1?pad:white);
        }
        if (pattern==='parquet'||pattern==='peak') {
          box(x+83,16,53,52,pad); box(x+86,18,47,47,paint);
          crest(x+110,42,21,trim);
        }
      }
      box(0,72,w,21,deep); box(0,73,w,2,accent); box(0,90,w,2,trim);
      b.font=FONT; b.textAlign='center'; b.textBaseline='middle';
      for(let x=10;x<w+40;x+=134) {
        crest(x,82,7,trim);
        b.fillStyle=white; b.fillText(city,x+67,82);
      }
      for(let x=28;x<w;x+=190) {
        box(x,103,51,39,pad); box(x+5,106,41,36,deep);
        box(x+12,108,27,4,accent); box(x+11,115,29,26,'#050914');
        line(x+5,141,x+15,119,lit,2); line(x+44,141,x+35,119,lit,2);
        glow(x+25,110,23,accent);
      }
      // 主题灯箱使用城市名和场漆图章，避免让场边标识看起来像比赛比分。
      box(0,141,w,29,deep);
      for(let x=-100;x<w;x+=200) {
        box(x+1,143,198,24,paint); box(x+1,144,198,21,pad);
        for(let j=0;j<9;j++) {
          const shade = j%3===0?accent:j%3===1?paint:trim;
          line(x+1+4*j,164,x+13+4*j,145,shade,2);
          line(x+153+4*j,164,x+165+4*j,145,shade,2);
        }
        b.fillStyle=white; b.fillText(city,x+100,155,97);
        for(const u of [x+25,x+174]) {
          oval(u,155,12,11,pad); crest(u,155,9,white);
        }
        box(x,141,200,1,accent); box(x,167,200,1,trim);
      }
    }

    if (c.indoor) { stadium(); return; }
    skyLayer();
    switch (c.category) {
      case '海岸群岛': coast(); break;
      case '山川秘境': highlands(); break;
      case '花木四季': gardens(); break;
      case '城市地标': skylines(); break;
      case '天空奇境': dreams(); break;
    }
  }

  function register(category, key, name, badge, pattern, palette, city='') {
    const indoor = !!city;
    const rgb = palette.split(' ').map(s=>'#'+s);
    const [sky,horizon,water,hill,outer,inner,paint,trim] = indoor ?
      ['#0b1021',rgb[2],rgb[1],rgb[3],rgb[0],mix(rgb[0],'#fff3d5',.14),rgb[1],rgb[2]] : rgb;
    const pad = indoor ? hill : mix(paint,'#102039',.58);
    const variations = color => [color,mix(color,pad,.045),mix(color,trim,.046),mix(color,pad,.073),mix(color,'#fff9d3',.049)];
    const c = {
      id:indoor ? 'home-'+key : key, name, category, indoor, city, badge, pattern, crowd:indoor, grain:!indoor,
      seed:[...key].reduce((n,s)=>Math.imul(n,31)+s.charCodeAt(0),1),
      sky, horizon, water, hill, pad, trim, wood:variations(outer), woodIn:variations(inner),
      paint, paint2:mix(paint,pad,.14), line:'#fff9e8', apron:[pad,mix(pad,outer,.09)], out:mix(pad,'#00081c',.47),
      pole:[pad,paint,trim], light:indoor ? .16 : .11, lights:[pad,indoor?'#fff6d5':horizon,indoor ? .043 : .055],
      words:[city||name,'PIXEL HOOPS'],
      paint3(b,o) { panorama(b,o,c); }
    };
    c.finish = finishFor(c);
    COURTS.list.push(c);
  }
  for (const [category,rows] of Object.entries(GROUPS)) {
    for (const row of rows) register(category,...row);
  }
  for (const [key,name,city,badge,pattern,palette] of ARENAS) {
    register('室内 · NBA 风格',key,name,badge,pattern,palette,city);
  }
})();
