// 经理人变阵分镜。只负责表现与结束通知，不推进比赛，也不消耗比赛随机数。
(function () {
  const PH = window.PH;
  let current = null;
  // 同一构图、两套发型和五官，镜面朝向对方。深色墨线与块面高光均在 256 格中绘制。
  const young = `
    <path fill="#090d21" d="M53 133 38 109 49 111 28 76 42 77 24 49 51 55 37 31 64 42 59 16 84 28 79 7 104 18 137 2 133 14 174 4 166 19 202 17 195 31 223 32 202 53 188 60 194 36 159 60 168 39 133 65 142 44 110 62 97 86 87 116 76 100 62 98Z"/>
    <path fill="#293861" d="M47 55 80 64 62 33 97 54 85 25 114 42 107 27 129 14 121 31 158 13 140 35 182 24 177 34 211 35 179 45 188 31 147 50 158 35 121 53 130 38 101 65 81 83 85 98 65 80Z"/>
    <path fill="var(--mc-glint)" d="M27 51 62 58 40 33 74 50 62 18 88 33 82 10 104 20 135 5 122 20 105 26 94 21 99 42 74 29 84 56 57 44 72 65Z M145 15 171 6 155 20 188 19 160 26 164 19 135 30Z"/>
    <path fill="#0c1025" d="M103 68 126 51 114 76 138 60 111 91Z M159 56 169 40 162 72Z"/>`;
  const veteran = `
    <path fill="#100e20" d="M50 137 28 83 39 88 26 55 44 62 39 29 63 38 84 13 145 8 184 16 199 30 189 65 172 48 133 43 117 58 97 51 94 107 75 111 62 102Z"/>
    <path fill="#fee7d0" d="M51 105 37 82 50 87 34 59 54 70 44 37 65 47 84 21 146 12 180 21 194 32 188 54 170 39 129 35 113 52 92 43 88 95 73 92Z"/>
    <path fill="#ba8e87" d="M51 105 38 84 53 90 42 67 59 80 54 48 74 67 80 47 98 35 127 26 108 47 89 42 90 104 82 114 66 96Z"/>
    <path fill="#fff" d="M36 60 57 72 45 38 67 46 83 19 147 11 178 19 126 20 90 27 76 51 55 46 64 70Z"/>`;
  function coach(red) {
    return `<svg class="mc-coach" aria-hidden="true" viewBox="0 0 256 256" fill="#0b0d1c">
      <path d="M0 256 6 216 28 201 56 191 67 165 83 153 141 169 159 207 208 228 226 256Z"/>
      <path fill="#24315c" d="M6 256 9 221 27 210 48 206 39 235 63 256Z M58 191 68 175 82 209 127 256 88 256 49 220 66 217 52 211Z M149 208 183 221 173 229 199 236 209 256 166 256Z"/>
      <path fill="var(--mc-glint)" d="M6 256 7 218 33 204 53 199 22 219Z M55 198 68 170 59 200 84 223 50 206Z M174 220 202 229 220 256 195 236Z"/>
      <path fill="#fff7dc" d="M66 171 83 153 147 197 165 256 139 256 99 227Z"/>
      <path fill="var(--mc-base)" d="M119 221 141 212 152 222 147 235 160 256 141 256 134 237Z"/>
      <path d="M69 168 86 118 157 175 146 217 123 228Z"/>
      <path fill="var(--mc-shadow)" d="M76 165 86 140 144 188 139 212 125 220 99 201Z"/>
      <path d="M85 131 144 194 141 213 115 198 92 178 118 189 90 159Z"/>
      <path d="M52 98 75 91 91 41 132 25 186 32 197 68 195 84 205 95 201 112 222 137 202 145 203 163 198 170 195 189 182 207 161 209 122 198 87 165 75 151 62 148 49 132 42 110Z"/>
      <path fill="var(--mc-face)" d="M58 103 85 100 96 48 137 31 180 36 191 68 188 86 198 99 195 113 213 135 194 141 197 161 191 167 189 185 179 200 162 202 125 191 91 160 78 145 64 142 54 130 48 113Z"/>
      <path fill="var(--mc-shadow)" d="M52 116 59 105 82 110 102 55 130 43 120 74 109 91 129 114 103 126 130 141 139 173 168 190 187 184 179 200 161 202 125 191 88 159 73 138 65 141Z M154 111 179 95 170 120 192 137 197 156 167 143 150 144 170 134Z"/>
      <path fill="var(--mc-light)" d="M139 59 175 40 187 72 184 89 171 96 175 78Z M123 122 158 119 133 132Z M187 120 199 121 211 134 196 131Z M171 184 187 184 177 196 167 194Z"/>
      ${red?veteran:young}
      <path d="M56 111 67 106 84 122 75 120 80 136 68 132 67 119Z M92 128 108 108 98 124 107 128 103 138Z"/>
      <path fill="#fffeef" d="M116 88 161 99 156 109 139 112 126 105Z M184 102 199 92 198 107 188 108Z"/>
      <path d="M108 76 132 79 164 95 174 90 163 103 122 92 107 82 119 84Z M179 96 203 79 203 89 182 102Z M118 92 133 109 157 109 138 116 125 107Z M179 102 192 128 176 116 170 104Z M213 135 191 144 174 135 188 136Z M130 136 144 137 137 142Z"/>
      <path d="M144 94 156 98 154 105 148 108 142 104Z M189 97 199 94 199 105 195 109 190 106Z"/>
      <path fill="#fff" d="M151 99h3v3h-3zM196 98h2v3h-2z"/>
      <path d="M134 147 171 144 197 143 201 158 195 178 173 176 151 164Z"/>
      <path fill="#bd344d" d="M153 159 171 155 185 160 194 172 173 170Z"/>
      <path fill="#fffbe3" d="M145 149 190 147 196 153 177 153 155 156Z M165 169 188 170 193 166 192 174 178 173Z"/>
      <path d="M152 174 170 181 163 183Z M100 145 122 164 107 145 124 158 120 171Z"/>
      ${red?`<path fill="none" stroke="#0b0d1c" stroke-width="5" d="M73 97 109 98 115 119 156 121 166 100 109 98 M166 101 181 100 187 114 203 110 206 91 180 98"/>
        <path fill="#fff2db" d="M120 102 135 102 117 116Z M124 118 144 102 139 110 131 118Z M134 143 161 132 178 140 192 137 203 145 170 143 137 154 126 166Z M134 176 161 189 187 183 192 191 179 207 157 205Z"/>
        <path d="M123 63 148 67 172 63 154 71Z M138 74 170 70 162 75Z M113 124 131 130 119 130Z"/>`:
        '<path fill="#efffff" d="M111 105 115 118 110 122 107 117Z M120 134 128 143 127 151Z"/>'}
      <path fill="var(--mc-glint)" d="M48 123 62 142 76 147 87 163 64 151Z M161 207 181 201 192 183 192 192 181 206 170 208Z"/>
    </svg>`;
  }

  // 确定性分镜线，隔开角色轮廓和赛场。
  function rays() {
    let d = '';
    for (let i=0;i<42;i++) {
      const y=(i*97)%320, end=80+(i*73)%328;
      d+='M0 '+y+' L'+end+' '+(y+(160-y)*end/760)+' V'+(y+(160-y)*end/760+1)+' L0 '+(y+2+i%5)+'Z';
    }
    return `<svg class="mc-speed" viewBox="0 0 640 320" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>`;
  }
  function panel(event) {
    const red=event.side===1, pl=PH.game.ARCH[event.key];
    const section=document.createElement('section');
    section.className='mc-panel'; section.dataset.side=red?'1':'0';
    section.innerHTML=`<div class="mc-ink">${rays()}${coach(red)}<div class="mc-stripes"></div></div>
      <div class="mc-words"><span class="mc-tag">${red?'对手':'我方'}变阵</span><strong></strong>
        <div class="mc-play">${pl?'<canvas width="32" height="32" aria-hidden="true"></canvas>':''}<span></span></div>
      </div>`;
    const title=section.querySelector('strong'), sub=section.querySelector('.mc-play span');
    title.textContent=event.title;
    sub.textContent=event.detail;
    title.style.setProperty('--mc-len',Math.max(4,Array.from(title.textContent).length));
    sub.style.setProperty('--mc-len',Math.max(8,Array.from(sub.textContent).length));
    if (pl) window.__portrait(section.querySelector('canvas'),event.key,+red);
    return section;
  }
  function stop() {
    if (!current) return;
    clearTimeout(current.impact); clearTimeout(current.end);
    current.layer.remove(); current=null;
  }
  function skip() {
    if (!current) return;
    const {done} = current;
    stop(); done();
  }
  function show(events,done) {
    stop();
    const list=events.slice(0,2).sort((a,b)=>a.side-b.side);
    if (!list.length) { done(); return; }
    const layer=document.createElement('div');
    layer.id='gm-cutin'; layer.setAttribute('role','status');
    layer.innerHTML='<div class="mc-strip"></div>';
    const strip=layer.firstElementChild;
    for (const item of list) strip.append(panel(item));
    if (list.length===2) {
      layer.classList.add('mc-duel');
      const spark=document.createElement('div');
      spark.className='mc-bolt'; spark.setAttribute('aria-hidden','true');
      strip.append(spark);
    }
    layer.onclick=e=>{ e.stopPropagation(); if (current?.layer===layer) skip(); };
    document.getElementById('stage').append(layer);
    const reduced=window.matchMedia('(prefers-reduced-motion:reduce)').matches;
    current={layer,done,end:setTimeout(skip,1450)};
    if (reduced) PH.audio.play('draftTurn');
    else {
      PH.audio.play('swoosh');
      current.impact=setTimeout(()=>PH.audio.play('drawImpact'),172);
    }
  }
  PH.managerCutin={show,stop,skip,get active(){return !!current;}};
})();
