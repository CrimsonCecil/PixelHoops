// 经理人头像和变阵插屏共用一张 40 × 40 的半身像。脸部直接使用场上球员画法。
(function () {
  const PH = window.PH;
  // 档案保存头像序号。保留前八款和已有顺序，每个系列八款。
  const collections=['经典','街头','场边'];
  const looks = [
    {label:'短发眼镜',skin:['#aa593e','#ebb07b'],style:'swept',hair:'#2b293b',face:'square',glasses:true},
    {label:'卷发运动服',skin:['#723e32','#ac6747'],style:'curlfade',hair:'#251a25',face:'round',sport:true,beard:'boxed'},
    {label:'侧分长发',skin:['#b86e4e','#f0bb8d'],style:'long',hair:'#4c292a',face:'youthful',sport:true},
    {label:'银发西装',skin:['#925439','#d89164'],style:'swept',hair:'#a8abbc',face:'tapered',beard:'goatee'},
    {label:'光头眼镜',skin:['#63352d','#9e5941'],style:'bald',hair:'#32242a',face:'square',glasses:true,beard:'trimmed'},
    {label:'蓬松卷发',skin:['#8f4432','#c77b50'],style:'afro',hair:'#392029',face:'round',sport:true,smile:true},
    {label:'寸头运动服',skin:['#b96f49','#eeb280'],style:'buzz',hair:'#34232c',face:'square',sport:true,brow:'heavy'},
    {label:'棕发络腮胡',skin:['#b7654b','#f3ba8f'],style:'swept',hair:'#66342a',face:'tapered',beard:'full'},

    // 街头
    {label:'红帽队长',skin:['#ab573d','#e69e6d'],style:'crop',hair:'#221b2c',face:'square',hat:'cap',jacket:'#a22b42',trim:'#ffce67',sport:true,beard:'goatee'},
    {label:'薄荷脏辫',skin:['#62312f','#98563b'],style:'longbraids',hair:'#251629',face:'oval',band:'#31c5ab',jacket:'#175053',trim:'#83f5ce',sport:true,smile:true},
    {label:'落日针织帽',skin:['#b06147','#f6b77f'],style:'buzz',hair:'#73372b',face:'square',hat:'knit',glasses:true,jacket:'#bd582e',trim:'#ffcf70',hood:true},
    {label:'紫电墨镜',skin:['#703c31','#a76549'],style:'high',hair:'#241c31',face:'square',shades:true,beard:'trimmed',jacket:'#543287',trim:'#de9bff',sport:true},
    {label:'海蓝高马尾',skin:['#b66a4d','#efb389'],style:'short',hair:'#302333',face:'youthful',ponytail:true,band:'#4abfea',jacket:'#214379',trim:'#8de8ff',hood:true,smile:true},
    {label:'金色发束',skin:['#763829','#b1613a'],style:'twists',hair:'#f6be6a',face:'square',brow:'heavy',jacket:'#3b2e35',trim:'#ffb752',hood:true},
    {label:'浪潮渔夫帽',skin:['#92523a','#c98257'],style:'curls',hair:'#352535',face:'round',hat:'bucket',jacket:'#166283',trim:'#96eaff',hood:true},
    {label:'樱桃卷发',skin:['#ae5841','#fac095'],style:'curly',hair:'#9c343f',face:'round',glasses:true,jacket:'#883049',trim:'#ffa49d',sport:true},

    // 场边
    {label:'银发圆镜',skin:['#9e5742','#df9c77'],style:'receding',hair:'#c9cfcc',dyed:true,face:'square',glasses:true,beard:'boxed',jacket:'#3d394c',trim:'#ffc97b'},
    {label:'森林绿西装',skin:['#72352c','#a15f42'],style:'bald',hair:'#352024',face:'round',beard:'long',jacket:'#154747',trim:'#84e6ac'},
    {label:'金棕长发',skin:['#b46954','#f5c6a4'],style:'long',hair:'#a96139',face:'oval',longHair:true,smile:true,jacket:'#713747',trim:'#ffd19d'},
    {label:'耳麦战术师',skin:['#a76242','#df9d6b'],style:'fade',hair:'#262336',face:'tapered',headset:true,jacket:'#253a63',trim:'#8ab5ff',sport:true},
    {label:'复古八字胡',skin:['#9e5436','#dc8956'],style:'swept',hair:'#402129',face:'square',moustache:true,jacket:'#55312e',trim:'#efaa5b'},
    {label:'靛蓝盘发',skin:['#834535','#b86b47'],style:'braids',hair:'#251e39',face:'youthful',bun:true,jacket:'#42316c',trim:'#ceb0ff',glasses:true},
    {label:'灰白硬汉',skin:['#ae6845','#efaf7b'],style:'buzz',hair:'#a8b1b6',dyed:true,face:'tapered',beard:'full',headset:true,jacket:'#343c4c',trim:'#fe8d66'},
    {label:'象牙白西装',skin:['#723827','#a55b38'],style:'curlfade',hair:'#22192a',face:'square',beard:'goatee',shades:true,jacket:'#e0d5bf',lapel:'#a79485',trim:'#b34747'}
  ];
  const rival = {skin:['#8f503a','#d8936e'],style:'receding',dyed:true,hair:'#8e8490',face:'square',beard:'boxed',brow:'heavy'};
  function draw(canvas,avatar,away=false) {
    const look=away ? rival : looks[avatar] || looks[0];
    const c=canvas.getContext('2d');
    c.clearRect(0,0,40,40);
    const px=(x,y,w,h,color)=>{c.fillStyle=color; c.fillRect(x,y,w,h);};
    const dark='#121326', light='#fff6dd', base=away?'#482138':'#222944';
    const lapel=look.lapel || (away?'#763049':'#394568'), trim=look.trim || (away?'#ffb856':'#66e1ee');
    const fabric=look.jacket || (look.sport?'#255893':base);
    if (look.ponytail) {
      px(9,6,8,4,look.hair); px(6,8,6,9,look.hair); px(5,14,4,8,look.hair);
      px(4,20,4,3,look.hair); px(10,7,2,4,trim);
    }
    if (look.bun) {
      px(15,2,10,6,look.hair); px(17,1,6,2,look.hair); px(15,6,10,2,trim);
    }
    if (look.longHair) {
      px(10,9,20,18,look.hair); px(9,15,22,12,look.hair);
    }
    // 台阶形肩线、立领和袖口，保持整数像素。衣领下方用领带或哨子区分两套服装。
    let prev=20;
    for (let y=24;y<40;y++) {
      const x=[13,11,8,6,4,3,3,2,2,2,1][y-24] ?? 1;
      px(x,y,40-2*x,1,dark);
      if (y>24) px(prev+1,y,38-2*prev,1,fabric);
      prev=x;
    }
    for(let i=0;i<2;i++){
      c.save();
      if(i){c.translate(40,0);c.scale(-1,1);}
      px(7,34,1,6,dark); px(6,37,1,3,dark);
      if(look.hood){
        px(9,24,7,5,dark); px(10,24,5,4,fabric);
        for(let j=0;j<5;j++) px(10+j*2,26+j,3,2,trim);
        px(15,31,1,6,light); px(15,37,1,2,dark);
      }else if(look.sport){
        px(11,24,4,4,base); px(12,25,3,1,trim);
        px(8,28,5,2,trim); px(5,30,3,2,trim); px(4,32,2,4,trim);
        for(let j=0;j<6;j++)px(13+j,26+j*2,1,3,dark);
      }else{
        for(let j=0;j<13;j++){
          const edge=12+Math.floor(j/2);
          px(edge-(j<4?1:2),26+j,4,1,lapel);
          if(edge+2<20)px(edge+2,26+j,18-edge,1,j<4?light:'#bec5dc');
        }
      }
      c.restore();
    }
    px(16,22,8,5,look.skin[0]);
    if(look.hood){
      px(17,27,6,1,dark); px(18,28,4,1,dark);
    }else if(look.sport){
      px(19,27,2,10,base); px(18,36,4,3,light); px(21,36,2,1,trim);
    }else{
      px(18,27,4,2,trim); px(19,29,2,6,trim);
      px(26,32,4,1,light); px(26,33,4,1,trim);
    }
    // 发束的轮廓在头顶外多出几格，缩小头部留出空间。
    const size=look.style==='twists'?16:18;
    const eyeY=Math.round(PH.render.drawHead(c,look,20,15,size,-Math.PI/2));
    if(look.hat==='cap'){
      px(10,6,20,5,fabric); px(12,4,16,3,fabric); px(15,3,10,2,fabric);
      px(18,5,4,4,light); px(19,6,2,2,fabric); px(10,10,24,2,dark); px(15,10,19,1,trim);
    }else if(look.hat==='knit'){
      px(10,5,20,6,fabric); px(12,3,16,4,fabric); px(15,2,10,2,fabric);
      for(let x=12;x<29;x+=3) px(x,5,1,4,trim);
      px(9,9,22,4,dark); px(9,9,22,3,fabric); px(23,9,4,3,light);
    }else if(look.hat==='bucket'){
      px(11,5,18,6,fabric); px(13,4,14,2,fabric); px(11,9,18,1,trim);
      px(9,10,22,2,fabric); px(7,12,26,1,trim); px(7,13,26,1,dark);
    }
    if(look.moustache){
      px(16,19,8,1,look.hair); px(15,20,4,1,look.hair); px(21,20,4,1,look.hair);
    }
    if(look.headset){
      px(12,4,16,1,dark); px(10,5,3,2,dark); px(27,5,3,2,dark);
      for(const x of [8,28]){
        px(x+1,7,2,8,dark); px(x,13,4,7,dark); px(x+1,14,2,4,trim);
      }
      px(10,19,2,3,dark); px(11,21,6,1,dark); px(16,20,3,2,dark);
    }
    if(look.shades){
      px(10,eyeY-2,20,2,dark);
      for (const x of [12,21]){
        px(x,eyeY-1,7,3,dark); px(x+1,eyeY+2,5,1,dark);
        px(x+1,eyeY,2,1,trim); px(x+3,eyeY-1,2,1,light);
      }
    }
    if(look.glasses){
      px(10,eyeY-2,20,1,dark); px(18,eyeY-1,4,1,dark);
      for (const x of [12,21]){
        px(x,eyeY-1,1,3,dark); px(x+6,eyeY-1,1,3,dark);
        px(x+1,eyeY+2,5,1,dark); px(x+1,eyeY-1,2,1,light);
      }
    }
  }
  PH.managerPortrait={draw,collections,labels:looks.map(o=>o.label)};
})();
