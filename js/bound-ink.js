// Pixel Hoops — 将逐人独立原画的五官参数画回现有头部投影。选择只影响外观。
(function(){
 const PH=window.PH=window.PH||{}, {round,floor,max,min,abs}=Math,cl=(x,a,b)=>max(a,min(b,x)),colors=new Map(),choices=new Map();
 function color(base,to,u){
   const k=base+to+u;if(colors.has(k))return colors.get(k);
   let c='#';for(const i of [1,3,5]){const a=parseInt(base.slice(i,i+2),16),b=parseInt(to.slice(i,i+2),16);c+=round(a+(b-a)*u).toString(16).padStart(2,'0')}colors.set(k,c);return c;
 }
 const marks={"erving":{"beard":"goatee","stache":"joined","pick":"A"},"jordan":{"stache":"light","pick":"C"},"kareem":{"beard":"goatee","stache":"joined","goggles":true,"pick":"C"},"hakeem":{"stache":"joined","pick":"A"},"magicjohnson":{"beard":"goatee","stache":"joined","pick":"A"},"bird":{"stache":"gold","hair":"#c59b3e","noBeard":true,"pick":"A"},"duncan":{"beard":"stubble","pick":"A"},"garnett":{"beard":"goatee","pick":"C"},"kobe":{"beard":"stubble","pick":"A"},"wade":{"beard":"boxed","stache":"light","pick":"A"},"dirk":{"beard":"boxed","beardColor":"#ab783c","hair":"#c49949","pick":"C"},"shaq":{"beard":"goatee","stache":"joined","pick":"A"},"payton":{"beard":"goatee","stache":"joined","pick":"A"},"iverson":{"band":"#20263b","beard":"goatee","stache":"light","pick":"A"},"carter":{"beard":"goatee","stache":"joined","pick":"C"},"stockton":{"hair":"#79593b","pick":"A"},"nash":{"hair":"#5a412f","noBeard":true,"pick":"A"},"rallen":{"band":"#007342","beard":"goatee","stache":"joined","pick":"A"},"ginobili":{"beard":"stubble","pick":"A"},"rodman":{"dyed":["#d6cb4a","#d34e48","#5d9d55","#3c7caa"],"beard":"stubble","pick":"A"},"bwallace":{"band":"#283948","beard":"boxed","stache":"joined","pick":"C"},"rip":{"beard":"goatee","stache":"light","pick":"A"}};
 function details(C){const historical=PH.historyLooks?.details?.(C.inkKey);if(historical)return historical;const m=marks[C.inkKey];return m&&of(C)?.[23]===1&&m.pick===(choices.get(C.inkKey)||PH.boundRoster?.defaults[C.inkKey])?m:null}
 function of(C){const key=C.inkKey,v=choices.get(key)||PH.boundRoster?.defaults[key];return v?PH.boundRoster?.variants[key]?.[v]:null}
 function use(key,slot){if(!slot){choices.delete(key);return true}if(!PH.boundRoster?.variants[key]?.[slot])return false;choices.set(key,slot);return true}
 const skinShadow = base => color(base,'#231b19',.18);
 const noseInk = skin => color(skin,'#291323',.43);
 const lipInk = (skin,p) => color(skin,'#29131d',.60+.29*(p[22]??.54));
 // 保留已经确认的詹姆斯眼距与口鼻位置。无原画的街球角色使用基础比例。
 const neutral = [.49, .475, .218, .55, .65, .79, .76, 0, 0, 0, 0, 0];
 function profile(C) {
   const selected = of(C);
   if (selected || !C.inkKey) return selected;
   return PH.boundRoster?.fitted?.[C.inkKey] || neutral;
 }
 // 切换非默认稿时仍能看到那一稿自己的开口和嘴角。
 function expressionOf(C, p, preset) {
   const choice = choices.get(C.inkKey);
   if (preset && (!choice || choice===PH.boundRoster?.defaults[C.inkKey])) return preset;
   if (C.smile || p[7]>.14 && p[8]>.31) return 'grin';
   return p[20]>.018 ? 'smile' : p[20]<-.018 ? 'stern' : 'level';
 }
 // 用一条完整的背光面刻下颌。像素不足时，胡茬和胡须只留轮廓。
 function surface(c, C, p, x, y, w, h, f) {
   const skin = C.skin[1], mark = details(C);
   const side = Math.cos(f), back = Math.sin(f);
   const q = PH.boundRoster?.forms?.[C.inkKey];
   c.fillStyle = skin;
   c.fillRect(x, y, w, h);
   c.fillStyle = skinShadow(skin);
   for (let j = 0; j < h; j++) {
     const t = (j + .5) / h;
     const jaw = q ? (100-q[4])*.005 : .13;
     const width = round(w * (.08 + .18 * max(0, t - .22) + jaw * cl((t-.63)*3,0,1)) * (1 + .24 * side));
     if (width) c.fillRect(x + w - width, y + j, width, 1);
   }
   if (back > .35 || mark?.noBeard) return;
   // 特写可见的颧面与须根在小尺寸自动省略，不覆盖已选稿的表情和护具。
   const close = q && h >= 17 && w >= 13;
   const expression = expressionOf(C,p,PH.boundRoster?.traits?.[C.inkKey]?.[0]);
   const kobe = C.inkKey==='kobe' && !!mark, wemby = C.inkKey==='wemby';
   if (close && back < -.35 && !C.mask && !mark?.goggles && !kobe && !wemby && expression!=='smile' && expression!=='grin') {
     const center = x + round(w*(.5+.36*side));
     const radius = round(w*(.27+.003*(q[2]-96)));
     const row = y + round(h*(p[1]+.12));
     c.fillStyle = color(skin, '#ffce99', .23);
     c.fillRect(center-radius, row, max(1, round(w*.13)), 1);
     c.fillStyle = skinShadow(skin);
     c.fillRect(center+radius-round(w*.08), row, max(1, round(w*.13)), 1);
   }
   if (close && C.style === 'bald' && back < -.48) {
     c.fillStyle = color(skin, '#ffd29f', .12);
     c.fillRect(x+round(w*.28), y+round(h*.14), round(w*.16), 2);
     c.fillRect(x+round(w*.24), y+round(h*.14)+1, round(w*.06), 2);
   }
   const beard = mark?.beard || (C.beard === true ? 'full' : C.beard);
   if (kobe && close && back<-.34) {
     // 沿额角和颧面留浅亮部，下巴保留短胡茬的转折。
     const center = x+round(w*(.5+.36*side));
     c.fillStyle = color(skin,'#fab97b',.12);
     c.fillRect(center-round(w*.27),y+round(h*.19),round(w*.15),1);
     c.fillRect(center-round(w*.31),y+round(h*.19)+1,round(w*.10),1);
     c.fillRect(center-round(w*.31),y+round(h*.56),round(w*.14),1);
     c.fillStyle = color(skin,'#32191a',.28);
     c.fillRect(center-round(w*.10),y+h-round(h*.12),round(w*.20),max(1,round(h*.055)));
   }
   if (close && C.face==='youthful' && !beard) {
     // 浅浅带过下巴的转折，嘴边不堆深色胡茬。
     const depth = max(2,round(h*.09));
     c.fillStyle = color(skin, C.hair, .16);
     for (let j=0;j<depth;j++) {
       const cut = round(w*(.30-.10*j/depth));
       c.fillRect(x+cut+round(w*.18*side),y+h-depth+j,w-2*cut,1);
     }
   }
   if (!beard && p[10] < .44) return;
   const light = C.beardFit === 'light';
   c.fillStyle = mark?.beardColor || (light ? PH.shade(skin,.46) :
     color(skin, C.dyed ? '#241921' : C.hair, beard === 'stubble' ? .25 : beard === 'trimmed' ? .5 : .76));
   if (beard === 'goatee' || (!beard && p[10] < .68)) {
     const wrap = C.inkKey === 'shaq' || C.inkKey === 'durant';
     const width = max(1, round(w * (wrap ? .39 : wemby ? .32 : light ? .28 : .24) * (1 - .38 * abs(side))));
     const center = w * (.5 + .32 * side);
     const depth = max(1, light ? Math.ceil(h*.124) : round(h*.16));
     const left = x + round(center - width / 2);
     if (wemby && width>=4 && depth>=3) {
       c.fillRect(left+1,y+h-depth,width-2,1);
       c.fillRect(left,y+h-depth+1,width,depth-2);
     } else c.fillRect(left, y + h - depth, width, max(1,depth-1));
     if (depth >= 2) c.fillRect(left+1, y+h-1, max(1,width-2), 1);
     if (wrap && close) {
       const start = y+round(h*(p[5]-.04)), span = max(1,y+h-depth-start);
       const rim = max(1,round(w*.055));
       c.fillRect(left, start, rim, span);
       c.fillRect(left+width-rim, start, rim, span);
       if (C.inkKey === 'shaq' && width >= 6) {
         c.fillStyle = skinShadow(skin);
         c.fillRect(left+rim, y+h-depth, width-2*rim, max(1,depth-2));
         c.fillStyle = color(skin, C.hair, .66);
         c.fillRect(left+round(width*.29),y+h-depth,round(width*.42),1);
       }
     }
     return;
   }
   const start = ({long:.58, full:.61, boxed:.65, trimmed:.64, stubble:.70})[beard] ?? .73;
   const squareJaw = beard === 'boxed' && C.inkKey === 'lebron';
   const jaw = beard === 'long' || beard === 'full' ? .82 : squareJaw ? .81 : beard==='trimmed' ? .865 : .90;
   for (let j = round(h * start); j < h; j++) {
     const t = (j + .5) / h;
     const edge = squareJaw ? round(w * (t < .73 ? .12 : .18)) :
       round(w * (.07 + .36 * ((t - start) / (1 - start))**1.25));
     if (t >= jaw) c.fillRect(x, y + j, w, 1);
     else {
       c.fillRect(x, y + j, edge, 1);
       c.fillRect(x + w - edge, y + j, edge, 1);
     }
   }
 }
 // 眼型来自脸谱和本人特征。左右眼共用一条视线，远眼按头部转角收短。
 // 每种眼型的可见开口只占一至三行。眉压、上睑和眼距比加大眼白更有效。
 const eyeShape = {
   tmac:'hooded', kobe:'focus', jordan:'focus', shaq:'focus', yao:'narrow',
   garnett:'focus', iverson:'focus', nash:'narrow', luka:'soft', curry:'open',
   kawhi:'hooded', durant:'hooded', lebron:'focus', duncan:'soft', harden:'soft',
   mccain:'open', magicjohnson:'open', edwards:'soft', wemby:'hooded',
 };
 const defaultTraits = [null, 0, 'straight', 0, 0];
 function features(c, C, p, x, y, w, h, f, glance=false) {
   const back = Math.sin(f);
   if (back > .35) return;
   const mark = details(C), skin = C.skin[1], side = Math.cos(f), front = max(0,-back);
   const form = PH.boundRoster?.forms?.[C.inkKey];
   const fitted = p === PH.boundRoster?.fitted?.[C.inkKey] && C.inkKey !== 'lebron';
   const natural = C.brow === 'heavy' || p[3] >= .725 ? 'focus' :
     p[2] < .209 ? 'narrow' : p[3] < .5 || C.brow === 'soft' ? 'soft' :
     p[1] > .477 && p[3] >= .6 ? 'hooded' : 'normal';
   const shape = C.eyes || eyeShape[C.inkKey] || (fitted ? natural : C.brow === 'heavy' ? 'focus' : 'normal');
   const low = shape === 'hooded', narrow = shape === 'narrow', focus = shape === 'focus';
   const sleepy = C.inkKey === 'tmac', strong = C.inkKey === 'lebron';
   const kobe = C.inkKey==='kobe' && !!mark, wemby = C.inkKey==='wemby';
   const small = h < 13 || w < 10, tiny = h < 8 || w < 7;
   const [off,eyfrac,ewfrac,brow,nose,mo,mw] = p;
   const [expression,tilt,tip,fullness,weight] = PH.boundRoster?.traits?.[C.inkKey] || defaultTraits;
   const mouth = expressionOf(C,p,expression);
   const grin = mouth==='grin', warm = grin || mouth==='smile', stern = mouth==='stern';
   const soft = C.face==='youthful', goggles = mark?.goggles;
   const shade = noseInk(skin);
   const lit = color(skin, '#ffd3a5', .30), white = color('#fdf1df',skin,.27);
   const rect = (a,b,W,H,col) => {
     const xx = cl(round(a),0,w-1), yy = cl(round(b),0,h-1);
     c.fillStyle = col;
     c.fillRect(x+xx,y+yy,min(w-xx,max(1,round(W))),min(h-yy,max(1,round(H))));
   };
   // 在像素格上先定眼裂和眉骨。眼白只作眼角的负形，瞳孔不叠加高光。
   const high = h >= 19 && w >= 14;
   const ey = cl(round((h-1) * (eyfrac + (sleepy ? .043 : low ? .015 : grin ? -.013 : 0))), 2, h-3);
   const aperture = sleepy ? .027 : kobe ? .044 : low || narrow ? .039 : shape === 'open' ? .068 :
     focus ? .048 : fitted && shape === 'soft' ? .058 : .053;
   const eyelid = form && !sleepy && !low && !narrow ? form[8] / 1000 : 0;
   const eh = cl(round(h * (aperture + eyelid + (stern || grin && shape!=='open' ? -.008 : 0))), 1, sleepy ? 2 : 3);
   const scale = min(w, h * .96);
   const widthBias = sleepy ? .028 : strong ? -.052 : kobe || wemby ? .015 : low || narrow ? -.008 : -.028;
   const ew = cl(round(scale * (ewfrac + widthBias)), tiny ? 1 : w>=12 ? 3 : 2, max(2,floor(w*.275)));
   const dist = max((ew+1)/2, round(w * .45 * Math.sin(off) * (strong ? 1.12 : 1)));
   const mid = w * (.5 + .37 * side);
   const browInk = color(skin,'#180e17',strong ? .89 : cl(.54 + .34 * (p[21] ?? brow) + weight*.045 - (soft ? .1 : 0),.54,.89));
   const lid = sleepy ? PH.shade(skin,.57) : soft ? color(skin,'#422637',.32) : shade;
   const sclera = color(skin,'#f5dfc2',small ? .34 : sleepy ? .42 : strong || shape==='open' ? .72 : .58);
   const lift = fitted ? cl((.63-brow)*.085, -.016, .016) : 0;
   const arch = high && fitted && form ? form[9] : 0;
   const mood = goggles ? .035 : soft ? .01 : warm ? .023 : stern ? -.022 : kobe ? .012 : wemby ? .03 : 0;
   // 眉峰的上限相对眼线固定，更换发型时不让眉毛跟着发际移动。
   const clearance = grin || goggles ? max(2,ey-round(h*.34)) : sleepy ? 8 : 6;
   const rise = cl(round(h * ((sleepy ? .166 : strong ? .087 : focus ? .103 : low ? .12 : .135) + lift + mood)) + arch, 2, min(8,clearance));
   const by = ey - rise, bh = min(rise-1,max(1,round(h * (strong ? .066 : soft ? .032 : (focus ? .054 : .042)+weight*.015))));
   const half = front > .86 ? dist : dist * front;
   const rim = goggles && w>=9 && back<=.12 ? (mark.round ? color(skin,'#4d3423',.78) : color(skin,'#f4dfb9',high ? .74 : .55)) : null;
   let bridge = -1;
   // 头转向侧面时，下巴、鼻尖、眼眶沿不同半径转动，避免远眼贴在近眼上。
   for (const s of [-1,1]) {
     const far = s*side > 0, vis = front*Math.cos(off) - s*side*Math.sin(off);
     if (far && (vis < .13 || 2*half < ew+.45)) continue;
     const W = far && front < .86 ? max(1,round(ew * cl(vis*1.8,0,1))) : ew;
     const center = mid + s * half - side * w * max(0,.86-front)*.12;
     const ex = cl(round(center-W*.5), 0, w-W);
     const pw = max(1, W<=3 ? 1 : round(W*(sleepy ? .57 : .51)));
     // 比赛远景只有两格眼宽。侧看时两眼同向，正视时保留原来的聚焦。
     const px = cl(round((W-pw)*(.5+.32*side) - (W===2 && front>.85 && !glance ? s*.25 : 0)),0,W-pw);
     const outerLeft = s < 0;
     if (!tiny && !C.mask) {
       const extra = high && (brow > .65 || focus || low || weight===1) ? 1 : 0;
       const bx = ex - (outerLeft ? extra : 0);
       const raised = mouth===(outerLeft?'left':'right') && !small ? 1 : 0;
       if (kobe && W>=3 && rise>=3) {
         // 眉头略低，外侧收尖。眉下有一行肤色，避免眼窝变成整块黑色。
         const n=W+extra, tail=outerLeft?bx:bx+n-1;
         rect(bx+1,by,n-2,1,browInk);
         rect(bx+(outerLeft?1:0),by+1,n-1,1,browInk);
         rect(tail,by+1,1,1,lid);
       } else if (wemby && W>=3) {
         rect(bx,by,W+extra,1,browInk);
         if(high)rect(outerLeft?ex+W-3:ex,by+1,3,1,browInk);
       } else if ((warm || raised) && W>=4 && rise>=3) {
         // 眉峰外移，眼睛上方留白。单侧扬唇时仅挑同侧眉。
         const n = W+extra, r = by-raised;
         rect(bx+1,r,n-2,bh,browInk);
         const end = n>=5 ? 2 : 1;
         rect(bx,r+1,end,1,browInk);
         rect(bx+n-end,r+1,end,1,browInk);
       } else if (warm && W===3 && rise>=3 && !small) {
         rect(bx+(outerLeft?1:0),by,2,1,browInk);
         rect(bx+(outerLeft?0:2),by+1,1,1,browInk);
       } else if (stern && W>=3) {
         const end = max(1,round(W*.46));
         rect(bx+(outerLeft?0:end),by,W+extra-end,bh,browInk);
         rect(outerLeft?ex+W-end:ex,by+1,end,bh,browInk);
       } else if ((sleepy || fitted && (shape === 'soft' || form?.[7] < 0)) && W>=4 && rise>=4) {
         // 麦迪眉峰放松，眉尾下落。眉和上睑之间留肤色，避免读成皱眉。
         rect(bx+(outerLeft?1:0),by,W+extra-1,bh,browInk);
         rect(outerLeft ? bx : bx+W+extra-2,by+1,2,bh,browInk);
       } else {
         rect(bx,by,W+extra,bh,browInk);
         if (strong && W >= 4) {
           rect(outerLeft ? ex+W-2 : ex,by+bh,2,1,browInk);
         } else if (high && W >= 3) {
           if (narrow) rect(outerLeft ? ex : ex+W-1,by+bh,1,1,lid);
           else if (focus || form?.[7] > 0) rect(outerLeft ? ex+W-2 : ex,by+bh,2,1,browInk);
           else rect(outerLeft ? ex-1 : ex+W-1,by+1,2,1,browInk);
         }
       }
     }
     if (kobe && W>=4 && high) {
       rect(ex,ey-1,W,1,lid);
       rect(outerLeft?ex-1:ex+W-2,ey-1,3,1,browInk);
       rect(ex+1,ey+eh,W-2,1,skinShadow(skin));
     } else if (low && W >= 2 && !tiny) {
       // 用有重量的上睑压住眼球，外眼角收尖。缩到比赛尺寸仍留一格瞳孔。
       const depth = min(rise-bh,max(1,round(h*(wemby ? .036 : .055))));
       if (depth>0) rect(ex,ey-depth,W,depth,lid);
       if (W>=4) rect(ex+(outerLeft?1:0),ey-1,W-1,1,browInk);
     } else if (W>=3 && high && !strong) {
       // 眼角倾角由眼睑的折线表达，瞳孔始终在同一行。
       const trim = shape==='open' ? 1 : 0;
       rect(ex+trim,ey-1,W-2*trim,1,lid);
       if (tilt>0) rect(outerLeft?ex-1:ex+W-1,ey-1,2,1,browInk);
       if (tilt<0 && !trim) rect(outerLeft?ex:ex+W-1,ey-1,1,1,skin);
     }
     if (W>1) {
       const trim = sleepy && W>=4 ? 1 : 0;
       rect(ex+(outerLeft?trim:0),ey,W-trim,eh,sclera);
       if (W>=4 && eh>=2 && !strong) rect(outerLeft?ex:ex+W-1,ey+eh-1,1,1,skin);
     }
     if (high && W>=4 && (tilt<0 || stern)) rect(outerLeft?ex:ex+W-1,ey,1,1,lid);
     rect(ex+px,ey,pw,eh,'#21151a');
     if (high && W>=4 && warm) {
       // 笑时颊面抬高，压住下眼角。闭口浅笑的高光较短。
       const arc = grin ? W-1 : max(2,W-2);
       rect(ex+(outerLeft?0:W-arc),ey+eh,arc,1,color(skin,'#a64739',grin ? .36 : .18));
       if (grin) rect(ex+(outerLeft?0:W-arc),ey+eh+1,arc-1,1,lit);
     } else if (high && W>=4 && low) {
       rect(ex+(outerLeft?0:W-2),ey+eh,2,1,skinShadow(skin));
     }
     if (rim && W>=2) {
       // 每片护目镜贴合自己的眼眶。外侧镜腿随转角伸到耳前，眉与镜框分层。
       const pad = high && front>.8 ? 2 : 1;
       const l = ex-pad, r = ex+W-1+pad, top = ey-(high?2:1), bottom = ey+eh+(high?1:0);
       const corner = mark.round && r-l>=6 && bottom-top>=5 ? 2 : 1;
       rect(l+corner,top,r-l+1-2*corner,1,rim);
       rect(l+corner,bottom,r-l+1-2*corner,1,rim);
       if (corner===2) for(const x of [l+1,r-1]) {
         rect(x,top+1,1,1,rim);rect(x,bottom-1,1,1,rim);
       }
       if (l>=0) rect(l,top+corner,1,bottom-top+1-2*corner,rim);
       if (r<w) rect(r,top+corner,1,bottom-top+1-2*corner,rim);
       if (high && (!far || abs(side)<.15)) {
         const temple = round(w*.32*cl((abs(side)-.45)/.55,0,1));
         if (outerLeft && l>temple) rect(temple,ey-1,l-temple,1,rim);
         if (!outerLeft && r<w-1-temple) rect(r+1,ey-1,w-1-r-temple,1,rim);
       }
       if (!outerLeft && bridge>=0 && l>bridge) rect(bridge,ey-(high?1:0),l-bridge,1,rim);
       bridge = r;
     }
   }
   if (C.brow === 'joined' && front > .66 && !small) rect(mid-dist,by,dist*2,1,browInk);
   const nx = cl(round((w-1)*(.5+.45*side)),1,w-2);
   const ny = cl(round((h-1) * (kobe ? .636 : nose)),ey+eh+(tiny?0:1),h-2);
   const nw = tiny ? 1 : cl(round(scale * (form ? form[6]/100 : .14 + .04 * abs(p[11]))),2,7);
   const nl = cl(nx-floor(nw/2),0,w-nw);
   const broad = tip==='broad', rounded = tip==='round', long = tip==='bridge';
   const shadow = skinShadow(skin);
   if (!tiny && ny>ey+eh) {
     const height = min(ny-ey-eh, max(1,round(h*(long ? .144 : rounded || broad ? .065 : .095))));
     const ridge = nx-(side>.3?1:0);
     rect(ridge,ny-height,1,height,lit);
     if (high && front>.58 && height>1) rect(ridge+1,ny-height+(long?0:1),1,height-(long?0:1),shadow);
   }
   if (high && front>.55 && nw>=3) {
     // 鼻梁长短、鼻头亮面和鼻翼切口各自成形，最深的鼻底像素留给打点。
     const end = nl+nw-1;
     if (broad) {
       rect(nl,ny-1,nw,2,shadow);
       rect(nl+1,ny-1,nw-2,1,lit);
       const wing = max(1,floor(nw/3));
       rect(nl,ny,wing,1,shade);
       rect(end-wing+1,ny,wing,1,shade);
     } else if (rounded) {
       rect(nl,ny-1,nw,1,shadow);
       rect(nl+1,ny-1,nw-2,1,lit);
       rect(nl+1,ny,nw-2,1,shade);
     } else {
       rect(nl,ny,nw,1,shade);
       rect(nx,ny,1,1,shadow);
       if (long) rect(nx+1,ny-2,1,2,shade);
       else rect(nl,ny-1,1,1,shadow);
     }
   } else {
     rect(nl,ny,nw,1,shade);
     if (broad && nw>=3 && front>.6) rect(nx,ny,1,1,shadow);
   }
   const mx = w*(.5+.37*side);
   const my = cl(round((h-1)*(strong ? .755 : kobe || wemby ? .763 : mo+(grin ? .012 : 0))),ny+(h>=10?2:1),h-1);
   const span = (strong ? .43 : kobe ? .384 : .34)*mw + (grin ? .135 : warm ? .055 : stern ? -.018 : 0);
   const width = cl(round(w * span*(.54+.46*front)),!tiny && front>.6 && mouth!=='level' ? 4 : 2,w-1);
   const ml = cl(round(mx-width/2),0,w-width);
   const lip = lipInk(skin,p);
   const stache = mark?.stache || (C.beardFit==='light' || kobe || wemby ? 'light' : strong ? 'boxed' :
     high && fitted && (C.inkKey==='durant' || C.beard==='full') ? 'light' : '');
   // 小头像平唇可能只剩三格。鼻底和嘴之间有独立一行时仍保留浅须。
   const fine = C.beardFit==='light' && mouth==='level';
   if (stache && width>=(fine && front>.6 ? 3 : 4) && my-ny>=(fine ? 2 : 3)) {
     const moustache = C.beardFit === 'light' ? PH.shade(skin,.57) :
       stache === 'gold' ? '#aa7436' : color(skin,'#21141a',kobe ? .32 : stache==='light' ? .48 : .72);
     const trim = mouth==='level' ? 0 : 1;
     const row = my - (wemby && high && my-ny>=4 ? 2 : 1);
     rect(ml+trim,row,width-trim*2,1,moustache);
     if (high && width>=6 && my-ny>=4 && ['shaq','durant'].includes(C.inkKey)) {
       rect(ml+1,my-2,width-2,1,moustache);
       rect(ml-1,my,1,1,moustache);
       rect(ml+width,my,1,1,moustache);
     }
     if (high && width>5) rect(mx-.5,row,1,1,skin);
   }
   // 嘴角是唇线两端的台阶，不在直线旁边另加孤立的点。侧脸只画近侧。
   const canTurn = width>=4 && my-ny>=2 && !tiny;
   const bend = canTurn ? (stern && my<h-1 ? 1 : warm || mouth==='left' || mouth==='right' ? -1 : 0) : 0;
   const left = bend && mouth!=='right' && side<.8 ? bend : 0;
   const right = bend && mouth!=='left' && side>-.8 ? bend : 0;
   const step = high && width>=8 ? 2 : 1, a = left ? step : 0, b = right ? step : 0;
   const bottomLip = color(skin,'#b55954',fullness>0 ? .53 : .34);
   if (grin && width>=5 && front>.46 && my+1<h && canTurn) {
     // 露齿只用一块连续的暖白色，保留唇缘，不在嘴角或侧脸留下白点。
     const wide = high && width>=9 && my-ny>=3;
     const inset = wide ? 2 : 1;
     if (wide) {
       rect(ml,my-2,2,1,lip);
       rect(ml+width-2,my-2,2,1,lip);
       rect(ml+1,my-1,width-2,1,lip);
       rect(ml+2,my-1,width-4,1,color(white,skin,.34));
     } else {
       rect(ml,my-1,1,1,lip);
       rect(ml+width-1,my-1,1,1,lip);
     }
     rect(ml+inset-1,my,width-2*inset+2,1,lip);
     rect(ml+inset,my,width-2*inset,1,white);
     rect(ml+inset,my+1,width-2*inset,1,lip);
     if (wide && fullness>=0) rect(ml+3,my+2,width-6,1,bottomLip);
   } else {
     if (left) rect(ml,my+left,a,1,lip);
     if (right) rect(ml+width-b,my+right,b,1,lip);
     rect(ml+a,my,width-a-b,1,lip);
     if (high && width>=5 && my+1<h && fullness>=0) {
       const inset = max(a,b,fullness>0 ? 1 : round(width*.23));
       rect(ml+inset,my+1,width-2*inset,1,bottomLip);
       if (fullness>0 && !stache && width>=7 && my-ny>=3) rect(ml+2,my-1,width-4,1,bottomLip);
     }
   }
   if (C.mask && w>=9 && front>.20) {
     const rim = '#d4e3e3';
     const a = cl(round(mid-w*.41),0,w-2), b = cl(round(mid+w*.41)-1,a+1,w-1);
     const top = max(0,by-1), bottom = min(my-1,ny+1);
     rect(a,top,b-a+1,1,rim);
     rect(a,top,1,ey-top,rim); rect(b,top,1,ey-top,rim);
     if (high && front>.83) {
       rect(a,ey,1,eh,rim); rect(b,ey,1,eh,rim);
     }
     if (bottom>ey+eh && front>.7) {
       rect(a,ey+eh,1,bottom-ey-eh,rim); rect(b,ey+eh,1,bottom-ey-eh,rim);
     }
     if (bottom>ny) rect(a,bottom,b-a+1,1,rim);
   }
 }
 const seam=base=>color(base,'#000000',.095);
 function hairline(p,u){if(p.length<23)return 0;const loc=cl(u,0,1)*6,i=min(5,floor(loc));return p[12+i]+(p[13+i]-p[12+i])*(loc-i)}
 PH.boundInk={of,profile,use,surface,features,seam,skinShadow,noseInk,lipInk,hairline,details,slot:key=>PH.boundRoster&&(choices.get(key)||PH.boundRoster.defaults[key])};
})();
