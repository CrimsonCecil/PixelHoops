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
 const skinShadow=base=>color(base,'#231b19',.135);
 function surface(c,C,p,x,y,w,h,f){
   const skin=C.skin[1],tone=skinShadow(skin);c.fillStyle=skin;c.fillRect(x,y,w,h);
   c.fillStyle=tone;const sr=Math.cos(f);
   for(let j=0;j<h;j++){const width=round(w*max(0,((j+.5)/h-.21)*.23)*(1+.20*sr));if(width>0)c.fillRect(x+w-width,y+j,width,1)}
   if(Math.sin(f)>.35)return;
   const mark=details(C);if(mark?.noBeard)return;const beard=mark?.beard||(C.beard===true?'full':C.beard), coverage=p[10];
   if(!beard&&coverage<.44)return;
   const yaw=Math.atan2(sr,-Math.sin(f)),cx=x+round(w*(.5+.45*Math.sin(yaw)));
   c.fillStyle=mark?.beardColor||color(skin,C.dyed?'#282020':C.hair,beard==='stubble'?.23:beard==='trimmed'?.48:.65);
   if(beard==='goatee'||(!beard&&coverage<.68)){const width=max(1,round(w*(.15+.12*coverage)*(1-.48*abs(sr))));c.fillRect(cx-floor(width/2),y+round(h*.84),width,max(1,round(h*.12)));return}
   const start=cl((beard==='long'?.61:beard==='full'?.65:beard==='boxed'?.69:beard==='trimmed'?.77:.85)+(.32-coverage)*.065,.59,.87);
   for(let j=floor(h*start);j<h;j++){const z=(j+.5)/h;const side=round(w*cl((z-start)/(1-start)*.44+.05,0,.5));
      if(z>=(beard==='long'?.82:.93)){c.fillRect(x,y+j,w,1)}else if(side>0){c.fillRect(x,y+j,side,1);c.fillRect(x+w-side,y+j,side,1)}}
 }
 function features(c,C,p,x,y,w,h,f){
   const back=Math.sin(f),mark=details(C);if(back>.35)return;
   const [off,eyfrac,ewfrac,brow,nose,mo,mw,teeth,op]=p,yaw=Math.atan2(Math.cos(f),-back),side=Math.sin(yaw),front=max(0,Math.cos(yaw)),near=front>=.86,skin=C.skin[1];
   const center=a=>w*(.5+.45*Math.sin(a)),cx=center(yaw);
   const rect=(a,b,W,H,col)=>{const xx=cl(round(a),0,w-1),yy=cl(round(b),0,h-1);c.fillStyle=col;c.fillRect(x+xx,y+yy,min(w-xx,max(1,round(W))),min(h-yy,max(1,round(H))))};
   const ey=cl(round(h*eyfrac),round(h*.42),round(h*.53)),eh=max(1,round(h*(C.eyes==='open'?.096:C.eyes==='hooded'?.070:.078))),ew=max(w>=11?3:2,round(w*(ewfrac+.045)));
   const gap=max(2,round(h*(.117+.044*brow))),by=ey-gap,bh=min(gap-1,max(1,round(h*(.044+.016*brow))));
   const dark=color(skin,'#211419',cl(.47+.43*(p[21]??.62),.55,.84)),wh=color('#fbecd9',skin,.18),dist=max(2,round(w*.45*Math.cos(near?0:yaw)*Math.sin(off)));
   for(const s of [-1,1]){const a=yaw+s*off,vis=Math.cos(a);if(vis<.26)continue;
     const W=near?ew:max(2,round(ew*min(1,vis*1.12))),ex=cl(round((near?cx+s*dist:center(a))-W*.5),0,w-W);
     if(!C.mask)rect(ex,by,W,bh,dark);
     rect(ex,ey,W,eh,wh);const pw=max(1,min(W-1,round(W*.46))),px=cl(round((W-pw)*(.48+.23*side)),0,W-pw);rect(ex+px,ey,pw,eh,'#21151a');
   }
   if(C.brow==='joined'&&front>.65&&w>=9)rect(cx-w*off*.44,by,w*off*.88,1,dark);
   const u=max(1,round(h*.065)),sw=max(1,round(w*.058)),ny=cl(round(h*nose),ey+eh+1,h-3),nw=max(2,round(w*(.155+abs(p[11])*.055))),nh=max(2,round(h*(.102+.15*(nose-.57))));
   const mid=cl(round(cx),1,w-2),nLeft=cl(mid-floor(nw/2),0,w-nw),ridge=cl(mid+((near?p[11]<0:side<0)?0:-1),0,w-2);
   rect(ridge,ny-nh+1,sw,nh,color(skin,'#f2d4af',.30));rect(nLeft,ny,nw,u,color(skin,'#24151a',.52));
   const W=min(w-1,max(w>=13?3:2,round(w*cl(mw*.45,.20,.48)*(.45+.55*front)))),xx=cl(round(cx-W/2),0,w-W);
   const my=cl(max(ny+u+1,round(h*mo)),ey+2,h-2),mh=max(1,round(h*(.048+.038*op)));
   rect(xx,my,W,mh,color(skin,'#31161d',.48+.42*(p[22]??.55)));
   // A single connected mouth, including raised corners or a wider opening present in the portrait.
   const rim=color(skin,'#31161d',.48+.42*(p[22]??.55)),arc=round(h*(p[20]||0)),opened=teeth>.12&&op>.31&&W>=4;
   if(W>=4 && arc>0){rect(xx,my-min(2,arc),1,mh+min(2,arc),rim);rect(xx+W-1,my-min(2,arc),1,mh+min(2,arc),rim)}
   if(opened){const depth=max(1,min(round(h*.09),round(h*(.035+.10*op))));rect(xx+1,my+mh,W-2,depth,rim);}

   if(W>=3&&my+mh<h)rect(xx+1,my+mh,W-2,max(1,round(h*(teeth>.12?.066:.043))),teeth>.12?wh:color(skin,'#edae91',.35));
   if(mark?.stache && my-ny-u>=2 && W>=4){
      const lighter=mark.stache==='light',beardInk=mark.stache==='gold'?'#ac823b':color(skin,'#211713',lighter?.45:.66);
      rect(xx+(lighter?1:0),my-2,W-(lighter?2:0),1,beardInk);
   }
   if(C.mouthguard)rect(xx+W*.64,my+mh,max(1,round(W*.35)),1,'#f4ede0');
   if(C.mask){const t='#d4e3e3';rect(.08*w,.36*h,.84*w,1,t);rect(.08*w,.36*h,1,.32*h,t);rect(.84*w,.36*h,1,.32*h,t);rect(.08*w,.68*h,.84*w,1,t);rect(cx,.49*h,1,.18*h,t)}
   else if(mark?.goggles&&w>=12&&front>.24){const rim=color(skin,'#c1aa89',.59);rect(cx-w*.37,by-1,w*.74,1,rim);rect(cx-w*.37,by,1,max(2,ey+eh-by),rim);rect(cx+w*.36,by,1,max(2,ey+eh-by),rim)}
 }
 const seam=base=>color(base,'#000000',.095);
 function hairline(p,u){if(p.length<23)return 0;const loc=cl(u,0,1)*6,i=min(5,floor(loc));return p[12+i]+(p[13+i]-p[12+i])*(loc-i)}
 PH.boundInk={of,use,surface,features,seam,skinShadow,hairline,details,slot:key=>PH.boundRoster&&(choices.get(key)||PH.boundRoster.defaults[key])};
})();