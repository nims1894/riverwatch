/* RiverWatch voyage preview: isolated, offline procedural WebGL2 scene.
   No calls to the portfolio, market, authentication or data services. */
(() => {
"use strict";
const originalInit=initRiverWatchIntro;
const TAU=Math.PI*2, clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t;
const smooth=t=>{t=clamp(t);return t*t*(3-2*t)}, ease=t=>{t=clamp(t);return t*t*t*(10+t*(-15+6*t))};
const hash=(x,z)=>{let n=Math.imul(x|0,374761393)+Math.imul(z|0,668265263)|0;n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295};
function noise(x,z){let i=Math.floor(x),j=Math.floor(z),a=smooth(x-i),b=smooth(z-j);return mix(mix(hash(i,j),hash(i+1,j),a),mix(hash(i,j+1),hash(i+1,j+1),a),b)}
const WX=610,Z0=-250,Z1=2850,MAPW=320,MAPH=800,STEP=5.5,RADIUS=320,SCAN_T=2.5,SCAN_LIFE=7.5,SPEED=RADIUS/SCAN_LIFE;
const sleep=()=>new Promise(r=>setTimeout(r,0));
const main=z=>70*Math.sin(z*.0054+.2)+35*Math.sin(z*.0105-1.1)+8*Math.sin(z*.0181+.9);
const width=z=>78+20*Math.sin(z*.007+1.3)+10*Math.sin(z*.015+2);
const branches=[{a:90,b:580,s:-1,w:32,d:143},{a:380,b:970,s:1,w:37,d:152},{a:940,b:1420,s:-1,w:28,d:128},{a:1190,b:1880,s:1,w:39,d:172},{a:1750,b:2300,s:-1,w:35,d:153},{a:2130,b:2600,s:1,w:42,d:166}];
function branchAt(b,z){const t=clamp((z-b.a)/(b.b-b.a));return main(z)+b.s*b.d*1.77*Math.pow(Math.sin(Math.PI*t),1.25)}
function route(z){let x=main(z);for(let n=0;n<branches.length;n++){const b=branches[n];if(n%2===0&&z>b.a&&z<b.b)x=branchAt(b,z)}return x}
function channels(z){let a=[[main(z),width(z), (main(z+1)-main(z-1))/2]];
 for(const b of branches)if(z>b.a-20&&z<b.b+20){a.push([branchAt(b,z),b.w*1.44*(.62+.38*Math.sin(Math.PI*clamp((z-b.a)/(b.b-b.a)))),(branchAt(b,z+1)-branchAt(b,z-1))/2])}
 return a;
}
const islands=[];
for(let i=0;i<44;i++){const z=100+i*54+hash(i,62)*34,x=main(z)+(i%2?1:-1)*(width(z)*(.60+hash(i,7)*.30)), rx=9+hash(i,5)*13,rz=11+hash(i,8)*23;
 if(Array.from({length:9},(_,k)=>z-rz+k*rz/4).every(zz=>Math.abs(x-route(zz))>rx+17))islands.push({x,z,rx,rz,h:5+hash(i,9)*12,id:"OBS-"+String(i+1).padStart(3,"0")})}
function surface(x,z,c=channels(z)){
 let dist=1e4, nearest=c[0],sum=0,weights=0;for(const k of c){let d=Math.abs(x-k[0])-k[1];if(d<dist){dist=d;nearest=k}let w=Math.exp(-Math.abs(x-k[0])/(k[1]*.85+1));sum+=w*k[2];weights+=w}
 const shore=5*(noise(x*.028,z*.027)-.5)+2*(noise(x*.093,z*.084)-.5);dist+=shore;
 const coast=2520+72*Math.sin(x*.007)+23*Math.sin(x*.017);
 if(z>coast){dist=Math.min(dist,-(z-coast)*.8-3)}
 let h=-3-Math.min(5,Math.max(0,-dist)*.1),obs=0;
 if(dist>0){const ridge=Math.pow(noise(x*.007+15,z*.0065),1.5),mount=Math.pow(1-Math.abs(noise(x*.011,z*.013)*2-1),2);
 const detail=noise(x*.035,z*.032)*.55+noise(x*.074,z*.068)*.30+noise(x*.14,z*.13)*.15;
 const foothill=1-Math.exp(-dist/145);
 h=Math.max(.03, Math.min(1,dist/8)*1.7+foothill*(12+105*ridge+55*mount+28*detail)+Math.max(0,dist-100)*(.14+.16*noise(x*.004,z*.004)));
 h*=1-.70*smooth((z-(coast-120))/120)}
 for(const a of islands){if(Math.abs(z-a.z)>a.rz*1.4||Math.abs(x-a.x)>a.rx*1.4)continue;
   const q=Math.hypot((x-a.x)/a.rx,(z-a.z)/a.rz)+.12*(noise(x*.12,z*.13)-.5);
   if(q<1.12){let ht=(1-q)*a.h*1.8; if(ht>h){h=ht;obs=q<1.04?1:0}}}
 const flowX=weights>0?sum/weights:nearest[2],norm=Math.hypot(flowX,1);
 return [h,flowX/norm,1/norm,obs];
}
const vs=`#version 300 es
 precision highp float;precision highp int;
 layout(location=0) in vec3 pos;layout(location=1) in vec3 normal;layout(location=2) in vec3 info;layout(location=3) in vec3 bary;
 uniform mat4 vp;uniform mat4 model;uniform int kind;
 out vec3 P;out vec3 N;out vec3 I;out vec3 B;
 void main(){vec4 w=model*vec4(pos,1.);P=w.xyz;N=mat3(model)*normal;I=info;B=bary;gl_Position=vp*w;}`;
const fs=`#version 300 es
 precision highp float;precision highp int;
 in vec3 P;in vec3 N;in vec3 I;in vec3 B;
 uniform int kind;uniform vec3 eye;uniform float t;uniform float digital;uniform float climate;uniform vec3 rings[3];uniform sampler2D survey;
 out vec4 color;
 float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
 float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1.)),f.x),f.y);}
 float fb(vec2 p){return n(p)*.57+n(p*2.13+6.)*.27+n(p*4.19)*.12;}
 float contour(float h,float gap){float q=abs(fract(h/gap+.5)-.5);float aa=fwidth(h/gap);return (1.-smoothstep(.014,.075+min(.1,aa),q))*(1.-smoothstep(.30,1.10,aa));}
 vec3 mesh(vec2 p){
    vec2 g=p/3.1;g+=vec2(n(g*.43)-.5,n(g*.55+13.)-.5)*1.13;
    vec2 s=fract(g);float d=min(min(s.x,1.-s.x),min(s.y,1.-s.y));d=min(d,abs(s.x+s.y-1.)*.707);
    float ln=1.-smoothstep(.009,.047+min(.04,fwidth(g.x)*.3),d);
    float node=1.-smoothstep(.017,.085,length(min(s,1.-s)));
    float facet=hash(floor(g)+vec2(step(1.,s.x+s.y),0.));
    float fade=1.-smoothstep(.26,1.35,fwidth(g.x)+fwidth(g.y));return vec3(ln*fade,node*fade,facet);
 }
 void main(){
   vec3 L=normalize(vec3(-.45,.84,-.31)),norm=normalize(N);
   float sun=max(0.,dot(norm,L)),distanceEye=length(P-eye);
   vec3 base;
   if(kind==1){
     float edge=min(B.x,min(B.y,B.z));
     float line=1.-smoothstep(.003,.018+min(.1,fwidth(edge)*.9),edge);
     float dotv=1.-smoothstep(.018,.09,1.-max(B.x,max(B.y,B.z)));
     vec3 physical=I*(.50+1.02*sun)+vec3(.075,.11,.13)*pow(1.-abs(dot(norm,normalize(eye-P))),3.);
     vec3 twin=I*.26+vec3(.065,.24,.35)*(sun+.35)+vec3(.10,.54,.70)*line*.39+vec3(.42,.83,.95)*dotv*.55;
     color=vec4(mix(physical,twin,digital),1.);return;
   }
   vec2 p=P.xz;
   float k=texture(survey,vec2((p.x+610.)/1220.,(p.y+250.)/3100.)).r;
   float known=smoothstep(.05,.8,k);
   float wave=0.;
   for(int i=0;i<3;i++){float r=rings[i].z;if(r>0.){float d=abs(length(p-rings[i].xy)-r);float a=(1.-smoothstep(250.,320.,r));wave=max(wave,a*(exp(-d*d*.95)*.70+exp(-d*d*.085)*.11));}}
   float m=digital*known;float grain=fb(p*.051);
   float regional=n(p*.0025+vec2(t*.001,-t*.0006));float storm=smoothstep(.55,.86,regional);
   if(I.x<-.01){
      vec2 f=normalize(I.yz+vec2(.0001,.0001));vec2 drift=p-f*t*1.65;vec2 q=vec2(drift.x*.080,drift.y*.028);q.x+=fb(drift*.011)*2.4;
      float w=fb(q);float w2=fb(q*2.15+vec2(3.,1.));
      float ripple=pow(clamp(w*.68+w2*.42,0.,1.),3.);
      float rid=1.-abs(n(q*vec2(1.8,.8)+vec2(4.,2.))*2.-1.);float stream=pow(clamp(rid,0.,1.),9.)*smoothstep(.22,.66,w2);
      float crest=smoothstep(.62,.84,w2)*smoothstep(.38,.7,w);
      base=mix(vec3(.021,.125,.195),vec3(.037,.32,.43),w*.65+ripple*.45);
      base+=vec3(.035,.25,.29)*(crest*.57+stream*.27+ripple*.29);
      float fine=fb(q*4.8+vec2(fb(drift*.09)*1.2,0.));base+=vec3(.025,.14,.19)*smoothstep(.55,.88,fine)*(.66+storm*.33);
      base+=vec3(.02,.14,.18)*pow(max(dot(normalize(vec3(.1,1.,.12)),normalize(eye-P)),0.),11.);
      base+=m*vec3(.025,.25,.31)*(stream*.66+crest*.25);
   }else{
      float altitude=smoothstep(6.,115.,P.y);
      float facing=.26+.74*sun;
      vec3 rock=mix(vec3(.052,.107,.142),vec3(.21,.35,.41),altitude);
      rock*=.71+grain*.34;
      float snow=smoothstep(111.,172.,P.y)*smoothstep(.60,.85,regional)*grain;rock=mix(rock,vec3(.32,.40,.45),snow*.37);
      base=rock*facing+vec3(.006,.021,.026);
      float shore=exp(-P.y*.28);
      base+=vec3(.035,.29,.34)*shore*.82;
      base+=vec3(.12,.44,.49)*contour(P.y*(.89+.23*n(p*.011))+grain*1.1,4.5)*(.06+.10*sun);
      vec3 g=mesh(p+vec2(P.y*.68,P.y*.53));
      vec3 data=vec3(.027,.095,.122)+vec3(.03,.31,.40)*g.x*.52+vec3(.29,.74,.86)*g.y*.65+vec3(.020,.10,.14)*g.z;
      data+=vec3(.065,.21,.23)*contour(P.y,3.6)*.38;
      data*=.72+.42*sun;
      // Obstacle geometry remains the same surface; only its classification material changes.
      float hazard=smoothstep(.28,.7,I.z);
      if(hazard>.01)data=mix(data,vec3(.16,.075,.025)+vec3(.92,.45,.10)*(g.x*.59+g.y*.67),hazard);
      base=mix(base,data,m*.92);
   }
   base+=vec3(.08,.55,.67)*wave*(.30+.70*digital);
   float fog=1.-exp(-distanceEye*(.00040+.00015*climate+.00024*storm));
   fog+=(1.-known)*digital*smoothstep(90.,450.,distanceEye)*.24*(1.-smoothstep(50.,200.,eye.y));
   float lightning=exp(-pow((fract(t/19.+.17)-.42)*19.,2.))*storm*smoothstep(120.,500.,distanceEye);base+=vec3(.055,.075,.095)*lightning;
   vec3 mist=vec3(.025,.102,.145)+vec3(.015,.025,.032)*climate;
   base=mix(base,mist,clamp(fog,0.,.97));
   color=vec4(base,1.);
 }`;
const lineVS=`#version 300 es
 precision highp float;precision highp int;layout(location=0) in vec3 p; layout(location=1) in vec4 c; uniform mat4 vp;out vec4 C;
 void main(){gl_Position=vp*vec4(p,1.);C=c;}`;
const lineFS=`#version 300 es
 precision highp float;precision highp int;in vec4 C;out vec4 color;void main(){color=C;}`;
const identity=()=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
function perspective(fov,a,near,far){let f=1/Math.tan(fov/2),d=near-far;return new Float32Array([f/a,0,0,0,0,f,0,0,0,0,(far+near)/d,-1,0,0,2*far*near/d,0])}
const sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=a=>{let l=Math.hypot(...a)||1;return a.map(x=>x/l)};
function view(eye,target){let z=unit(sub(eye,target)),x=unit(cross([0,1,0],z)),y=cross(z,x);return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1])}
function mul(a,b){let c=new Float32Array(16);for(let i=0;i<4;i++)for(let j=0;j<4;j++)for(let k=0;k<4;k++)c[i*4+j]+=a[k*4+j]*b[i*4+k];return c}
function proj(v,p,w,h){let x=v[0]*p[0]+v[4]*p[1]+v[8]*p[2]+v[12],y=v[1]*p[0]+v[5]*p[1]+v[9]*p[2]+v[13],q=v[3]*p[0]+v[7]*p[1]+v[11]*p[2]+v[15];return q>.1?[(x/q*.5+.5)*w,(.5-y/q*.5)*h,q]:null}
function program(gl,v,f){let vs=gl.createShader(gl.VERTEX_SHADER),fs=gl.createShader(gl.FRAGMENT_SHADER);gl.shaderSource(vs,v);gl.compileShader(vs);if(!gl.getShaderParameter(vs,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(vs));gl.shaderSource(fs,f);gl.compileShader(fs);if(!gl.getShaderParameter(fs,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(fs));let p=gl.createProgram();gl.attachShader(p,vs);gl.attachShader(p,fs);gl.linkProgram(p);gl.deleteShader(vs);gl.deleteShader(fs);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p}
function meshBuffer(gl,arr,idx){let va=gl.createVertexArray(),b=gl.createBuffer();gl.bindVertexArray(va);gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,arr,gl.STATIC_DRAW);
 for(let i=0;i<4;i++){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,3,gl.FLOAT,false,48,i*12)}
 let eb;if(idx){eb=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,eb);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,idx,gl.STATIC_DRAW)}
 gl.bindVertexArray(null);return {va,n:idx?idx.length:arr.length/12,index:!!idx}}
async function makeTerrain(gl,cancel){
 const nx=Math.ceil(2*WX/STEP)+1,nz=Math.ceil((Z1-Z0)/STEP)+1,dx=2*WX/(nx-1),dz=(Z1-Z0)/(nz-1),count=nx*nz;
 const heights=new Float32Array(count*4);
 for(let j=0;j<nz;j++){let z=Z0+j*dz,c=channels(z);for(let i=0;i<nx;i++){let a=surface(-WX+i*dx,z,c);heights.set(a,(j*nx+i)*4)}
 if(j%20===0){await sleep();if(cancel())throw Error("suspended")}}
 const data=new Float32Array(count*12),idx=new Uint32Array((nx-1)*(nz-1)*6);let o=0;
 const H=(i,j)=>Math.max(0,heights[(clamp(j,0,nz-1)*nx+clamp(i,0,nx-1))*4]);
 // 12 components: world position, interpolated normal, height/flow/obstacle, unused barycentrics.
 for(let j=0;j<nz;j++){for(let i=0;i<nx;i++){let a=(j*nx+i)*4,h=heights[a],n=unit([H(i-1,j)-H(i+1,j),2*dx,H(i,j-1)-H(i,j+1)]),p=(j*nx+i)*12;
 data.set([-WX+i*dx,Math.max(0,h),Z0+j*dz,...n,h,heights[a+1],h<0?heights[a+2]:heights[a+3],0,0,0],p);
 if(i<nx-1&&j<nz-1){let k=j*nx+i;idx.set([k,k+nx,k+1,k+1,k+nx,k+nx+1],o);o+=6}}
 if(j%32===0){await sleep();if(cancel())throw Error("suspended")}}
 const mesh=meshBuffer(gl,data,idx);mesh.height=(x,z)=>{let i=clamp(Math.round((x+WX)/dx),0,nx-1),j=clamp(Math.round((z-Z0)/dz),0,nz-1);return heights[(j*nx+i)*4]};return mesh;
}
function makeShip(gl){
 let a=[];
 const tri=(v1,v2,v3,c)=>{let n=unit(cross(sub(v2,v1),sub(v3,v1)));if(n[1]<-.8)n=n.map(q=>-q);a.push(...v1,...n,...c,1,0,0,...v2,...n,...c,0,1,0,...v3,...n,...c,0,0,1)};
 const quad=(p,q,r,s,c,split=1)=>{for(let i=0;i<split;i++)for(let j=0;j<split;j++){let pt=(u,v)=>p.map((k,d)=>mix(mix(k,q[d],u),mix(s[d],r[d],u),v));let x=i/split,y=j/split,e=(i+1)/split,f=(j+1)/split;tri(pt(x,y),pt(e,y),pt(e,f),c);tri(pt(x,y),pt(e,f),pt(x,f),c)}};
 const dark=[.09,.12,.15],edge=[.13,.17,.20],deck=[.18,.21,.23],glass=[.027,.075,.095],roof=[.14,.18,.2],trim=[.05,.45,.51];
 // C: broad, low, faceted blunt monohull with integrated wheelhouse.
 const stations=[[-4.7,.88,.52],[-3.8,1.55,.65],[.2,1.60,.72],[2.65,1.42,.74],[4.2,.79,.68],[4.9,.22,.58]];
 const ring=(s)=>{let [z,w,h]=s;return [[-w*.64,-.38,z],[-w*.98,.02,z],[-w,h,z],[w,h,z],[w*.98,.02,z],[w*.64,-.38,z]]};
 for(let i=0;i<stations.length-1;i++){let p=ring(stations[i]),q=ring(stations[i+1]);for(let j=0;j<5;j++)quad(p[j],q[j],q[j+1],p[j+1],j===2?deck:(j===1||j===3?edge:dark),j===2?3:2);}
 let rear=ring(stations[0]),front=ring(stations.at(-1));for(let i=1;i<5;i++){tri(rear[0],rear[i],rear[i+1],dark);tri(front[0],front[i+1],front[i],edge)}
 function cabin(z0,z1,w0,w1,y0,y1,c,top){let b=[[-w0,y0,z0],[w0,y0,z0],[w1,y0,z1],[-w1,y0,z1]],u=[[-w0*.78,y1,z0+.31],[w0*.78,y1,z0+.31],[w1*.76,y1,z1-.39],[-w1*.76,y1,z1-.39]];
 for(let j=0;j<4;j++)quad(b[j],b[(j+1)%4],u[(j+1)%4],u[j],c,2);quad(u[0],u[1],u[2],u[3],top,3)}
 cabin(-2.15,1.75,1.27,1.13,.7,1.17,edge,deck);cabin(-1.88,1.40,1.06,.98,1.17,1.84,glass,roof);cabin(-1.72,1.28,1.06,.97,1.84,1.97,roof,roof);
 // flush hatch, sensor head, and signature restrained teal navigation light.
 cabin(-3.5,-2.7,.56,.56,.65,.85,edge,deck);cabin(-.79,-.51,.16,.16,1.97,2.27,edge,roof);
 for(let side of [-1,1])quad([side*.81,.38,4.12],[side*1.04,.40,3.84],[side*1.04,.48,3.84],[side*.81,.46,4.12],trim);
 return meshBuffer(gl,new Float32Array(a));
}
function readState(){
 try{let o=JSON.parse(localStorage.getItem("rw-voyage-3d-v1")||"null");if(o&&Number.isFinite(o.z)&&o.z>70&&o.z<2480&&[-1,1].includes(o.dir))return o}catch(e){}return {z:150,dir:1};
}
function makeSimulation(){
 const stored=readState(),state={z:stored.z,dir:stored.dir,x:route(stored.z),heading:Math.atan2((route(stored.z+.5)-route(stored.z-.5))*stored.dir,stored.dir),time:0,phase:0,pulses:[],survey:new Uint8Array(MAPW*MAPH),lastScan:-SCAN_T,lastSave:0,turn:null,trail:[]};
 // Persist only the compact exploration chart, not investment information.
 try{if(stored.cover){let b=atob(stored.cover);if(b.length===state.survey.length)for(let i=0;i<b.length;i++)state.survey[i]=b.charCodeAt(i)}}catch(e){}
 function mark(p,rad){let x0=Math.max(0,Math.floor((p.x-rad+WX)/(2*WX)*MAPW)),x1=Math.min(MAPW-1,Math.ceil((p.x+rad+WX)/(2*WX)*MAPW)),y0=Math.max(0,Math.floor((p.z-rad-Z0)/(Z1-Z0)*MAPH)),y1=Math.min(MAPH-1,Math.ceil((p.z+rad-Z0)/(Z1-Z0)*MAPH));
 for(let y=y0;y<=y1;y++){let zz=Z0+(y+.5)/MAPH*(Z1-Z0)-p.z,rr=rad*rad-zz*zz;if(rr<0)continue;let half=Math.sqrt(rr),l=Math.max(x0,Math.floor((p.x-half+WX)/(2*WX)*MAPW)),r=Math.min(x1,Math.ceil((p.x+half+WX)/(2*WX)*MAPW));for(let x=l;x<=r;x++)if(!state.survey[y*MAPW+x])state.survey[y*MAPW+x]=90}
 }
 state.known=(x,z)=>{let i=Math.floor((x+WX)/(2*WX)*MAPW),j=Math.floor((z-Z0)/(Z1-Z0)*MAPH);return i>=0&&i<MAPW&&j>=0&&j<MAPH?state.survey[j*MAPW+i]/255:0};
 state.save=()=>{try{let chunks=[];for(let i=0;i<state.survey.length;i+=8192)chunks.push(String.fromCharCode(...state.survey.subarray(i,i+8192)));localStorage.setItem("rw-voyage-3d-v1",JSON.stringify({z:state.z,dir:state.dir,cover:btoa(chunks.join(""))}))}catch(e){}};
 state.step=dt=>{state.time+=dt;state.phase=(state.phase+dt)%20;
 // Continuous forward travel, with a broad turn at either end of the navigable reach.
 let end=state.dir>0?2465:85,remaining=Math.abs(end-state.z);
 if(!state.turn && remaining<13){let heading=state.heading;state.turn={t:0,x:state.x,z:state.z,heading,dir:state.dir}}
 if(state.turn){let q=state.turn;q.t+=dt;let u=clamp(q.t/8),v=ease(u);state.heading=q.heading+Math.PI*v;state.x=q.x+Math.sin(Math.PI*u)*14*Math.cos(q.heading);state.z=q.z+Math.sin(Math.PI*u)*14*q.dir;
 if(u>=1){state.dir=-q.dir;state.turn=null;state.heading=Math.atan2((route(state.z+.5)-route(state.z-.5))*state.dir,state.dir)}}
 else{let slope=(route(state.z+.5)-route(state.z-.5)),speed=8.4/(Math.hypot(slope,1));state.z+=state.dir*dt*speed;state.x=route(state.z);let desired=Math.atan2(slope*state.dir,state.dir);let delta=Math.atan2(Math.sin(desired-state.heading),Math.cos(desired-state.heading));state.heading+=delta*Math.min(1,dt*3.1)}
 if(state.time-state.lastScan>=SCAN_T){state.lastScan+=SCAN_T;if(state.pulses.length>=3){let expired=state.pulses.shift();mark(expired,RADIUS)}state.pulses.push({x:state.x,z:state.z,t:state.time,rad:0})}
 for(let p of state.pulses)p.rad=(state.time-p.t)*SPEED;
 if(!state.lastChart||state.time-state.lastChart>.14){state.lastChart=state.time;for(let i=0;i<state.survey.length;i++)if(state.survey[i]&&state.survey[i]<255)state.survey[i]=Math.min(255,state.survey[i]+38);for(let p of state.pulses)mark(p,Math.min(p.rad,RADIUS));state.pulses=state.pulses.filter(p=>p.rad<=RADIUS);state.chartDirty=true}
 if(!state.lastTrail||state.time-state.lastTrail>.28){state.lastTrail=state.time;state.trail.push({x:state.x,z:state.z});if(state.trail.length>840)state.trail.shift()}
 if(state.time-state.lastSave>30){state.lastSave=state.time;state.save()}
 };
 mark({x:state.x,z:state.z},13);state.chartDirty=true;return state;
}
const scenes=[
 // camera offset [right, up, forward], focus [right, up, forward], digital opacity
 {eye:[4,350,-450],target:[0,9,260],digital:.08,label:"TERRAIN EXPLORATION",ko:"광역 지형 탐색"},
 {eye:[13,9,-19],target:[0,1.2,1.5],digital:1,label:"VESSEL ACQUISITION",ko:"선체 디지털화"},
 {eye:[-70,62,-82],target:[0,0,39],digital:.96,label:"ENVIRONMENT MAPPING",ko:"환경 데이터화"},
 {eye:[0,345,-10],target:[0,0,48],digital:.80,label:"ROUTE PLANNING",ko:"항로 계획"}
];
function getCamera(state,aspect){
 let u=state.phase/5,scene=Math.floor(u)%4,part=u-scene,b=scenes[(scene+1)%4],a=scenes[scene];
 // Key poses are held long enough to read; smootherstep has zero end velocity/acceleration.
 let k=ease((part-.49)/.51),m=(x,y)=>x.map((n,i)=>mix(n,y[i],k)),f=[Math.sin(state.heading),Math.cos(state.heading)],r=[-f[1],f[0]];
 const W=(p)=>[state.x+r[0]*p[0]+f[0]*p[2],p[1],state.z+r[1]*p[0]+f[1]*p[2]];
 let e=m(a.eye,b.eye),target=m(a.target,b.target);
 // A vertical portrait scene sees both the bow and the valley ahead. A slight motion also occurs during holds.
 e[0]+=Math.sin(state.time*.16)*mix(4,.65,mix(a.digital,b.digital,k));e[2]+=Math.sin(state.time*.21)*mix(4,.3,mix(a.digital,b.digital,k));
 let eye=W(e),look=W(target);let wide=(1-mix(a.digital,b.digital,k))*.85;eye[0]=mix(eye[0],state.x,wide*.85);eye[2]=mix(eye[2],state.z-state.dir*Math.abs(e[2]),wide*.65);let ahead=state.z+state.dir*260;look[0]=mix(look[0],main(ahead),wide);look[2]=mix(look[2],ahead,wide);let vp=mul(perspective(58*Math.PI/180,aspect,.38,3700),view(eye,look));
 return {eye,look,vp,digital:mix(a.digital,b.digital,k),ringRadius:mix(scene===1?13:18,(scene+1)%4===1?13:18,k),scene:part<.76?scene:(scene+1)%4,f,r}
}
function drawMap(ctx,state,terrain,w,h){
 const S=132,scale=5.1,midX=S*.5,midY=S*.64,f=[Math.sin(state.heading),Math.cos(state.heading)],r=[-f[1],f[0]],to=(x,z)=>{let dx=x-state.x,dz=z-state.z;return [midX+(dx*r[0]+dz*r[1])/scale,midY-(dx*f[0]+dz*f[1])/scale]};
 let img=ctx.createImageData(S,S),D=img.data;
 for(let y=0;y<S;y++)for(let x=0;x<S;x++){
   let rr=(x-midX)*scale,ff=(midY-y)*scale,wx=state.x+r[0]*rr+f[0]*ff,wz=state.z+r[1]*rr+f[1]*ff,index=(y*S+x)*4,K=state.known(wx,wz);
   let a=[4,15,24];if(K>.1){let v=terrain.height(wx,wz),water=v<0,shade=clamp(v/110),edge=water?0:(Math.abs(v%7)<1.35?.85:0);a=water?[11,71,92]:[13+shade*17+edge*16,36+shade*26+edge*29,45+shade*30+edge*32]}
   D[index]=Math.round(mix(4,a[0],K));D[index+1]=Math.round(mix(15,a[1],K));D[index+2]=Math.round(mix(24,a[2],K));D[index+3]=255;
 }
 ctx.putImageData(img,0,0);
 ctx.save();ctx.strokeStyle="#2c687545";ctx.lineWidth=.4;for(let i=11;i<S;i+=22){ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i,S);ctx.moveTo(0,i);ctx.lineTo(S,i);ctx.stroke()}
 // Historical position and next usable route only in mapped water.
 let pts=state.trail;ctx.strokeStyle="#69d8e6";ctx.lineWidth=1.05;ctx.beginPath();let start=false;for(let i=0;i<pts.length;i++){let p=pts[i],a=to(p.x,p.z);if(!start){ctx.moveTo(...a);start=true}else ctx.lineTo(...a)}ctx.stroke();
 ctx.strokeStyle="#e5b36c";ctx.lineWidth=1;ctx.setLineDash([3,3]);ctx.beginPath();ctx.moveTo(midX,midY);
 for(let i=5;i<400;i+=5){let z=state.z+i*state.dir,x=route(z);if(!state.known(x,z))break;ctx.lineTo(...to(x,z))}ctx.stroke();ctx.setLineDash([]);
 for(let p of state.pulses){let a=to(p.x,p.z);ctx.strokeStyle="rgba(110,220,234,"+(.8*(1-p.rad/RADIUS*.7))+")";ctx.lineWidth=.8;ctx.beginPath();ctx.arc(a[0],a[1],p.rad/scale,0,TAU);ctx.stroke()}
 ctx.beginPath();ctx.moveTo(midX,midY-6);ctx.lineTo(midX+3.8,midY+4);ctx.lineTo(midX,midY+2);ctx.lineTo(midX-3.8,midY+4);ctx.closePath();ctx.fillStyle="#fcf0d4";ctx.fill();
 ctx.fillStyle="#05151de6";ctx.fillRect(0,0,S,15);ctx.fillStyle="#a4c8d1";ctx.font="600 8px monospace";ctx.textBaseline="middle";ctx.fillText("NAV MAP",5,7.5);
 let az=((state.heading*180/Math.PI)%360+360)%360;ctx.textAlign="right";ctx.fillStyle="#8ee3e9";ctx.fillText(String(Math.round(az)%360).padStart(3,"0")+"°",S-5,7.5);ctx.restore()
}
function overlay(ctx,state,cam,w,h){
 ctx.clearRect(0,0,w,h);
 let ko=document.documentElement.lang==="ko",s=scenes[cam.scene];
 let scale=clamp(w/400,.75,1.25);ctx.save();ctx.font="600 "+Math.round(9*scale)+"px Arial";ctx.textAlign="right";ctx.textBaseline="top";
 let label=ko?s.ko:s.label,tw=ctx.measureText(label).width;ctx.fillStyle="#041522cc";ctx.fillRect(w-tw-17,8,tw+9,20*scale);
 ctx.fillStyle="#a9e3e9";ctx.fillText(label,w-12,13);
 // Four understated scene markers, not an overlay that hides the terrain.
 for(let i=0;i<4;i++){ctx.fillStyle=i===cam.scene?"#8ce6ec":"#355b6b";ctx.fillRect(w/2-23+i*12,h-9,8,2)}
 if(cam.digital<.28){ctx.restore();return}
 let alpha=smooth((cam.digital-.28)/.32),project=p=>proj(cam.vp,p,w,h);
 function path(points,stroke,lineWidth,dash=[]){ctx.strokeStyle=stroke;ctx.lineWidth=lineWidth;ctx.setLineDash(dash);ctx.beginPath();let started=false;for(let p of points){let a=project(p);if(!a){started=false;continue}if(started)ctx.lineTo(a[0],a[1]);else{ctx.moveTo(a[0],a[1]);started=true}}ctx.stroke();ctx.setLineDash([])}
 ctx.globalAlpha=alpha;let radius=cam.ringRadius,center=[state.x,.8,state.z],circle=[];
 for(let j=0;j<=96;j++){let a=j/96*TAU;circle.push([center[0]+Math.sin(a)*radius,.7,center[2]+Math.cos(a)*radius])}
 path(circle,"#7bdce5a6",.8);
 for(let j=0;j<72;j++){let a=j/72*TAU,major=j%6===0,inner=radius-(major?1.6:.65);path([[center[0]+Math.sin(a)*inner,.7,center[2]+Math.cos(a)*inner],[center[0]+Math.sin(a)*radius,.7,center[2]+Math.cos(a)*radius]],major?"#d4f9fa":"#6dafb8",major?1.0:.65);
 if(major){let p=project([center[0]+Math.sin(a)*(radius+2.3),.7,center[2]+Math.cos(a)*(radius+2.3)]);if(p&&p[0]>14&&p[0]<w-14&&p[1]>35&&p[1]<h-12){ctx.font="600 "+Math.round(8*scale)+"px monospace";ctx.textAlign="center";ctx.fillStyle="#bce9ee";ctx.fillText(String(j*5).padStart(3,"0"),p[0],p[1]-4)}}}
 path([[state.x+cam.f[0]*5,1.0,state.z+cam.f[1]*5],[state.x+cam.f[0]*(radius+4),.8,state.z+cam.f[1]*(radius+4)]],"#92f5ff",1.2);
 let nav=[];for(let i=6;i<285;i+=5){let z=state.z+i*state.dir,x=route(z);if(!state.known(x,z))break;nav.push([x,.35,z])}path(nav,"#f4b970d9",1.3,[5,5]);
 // The labels are anchored to real obstacle geometry, never invented hazard coordinates.
 let candidates=islands.map(o=>({...o,d:Math.hypot(o.x-state.x,o.z-state.z)})).filter(o=>o.d<Math.min(RADIUS,190)&&state.known(o.x,o.z)>.4).sort((a,b)=>a.d-b.d).slice(0,7),used=[];
 for(let a of candidates){if(used.length>=3)break;let p=project([a.x,a.h*.65,a.z]);if(!p||p[0]<16||p[0]>w-16||p[1]<36||p[1]>h-60)continue;
 if(used.some(b=>Math.abs(b[1]-p[1])<28))continue;let right=p[0]<w*.56,boxw=102*scale,tx=clamp(p[0]+(right?18:-boxw-18),5,w-boxw-5),ty=clamp(p[1]-22,30,h-35);if(tx<135&&ty<140)continue;
 ctx.strokeStyle="#e6ad6b";ctx.lineWidth=.75;ctx.beginPath();ctx.moveTo(p[0],p[1]);ctx.lineTo(right?tx:tx+boxw,ty+5);ctx.stroke();ctx.fillStyle="#e9b576";ctx.beginPath();ctx.arc(p[0],p[1],1.9,0,TAU);ctx.fill();
 ctx.fillStyle="#071924e5";ctx.fillRect(tx,ty,boxw,25*scale);ctx.strokeStyle="#b384538a";ctx.strokeRect(tx,ty,boxw,25*scale);ctx.font="600 "+Math.round(8*scale)+"px monospace";ctx.textAlign="left";ctx.fillStyle="#efbb7a";ctx.fillText(a.id,tx+5,ty+3);ctx.fillStyle="#c2d6dc";ctx.fillText(ko?"암초":"ROCK",tx+5,ty+13*scale);ctx.textAlign="right";ctx.fillText(Math.round(a.d)+" m",tx+boxw-4,ty+13*scale);used.push(p)}
 ctx.restore();
}
function makeFlow(gl,state,terrain){
 const tracks=[],MAX=420;
 // Deterministic, irregular water streaks. World-space flow persists while the camera alone moves.
 function seed(p,i){let z=state.z+(hash(i,Math.floor(state.time/9)+12)-.42)*660,c=channels(z),b=c[Math.floor(hash(i,29)*c.length)%c.length],x=b[0]+(hash(i,39+Math.floor(state.time/7))-.5)*b[1]*1.8;p.x=x;p.z=z;p.life=2+hash(i,22)*13;p.age=0;p.len=.8+hash(i,83)*4;p.bright=.10+hash(i,31)*.3}
 for(let i=0;i<MAX;i++){let p={};seed(p,i);tracks.push(p)}
 const va=gl.createVertexArray(),b=gl.createBuffer();gl.bindVertexArray(va);gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,28,0);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,4,gl.FLOAT,false,28,12);gl.bindVertexArray(null);
 let buf=new Float32Array((MAX*2+900)*7);
 function draw(dt,program,vp,digital){let o=0;
 const vertex=(x,y,z,r,g,b,a)=>{buf.set([x,y,z,r,g,b,a],o);o+=7};
 const seg=(x,z,x2,z2,alpha,cr=.20,cg=.65,cb=.72)=>{vertex(x,.085,z,cr,cg,cb,alpha*.15);vertex(x2,.085,z2,cr,cg,cb,alpha)}
 for(let i=0;i<tracks.length;i++){let p=tracks[i];p.age+=dt;if(p.age>p.life||Math.hypot(p.x-state.x,p.z-state.z)>470||terrain.height(p.x,p.z)>0){seed(p,i);continue}
 let s=surface(p.x,p.z),vx=s[1]*5.4,vz=s[2]*5.4;
 // Signed tangential diversion around island and bank, no periodic spinning icons.
 for(let a of islands){let dx=p.x-a.x,dz=p.z-a.z,d=Math.hypot(dx,dz);if(d<Math.max(a.rx,a.rz)*2.2&&d>1){let q=1-d/(Math.max(a.rx,a.rz)*2.2),spin=dx>0?1:-1;vx+=(-dz/d)*q*spin*3;vz+=(dx/d)*q*spin*3}}
 let turb=noise(p.x*.032,p.z*.029)-.5;vx+=turb*1.4;vz+=turb*.6;p.x+=vx*dt;p.z+=vz*dt;
 if(terrain.height(p.x,p.z)>0)continue;let a=p.bright*smooth(p.age/.6)*smooth((p.life-p.age)/1);seg(p.x-vx*p.len*.22,p.z-vz*p.len*.22,p.x,p.z,a*(.48+digital*.42))}
 // Wake is laid down in world coordinates by the vessel; it does not rotate with the camera.
 let tr=state.trail;for(let i=Math.max(1,tr.length-95);i<tr.length;i++){
   let p=tr[i],q=tr[i-1],dx=p.x-q.x,dz=p.z-q.z,d=Math.hypot(dx,dz)||1,rr=[-dz/d,dx/d],age=(tr.length-i)*.28,spread=1.4+age*.23,opacity=.25*Math.exp(-age*.18);
   for(let side of [-1,1]){let off=side*spread,ox=p.x+rr[0]*off,oz=p.z+rr[1]*off;if(terrain.height(ox,oz)<0)seg(ox-dx*.95,oz-dz*.95,ox,oz,opacity,.58,.79,.82)}
 }
 gl.useProgram(program);gl.uniformMatrix4fv(gl.getUniformLocation(program,"vp"),false,vp);gl.bindVertexArray(va);gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,buf.subarray(0,o),gl.DYNAMIC_DRAW);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);gl.drawArrays(gl.LINES,0,o/7);gl.depthMask(true);gl.disable(gl.BLEND)
 }
 return {draw}
}
function mount(intro,hero){
 let disposed=false,initializing=false,ready=false,raf=0,engine=null,frameTime=null,quality=1,w=0,h=0,dimsDirty=true,mapDelay=0,lastFrameMs=0,lastMap=0;
 let canvas=document.createElement("canvas"),hud=document.createElement("canvas"),map=document.createElement("canvas");
 canvas.className="rw-voyage-world";hud.className="rw-voyage-hud";map.className="rw-voyage-chart";map.width=map.height=132;canvas.setAttribute("aria-hidden","true");hud.setAttribute("aria-hidden","true");map.setAttribute("aria-label","Simulated vessel survey map");
 let style=document.createElement("style");style.textContent=`
 #intro.rw-voyage-intro .rw-voyage-world,#intro.rw-voyage-intro .rw-voyage-hud{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;opacity:0}
 #intro.rw-voyage-intro .rw-voyage-world{background:linear-gradient(180deg,#02101e 0%,#09253a 12%,#16445c 27%,#0b2636 100%)}
 #intro.rw-voyage-intro .rw-voyage-chart{position:absolute;left:9px;top:9px;width:clamp(86px,27%,142px);height:auto;aspect-ratio:1;box-sizing:border-box;border:1px solid #64a5b8;box-shadow:0 0 10px #05111a9c;pointer-events:none;opacity:0}
 #intro.rw-voyage-intro .rw-live-world .rw-voyage-world,#intro.rw-voyage-intro .rw-live-world .rw-voyage-hud,#intro.rw-voyage-intro .rw-live-world .rw-voyage-chart{opacity:1}
 #intro.rw-voyage-intro .rw-live-world .rw-static-art{visibility:hidden}
 `;document.head.append(style);hero.append(canvas,hud,map);
 const canRun=()=>!disposed&&!document.hidden&&!intro.classList.contains("hidden")&&document.body.getAttribute("data-rw-auth-stage")!=="login"&&hero.getBoundingClientRect().height>20;
 function resize(){let r=hero.getBoundingClientRect();w=Math.round(r.width);h=Math.round(r.height);if(w<2||h<2)return false;let dpi=Math.min(1.35,window.devicePixelRatio||1)*quality,scale=Math.min(dpi,Math.sqrt(650000/(w*h)));canvas.width=Math.max(2,Math.round(w*scale));canvas.height=Math.max(2,Math.round(h*scale));hud.width=Math.round(w*Math.min(1.5,devicePixelRatio||1));hud.height=Math.round(h*Math.min(1.5,devicePixelRatio||1));hud.getContext("2d").setTransform(hud.width/w,0,0,hud.height/h,0,0);if(engine)engine.gl.viewport(0,0,canvas.width,canvas.height);dimsDirty=false;return true}
 function stop(){let wasActive=!!raf||frameTime!==null;if(raf)cancelAnimationFrame(raf);raf=0;frameTime=null;if(wasActive&&engine?.state)engine.state.save()}
 function fallback(reason){console.warn("RiverWatch voyage static fallback:",reason);hero.classList.remove("rw-live-world");hero.dataset.voyageState="fallback";disposed=true;stop()}
 async function launch(){
  if(ready||initializing||disposed||!canRun())return;initializing=true;hero.dataset.voyageState="initializing";
  try{
   const gl=canvas.getContext("webgl2",{alpha:true,antialias:true,depth:true,powerPreference:"low-power",preserveDrawingBuffer:false});if(!gl)throw Error("WebGL2 unavailable");
   const pr=program(gl,vs,fs),lp=program(gl,lineVS,lineFS);
   let terrain=await makeTerrain(gl,()=>disposed),ship=makeShip(gl),state=makeSimulation(),flow=makeFlow(gl,state,terrain);
   let texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,MAPW,MAPH,0,gl.RED,gl.UNSIGNED_BYTE,state.survey);
   let uniform={};for(let k of ["vp","model","kind","eye","t","digital","climate","rings[0]","survey"])uniform[k]=gl.getUniformLocation(pr,k);
   engine={gl,pr,lp,terrain,ship,state,flow,texture,uniform};gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE);gl.clearColor(0,0,0,0);ready=true;initializing=false;dimsDirty=true;sync();
  }catch(e){initializing=false;fallback(e.message)}
 }
 function draw(dt){
  const {gl,pr,lp,terrain,ship,state,flow,texture,uniform:U}=engine;
  state.step(dt);let cam=getCamera(state,w/h),m=identity(),f=cam.f,r=cam.r;
  const roll=Math.sin(state.time*1.4)*.025+Math.sin(state.time*2.12)*.015,pitch=Math.sin(state.time*1.83)*.012,bob=.055*Math.sin(state.time*2.1);
  // Ship geometry and world transform are shared by physical and digital materials.
  const ca=Math.cos(roll),sa=Math.sin(roll),cp=Math.cos(pitch),sp=Math.sin(pitch);
  m[0]=r[0]*ca;m[1]=sa;m[2]=r[1]*ca;m[4]=-r[0]*sa*cp+f[0]*sp;m[5]=ca*cp;m[6]=-r[1]*sa*cp+f[1]*sp;m[8]=f[0]*cp+r[0]*sa*sp;m[9]=-ca*sp;m[10]=f[1]*cp+r[1]*sa*sp;m[12]=state.x;m[13]=.32+bob;m[14]=state.z;
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(pr);gl.uniformMatrix4fv(U.vp,false,cam.vp);gl.uniform3fv(U.eye,cam.eye);gl.uniform1f(U.t,state.time);gl.uniform1f(U.digital,cam.digital);
  // Regional cloud/haze field varies in world space and time, never by cut.
  gl.uniform1f(U.climate,noise(state.x*.007+state.time*.003,state.z*.004)*.8);
  let rings=new Float32Array(9);for(let i=0;i<Math.min(3,state.pulses.length);i++){let p=state.pulses[i];rings.set([p.x,p.z,p.rad],i*3)}gl.uniform3fv(U["rings[0]"],rings);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture);gl.uniform1i(U.survey,0);
  if(state.chartDirty){gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,MAPW,MAPH,gl.RED,gl.UNSIGNED_BYTE,state.survey);state.chartDirty=false}
  gl.uniformMatrix4fv(U.model,false,identity());gl.uniform1i(U.kind,0);gl.bindVertexArray(terrain.va);gl.drawElements(gl.TRIANGLES,terrain.n,gl.UNSIGNED_INT,0);
  gl.uniformMatrix4fv(U.model,false,m);gl.uniform1i(U.kind,1);gl.bindVertexArray(ship.va);gl.drawArrays(gl.TRIANGLES,0,ship.n);
  flow.draw(dt,lp,cam.vp,cam.digital);
  overlay(hud.getContext("2d"),state,cam,w,h);if(state.time-lastMap>.20||!lastMap){drawMap(map.getContext("2d"),state,terrain,132,132);lastMap=state.time}
  hero.dataset.voyageScene=String(cam.scene+1);hero.dataset.voyageState="running";hero.classList.add("rw-live-world")
 }
 function tick(now){
  raf=0;if(!canRun()){stop();return}
  if(dimsDirty&&!resize()){sync();return}
  if(frameTime===null)frameTime=now-34;
  let real=now-frameTime;if(real<31){raf=requestAnimationFrame(tick);return}
  let dt=Math.min(.15,real/1000);frameTime=now;
  try{draw(dt)}catch(e){fallback(e.message);return}
  // Reduce resolution before dropping simulation update rate; all movement uses a common clock.
  mapDelay++;if(real>50)lastFrameMs=Math.min(60,lastFrameMs+1);else lastFrameMs=Math.max(0,lastFrameMs-1);
  if(mapDelay>90&&lastFrameMs>28&&quality>.62){quality=Math.max(.62,quality*.82);dimsDirty=true;mapDelay=0;lastFrameMs=0}
  raf=requestAnimationFrame(tick);
 }
 function sync(){if(!canRun()){stop();return}if(!ready){if(!initializing)setTimeout(launch,0);return}if(!raf){frameTime=null;raf=requestAnimationFrame(tick)}}
 function size(){dimsDirty=true;sync()}
 canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();fallback("graphics context lost")});
 if(typeof ResizeObserver==="function")new ResizeObserver(size).observe(hero);
 if(typeof MutationObserver==="function"){let mo=new MutationObserver(sync);mo.observe(intro,{attributes:true,attributeFilter:["class","hidden","style"]});mo.observe(document.body,{attributes:true,attributeFilter:["data-rw-locked","data-rw-auth-stage"]})}
 window.addEventListener("resize",size,{passive:true});window.addEventListener("pageshow",sync);window.addEventListener("pagehide",stop);document.addEventListener("visibilitychange",sync);
 rwIntroAnimation={size,sync};sync();
}
initRiverWatchIntro=function(){originalInit();const intro=document.getElementById("intro"),hero=intro?.querySelector(".rw-intro-hero");if(!hero||hero.querySelector(".rw-voyage-world"))return;mount(intro,hero)};
})();
