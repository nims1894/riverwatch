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
// A continuous, non-circular world: the far estuary and lower basin connect two winding reaches.
const LOOP_A=125,LOOP_B=2350;
const returnX=z=>355+51*Math.sin(z*.0048+1.75)+26*Math.sin(z*.0112-.7);
const slope=(fn,z)=>(fn(z+1)-fn(z-1))/2;
function cap(a,b,dir){let p0=[a(LOOP_B),LOOP_B],p3=[b(LOOP_B),LOOP_B];if(dir<0){p0=[a(LOOP_A),LOOP_A];p3=[b(LOOP_A),LOOP_A]}
 let y=p0[1],d=190*dir,p1=[p0[0]+slope(a,y)*d,y+d],p2=[p3[0]+slope(b,y)*d,y+d],out=[];
 for(let k=0;k<=38;k++){let t=k/38,u=1-t;out.push([u*u*u*p0[0]+3*u*u*t*p1[0]+3*u*t*t*p2[0]+t*t*t*p3[0],u*u*u*p0[1]+3*u*u*t*p1[1]+3*u*t*t*p2[1]+t*t*t*p3[1]])}return out}
const northCap=cap(route,returnX,1),southCap=cap(returnX,route,-1);
function channels(z){let a=[[main(z),width(z),(main(z+1)-main(z-1))/2,1]];
 for(const b of branches)if(z>b.a-20&&z<b.b+20)a.push([branchAt(b,z),b.w*1.44*(.62+.38*Math.sin(Math.PI*clamp((z-b.a)/(b.b-b.a)))),slope(q=>branchAt(b,q),z),1]);
 if(z>LOOP_A-40&&z<LOOP_B+40)a.push([returnX(z),63+15*Math.sin(z*.008+1),slope(returnX,z),-1]);
 return a}
function capField(x,z){let best=null;
 for(const cap of [northCap,southCap]){if(Math.abs(z-cap[0][1])>260)continue;for(let i=1;i<cap.length;i++){let a=cap[i-1],b=cap[i],dx=b[0]-a[0],dz=b[1]-a[1],l=dx*dx+dz*dz,k=clamp(((x-a[0])*dx+(z-a[1])*dz)/l),d=Math.hypot(x-a[0]-k*dx,z-a[1]-k*dz)-65;if(!best||d<best.d)best={d,vx:dx/Math.sqrt(l),vz:dz/Math.sqrt(l)}}}return best}
let basePath=[];for(let z=LOOP_A;z<LOOP_B;z+=12)basePath.push([route(z),z]);basePath.push(...northCap);
for(let z=LOOP_B-12;z>LOOP_A;z-=12)basePath.push([returnX(z),z]);basePath.push(...southCap.slice(0,-1));
function pathDistance(x,z,pts=basePath){let d=1e9;for(let i=0;i<pts.length;i++){let a=pts[i],b=pts[(i+1)%pts.length];if(Math.abs(a[1]-z)>200&&Math.abs(b[1]-z)>200)continue;let dx=b[0]-a[0],dz=b[1]-a[1],l=dx*dx+dz*dz;if(!l)continue;let q=clamp(((x-a[0])*dx+(z-a[1])*dz)/l);d=Math.min(d,Math.hypot(x-a[0]-q*dx,z-a[1]-q*dz))}return d}
const islands=[];
function addIsland(x,z,rx,rz,h,id){if(Math.abs(x)>WX-25||z<Z0+30||z>Z1-35)return false;
 let c=channels(z);if(!c.some(a=>Math.abs(x-a[0])<a[1]-rx*.45))return false;
 // Preserve a physically clear corridor but deliberately allow nearby hazards in mid-channel.
 if(pathDistance(x,z)<Math.max(rx,rz)+8)return false;
 if(islands.some(a=>Math.hypot(x-a.x,z-a.z)<Math.max(a.rx,a.rz)*.48+Math.max(rx,rz)*.48))return false;
 islands.push({x,z,rx,rz,h,id:"OBS-"+String(id).padStart(3,"0"),angle:hash(id,18)*Math.PI});return true}
for(let i=0;i<140;i++){let z=75+hash(i,51)*2465,c=channels(z),k=c[Math.floor(hash(i,52)*c.length)],x=k[0]+(hash(i,53)*2-1)*k[1]*.91;
 if(noise(x*.015,z*.009)<.30)continue;
 let size=4+Math.pow(hash(i,55),1.8)*21,rx=size*(.65+hash(i,56)*.8),rz=size*(.66+hash(i,57)*.95);addIsland(x,z,rx,rz,3+hash(i,58)*12,i+1);
 if(hash(i,61)>.80){let j=i+160;addIsland(x+(hash(j,62)-.5)*42,z+(hash(j,63)-.5)*47,4+hash(j,64)*8,5+hash(j,65)*10,2+hash(j,66)*7,j)}
}
// Arc length lookup maintains constant speed through both connections and all camera transitions.
let pathLengths=[0];for(let i=0;i<basePath.length;i++){let a=basePath[i],b=basePath[(i+1)%basePath.length];pathLengths.push(pathLengths[i]+Math.hypot(b[0]-a[0],b[1]-a[1]))}
const LOOP_LEN=pathLengths.at(-1),wrapPath=d=>((d%LOOP_LEN)+LOOP_LEN)%LOOP_LEN;
function pathPoint(d){d=wrapPath(d);let lo=0,hi=basePath.length;while(hi-lo>1){let m=(lo+hi)>>1;if(pathLengths[m]<=d)lo=m;else hi=m}
 let a=basePath[lo],b=basePath[(lo+1)%basePath.length],u=clamp((d-pathLengths[lo])/(pathLengths[lo+1]-pathLengths[lo]||1));return {x:mix(a[0],b[0],u),z:mix(a[1],b[1],u)}}
function pathHeading(d){let a=pathPoint(d-8),b=pathPoint(d+8);return Math.atan2(b.x-a.x,b.z-a.z)}
function upcomingHazards(state){let future=[];for(let i=0;i<=230;i+=6)future.push(pathPoint(state.s+i));let out=[];
 for(const a of islands){if(Math.hypot(a.x-state.x,a.z-state.z)>260)continue;let clearance=1e9;for(let i=1;i<future.length;i++){let p=future[i-1],q=future[i],dx=q.x-p.x,dz=q.z-p.z,l=dx*dx+dz*dz;if(!l)continue;let u=clamp(((a.x-p.x)*dx+(a.z-p.z)*dz)/l);clearance=Math.min(clearance,Math.hypot(a.x-p.x-u*dx,a.z-p.z-u*dz)-Math.max(a.rx,a.rz))}
 if(clearance<25&&state.known(a.x,a.z)>.25)out.push({...a,clearance,d:Math.hypot(a.x-state.x,a.z-state.z)})}return out.sort((a,b)=>a.d-b.d).slice(0,6)}
function surface(x,z,c=channels(z)){
 let dist=1e4, vx=0,vz=0,weights=0;for(const k of c){let d=Math.abs(x-k[0])-k[1];dist=Math.min(dist,d);let w=Math.exp(-Math.abs(x-k[0])/(k[1]*.60+1)),n=Math.hypot(k[2],1),sign=k[3]||1;vx+=w*k[2]/n*sign;vz+=w/n*sign;weights+=w}
 let cap=capField(x,z);if(cap&&cap.d<85){dist=Math.min(dist,cap.d);let w=Math.exp(-Math.max(0,cap.d+35)/38)*2.7;vx+=cap.vx*w;vz+=cap.vz*w;weights+=w}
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
   let dx=x-a.x,dz=z-a.z,ca=Math.cos(a.angle),sa=Math.sin(a.angle);const q=Math.hypot((dx*ca+dz*sa)/a.rx,(-dx*sa+dz*ca)/a.rz)+.24*(noise(x*.15,z*.17)-.5)+.07*Math.sin(x*.45+z*.35);
   if(q<1.12){let ht=(1-q)*a.h*1.8; if(ht>h){h=ht;obs=q<1.04?1:0}}}
 const norm=Math.hypot(vx,vz)||1;return [h,vx/norm,vz/norm,obs];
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
 uniform int kind;uniform vec3 eye;uniform float t;uniform float digital;uniform float climate;uniform vec3 rings[3];uniform vec4 hazards[6];uniform sampler2D survey;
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
   float known=smoothstep(.025,.90,k);float nodes=smoothstep(.035,.28,k),links=smoothstep(.17,.59,k),tiles=smoothstep(.42,.92,k),contours=smoothstep(.50,.94,k);
   float wave=0.;
   for(int i=0;i<3;i++){float r=rings[i].z;if(r>0.){float d=abs(length(p-rings[i].xy)-r);float a=(1.-smoothstep(250.,320.,r));wave=max(wave,a*(exp(-d*d*.95)*.70+exp(-d*d*.085)*.11));}}
   float m=digital*known;float grain=fb(p*.051);
   float regional=n(p*.0025+vec2(t*.001,-t*.0006));float storm=smoothstep(.55,.86,regional);
   if(I.x<-.01){
      // Clear water: analytic capillary waves, view-dependent Fresnel reflection, depth and subtle foam.
      vec2 f=normalize(I.yz+vec2(.0001,.0001)),side=vec2(-f.y,f.x),drift=p-f*t*1.1;
      float a=dot(drift,vec2(.33,.11))+.9*sin(dot(p,vec2(.041,.065)));
      float b=dot(drift,vec2(-.18,.41))+.55*sin(dot(p,vec2(.082,-.030)));
      float c=dot(drift,vec2(.71,-.56))+fb(p*.032)*2.;
      float nx=.032*cos(a)+.018*cos(b)+.011*cos(c),nz=.016*sin(a)+.029*cos(b)+.012*sin(c);
      vec3 wn=normalize(vec3(nx,1.,nz)),V=normalize(eye-P),H=normalize(V+L);
      float fres=pow(1.-clamp(dot(wn,V),0.,1.),3.2),spec=pow(max(dot(wn,H),0.),75.);
      float deep=smoothstep(.0,7.8,-I.x),longwave=n(drift*.018)*.5+.5;
      base=mix(vec3(.028,.24,.31),vec3(.008,.079,.145),deep);
      base=mix(base,vec3(.065,.23,.32),fres*.60);
      base+=vec3(.24,.44,.50)*spec*.43+vec3(.012,.045,.056)*longwave;
      float streak=pow(max(0.,1.-abs(sin(dot(p,side)*.22+fb(p*.012)*2.9))),12.);
      float foam=smoothstep(-3.,-.20,I.x)*smoothstep(.68,.94,fb(drift*.15));
      base+=vec3(.38,.62,.63)*foam*.65;
      // Flow information appears only in a scanned water surface; physical water stays uncluttered.
      base+=digital*links*vec3(.028,.18,.23)*streak*.46;
   }else{
      float altitude=smoothstep(6.,115.,P.y);
      float facing=.26+.74*sun;
      vec3 rock=mix(vec3(.052,.107,.142),vec3(.21,.35,.41),altitude);
      rock*=.71+grain*.34;
      float snow=smoothstep(111.,172.,P.y)*smoothstep(.60,.85,regional)*grain;rock=mix(rock,vec3(.32,.40,.45),snow*.37);
      base=rock*facing+vec3(.006,.021,.026);
      float shore=exp(-P.y*.28);
      base+=vec3(.035,.29,.34)*shore*.82;
      base+=vec3(.08,.19,.22)*contour(P.y*(.89+.23*n(p*.011))+grain*1.1,5.5)*.025;
      float density=mix(.55,1.55,smoothstep(.03,.65,1.-norm.y));
      vec2 warp=p+vec2(P.y*.68,P.y*.53)+vec2(n(p*.031),n(p*.024+8.))*10.;
      vec3 g=mesh(warp*density);
      vec3 data=mix(vec3(.012,.035,.05),vec3(.021,.105,.143)+vec3(.035,.115,.145)*g.z,tiles);
      data+=vec3(.04,.47,.57)*g.x*links*.85+vec3(.48,.95,1.)*g.y*nodes*.85;
      float topo=contour(P.y+grain*.25,3.5);data+=vec3(.16,.61,.68)*topo*contours*.50;
      data*=.84+.25*sun;
      float hazard=0.,danger=0.;
      for(int j=0;j<6;j++){if(hazards[j].z>0.){float mask=(1.-smoothstep(.80,1.14,length(p-hazards[j].xy)/hazards[j].z))*smoothstep(.25,.65,I.z);hazard=max(hazard,mask);danger=max(danger,mask*hazards[j].w);}}
      if(hazard>.01){vec3 amber=vec3(.145,.062,.018)+vec3(.95,.54,.14)*(g.x*links*.70+g.y*nodes*.85);vec3 red=vec3(.20,.04,.04)+vec3(.9,.15,.09)*(g.x*links*.7+g.y*nodes*.7);data=mix(data,mix(amber,red,danger),hazard);}
      // Staggered sensing phases are shared with the actual chart; no broad texture swap.
      base=mix(base,data,digital*max(tiles*.94,links*.44));
      base+=digital*nodes*(1.-links)*vec3(.34,.78,.89)*g.y*.55;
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
function readState(){try{let o=JSON.parse(localStorage.getItem("rw-voyage-3d-v2")||"null");if(o&&Number.isFinite(o.s))return o}catch(e){}return {s:35}}
function makeSimulation(){
 const stored=readState(),start=pathPoint(stored.s),state={s:wrapPath(stored.s),travel:0,z:start.z,x:start.x,heading:pathHeading(stored.s),time:0,phase:0,pulses:[],survey:new Uint8Array(MAPW*MAPH),pending:new Uint8Array(MAPW*MAPH),seen:new Float32Array(MAPW*MAPH),lastScan:-SCAN_T,lastSave:0,trail:[],hazards:[]};
 try{if(stored.cover){let b=atob(stored.cover);if(b.length===state.survey.length)for(let i=0;i<b.length;i++)state.survey[i]=b.charCodeAt(i)}}catch(e){}
 const index=(x,z)=>{let i=Math.floor((x+WX)/(2*WX)*MAPW),j=Math.floor((z-Z0)/(Z1-Z0)*MAPH);return i>=0&&i<MAPW&&j>=0&&j<MAPH?j*MAPW+i:-1};
 function mark(p,rad,initial=false){const old=p.marked||0;let x0=Math.max(0,Math.floor((p.x-rad+WX)/(2*WX)*MAPW)),x1=Math.min(MAPW-1,Math.ceil((p.x+rad+WX)/(2*WX)*MAPW)),y0=Math.max(0,Math.floor((p.z-rad-Z0)/(Z1-Z0)*MAPH)),y1=Math.min(MAPH-1,Math.ceil((p.z+rad-Z0)/(Z1-Z0)*MAPH));
 for(let y=y0;y<=y1;y++){let zz=Z0+(y+.5)/MAPH*(Z1-Z0)-p.z,rr=rad*rad-zz*zz;if(rr<0)continue;let half=Math.sqrt(rr),l=Math.max(x0,Math.floor((p.x-half+WX)/(2*WX)*MAPW)),r=Math.min(x1,Math.ceil((p.x+half+WX)/(2*WX)*MAPW));for(let x=l;x<=r;x++){let xx=-WX+(x+.5)/MAPW*(2*WX)-p.x,d=Math.hypot(xx,zz);if(d>rad+3||d<old-4)continue;let k=y*MAPW+x;state.seen[k]=state.travel;if(!state.survey[k]&&!state.pending[k])state.pending[k]=initial?1:2+Math.floor(hash(x,y)*10);}}
 p.marked=rad}
 state.known=(x,z)=>{let i=index(x,z);return i>=0?state.survey[i]/255:0};
 // Retain only a rolling chart memory; after a full circuit the old terrain is unknown again.
 state.save=()=>{try{let chunks=[];for(let i=0;i<state.survey.length;i+=8192)chunks.push(String.fromCharCode(...state.survey.subarray(i,i+8192)));localStorage.setItem("rw-voyage-3d-v2",JSON.stringify({s:state.s,cover:btoa(chunks.join(""))}))}catch(e){}};
 state.step=dt=>{state.time+=dt;state.phase=(state.phase+dt)%20;state.travel+=8.4*dt;state.s=wrapPath(state.s+8.4*dt);let p=pathPoint(state.s);state.x=p.x;state.z=p.z;let desired=pathHeading(state.s),delta=Math.atan2(Math.sin(desired-state.heading),Math.cos(desired-state.heading));state.heading+=delta*Math.min(1,dt*4.2);
 if(state.time-state.lastScan>=SCAN_T){state.lastScan+=SCAN_T;if(state.pulses.length>=3){let expired=state.pulses.shift();mark(expired,RADIUS)}state.pulses.push({x:state.x,z:state.z,t:state.time,rad:0,marked:0})}
 for(let p of state.pulses)p.rad=(state.time-p.t)*SPEED;
 if(!state.lastChart||state.time-state.lastChart>.12){state.lastChart=state.time;
 for(let i=0;i<state.survey.length;i++){
   if(state.pending[i]){if(--state.pending[i]===0)state.survey[i]=18}
   else if(state.survey[i]){
      let age=state.travel-state.seen[i];
      if(age>1150){state.survey[i]=Math.max(0,state.survey[i]-12)}
      else if(state.survey[i]<255)state.survey[i]=Math.min(255,state.survey[i]+24);
   }
 }
 for(let p of state.pulses)mark(p,Math.min(p.rad,RADIUS));state.pulses=state.pulses.filter(p=>p.rad<=RADIUS);state.hazards=upcomingHazards(state);state.chartDirty=true}
 if(!state.lastTrail||state.time-state.lastTrail>.28){state.lastTrail=state.time;state.trail.push({x:state.x,z:state.z});if(state.trail.length>400)state.trail.shift()}
 if(state.time-state.lastSave>30){state.lastSave=state.time;state.save()}
 };
 mark({x:state.x,z:state.z,marked:0},13,true);state.chartDirty=true;return state;
}
const scenes=[
 // camera offset [right, up, forward], focus [right, up, forward], digital opacity
 {eye:[4,350,-450],target:[0,9,260],digital:.08,label:"TERRAIN EXPLORATION",ko:"광역 지형 탐색"},
 {eye:[15,11,-23],target:[0,1.7,2],digital:1,label:"VESSEL ACQUISITION",ko:"선체 디지털화"},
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
 let eye=W(e),look=W(target);let wide=(1-mix(a.digital,b.digital,k))*.72,back=pathPoint(state.s-360),ahead=pathPoint(state.s+240);eye[0]=mix(eye[0],back.x,wide);eye[2]=mix(eye[2],back.z,wide);look[0]=mix(look[0],ahead.x,wide);look[2]=mix(look[2],ahead.z,wide);let vp=mul(perspective(58*Math.PI/180,aspect,.38,3700),view(eye,look));
 return {eye,look,vp,digital:mix(a.digital,b.digital,k),ringRadius:mix(scene===1?17:22,(scene+1)%4===1?17:22,k),ar:mix([0,1,.35,.05][scene],[0,1,.35,.05][(scene+1)%4],k),numbers:mix(scene===1?1:0,(scene+1)%4===1?1:0,k),scene:part<.76?scene:(scene+1)%4,f,r}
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
 for(let i=5;i<400;i+=5){let p=pathPoint(state.s+i);if(state.known(p.x,p.z)<.25)break;ctx.lineTo(...to(p.x,p.z))}ctx.stroke();ctx.setLineDash([]);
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
 ctx.globalAlpha=alpha*cam.ar;let radius=cam.ringRadius,center=[state.x,.8,state.z],circle=[];
 for(let j=0;j<=96;j++){let a=j/96*TAU;circle.push([center[0]+Math.sin(a)*radius,.7,center[2]+Math.cos(a)*radius])}
 if(cam.ar>.03)path(circle,"#7bdce5a6",.8);
 if(cam.ar>.14)for(let j=0;j<72;j++){let a=j/72*TAU,major=j%6===0,inner=radius-(major?1.6:.65);path([[center[0]+Math.sin(a)*inner,.7,center[2]+Math.cos(a)*inner],[center[0]+Math.sin(a)*radius,.7,center[2]+Math.cos(a)*radius]],major?"#d4f9fa":"#6dafb8",major?1.0:.65);
 if(major&&cam.numbers>.55){let p=project([center[0]+Math.sin(a)*(radius+2.3),.7,center[2]+Math.cos(a)*(radius+2.3)]),c=project(center);if(p&&c&&Math.hypot(p[0]-c[0],p[1]-c[1])>33&&p[0]>14&&p[0]<w-14&&p[1]>35&&p[1]<h-12){ctx.font="500 "+Math.round(7*scale*cam.numbers)+"px monospace";ctx.textAlign="center";ctx.fillStyle="#a2d0d8";ctx.fillText(String(j*5).padStart(3,"0"),p[0],p[1]-4)}}}
 ctx.globalAlpha=alpha;path([[state.x+cam.f[0]*7,1.0,state.z+cam.f[1]*5],[state.x+cam.f[0]*(radius+4),.8,state.z+cam.f[1]*(radius+4)]],"#92f5ff",1.2);
 let nav=[];for(let i=8;i<285;i+=5){let p=pathPoint(state.s+i);if(state.known(p.x,p.z)<.25)break;nav.push([p.x,.35,p.z])}path(nav,"#f4b970d9",1.3,[5,5]);
 // The labels are anchored to real obstacle geometry, never invented hazard coordinates.
 let candidates=state.hazards.filter(o=>o.d<190),used=[];
 for(let a of candidates){if(used.length>=3)break;let p=project([a.x,a.h*.65,a.z]);if(!p||p[0]<16||p[0]>w-16||p[1]<36||p[1]>h-60)continue;
 if(used.some(b=>Math.abs(b[1]-p[1])<28))continue;let right=p[0]<w*.56,boxw=102*scale,tx=clamp(p[0]+(right?18:-boxw-18),5,w-boxw-5),ty=clamp(p[1]-22,30,h-35);if(tx<135&&ty<140)continue;
 ctx.strokeStyle=a.clearance<3?"#e46d6d":"#e6ad6b";ctx.lineWidth=.75;ctx.beginPath();ctx.moveTo(p[0],p[1]);ctx.lineTo(right?tx:tx+boxw,ty+5);ctx.stroke();ctx.fillStyle="#e9b576";ctx.beginPath();ctx.arc(p[0],p[1],1.9,0,TAU);ctx.fill();
 ctx.fillStyle="#071924e5";ctx.fillRect(tx,ty,boxw,25*scale);ctx.strokeStyle="#b384538a";ctx.strokeRect(tx,ty,boxw,25*scale);ctx.font="600 "+Math.round(8*scale)+"px monospace";ctx.textAlign="left";ctx.fillStyle="#efbb7a";ctx.fillText(a.id,tx+5,ty+3);ctx.fillStyle="#c2d6dc";ctx.fillText(ko?"암초":"ROCK",tx+5,ty+13*scale);ctx.textAlign="right";ctx.fillText(Math.round(a.d)+" m",tx+boxw-4,ty+13*scale);used.push(p)}
 ctx.restore();
}
function makeFlow(gl,state,terrain){
 const tracks=[],MAX=420;
 // Deterministic, irregular water streaks. World-space flow persists while the camera alone moves.
 function seed(p,i){let z=state.z+(hash(i,Math.floor(state.time/9)+12)-.42)*660,c=channels(z),b=c[Math.floor(hash(i,29)*c.length)%c.length],x=b[0]+(hash(i,39+Math.floor(state.time/7))-.5)*b[1]*1.8;if(Math.hypot(x-state.x,z-state.z)>440||terrain.height(x,z)>0){let q=pathPoint(state.s+(hash(i,73)-.5)*570);x=q.x+(hash(i,79)-.5)*50;z=q.z+(hash(i,81)-.5)*30}p.x=x;p.z=z;p.life=2+hash(i,22)*13;p.age=0;p.len=.8+hash(i,83)*4;p.bright=.10+hash(i,31)*.3}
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
   let p=tr[i],q=tr[i-1],dx=p.x-q.x,dz=p.z-q.z,d=Math.hypot(dx,dz)||1,rr=[-dz/d,dx/d],age=(tr.length-i)*.28,spread=2.1+age*.23,opacity=.25*Math.exp(-age*.18);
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
   let uniform={};for(let k of ["vp","model","kind","eye","t","digital","climate","rings[0]","hazards[0]","survey"])uniform[k]=gl.getUniformLocation(pr,k);
   engine={gl,pr,lp,terrain,ship,state,flow,texture,uniform};gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE);gl.clearColor(0,0,0,0);ready=true;initializing=false;dimsDirty=true;sync();
  }catch(e){initializing=false;fallback(e.message)}
 }
 function draw(dt){
  const {gl,pr,lp,terrain,ship,state,flow,texture,uniform:U}=engine;
  state.step(dt);let cam=getCamera(state,w/h),m=identity(),f=cam.f,r=cam.r;
  const roll=Math.sin(state.time*1.4)*.025+Math.sin(state.time*2.12)*.015,pitch=Math.sin(state.time*1.83)*.012,bob=.055*Math.sin(state.time*2.1);
  // Ship geometry and world transform are shared by physical and digital materials.
  const ca=Math.cos(roll),sa=Math.sin(roll),cp=Math.cos(pitch),sp=Math.sin(pitch);
  m[0]=r[0]*ca;m[1]=sa;m[2]=r[1]*ca;m[4]=-r[0]*sa*cp+f[0]*sp;m[5]=ca*cp;m[6]=-r[1]*sa*cp+f[1]*sp;m[8]=f[0]*cp+r[0]*sa*sp;m[9]=-ca*sp;m[10]=f[1]*cp+r[1]*sa*sp;for(let i of [0,1,2,4,5,6,8,9,10])m[i]*=1.5;m[12]=state.x;m[13]=.44+bob;m[14]=state.z;
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(pr);gl.uniformMatrix4fv(U.vp,false,cam.vp);gl.uniform3fv(U.eye,cam.eye);gl.uniform1f(U.t,state.time);gl.uniform1f(U.digital,cam.digital);
  // Regional cloud/haze field varies in world space and time, never by cut.
  gl.uniform1f(U.climate,noise(state.x*.007+state.time*.003,state.z*.004)*.8);
  let rings=new Float32Array(9);for(let i=0;i<Math.min(3,state.pulses.length);i++){let p=state.pulses[i];rings.set([p.x,p.z,p.rad],i*3)}gl.uniform3fv(U["rings[0]"],rings);let hz=new Float32Array(24);for(let i=0;i<state.hazards.length;i++){let a=state.hazards[i];hz.set([a.x,a.z,Math.max(a.rx,a.rz)*1.16,a.clearance<3?1:0],i*4)}gl.uniform4fv(U["hazards[0]"],hz);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture);gl.uniform1i(U.survey,0);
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

