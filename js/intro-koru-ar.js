initRiverWatchIntro = function(){
    const intro=document.getElementById("intro");
    if(!intro||intro.classList.contains("rw-intro-v2"))return;
    intro.classList.remove("koru-intro","intro-screen");intro.classList.add("rw-intro-v2","rw-voyage-intro");
    intro.innerHTML=`
      <div class="rw-intro-shell">
        <div class="rw-voyage-header">
          <div class="rw-voyage-brand" data-rw-no-translate>
            <img src="icons/koru-mark.svg" alt=""><div><h1>RiverWatch</h1><p>RV KORU <span>·</span> v2.0 <a class="rw-version-link" href="./legacy/v1.2/index.html">Classic v1.2</a></p></div>
          </div>
          <div class="rw-intro-langs" role="group" aria-label="Language" data-rw-no-translate>
            <button type="button" data-rw-lang="en" aria-label="English">EN</button><button type="button" data-rw-lang="ko" aria-label="한국어">KR</button>
          </div>
        </div>
        <div class="rw-intro-hero" aria-hidden="true"><div class="rw-intro-art rw-static-art"></div></div>
        <div class="rw-voyage-bottom">
          <div id="bootMonitor" class="rw-intro-boot" aria-live="polite" data-state="initializing">
            <div class="rw-intro-boot-label">BOOT SEQUENCE</div>
            <div id="bootStepInit" class="rw-intro-step active rw-init-step"><span class="boot-mark">●</span><span class="rw-intro-step-label">INITIALIZING</span><i class="rw-intro-status" aria-hidden="true"></i></div>
            <div id="bootStepCore" class="rw-intro-step pending"><span class="boot-mark">●</span><span class="rw-intro-step-label">SYNCING CORE DATA</span><i class="rw-intro-status" aria-hidden="true"></i></div>
            <div id="bootStepLogbook" class="rw-intro-step pending"><span class="boot-mark">●</span><span class="rw-intro-step-label">SYNCING LOGBOOK</span><i class="rw-intro-status" aria-hidden="true"></i></div>
            <div id="bootStepReady" class="rw-intro-step pending"><span class="boot-mark">●</span><span class="rw-intro-step-label">BRIDGE READY</span><i class="rw-intro-status" aria-hidden="true"></i></div>
            <div id="bootFailureText" class="rw-intro-failure hidden">SYNC FAILED</div>
            <button id="bootRetryBtn" class="rw-intro-retry" type="button" onclick="retryBoot()" disabled aria-disabled="true">↻ RETRY</button>
          </div>
          <button id="enterBridgeBtn" class="rw-intro-enter" type="button" onclick="showDashboard()" disabled><span>ENTER BRIDGE</span><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12h14m-6-6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        </div>
      </div>`;
    const css=document.createElement("style");
    css.textContent=`
#intro.rw-voyage-intro{display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;position:relative!important;box-sizing:border-box!important;min-height:0!important;height:auto!important;padding:8px!important;overflow:visible!important;text-align:left;color:#e4f3f6;background:#07131e!important;font-family:Arial,Helvetica,sans-serif}
#intro.rw-voyage-intro.hidden{display:none!important}
#intro.rw-voyage-intro::before,#intro.rw-voyage-intro::after{display:none!important}
#intro.rw-voyage-intro .rw-intro-shell{display:flex;flex-direction:column;width:min(100%,580px);min-width:0;max-width:100%;height:clamp(565px,calc(100vh - 70px),850px);height:clamp(565px,calc(100dvh - 70px),850px);overflow:hidden;isolation:isolate;background:#091923;border:1px solid #2e4c5c;border-radius:12px;box-shadow:0 10px 32px #03080d55;box-sizing:border-box}
#intro.rw-voyage-intro .rw-voyage-header{display:flex;align-items:center;justify-content:space-between;gap:7px;padding:12px 14px;flex:none;background:linear-gradient(120deg,#0e2634,#081821);border-bottom:1px solid #2a4e5d}
#intro.rw-voyage-intro .rw-voyage-brand{display:flex;align-items:center;gap:8px;min-width:0}
#intro.rw-voyage-intro .rw-voyage-brand img{width:37px;height:37px;object-fit:contain;flex:none;margin:0}
#intro.rw-voyage-intro .rw-voyage-brand h1{margin:0;padding:0;font:750 clamp(19px,5.5vw,25px)/1.05 Arial,Helvetica,sans-serif;letter-spacing:-.035em;color:#e8f6fa;white-space:nowrap}
#intro.rw-voyage-intro .rw-voyage-brand p{margin:3px 0 0;padding:0;font-size:10px;line-height:1.15;color:#8eb3c1;white-space:nowrap;letter-spacing:.025em}
#intro.rw-voyage-intro .rw-voyage-brand p span{color:#4b8493}
#intro.rw-voyage-intro .rw-version-link{font-size:9px;margin-left:4px;color:#8eafbb}
#intro.rw-voyage-intro .rw-intro-langs{display:flex;align-items:center;gap:2px;border:1px solid #345260;border-radius:5px;background:#102430;padding:2px;flex:none}
#intro.rw-voyage-intro .rw-intro-langs button{background:none;border:0;border-radius:3px;color:#8da7b5;min-width:27px;height:25px;padding:0 4px!important;margin:0!important;font:750 10px/1 Arial,sans-serif;box-shadow:none;cursor:pointer}
#intro.rw-voyage-intro .rw-intro-langs button[aria-pressed=true]{color:#7ee1e9;background:#224454}
#intro.rw-voyage-intro .rw-intro-hero{position:relative;display:block;flex:1 1 auto;min-height:160px;width:100%;overflow:hidden;background:radial-gradient(ellipse at center,#12354a,#06111b);border-bottom:1px solid #2e5867}
#intro.rw-voyage-intro .rw-intro-art{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none}
#intro.rw-voyage-intro .rw-voyage-bottom{flex:none;padding:10px 13px 12px;background:linear-gradient(180deg,#0b202c,#081821);display:flex;flex-direction:column;gap:9px}
#intro.rw-voyage-intro .rw-intro-boot{padding:0;margin:0;text-align:left}
#intro.rw-voyage-intro .rw-intro-boot-label{font:700 10px/1.2 Arial,sans-serif;color:#8bb7c6;letter-spacing:.12em;display:flex;align-items:center;gap:10px;margin:0 0 5px}
#intro.rw-voyage-intro .rw-intro-boot-label::after{content:"";height:1px;background:#2d4d5c;flex:1}
#intro.rw-voyage-intro .rw-intro-step{display:grid;grid-template-columns:17px minmax(0,1fr) minmax(23px,28%);gap:9px;align-items:center;min-height:24px;font:650 11px/1.1 Arial,sans-serif;color:#718b9c;letter-spacing:.035em}
#intro.rw-voyage-intro .rw-intro-step-label{overflow-wrap:anywhere}
#intro.rw-voyage-intro .rw-intro-step .boot-mark{display:flex!important;align-items:center;justify-content:center;width:15px;height:15px;border-radius:50%;border:1px solid #425e70;color:#5c7e8e;font:700 9px/1 system-ui;margin:0;animation:none!important}
#intro.rw-voyage-intro .rw-intro-step.active{color:#b0eff4}
#intro.rw-voyage-intro .rw-intro-step.active .boot-mark{border-color:#6ce2e9;color:#6ce2e9}
#intro.rw-voyage-intro .rw-intro-step.done{color:#d7eaed}
#intro.rw-voyage-intro .rw-intro-step.done .boot-mark{background:#72dce4;color:#082a35;border-color:#72dce4}
#intro.rw-voyage-intro .rw-intro-step.failed{color:#ffb39b}
#intro.rw-voyage-intro .rw-intro-step.failed .boot-mark{border-color:#df937c;color:#ffad97}
#intro.rw-voyage-intro .rw-intro-meter{display:block;width:100%;height:2px;background:#254451;overflow:hidden;position:relative}
#intro.rw-voyage-intro .rw-intro-meter::after{content:"";position:absolute;inset:0;transform:scaleX(0);transform-origin:left;background:#64d8e5}
#intro.rw-voyage-intro .rw-intro-step.done .rw-intro-meter::after{transform:scaleX(1);background:#73cfd1;transition:transform .3s ease}
#intro.rw-voyage-intro .rw-intro-step.active .rw-intro-meter::after{transform:translateX(70%) scaleX(.25)}
#intro.rw-voyage-intro .rw-intro-step.failed .rw-intro-meter::after{transform:scaleX(1);background:#e99180}
#intro.rw-voyage-intro .rw-intro-failure{font-size:11px;color:#ffb39b;font-weight:700;text-align:center;margin:4px 0}
#intro.rw-voyage-intro .rw-intro-retry{display:block;width:100%;font:700 12px Arial,sans-serif;color:#ffc7ad;background:#28232a;border:1px solid #86524b;border-radius:5px;padding:7px!important;margin:4px 0!important;cursor:pointer}
#intro.rw-voyage-intro .rw-intro-retry:disabled{display:none!important}
#intro.rw-voyage-intro .rw-intro-enter{display:flex!important;align-items:center;justify-content:center;gap:12px;position:relative;margin:0!important;padding:0 14px!important;width:100%;min-height:46px;height:46px;border:1px solid #6ce4ec;border-radius:7px;background:linear-gradient(180deg,#1a4453,#0b2936);box-shadow:inset 0 0 15px #36c7cf18;color:#dcfaff;font:800 14px/1 Arial,sans-serif;letter-spacing:.12em;cursor:pointer}
#intro.rw-voyage-intro .rw-intro-enter:not(:disabled){box-shadow:0 0 13px #44cce825,inset 0 0 16px #44cce81a}
#intro.rw-voyage-intro .rw-intro-enter:disabled{background:#0d202c;border-color:#3b5667;color:#648290;box-shadow:none;cursor:wait}
#intro.rw-voyage-intro .rw-intro-enter svg{width:20px;height:20px;flex:none}
#intro.rw-voyage-intro button:focus-visible{outline:2px solid #9cebf1;outline-offset:2px}
@media(max-width:640px) and (min-height:460px){
 #intro.rw-voyage-intro{--rw-auth-footer:0px;box-sizing:border-box!important;height:calc(100vh - var(--rw-auth-footer))!important;height:calc(100dvh - var(--rw-auth-footer))!important;padding:max(5px,env(safe-area-inset-top)) max(5px,env(safe-area-inset-right)) 5px max(5px,env(safe-area-inset-left))!important;overflow:hidden!important}
 body:not([data-rw-locked]) #intro.rw-voyage-intro{--rw-auth-footer:calc(50px + env(safe-area-inset-bottom))}
 #intro.rw-voyage-intro .rw-intro-shell{height:100%;max-height:100%;overflow:auto;overscroll-behavior:contain;border-radius:9px}
 #intro.rw-voyage-intro .rw-voyage-header{padding:8px 10px}
 #intro.rw-voyage-intro .rw-voyage-brand img{width:33px;height:33px}
 #intro.rw-voyage-intro .rw-voyage-bottom{padding:8px 10px 9px;gap:7px}
 #intro.rw-voyage-intro .rw-intro-step{min-height:22px;font-size:10px}
 #intro.rw-voyage-intro .rw-intro-enter{min-height:44px;height:44px;position:sticky;bottom:0}
}
@media(max-width:640px) and (min-height:460px) and (max-height:560px){
 #intro.rw-voyage-intro .rw-intro-hero{min-height:125px}
 #intro.rw-voyage-intro .rw-voyage-header{padding:6px 8px}
 #intro.rw-voyage-intro .rw-voyage-bottom{padding:6px 8px;gap:5px}
 #intro.rw-voyage-intro .rw-intro-step{min-height:19px}
}
@media(max-width:340px){#intro.rw-voyage-intro .rw-version-link{font-size:8px;margin-left:2px}#intro.rw-voyage-intro .rw-voyage-brand img{width:28px;height:28px}#intro.rw-voyage-intro .rw-voyage-brand{gap:5px}}
@media(prefers-reduced-motion:reduce){#intro.rw-voyage-intro .rw-intro-meter::after{transition:none!important}}
`;
    css.textContent+=`
#intro.rw-voyage-intro{--rw-auth-footer:0px;height:100vh!important;height:calc(100dvh - var(--rw-auth-footer))!important;min-height:0!important;max-height:100dvh!important;padding:max(4px,env(safe-area-inset-top)) max(4px,env(safe-area-inset-right)) max(4px,env(safe-area-inset-bottom)) max(4px,env(safe-area-inset-left))!important;overflow:hidden!important;background:#03131e!important}
body:not([data-rw-locked]) #intro.rw-voyage-intro{--rw-auth-footer:0px}
body:has(#intro.rw-voyage-intro:not(.hidden)):not([data-rw-auth-stage="login"]){overflow:hidden}
body:has(#intro.rw-voyage-intro:not(.hidden)) #rwAuthBar{display:none!important}
#intro.rw-voyage-intro .rw-intro-shell{height:100%;max-height:900px;width:min(100%,580px);overflow:hidden;flex:1 1 auto;min-height:0;background:#041622;border-radius:8px}
#intro.rw-voyage-intro .rw-voyage-header{padding:5px 10px;border-bottom:1px solid #387987;background:#061b26;min-height:42px;box-sizing:border-box}
#intro.rw-voyage-intro .rw-voyage-brand img{width:28px;height:28px}
#intro.rw-voyage-intro .rw-voyage-brand h1{font-size:clamp(16px,4.8vw,22px)}
#intro.rw-voyage-intro .rw-voyage-brand p{font-size:9px;margin-top:2px}
#intro.rw-voyage-intro .rw-version-link{min-height:17px;padding:1px 4px;font-size:9px}
#intro.rw-voyage-intro .rw-intro-hero{flex:1 1 0;min-height:0!important;container-type:size;position:relative;background:radial-gradient(ellipse at 60% 50%,#0b3245,#03131e);border-bottom:1px solid #387987}
#intro.rw-voyage-intro .rw-intro-hero{background:#020e17}
#intro.rw-voyage-intro .rw-static-art{position:absolute;inset:auto;left:50%;top:50%;transform:translate(-50%,-50%);width:100%;width:min(100%,77cqh);height:auto;aspect-ratio:2/3;background:center/100% 100% no-repeat url("./assets/koru-ar.webp")}

#intro.rw-voyage-intro .rw-voyage-bottom{padding:5px 9px 7px;gap:5px;background:#061c28;border-top:1px solid #2c5967}
#intro.rw-voyage-intro .rw-intro-boot{position:relative;padding:5px 8px 4px;border:1px solid #326777;border-radius:5px;background:#041822}
#intro.rw-voyage-intro .rw-intro-boot-label{min-height:14px;margin:0 0 3px;font-size:10px}
#intro.rw-voyage-intro .rw-intro-boot-label::after{margin-right:98px}
#intro.rw-voyage-intro .rw-intro-step{grid-template-columns:15px minmax(0,1fr) minmax(40px,25%);gap:5px;min-height:19px;font-size:10px;letter-spacing:.025em}
#intro.rw-voyage-intro .rw-init-step{position:absolute;top:4px;right:8px;display:flex;justify-content:flex-end;min-height:14px}
#intro.rw-voyage-intro .rw-init-step .rw-intro-step-label{font-size:9px}
#intro.rw-voyage-intro .rw-init-step .rw-intro-status{display:none}
#intro.rw-voyage-intro .rw-intro-status{font:700 10px/1.2 monospace;text-align:right;font-style:normal;color:#829ba8}
#intro.rw-voyage-intro .rw-intro-status::after{content:"WAIT"}
#intro.rw-voyage-intro .rw-intro-step.done .rw-intro-status::after{content:"READY";color:#6ce2e9}
#intro.rw-voyage-intro .rw-intro-step.active .rw-intro-status::after{content:"SYNCING";color:#ffbd76}
#intro.rw-voyage-intro .rw-intro-step.failed .rw-intro-status::after{content:"FAILED";color:#ff9886}
html[lang=ko] #intro.rw-voyage-intro .rw-intro-status::after{content:"대기"}
html[lang=ko] #intro.rw-voyage-intro .rw-intro-step.done .rw-intro-status::after{content:"완료"}
html[lang=ko] #intro.rw-voyage-intro .rw-intro-step.active .rw-intro-status::after{content:"동기화"}
html[lang=ko] #intro.rw-voyage-intro .rw-intro-step.failed .rw-intro-status::after{content:"실패"}
#intro.rw-voyage-intro .rw-intro-enter{height:44px;min-height:44px;position:relative;bottom:auto;font-size:14px;letter-spacing:.13em}
#intro.rw-voyage-intro .rw-intro-enter svg{display:none}
#intro.rw-voyage-intro .rw-intro-retry{padding:4px!important;margin:2px 0!important}
@media(max-height:500px){#intro.rw-voyage-intro .rw-intro-shell{max-height:100%}#intro.rw-voyage-intro .rw-intro-step{min-height:15px;font-size:9px}#intro.rw-voyage-intro .rw-intro-boot{padding:3px 6px}#intro.rw-voyage-intro .rw-voyage-bottom{padding:3px 5px;gap:3px}}
`;
    document.head.append(css);
    intro.querySelectorAll("[data-rw-lang]").forEach(b=>b.addEventListener("click",()=>rwSetLanguage(b.dataset.rwLang)));
    const frame=intro.querySelector(".rw-intro-hero");
    const screen=frame.firstElementChild;
    screen.setAttribute("data-rw-no-translate","");
    screen.innerHTML='<canvas style="display:block;width:100%;height:100%"></canvas>';
    const canvas=screen.firstElementChild,c=canvas.getContext('2d');
    if(!c)return;
    // Anchors are registered to the 1024 x 1536 studio plate.
    const hull=new Path2D('M89 1140 L102 935 148 859 212 802 409 727 423 697 444 681 479 625 518 602 590 582 600 582 602 562 616 562 620 581 710 596 727 632 794 610 855 614 949 632 956 709 933 766 805 854 580 977 362 1051 Z');
    let seed=3917;
    function random(){seed=seed*16807%2147483647;return seed/2147483647}
    const nodes=[],edges=[];
    // Irregular connected samples, with a tighter pitch across the glazing.
    for(let y=560;y<1150;y+=22){
      for(let x=85;x<960;x+=y<746?22:32){
        const u=x+random()*16,v=y+random()*18;
        if(!c.isPointInPath(hull,u,v))continue;
        const p={x:u,y:v,r:random(),at:u+.27*(v-850)};
        for(let j=nodes.length-1;j>=0;j--){
          const q=nodes[j];if(v-q.y>58)break;
          if(Math.hypot(u-q.x,v-q.y)<(y<746?36:46))edges.push([q,p,random()]);
        }
        nodes.push(p);
      }
    }
    const modules=[
      [210,916,269,398,'BOW','선수'],[376,804,425,360,'FOREDECK','전방 갑판'],
      [585,673,588,327,'BRIDGE','조타실'],[852,633,803,356,'AFT DECK','후방 갑판']
    ];
    const clamp=x=>Math.max(0,Math.min(1,x));
    function line(x,y,u,v,color,width=2){
      c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke()
    }
    function dot(x,y,r,color,ring=false){
      c.beginPath();c.arc(x,y,r,0,Math.PI*2);
      if(ring){c.lineWidth=2;c.strokeStyle=color;c.stroke()}else{c.fillStyle=color;c.fill()}
    }
    // A spherical graph with sparse interior relays and fixed 3D neighbours.
    const tau=2*Math.PI,points=[],links=[];
    for(let i=0;i<210;i++){
      const y=1-2*((i%176)+.5)/176,a=i*2.39996+random()*.14;
      const r=i<176?.95+.05*random():.34+.38*random(),s=Math.sqrt(1-y*y);
      const p={x:r*s*Math.cos(a),y:r*y,z:r*s*Math.sin(a)};
      for(const q of points){
        const d=Math.hypot(q.x-p.x,q.y-p.y,q.z-p.z);
        if(d<(i<176?.342:.50))links.push([p,q,random()]);
      }
      points.push(p)
    }
    function halo(x,y,r,center,edge){
      const g=c.createRadialGradient(x,y,0,x,y,r);
      g.addColorStop(0,center);g.addColorStop(1,edge);
      c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r)
    }
    function core(x,y,t){
      c.save();c.translate(x,y);
      halo(0,0,178,'#0beaff73','#00adff00');
      dot(0,0,113,'#00142bdd');
      c.globalCompositeOperation='lighter';
      const yaw=t*.49,pitch=.32*Math.sin(t*.65)+.23;
      for(const p of points){
        const u=p.x*Math.cos(yaw)+p.z*Math.sin(yaw),v=p.z*Math.cos(yaw)-p.x*Math.sin(yaw);
        const z=v*Math.cos(pitch)+p.y*Math.sin(pitch),scale=110/(1-.18*z);
        p.u=u*scale;p.v=(p.y*Math.cos(pitch)-v*Math.sin(pitch))*scale;
        p.light=.5+.5*z;p.spark=Math.max(0,Math.cos(t*3.1-p.y*5-p.x*2))**12
      }
      for(const [p,q,b] of links){
        c.globalAlpha=.10+.43*p.light+.25*p.spark;
        line(p.u,p.v,q.u,q.v,'#27a5ef',.96+p.light);
        if(b>.934){
          const a=(t*.95+b*124)%1;
          dot(p.u+(q.u-p.u)*a,p.v+(q.v-p.v)*a,2.1,'#bcffff')
        }
      }
      for(const p of points){
        c.globalAlpha=.26+.74*p.light;
        if(p.spark>.35)dot(p.u,p.v,9,'#279bff58');
        dot(p.u,p.v,1.4+1.6*p.light+1.7*p.spark,'#98efff')
      }
      c.globalAlpha=.74;
      halo(0,0,47+7*Math.sin(t*3),'#52ecff9c','#166bff00');
      dot(0,0,113,'#6cdfff',1);
      c.rotate(-.32);
      for(let i=0;i<2;i++){
        c.beginPath();c.ellipse(0,0,142,41,0,t*.68+i*Math.PI,t*.68+i*Math.PI+2.44);
        c.strokeStyle='#69e8ff';c.lineWidth=1.6;c.stroke()
      }
      c.restore()
    }
    const patches=[
      'M102 935L148 859 334 881 230 952 140 972Z',
      'M278 827L410 765 500 772 389 834Z',
      'M445 681L479 625 494 644 591 645 714 607 738 660 681 677 563 711 465 700Z',
      'M818 620L846 610 885 615 885 638 849 656 818 649Z'
    ].map(d=>new Path2D(d));
    function draw(t){
      const i=Math.floor(t/4)%4,u=t%4;
      const [x,y,bx,by,en,kr]=modules[i],ko=document.documentElement.lang==='ko';
      const cx=215+9*Math.sin(t*.53),cy=602+15*Math.sin(t*.96);
      const a=clamp(u/.45)*clamp((4-u)/.55),pulse=t%1;
      const cyan='#78edff',amber='#ffb569';
      c.clearRect(0,0,1024,1536);
      c.textAlign='center';c.fillStyle='#d8f5ff';c.font='600 43px Arial';c.fillText('R V   K O R U',512,165);
      line(155,150,306,150,'#4b929f');line(718,150,869,150,'#4b929f');
      c.save();c.globalAlpha=a;
      const sx=bx-56*Math.cos(u*1.57);
      halo(sx,by,90,'#19caff6b','#00caff00');
      line(sx,277,sx,454,cyan,2);
      dot(bx,by,6,amber);dot(bx,by,15,amber,true);
      c.save();c.clip(patches[i]);c.fillStyle='#ff8a204a';c.fill(patches[i]);
      for(const [p,q] of edges)line(p.x,p.y,q.x,q.y,'#ffbc6cba',2);
      for(const p of nodes)dot(p.x,p.y,3,'#fff0c1');
      c.restore();c.strokeStyle=amber;c.lineWidth=2.5;c.stroke(patches[i]);
      const ang=Math.atan2(y-cy,x-cx),dx=-Math.sin(ang)*45,dy=Math.cos(ang)*45;
      const beam=c.createLinearGradient(cx,cy,x,y);
      beam.addColorStop(0,'#50eaff90');beam.addColorStop(1,'#50eaff0d');
      c.fillStyle=beam;c.beginPath();c.moveTo(cx,cy);c.lineTo(x-dx,y-dy);c.lineTo(x+dx,y+dy);c.fill();
      c.globalCompositeOperation='lighter';
      const shift=Math.sin(t*3)*.81;
      line(cx,cy,x+dx*shift,y+dy*shift,'#4cdfffc0',2.5);
      line(cx,cy,x,y,'#afffff',1.6);
      for(let k=0;k<3;k++){
        const f=(t*.88+k/3)%1;
        halo(cx+(x-cx)*f,cy+(y-cy)*f,10,'#8dfaff','#14aaff00')
      }
      c.globalCompositeOperation='source-over';
      dot(x,y,6,amber);dot(x,y,14,amber,true);c.globalAlpha=a*(1-pulse);dot(x,y,17+pulse*27,amber,true);c.globalAlpha=a;
      line(x,y,572,1171,amber,1.8);line(572,1171,925,1171,amber,1.8);
      c.fillStyle='#03141ef0';c.fillRect(572,1173,353,66);c.textAlign='right';c.fillStyle=amber;
      c.font='600 30px monospace';c.fillText('0'+(i+1)+' / '+(ko?kr:en),905,1216);
      c.restore();
      core(cx,cy,t);
      c.fillStyle='#04141cc9';c.fillRect(0,1340,1024,100);
      c.textAlign='left';c.fillStyle=cyan;c.font='600 28px monospace';
      c.fillText(ko?'AI 코어':'AI CORE',66,1400);
      for(let n=0;n<42;n++){
        const a=n/42,amp=6+32*Math.exp(-Math.pow((a-((t%4)/4)) * 9,2));
        const h=amp*(.38+.62*Math.abs(Math.sin(t*2.4+n*1.9)));
        line(503+n*11,1390-h,503+n*11,1390+h,cyan,4)
      }
    }
    let raf=0,last=null,time=0;
    const visible=()=>!document.hidden&&!intro.classList.contains('hidden')&&document.body.dataset.rwAuthStage!=='login'&&frame.clientHeight>0;
    function tick(now){
      raf=0;if(!visible()){last=null;return}
      if(last===null||now-last>=39){
        if(last!==null)time+=Math.min(.12,(now-last)/1000);
        last=now;draw(time);
      }
      raf=requestAnimationFrame(tick);
    }
    function sync(){
      if(!visible()){cancelAnimationFrame(raf);raf=0;last=null}
      else if(!raf)raf=requestAnimationFrame(tick);
    }
    function size(){
      const k=Math.min(1,Math.max(.4,screen.clientWidth*(devicePixelRatio||1)/1024));
      canvas.width=Math.round(1024*k);canvas.height=Math.round(1536*k);
      c.setTransform(canvas.width/1024,0,0,canvas.height/1536,0,0);sync();
    }
    const watcher=new MutationObserver(sync);
    watcher.observe(intro,{attributes:true,attributeFilter:['class','hidden']});
    watcher.observe(document.body,{attributes:true,attributeFilter:['data-rw-auth-stage','data-rw-locked']});
    new ResizeObserver(size).observe(screen);
    document.addEventListener('visibilitychange',sync);
    window.addEventListener('pageshow',sync);
    rwIntroAnimation={size,sync};size();
};
