// Pixel Hoops — 将逐人独立原画的五官参数画回现有头部投影。选择只影响外观。
(function(){
 const PH=window.PH=window.PH||{}, {round,floor,max,min,abs}=Math,cl=(x,a,b)=>max(a,min(b,x)),colors=new Map(),choices=new Map();
 function color(base,to,u){
   const k=base+to+u;if(colors.has(k))return colors.get(k);
   let c='#';for(const i of [1,3,5]){const a=parseInt(base.slice(i,i+2),16),b=parseInt(to.slice(i,i+2),16);c+=round(a+(b-a)*u).toString(16).padStart(2,'0')}colors.set(k,c);return c;
 }
 const marks={"erving":{"beard":"goatee","stache":"joined","pick":"A"},"jordan":{"stache":"light","pick":"C"},"kareem":{"beard":"goatee","stache":"joined","goggles":true,"pick":"C"},"hakeem":{"stache":"joined","pick":"A"},"magicjohnson":{"beard":"goatee","stache":"joined","pick":"A"},"bird":{"stache":"gold","hair":"#c59b3e","noBeard":true,"pick":"A"},"duncan":{"beard":"stubble","pick":"A"},"garnett":{"beard":"goatee","pick":"C"},"kobe":{"beard":"stubble","pick":"A"},"wade":{"beard":"boxed","stache":"light","pick":"A"},"dirk":{"beard":"boxed","beardColor":"#ab783c","hair":"#c49949","pick":"C"},"shaq":{"beard":"goatee","stache":"joined","pick":"A"},"payton":{"beard":"goatee","stache":"joined","pick":"A"},"iverson":{"band":"#20263b","beard":"goatee","stache":"light","pick":"A"},"carter":{"beard":"goatee","stache":"joined","pick":"C"},"stockton":{"hair":"#79593b","pick":"A"},"nash":{"hair":"#5a412f","noBeard":true,"pick":"A"},"rallen":{"band":"#007342","beard":"goatee","stache":"joined","pick":"A"},"ginobili":{"beard":"stubble","pick":"A"},"rodman":{"dyed":["#d6cb4a","#d34e48","#5d9d55","#3c7caa"],"beard":"stubble","pick":"A"},"bwallace":{"band":"#283948","beard":"boxed","stache":"joined","pick":"C"},"rip":{"beard":"goatee","stache":"light","pick":"A"}};
 function details(C){const m=marks[C.inkKey];return m&&of(C)?.[23]===1&&m.pick===(choices.get(C.inkKey)||PH.boundRoster?.defaults[C.inkKey])?m:null}
 function of(C){const key=C.inkKey,v=choices.get(key)||PH.boundRoster?.defaults[key];return v?PH.boundRoster?.variants[key]?.[v]:null}
 function use(key,slot){if(!slot){choices.delete(key);return true}if(!PH.boundRoster?.variants[key]?.[slot])return false;choices.set(key,slot);return true}
 const skinShadow = base => color(base,'#231b19',.18);
 const noseInk = skin => color(skin,'#291323',.43);
 // 保留已经确认的詹姆斯眼距与口鼻位置。无原画的街球角色使用基础比例。
 const neutral = [.49, .475, .218, .55, .65, .79, .76, 0, 0, 0, 0, 0];
 function profile(C) {
   const selected = of(C);
   if (selected || !C.inkKey) return selected;
   return PH.boundRoster?.fitted?.[C.inkKey] || neutral;
 }
 // 用一条完整的背光面刻下颌。像素不足时，胡茬和胡须只留轮廓。
 function surface(c, C, p, x, y, w, h, f) {
   const skin = C.skin[1], mark = details(C);
   const side = Math.cos(f), back = Math.sin(f);
   c.fillStyle = skin;
   c.fillRect(x, y, w, h);
   c.fillStyle = skinShadow(skin);
   for (let j = 0; j < h; j++) {
     const t = (j + .5) / h;
     const width = round(w * (.06 + .22 * max(0, t - .22) + .13 * max(0, t - .66)) * (1 + .24 * side));
     if (width) c.fillRect(x + w - width, y + j, width, 1);
   }
   if (back > .35 || mark?.noBeard) return;
   const beard = mark?.beard || (C.beard === true ? 'full' : C.beard);
   if (!beard && p[10] < .44) return;
   const light = C.beardFit === 'light';
   c.fillStyle = mark?.beardColor || (light ? PH.shade(skin,.46) :
     color(skin, C.dyed ? '#241921' : C.hair, beard === 'stubble' ? .25 : beard === 'trimmed' ? .5 : .76));
   if (beard === 'goatee' || (!beard && p[10] < .68)) {
     const width = max(1, round(w * (light ? .28 : .24) * (1 - .38 * abs(side))));
     const center = w * (.5 + .32 * side);
     const depth = max(1, round(h * (light ? .124 : .129)));
     const left = x + round(center - width / 2);
     c.fillRect(left, y + h - depth, width, max(1,depth-1));
     if (depth >= 2) c.fillRect(left+1, y+h-1, max(1,width-2), 1);
     return;
   }
   const start = ({long:.58, full:.61, boxed:.65, trimmed:.74, stubble:.86})[beard] ?? .73;
   const squareJaw = beard === 'boxed' && C.inkKey === 'lebron';
   const jaw = beard === 'long' || beard === 'full' ? .82 : squareJaw ? .81 : .91;
   for (let j = round(h * start); j < h; j++) {
     const t = (j + .5) / h;
     const edge = squareJaw ? round(w * (t < .73 ? .12 : .18)) : round(w * (.09 + .3 * (t - start) / (1 - start)));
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
 };
 function features(c, C, p, x, y, w, h, f) {
   const back = Math.sin(f);
   if (back > .35) return;
   const mark = details(C), skin = C.skin[1], side = Math.cos(f), front = max(0,-back);
   const fitted = p === PH.boundRoster?.fitted?.[C.inkKey] && C.inkKey !== 'lebron';
   const natural = C.brow === 'heavy' || p[3] >= .725 ? 'focus' :
     p[2] < .209 ? 'narrow' : p[3] < .5 || C.brow === 'soft' ? 'soft' :
     p[1] > .477 && p[3] >= .6 ? 'hooded' : 'normal';
   const shape = C.eyes || eyeShape[C.inkKey] || (fitted ? natural : C.brow === 'heavy' ? 'focus' : 'normal');
   const low = shape === 'hooded', narrow = shape === 'narrow', focus = shape === 'focus';
   const sleepy = C.inkKey === 'tmac', strong = C.inkKey === 'lebron';
   const small = h < 13 || w < 10, tiny = h < 8 || w < 7;
   const [off,eyfrac,ewfrac,brow,nose,mo,mw,teeth,op] = p;
   const shade = noseInk(skin);
   const lit = color(skin, '#ffd3a5', .30), white = color('#fdf1df',skin,.27);
   const rect = (a,b,W,H,col) => {
     const xx = cl(round(a),0,w-1), yy = cl(round(b),0,h-1);
     c.fillStyle = col;
     c.fillRect(x+xx,y+yy,min(w-xx,max(1,round(W))),min(h-yy,max(1,round(H))));
   };
   // 在像素格上先定眼裂和眉骨。眼白只作眼角的负形，瞳孔不叠加高光。
   const high = h >= 19 && w >= 14;
   const ey = cl(round((h-1) * (eyfrac + (sleepy ? .043 : low ? .015 : 0))), 2, h-3);
   const aperture = sleepy ? .027 : low || narrow ? .039 : shape === 'open' ? .068 :
     focus ? .048 : fitted && shape === 'soft' ? .058 : .053;
   const eh = cl(round(h * aperture), 1, sleepy ? 2 : 3);
   const scale = min(w, h * .96);
   const widthBias = sleepy ? .028 : strong ? -.052 : low || narrow ? -.008 : -.028;
   const ew = cl(round(scale * (ewfrac + widthBias)), tiny ? 1 : w>=12 ? 3 : 2, max(2,floor(w*.275)));
   const dist = max((ew+1)/2, round(w * .45 * Math.sin(off) * (strong ? 1.12 : 1)));
   const mid = w * (.5 + .395 * side);
   const browInk = color(skin,'#180e17',strong ? .89 : cl(.54 + .34 * (p[21] ?? brow),.57,.87));
   const lid = sleepy ? PH.shade(skin,.57) : shade;
   const sclera = color(skin,'#f5dfc2',small ? .34 : sleepy ? .42 : strong ? .68 : .58);
   const lift = fitted ? cl((.63-brow)*.085, -.016, .016) : 0;
   const rise = cl(round(h * ((sleepy ? .166 : strong ? .087 : focus ? .103 : low ? .12 : .135) + lift)), 2, sleepy ? 8 : 6);
   const by = ey - rise, bh = min(rise-1,max(1,round(h * (strong ? .066 : focus ? .054 : .042))));
   const half = front > .86 ? dist : dist * front;
   // 头转向侧面时，下巴、鼻尖、眼眶沿不同半径转动，避免远眼贴在近眼上。
   for (const s of [-1,1]) {
     const far = s*side > 0, vis = front*Math.cos(off) - s*side*Math.sin(off);
     if (far && (vis < .13 || 2*half < ew+.45)) continue;
     const W = far && front < .86 ? max(1,round(ew * cl(vis*1.8,0,1))) : ew;
     const center = mid + s * half - side * w * max(0,.86-front)*.12;
     const ex = cl(round(center-W*.5), 0, w-W);
     const pw = max(1, W<=3 ? 1 : round(W*(sleepy ? .57 : .51)));
     const px = cl(round((W-pw)*(.5+.32*side) - (W===2 && front>.85 ? s*.25 : 0)),0,W-pw);
     const outerLeft = s < 0;
     if (!tiny && !C.mask) {
       const extra = high && (brow > .65 || focus || low) ? 1 : 0;
       const bx = ex - (outerLeft ? extra : 0);
       if ((sleepy || fitted && shape === 'soft') && W>=4 && rise>=4) {
         // 麦迪眉峰放松，眉尾下落。眉和上睑之间留肤色，避免读成皱眉。
         rect(bx+(outerLeft?1:0),by,W+extra-1,bh,browInk);
         rect(outerLeft ? bx : bx+W+extra-2,by+1,2,bh,browInk);
       } else {
         rect(bx,by,W+extra,bh,browInk);
         if (strong && W >= 4) {
           rect(outerLeft ? ex+W-2 : ex,by+bh,2,1,browInk);
         } else if (high && W >= 3) {
           if (focus) rect(outerLeft ? ex+W-2 : ex,by+bh,2,1,browInk);
           else rect(outerLeft ? ex-1 : ex+W-1,by+1,2,1,browInk);
         }
       }
     }
     if ((sleepy || fitted && low && high) && W >= 2 && !tiny) {
       // 用有重量的上睑压住眼球，外眼角收尖。缩到比赛尺寸仍留一格瞳孔。
       const depth = min(rise-bh,max(1,round(h*.055)));
       if (depth>0) rect(ex,ey-depth,W,depth,lid);
       if (W>=4) rect(ex+(outerLeft?1:0),ey-1,W-1,1,browInk);
     } else if (W>=3 && high && !strong) rect(ex,ey-1,W,1,lid);
     if (W>1) {
       const trim = sleepy && W>=4 ? 1 : 0;
       rect(ex+(outerLeft?trim:0),ey,W-trim,eh,sclera);
       if (W>=4 && eh>=2 && !strong) rect(outerLeft?ex:ex+W-1,ey+eh-1,1,1,skin);
     }
     rect(ex+px,ey,pw,eh,'#21151a');
   }
   if (C.brow === 'joined' && front > .66 && !small) rect(mid-dist,by,dist*2,1,browInk);
   const nx = cl(round((w-1)*(.5+.45*side)),1,w-2);
   const ny = cl(round((h-1) * nose),ey+eh+(tiny?0:1),h-2);
   const nw = tiny ? 1 : cl(round(scale * (.14 + .04 * abs(p[11]))),2,5);
   const nl = cl(nx-floor(nw/2),0,w-nw);
   if (!tiny && ny>ey+eh) {
     const height = min(ny-ey-eh, max(1,round(h*.096)));
     rect(cl(nx-(side>.3?1:0),0,w-1),ny-height,1,height,lit);
     if (high && front > .58 && height>1) rect(nx+1,ny-height+1,1,height-1,skinShadow(skin));
   }
   rect(nl,ny,nw,1,shade);
   const mx = w*(.5+.37*side);
   const my = cl(round((h-1)*(strong ? .755 : mo)),ny+(h>=10?2:1),h-1);
   const smile = C.smile || (fitted ? teeth>.38 && op>.5 && p[20]>.01 : teeth>.14 && op>.31);
   const width = cl(round(w * ((strong ? .43 : .34)*mw + (smile ? .06 : 0))*(.54+.46*front)),2,w-1);
   const ml = cl(round(mx-width/2),0,w-width);
   const lip = color(skin,'#29131d',.60+.29*(p[22]??.54));
   const stache = mark?.stache || (C.beardFit==='light' ? 'light' : strong ? 'boxed' : '');
   if (stache && width>=4 && my-ny>=3) {
     const moustache = C.beardFit === 'light' ? PH.shade(skin,.57) :
       stache === 'gold' ? '#aa7436' : color(skin,'#21141a',stache==='light'?.48:.72);
     rect(ml,my-1,width,1,moustache);
     if (high && width>5) rect(mx-.5,my-1,1,1,skin);
   }
   rect(ml,my,width,1,lip);
   if (!small && width>=4 && my+1<h) {
     if (smile) {
       rect(ml+1,my+1,width-2,1,white);
       if (high) rect(ml+1,my+2,width-2,1,lip);
     } else if (high) rect(ml+1,my+1,width-2,1,color(skin,'#f6a089',.38));
     if ((smile || p[20]>.018) && my-ny>=2) {
       rect(ml,my-1,1,1,lip); rect(ml+width-1,my-1,1,1,lip);
     }
   }
   if (C.mouthguard && width>=3) rect(ml+width-2,my,2,1,white);
   if ((C.mask || mark?.goggles) && w>=9 && front>.20) {
     const rim = C.mask ? '#d4e3e3' : color(skin,'#dfcfab',.64);
     const a = cl(round(mid-w*.41),0,w-2), b = cl(round(mid+w*.41)-1,a+1,w-1);
     const top = max(0,by-1), bottom = min(my-1, C.mask ? ny+1 : ey+eh+1);
     rect(a,top,b-a+1,1,rim);
     rect(a,top,1,ey-top,rim); rect(b,top,1,ey-top,rim);
     if (high && front>.83) {
       rect(a,ey,1,eh,rim); rect(b,ey,1,eh,rim);
     }
     if (bottom>ey+eh && front>.7) {
       rect(a,ey+eh,1,bottom-ey-eh,rim); rect(b,ey+eh,1,bottom-ey-eh,rim);
     }
     if (C.mask && bottom>ny) rect(a,bottom,b-a+1,1,rim);
     if (mark?.goggles && high && front>.75) {
       rect(a,ey+eh,dist,1,rim); rect(b-dist+1,ey+eh,dist,1,rim);
       rect(round(mid)-1,by+1,2,1,rim);
     }
   }
 }
 const seam=base=>color(base,'#000000',.095);
 function hairline(p,u){if(p.length<23)return 0;const loc=cl(u,0,1)*6,i=min(5,floor(loc));return p[12+i]+(p[13+i]-p[12+i])*(loc-i)}
 PH.boundInk={of,profile,use,surface,features,seam,skinShadow,noseInk,hairline,details,slot:key=>PH.boundRoster&&(choices.get(key)||PH.boundRoster.defaults[key])};
})();