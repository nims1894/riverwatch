/* RiverWatch voyage preview: isolated, offline procedural WebGL2 scene.
   No calls to the portfolio, market, authentication or data services. */
(() => {
"use strict";
const originalInit=initRiverWatchIntro;
const TAU=Math.PI*2, clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t;
const smooth=t=>{t=clamp(t);return t*t*(3-2*t)}, ease=t=>{t=clamp(t);return t*t*t*(10+t*(-15+6*t))};
const hash=(x,z)=>{let n=Math.imul(x|0,374761393)+Math.imul(z|0,668265263)|0;n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295};
function noise(x,z){let i=Math.floor(x),j=Math.floor(z),a=smooth(x-i),b=smooth(z-j);return mix(mix(hash(i,j),hash(i+1,j),a),mix(hash(i,j+1),hash(i+1,j+1),a),b)}
const WX=12000,Z0=-12000,Z1=12000,MAPW=768,MAPH=768,STEP=4,RADIUS=320/3,SCAN_T=2.5,SCAN_LIFE=7.5,SPEED=RADIUS/SCAN_LIFE;
const sleep=()=>new Promise(r=>setTimeout(r,0));
// Periodic watershed. Channel width is measured normal to the local tangent.
const radiusAt=a=>8950+685*Math.sin(3*a+.9)+419*Math.cos(5*a-.5)+245*Math.sin(11*a+1)+116*Math.sin(24*a-.5)+57*Math.cos(64*a)+29*Math.sin(107*a+.6)+11*Math.cos(181*a);
const widthAt=a=>89+23*Math.sin(42*a+1)+18*Math.cos(81*a)+10*Math.sin(163*a);
const polar=(a,r)=>[Math.sin(a)*r,Math.cos(a)*r];
const basePath=Array.from({length:12600},(_,i)=>{let a=TAU*i/12600;return polar(a,radiusAt(a)+14*Math.sin(77*a)+8*Math.cos(141*a))});
const forks=Array.from({length:44},(_,i)=>{
 let a=(i+.27*hash(i,88))*TAU/44;
 return [a,a+.062+.043*hash(i,90),(hash(i,91)>.5?1:-1)*(175+76*hash(i,92)),35+24*hash(i,93)]
});

function river(x,z){
 let a=Math.atan2(x,z);if(a<0)a+=TAU;
 let r=Math.hypot(x,z),sn=Math.sin(a),cs=Math.cos(a),mid=radiusAt(a),grad=(radiusAt(a+.0002)-radiusAt(a-.0002))/.0004;
 let w=widthAt(a),best=1e5,vx=0,vz=0;
 function reach(m,g,b){
  let l=Math.hypot(m,g),d=Math.abs(r-m)*m/l-b;
  if(d<best){best=d;vx=(cs*m+sn*g)/l;vz=(-sn*m+cs*g)/l;w=b}
 }
 reach(mid,grad,w);
 let [start,end,offset,width]=forks[Math.min(43,Math.floor(a/TAU*44))];if(a>start&&a<end){
  let u=(a-start)/(end-start),v=Math.sin(Math.PI*u);
  reach(mid+offset*v*v,grad+offset*Math.PI*Math.sin(TAU*u)/(end-start),width*(.76+.24*v))
 }
 return [best,vx,vz,w]
}

function pathDistance(x,z,pts=basePath){let d=1e9;let center=Math.round(Math.atan2(x,z)*pts.length/TAU);for(let k=-55;k<=55;k++){let i=(center+k+pts.length)%pts.length,a=pts[i],b=pts[(i+1)%pts.length];if(Math.abs(a[1]-z)>200&&Math.abs(b[1]-z)>200)continue;let dx=b[0]-a[0],dz=b[1]-a[1],l=dx*dx+dz*dz;if(!l)continue;let q=clamp(((x-a[0])*dx+(z-a[1])*dz)/l);d=Math.min(d,Math.hypot(x-a[0]-q*dx,z-a[1]-q*dz))}return d}
const islands=[];
function addIsland(x,z,rx,rz,h,id){if(Math.abs(x)>WX-25||z<Z0+30||z>Z1-35)return false;
 if(river(x,z)[0]>-rx*.28)return false;
 // Preserve a physically clear corridor but deliberately allow nearby hazards in mid-channel.
 if(pathDistance(x,z)<Math.max(rx,rz)*1.18+9)return false;
 if(islands.some(a=>Math.hypot(x-a.x,z-a.z)<Math.max(a.rx,a.rz)*.48+Math.max(rx,rz)*.48))return false;
 let submerged=hash(id,98)<.24;
 islands.push({x,z,rx,rz,h:submerged?-1.1-hash(id,67)*1.7:h,id:"OBS-"+String(id).padStart(3,"0"),angle:1.3*noise(x*.003,z*.003)+hash(id,18)*.55});return true}
for(let i=0;i<1460;i++){let t=hash(i,51)*TAU,[x,z]=polar(t,radiusAt(t)+(hash(i,53)*2-1)*widthAt(t)*1.24);
 if(noise(x*.009,z*.006)<.40)continue;

 let size=7+Math.pow(hash(i,55),1.8)*21,rx=size*(.65+hash(i,56)*.8),rz=size*(.66+hash(i,57)*.95);addIsland(x,z,rx,rz,3+hash(i,58)*12,i+1);
 if(hash(i,61)>.80){let j=i+1500;addIsland(x+(hash(j,62)-.5)*42,z+(hash(j,63)-.5)*47,4+hash(j,64)*8,5+hash(j,65)*10,2+hash(j,66)*7,j)}
}
// Arc length lookup maintains constant speed through both connections and all camera transitions.
let pathLengths=[0];for(let i=0;i<basePath.length;i++){let a=basePath[i],b=basePath[(i+1)%basePath.length];pathLengths.push(pathLengths[i]+Math.hypot(b[0]-a[0],b[1]-a[1]))}
const LOOP_LEN=pathLengths.at(-1),wrapPath=d=>((d%LOOP_LEN)+LOOP_LEN)%LOOP_LEN;
function pathPoint(d){d=wrapPath(d);let lo=0,hi=basePath.length;while(hi-lo>1){let m=(lo+hi)>>1;if(pathLengths[m]<=d)lo=m;else hi=m}
 let a=basePath[lo],b=basePath[(lo+1)%basePath.length],u=clamp((d-pathLengths[lo])/(pathLengths[lo+1]-pathLengths[lo]||1));return {x:mix(a[0],b[0],u),z:mix(a[1],b[1],u)}}
function pathHeading(d){let a=pathPoint(d-8),b=pathPoint(d+8);return Math.atan2(b.x-a.x,b.z-a.z)}
function upcomingHazards(state){let future=[];for(let i=0;i<=230;i+=6)future.push(pathPoint(state.s+i));let out=[];
 for(const a of islands){if(Math.hypot(a.x-state.x,a.z-state.z)>RADIUS||(a.x-state.x)*Math.sin(state.heading)+(a.z-state.z)*Math.cos(state.heading)<-6)continue;let clearance=1e9;for(let i=1;i<future.length;i++){let p=future[i-1],q=future[i],dx=q.x-p.x,dz=q.z-p.z,l=dx*dx+dz*dz;if(!l)continue;let u=clamp(((a.x-p.x)*dx+(a.z-p.z)*dz)/l);clearance=Math.min(clearance,Math.hypot(a.x-p.x-u*dx,a.z-p.z-u*dz)-Math.max(a.rx,a.rz))}
 if(clearance<25&&state.known(a.x,a.z)>.25)out.push({...a,clearance,d:Math.hypot(a.x-state.x,a.z-state.z)})}return out.sort((a,b)=>a.d-b.d).slice(0,6)}
function surface(x,z,c=islands){
 let [dist,vx,vz,w]=river(x,z);
 dist+=13*(noise(x*.017,z*.014)-.5)+5*(noise(x*.058,z*.052)-.5);
 const coast=10180+62*Math.sin(x*.007)+28*Math.sin(x*.017);
 dist=Math.min(dist,(coast-z)*.74,Math.abs(x+325+55*Math.sin(z*.011))-52+Math.max(0,9650-z));
 let h=-Math.min(1,-dist/12)*(3+Math.min(10,Math.max(0,-dist)*.14)+4*noise(x*.028,z*.023)),obs=0,eddy=0;
 if(dist>0){const ridge=Math.pow(noise(x*.007+15,z*.0065),1.5),mount=Math.pow(1-Math.abs(noise(x*.011,z*.013)*2-1),2);

 const detail=noise(x*.035,z*.032)*.55+noise(x*.074,z*.068)*.30+noise(x*.14,z*.13)*.15;
 const foothill=1-Math.exp(-dist/145);
 h=Math.max(.03, Math.min(1,dist/8)*1.7+foothill*(12+105*ridge+55*mount+28*detail)+Math.max(0,dist-100)*(.14+.16*noise(x*.004,z*.004)));
 h*=1-.70*smooth((z-(coast-120))/120)}
 for(const a of c){
   let dx=x-a.x,dz=z-a.z,R=Math.max(a.rx,a.rz);if(Math.abs(dx)>R*3.3||Math.abs(dz)>R*3.3)continue;
   let along=(dx*vx+dz*vz)/R,side=(dx*vz-dz*vx)/R;
   let tail=Math.exp(-1.4*(along-1.32)**2-2.8*(side-.24)**2);
   eddy=Math.max(eddy,tail);let push=side*Math.exp(-side*side*.88-along*along*.42)*1.6;
   let u=vx,v=vz;vx+=v*push+tail*(-u+v*(along-1.32))*1.5;vz-=u*push+tail*(v+u*(along-1.32))*1.5;
   let ca=Math.cos(a.angle),sa=Math.sin(a.angle),p=(dx*ca+dz*sa)/a.rx,q=(-dx*sa+dz*ca)/a.rz;
   let rock=Math.max(Math.abs(p+.18*q),Math.abs(q-.19*p),.73*Math.abs(p-q),.68*Math.abs(p+q));
   rock+=.28*(noise(x*.142,z*.107)-.5)+.11*Math.sin(q*6+p*3);
   let ht=a.h-Math.max(0,rock-.13)**1.52*(Math.abs(a.h)+3)-1.6*Math.exp(-85*(p+.32*q-.21)**2);
   if(ht>h){h=ht;obs=1}
 }
 const speed=clamp(83/w,.72,1.65)/(Math.hypot(vx,vz)||1);return [h,vx*speed,vz*speed,obs,eddy];

}
const vs=`#version 300 es
 precision highp float;precision highp int;
 layout(location=0) in vec3 pos;layout(location=1) in vec3 normal;layout(location=2) in vec3 info;layout(location=3) in vec3 bary;
 uniform mat4 vp;uniform mat4 model;uniform int kind;
 out vec3 P;out vec3 N;out vec3 I;out vec3 B;
 uniform float t;uniform vec4 boat;
 void main(){
  vec4 w=model*vec4(pos,1.); N=mat3(model)*normal;I=info;B=bary;
  if(kind==2){
   vec2 p=w.xz,d=p-boat.xy;
   float aft=-dot(d,boat.zw),side=abs(dot(d,vec2(-boat.w,boat.z)));
   float ridge=side-2.25-max(0.,aft)*.29;
   float wake=smoothstep(-7.,1.,aft)*exp(-abs(ridge)*.53-max(0.,aft)*.049);
   vec2 bend=p+vec2(7.*sin(.046*p.y+.027*p.x)+3.*cos(.082*p.x-.3*t),5.*cos(.058*p.x-.023*p.y)+2.*sin(.093*p.y+.19*t));
   float a=dot(bend,vec2(.105,.18))-t*1.67+1.3*sin(.035*p.x-.066*p.y);
   float b=dot(bend,vec2(.23,.085))-t*2.24+1.42*cos(.08*p.y+.032*p.x);
   float power=(.69+.36*length(info.yz)+bary.y*.85)*smoothstep(0.,4.,-info.x);
   w.y=power*(.36*sin(a)+.18*sin(b)+.14*sin(a*1.7-b)+.13*cos(.28*bend.y-.19*bend.x-1.23*t))-.56*bary.y+.44*wake*cos(ridge);
   B.z=wake;N=normalize(vec3(-power*(.063*cos(a)-.07*cos(b)),1.,-power*(.082*cos(a)+.029*cos(b))));
  }
  P=w.xyz;gl_Position=vp*w;
 }`;
const fs=`#version 300 es
 precision highp float;precision highp int;
 in vec3 P;in vec3 N;in vec3 I;in vec3 B;
 uniform vec4 boat;uniform int kind;uniform vec3 eye;uniform float t;uniform float digital;uniform float climate;uniform vec3 rings[3];uniform vec4 hazards[6];uniform sampler2D survey;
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
     float rim=pow(1.-clamp(abs(dot(norm,normalize(eye-P))),0.,1.),2.);
     float wire=line*(1.-smoothstep(.12,.42,fwidth(edge)));
     vec3 twin=I*.47+vec3(.042,.145,.27)*(.46+sun)+vec3(.32,.69,.94)*(wire*.48+rim*.57)+vec3(.66,.91,1.)*dotv;
     float fade=digital*(1.-smoothstep(42.,132.,distanceEye));
     color=vec4(mix(physical,twin,fade),1.-fade*.20*(1.-line));return;

   }
   vec2 p=P.xz;
   float k=texture(survey,p/3072.).r;
   float known=smoothstep(.025,.90,k);float nodes=smoothstep(.035,.28,k),links=smoothstep(.17,.59,k),tiles=smoothstep(.42,.92,k),contours=smoothstep(.50,.94,k);
   float wave=0.;
   for(int i=0;i<3;i++){float r=rings[i].z;if(r>0.){float d=abs(length(vec3(p-rings[i].xy,kind==2?0.:min(0.,P.y)))-r);float a=(1.-smoothstep(88.,106.667,r));wave=max(wave,a*(exp(-d*d*.95)*.70+exp(-d*d*.085)*.11));}}
   float m=digital*known;float grain=fb(p*.051);
   float regional=n(p*.0025+vec2(t*.001,-t*.0006));float storm=smoothstep(.55,.86,regional);
   float opacity=1.;
   if(kind==2){
     if(I.x>=0.)discard;
     vec2 vel=I.yz;
     // Short overlapping offsets prevent shear from accumulating over long runs.
     float phase=fract(t*.32),other=fract(phase+.5);
     vec2 uv=p*.38,delta=vel*3.8;
     float rip=mix(fb(uv-delta*(phase-.5)),fb(uv-delta*(other-.5)),abs(phase*2.-1.));
     rip=mix(rip,fb(p*.025+vel*.2+vec2(.05*t,.03*t)),smoothstep(58.,275.,distanceEye));float crest=smoothstep(.50,.87,rip+.22*P.y);
     vec3 V=normalize(eye-P);
     vec3 wn=normalize(norm+vec3(.13*sin(14.*rip+.7*p.x),0.,.18*cos(11.*rip+.61*p.y)));
     float glint=(1.-smoothstep(65.,310.,distanceEye))*pow(max(0.,dot(wn,normalize(V+L))),64.);
     float fres=pow(1.-clamp(dot(wn,V),0.,1.),3.)*(1.-.8*smoothstep(55.,240.,distanceEye));
     base=mix(vec3(.025,.29,.345),vec3(.004,.082,.165),smoothstep(.3,14.,-I.x));
     base+=vec3(.039,.145,.19)*(rip+P.y*mix(.34,.075,smoothstep(60.,240.,distanceEye)))+vec3(.32,.62,.78)*(glint+.52*fres);
     float foam=crest*clamp(smoothstep(-3.,0.,I.x)+B.y*.9+B.z*1.6,0.,1.);
     base+=vec3(.52,.75,.85)*foam;
     opacity=1.-known*(1.-smoothstep(38.,155.,distanceEye))*.56*(1.-foam);
   }else if(P.y<0.){
     vec3 bed=mesh(p*.89+P.y*.22);
     float iso=contour(P.y,1.35);
     float traces=bed.x*links*.42+bed.y*nodes+iso*contours*.72;
     base=vec3(.004,.034,.092)+vec3(.055,.39,.76)*(traces*(.72+wave*2.)+wave*.28);
     if(B.x>.2)for(int j=0;j<6;j++)if(length(p-hazards[j].xy)<hazards[j].z)base+=vec3(1.,.38,.04)*traces;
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
      vec2 warp=p+vec2(P.y*.55,P.y*.42)+vec2(n(p*.031),n(p*.024+8.))*7.;
      vec3 g=mesh(warp*.68);
      float topo=contour(P.y,mix(3.2,1.18,smoothstep(.1,.8,B.x)));
      float stroke=max(g.x*links*.64,max(g.y*nodes,topo*contours*.86));
      vec3 ink=mix(vec3(.075,.62,.74),vec3(.68,1.,1.),g.y);
      if(B.x>.12)for(int j=0;j<6;j++){
        if(length(p-hazards[j].xy)<hazards[j].z)ink=mix(vec3(1.,.55,.14),vec3(1.,.16,.08),hazards[j].w);
      }
      if(tiles>.98&&stroke<.045)discard;
      base=base*(1.-tiles)+ink*stroke*(.88+wave*2.5);

   }
   base+=vec3(.08,.55,.67)*wave*(.30+.70*digital);
   float fog=1.-exp(-distanceEye*(.00040+.00015*climate+.00024*storm));
   fog+=(1.-known)*digital*smoothstep(90.,450.,distanceEye)*.24*(1.-smoothstep(50.,200.,eye.y));
   float lightning=exp(-pow(abs(fract(t/19.+.17)-.42)*19.,2.))*storm*smoothstep(120.,500.,distanceEye);base+=vec3(.055,.075,.095)*lightning;
   vec3 mist=vec3(.025,.102,.145)+vec3(.015,.025,.032)*climate;
   float horizon=smoothstep(430.,795.,length(p-boat.xy));
   base=mix(base,mist,clamp(fog,0.,.97));
   base=mix(base,vec3(.041,.145,.20),horizon);
   opacity*=1.-smoothstep(685.,810.,length(p-boat.xy));
   color=vec4(base,opacity);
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
 gl.bindVertexArray(null);return {va,b,eb,n:idx?idx.length:arr.length/12,index:!!idx}}
// Bounded moving window. Shared world coordinates keep adjoining tiles watertight.
async function makeTerrain(gl,cancel,state){
 const side=48,n=side+1,D=STEP*side,cache=new Map(),idx=new Uint32Array(side*side*6);
 let o=0;
 for(let j=0;j<side;j++)for(let i=0;i<side;i++){let k=j*n+i;idx.set([k,k+n,k+1,k+1,k+n,k+n+1],o);o+=6}
 const key=(x,z)=>z*1024+x;
 function build(ix,iz){
  let x0=ix*D,z0=iz*D,local=islands.filter(a=>Math.abs(a.x-x0-D/2)<D/2+160&&Math.abs(a.z-z0-D/2)<D/2+160);
  let data=new Float32Array(n*n*12),heights=new Float32Array(n*n),water=false;
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
   let x=x0+i*STEP,z=z0+j*STEP,k=j*n+i,[h,u,v,rock,eddy]=surface(x,z,local);
   heights[k]=h;water||=h<0;data.set([x,h,z,0,1,0,h,u,v,rock,eddy,0],k*12)
  }
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
   let k=j*n+i,x=x0+i*STEP,z=z0+j*STEP;
   let l=i?heights[k-1]:surface(x-STEP,z,local)[0],r=i<side?heights[k+1]:surface(x+STEP,z,local)[0];
   let t=j?heights[k-n]:surface(x,z-STEP,local)[0],b=j<side?heights[k+n]:surface(x,z+STEP,local)[0];
   data.set(unit([l-r,2*STEP,t-b]),k*12+3)
  }
  cache.set(key(ix,iz),{...meshBuffer(gl,data,idx),heights,x:x0+D/2,z:z0+D/2,ix,iz,water})
 }
 let cx,cz,queue=[];
 function update(x,z){
  let a=Math.floor(x/D),b=Math.floor(z/D);
  if(cx!==a||cz!==b){
   cx=a;cz=b;queue=[];
   for(let [k,tile] of cache)if(Math.abs(tile.ix-a)>5||Math.abs(tile.iz-b)>5){
    gl.deleteVertexArray(tile.va);gl.deleteBuffer(tile.b);gl.deleteBuffer(tile.eb);cache.delete(k)
   }
   for(let j=b-5;j<=b+5;j++)for(let i=a-5;i<=a+5;i++)if(!cache.has(key(i,j)))queue.push([i,j,Math.hypot(i-a,j-b)]);
   queue.sort((a,b)=>b[2]-a[2])
  }
  if(queue.length)build(...queue.pop())
 }
 update(state.x,state.z);
 while(queue.length){for(let i=0;i<6&&queue.length;i++)build(...queue.pop());if(cancel())throw Error('suspended');await sleep()}
 return {get tiles(){return cache.values()},update,height(x,z){
  let i=Math.floor(x/D),j=Math.floor(z/D),tile=cache.get(key(i,j));
  return tile?tile.heights[Math.round((z-j*D)/STEP)*n+Math.round((x-i*D)/STEP)]:surface(x,z)[0]
 }}
}
function makeShip(gl){
 let a=[];
 const tri=(v1,v2,v3,c)=>{let n=unit(cross(sub(v2,v1),sub(v3,v1)));if(n[1]<-.8)n=n.map(q=>-q);a.push(...v1,...n,...c,1,0,0,...v2,...n,...c,0,1,0,...v3,...n,...c,0,0,1)};
 const quad=(p,q,r,s,c,split=1)=>{for(let i=0;i<split;i++)for(let j=0;j<split;j++){let pt=(u,v)=>p.map((k,d)=>mix(mix(k,q[d],u),mix(s[d],r[d],u),v));let x=i/split,y=j/split,e=(i+1)/split,f=(j+1)/split;tri(pt(x,y),pt(e,y),pt(e,f),c);tri(pt(x,y),pt(e,f),pt(x,f),c)}};
 const dark=[.09,.12,.15],edge=[.13,.17,.20],deck=[.18,.21,.23],glass=[.027,.075,.095],roof=[.14,.18,.2],trim=[.05,.45,.51];
 // Lofted hull, hard chines, stepped glazing and overhanging deck lips.
 const alloy=[.36,.47,.55],rail=[.56,.79,.86];
 function loft(stations,colors,steps=2){
  let rows=stations.map(([z,w,low,high,taper=1])=>{
   let ring=[];
   for(let [y,k] of [[0,.72],[.36,.98],[.89,1],[1,taper]])ring.push([w*k,mix(low,high,y),z]);
   return [...ring,...ring.slice().reverse().map(([x,y,z])=>[-x,y,z])]
  });
  for(let i=1;i<rows.length;i++)for(let j=0;j<8;j++){
   let k=(j+1)%8;
   quad(rows[i-1][j],rows[i][j],rows[i][k],rows[i-1][k],colors[Math.min(j,6-j)]||dark,steps)
  }
  for(let row of [rows[0],rows.at(-1)])for(let j=0;j<3;j++)quad(row[j],row[j+1],row[6-j],row[7-j],colors[j],steps)
 }
 loft([[-6.1,1.46,-.64,.72],[-5.6,1.86,-.85,.93],[-3,1.94,-1,1.04],[0,1.93,-1,1.13],[2.5,1.79,-.96,1.24],[4.4,1.33,-.77,1.42],[5.68,.66,-.24,1.6],[6.54,.045,1.33,1.68]],[dark,edge,alloy,deck],4);
 function tier(a,b,w,y,h,material,taper=.85){
  loft([[a,.76*w,y,y+h,taper],[a+.47,w,y,y+h,taper],[mix(a,b,.54),w,y,y+h,taper],[b-.48,w*.87,y,y+h,taper],[b,w*.60,y,y+h*.89,taper]],[material,material,material,material],3)
 }
 tier(-5.35,4,1.64,.95,.47,alloy);tier(-4.96,3.84,1.62,1.42,.63,glass);
 tier(-5.43,4.29,1.82,2.05,.18,alloy);tier(-4.48,3.28,1.48,2.23,.26,edge);
 tier(-3.74,3.1,1.39,2.49,.66,glass,.75);tier(-4.15,3.65,1.61,3.15,.15,rail);
 tier(-2.8,2.44,1.05,3.3,.36,roof);tier(-1.7,-.36,.25,3.65,.83,edge,.39);
 for(let side of [-1,1]){
  for(let i=0;i<9;i++){let z=-4.53+i*.83,x=side*(1.625-.09*Math.max(0,z-.63));
   quad([x,1.43,z],[x,1.43,z+.068],[x*.89,2.05,z+.28],[x*.89,2.05,z+.21],alloy)}
  for(let z=-4;z<3;z+=.68)quad([side*1.94,.59,z],[side*1.94,.59,z+.39],[side*1.94,.74,z+.39],[side*1.94,.74,z],glass)
 }

 return meshBuffer(gl,new Float32Array(a));
}
function readState(){try{let o=JSON.parse(localStorage.getItem("rw-voyage-3d-v3")||"null");if(o&&Number.isFinite(o.s))return o}catch(e){}return {s:3470}}
function makeSimulation(terrain){
 const stored=readState(),start=pathPoint(stored.s),state={s:wrapPath(stored.s),travel:0,z:start.z,x:start.x,heading:pathHeading(stored.s),time:0,phase:0,pulses:[],survey:new Uint8Array(MAPW*MAPH),pending:new Uint8Array(MAPW*MAPH),seen:new Float32Array(MAPW*MAPH),active:new Set(),lastScan:-SCAN_T,lastSave:0,trail:[],hazards:[]};
 const index=(x,z)=>((Math.floor(z/4)%MAPH+MAPH)%MAPH)*MAPW+(Math.floor(x/4)%MAPW+MAPW)%MAPW;
 for(let [i,value,age] of stored.cells||[]){state.survey[i]=value;state.seen[i]=-age;state.active.add(i)}
 function mark(p,rad,initial=false){const old=p.marked||0;
 for(let y=Math.floor((p.z-rad)/4);y<=Math.floor((p.z+rad)/4);y++){
  let zz=y*4+2-p.z;
  for(let x=Math.floor((p.x-rad)/4);x<=Math.floor((p.x+rad)/4);x++){
   let xx=x*4+2-p.x,d=Math.hypot(xx,zz);if(d>rad||d<old-21)continue;
 let depth=Math.min(0,terrain.height(xx+p.x,zz+p.z));
 if(Math.hypot(d,depth)>rad)continue;
 let k=index(x*4,y*4);state.active.add(k);state.seen[k]=state.travel;if(!state.survey[k]&&!state.pending[k])state.pending[k]=initial?1:2+Math.floor(hash(x,y)*10);}}
 p.marked=rad}
 state.known=(x,z)=>{let i=index(x,z);return i>=0?state.survey[i]/255:0};
 // Retain only a rolling chart memory; after a full circuit the old terrain is unknown again.
 state.save=()=>{try{
  let cells=[];for(let i of state.active)if(state.survey[i])cells.push([i,state.survey[i],Math.round(state.travel-state.seen[i])]);
  localStorage.setItem("rw-voyage-3d-v3",JSON.stringify({s:state.s,cells}))
 }catch(e){}};
 state.step=dt=>{state.time+=dt;state.phase=(state.phase+dt)%20;state.travel+=8.4*dt;state.s=wrapPath(state.s+8.4*dt);let p=pathPoint(state.s);state.x=p.x;state.z=p.z;let desired=pathHeading(state.s),delta=Math.atan2(Math.sin(desired-state.heading),Math.cos(desired-state.heading));state.heading+=delta*Math.min(1,dt*4.2);
 if(state.time-state.lastScan>=SCAN_T){state.lastScan+=SCAN_T;if(state.pulses.length>=3){let expired=state.pulses.shift();mark(expired,RADIUS)}state.pulses.push({x:state.x,z:state.z,t:state.time,rad:0,marked:0})}
 for(let p of state.pulses)p.rad=(state.time-p.t)*SPEED;
 if(!state.lastChart||state.time-state.lastChart>.12){state.lastChart=state.time;
 for(let i of state.active){
   if(state.pending[i]){if(--state.pending[i]===0)state.survey[i]=18}
   else if(state.survey[i]){
      let age=state.travel-state.seen[i];
      if(age>1470){state.survey[i]=0;state.active.delete(i)}
      else if(state.survey[i]<255)state.survey[i]=Math.min(255,state.survey[i]+24);
   }
 }
 for(let p of state.pulses)mark(p,Math.min(p.rad,RADIUS));state.pulses=state.pulses.filter(p=>p.rad<=RADIUS);state.hazards=upcomingHazards(state);state.chartDirty=true}
 if(!state.lastTrail||state.time-state.lastTrail>.28){state.lastTrail=state.time;state.trail.push({x:state.x,z:state.z});if(state.trail.length>400)state.trail.shift()}
 if(state.time-state.lastSave>30){state.lastSave=state.time;state.save()}
 };
 state.chartDirty=true;return state;
}
const scenes=[
 // camera offset [right, up, forward], focus [right, up, forward], digital opacity
 {eye:[4,350,-450],target:[0,9,260],digital:.08,label:"TERRAIN EXPLORATION",ko:"광역 지형 탐색"},
 {eye:[24,10,19],target:[0,2.2,0],digital:1,label:"VESSEL ACQUISITION",ko:"선체 디지털화"},
 {eye:[70,62,-82],target:[0,0,39],digital:.96,label:"ENVIRONMENT MAPPING",ko:"환경 데이터화"},
 {eye:[0,345,-10],target:[0,0,48],digital:.80,label:"ROUTE PLANNING",ko:"항로 계획"}
];
function getCamera(state,aspect){
 let u=state.phase/5,scene=Math.floor(u)%4,part=u-scene,b=scenes[(scene+1)%4],a=scenes[scene];
 // Key poses are held long enough to read; smootherstep has zero end velocity/acceleration.
 let k=ease((part-.49)/.51),m=(x,y)=>x.map((n,i)=>mix(n,y[i],k)),f=[Math.sin(state.heading),Math.cos(state.heading)],r=[-f[1],f[0]];
 const W=(p)=>[state.x+r[0]*p[0]+f[0]*p[2],p[1],state.z+r[1]*p[0]+f[1]*p[2]];
 let e=m(a.eye,b.eye),target=m(a.target,b.target);
 if(scene===0)e[0]+=65*Math.sin(k*Math.PI);
 if(scene===1)e[0]+=21*Math.sin(k*Math.PI);
 // A vertical portrait scene sees both the bow and the valley ahead. A slight motion also occurs during holds.
 e[0]+=Math.sin(state.time*.16)*mix(4,.65,mix(a.digital,b.digital,k));e[2]+=Math.sin(state.time*.21)*mix(4,.3,mix(a.digital,b.digital,k));
 let eye=W(e),look=W(target);let wide=(1-mix(a.digital,b.digital,k))*.72,back=pathPoint(state.s-360),ahead=pathPoint(state.s+240);eye[0]=mix(eye[0],back.x,wide);eye[2]=mix(eye[2],back.z,wide);look[0]=mix(look[0],ahead.x,wide);look[2]=mix(look[2],ahead.z,wide);eye[1]=Math.max(eye[1],surface(eye[0],eye[2])[0]+6);let vp=mul(perspective(58*Math.PI/180,aspect,.38,3700),view(eye,look));
 return {eye,look,vp,digital:mix(a.digital,b.digital,k),ringRadius:.67*mix(scene===1?17:22,(scene+1)%4===1?17:22,k),ar:mix([0,1,.35,.05][scene],[0,1,.35,.05][(scene+1)%4],k),numbers:mix(scene===1?1:0,(scene+1)%4===1?1:0,k),scene:part<.76?scene:(scene+1)%4,f,r}
}
function drawMap(ctx,state,terrain,w,h){
 const S=132,scale=2.12,midX=S*.5,midY=S*.64,f=[Math.sin(state.heading),Math.cos(state.heading)],r=[-f[1],f[0]],to=(x,z)=>{let dx=x-state.x,dz=z-state.z;return [midX+(dx*r[0]+dz*r[1])/scale,midY-(dx*f[0]+dz*f[1])/scale]};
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
 let az=((-state.heading*180/Math.PI)%360+360)%360;ctx.textAlign="right";ctx.fillStyle="#8ee3e9";ctx.fillText(String(Math.round(az)%360).padStart(3,"0")+"°",S-5,7.5);ctx.restore()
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
 if(cam.ar>.14)for(let j=0;j<72;j++){let a=j/72*TAU,major=j%6===0,inner=radius-(major?1.12:j%2===0?.68:.34);if(!major&&cam.numbers<.48)continue;path([[center[0]+Math.sin(a)*inner,.7,center[2]+Math.cos(a)*inner],[center[0]+Math.sin(a)*radius,.7,center[2]+Math.cos(a)*radius]],major?"#d4f9fa":"#6dafb8",major?1.0:.65);
 if(major&&cam.numbers>.55){let p=project([center[0]+Math.sin(a)*(radius+2.3),.7,center[2]+Math.cos(a)*(radius+2.3)]),c=project(center);if(p&&c&&Math.hypot(p[0]-c[0],p[1]-c[1])>33&&p[0]>14&&p[0]<w-14&&p[1]>35&&p[1]<h-12){ctx.font="500 "+Math.round(7*scale*cam.numbers)+"px monospace";ctx.textAlign="center";ctx.fillStyle="#a2d0d8";ctx.fillText((["N","W","S","E"][j/18]||String((360-j*5)%360).padStart(3,"0")),p[0],p[1]-4)}}}
 if(cam.ar>.08){
  let arrow=(d,b)=>[state.x+cam.f[0]*d+cam.r[0]*b,.75,state.z+cam.f[1]*d+cam.r[1]*b];
  path([arrow(radius-1,-.59),arrow(radius+.3,0),arrow(radius-1,.59)],"#6ffff6",1.65);
  path([arrow(radius+.3,0),arrow(radius+4,0)],"#92f5ff",.86)
 }
 ctx.globalAlpha=alpha;
 let nav=[];for(let i=8;i<285;i+=5){let p=pathPoint(state.s+i);if(state.known(p.x,p.z)<.25)break;nav.push([p.x,.35,p.z])}path(nav,"#f4b970d9",1.3,[5,5]);
 // The labels are anchored to real obstacle geometry, never invented hazard coordinates.
 let candidates=state.hazards.filter(o=>o.d<190),used=[];
 for(let a of candidates){if(used.length>=3)break;let p=project([a.x,a.h*.65,a.z]);if(!p||p[0]<16||p[0]>w-16||p[1]<36||p[1]>h-60)continue;
 if(used.some(b=>Math.abs(b[1]-p[1])<28))continue;let right=p[0]<w*.56,boxw=102*scale,tx=clamp(p[0]+(right?18:-boxw-18),5,w-boxw-5),ty=clamp(p[1]-22,30,h-35);if(tx<135&&ty<140)continue;
 ctx.strokeStyle=a.clearance<3?"#e46d6d":"#e6ad6b";ctx.lineWidth=.75;ctx.beginPath();ctx.moveTo(p[0],p[1]);ctx.lineTo(right?tx:tx+boxw,ty+5);ctx.stroke();ctx.fillStyle="#e9b576";ctx.beginPath();ctx.arc(p[0],p[1],1.9,0,TAU);ctx.fill();
 ctx.fillStyle="#071924e5";ctx.fillRect(tx,ty,boxw,25*scale);ctx.strokeStyle="#b384538a";ctx.strokeRect(tx,ty,boxw,25*scale);ctx.font="600 "+Math.round(8*scale)+"px monospace";ctx.textAlign="left";ctx.fillStyle="#efbb7a";ctx.fillText(a.id,tx+5,ty+3);ctx.fillStyle="#c2d6dc";ctx.fillText(a.h<0?(ko?"수중 암초":"REEF"):(ko?"암초":"ROCK"),tx+5,ty+13*scale);ctx.textAlign="right";ctx.fillText(Math.round(a.d)+" m",tx+boxw-4,ty+13*scale);used.push(p)}
 ctx.restore();
}
function makeFlow(gl,state,terrain){
 const tracks=[],MAX=420;
 // Deterministic, irregular water streaks. World-space flow persists while the camera alone moves.
 function seed(p,i){let j=Math.floor(state.time/6),q=pathPoint(state.s+(hash(i,73+j)-.46)*510);p.x=q.x+(hash(i,79+j)-.5)*135;p.z=q.z+(hash(i,81+j)-.5)*124;p.life=2+hash(i,22)*13;p.age=0;p.len=.8+hash(i,83)*4;p.bright=.10+hash(i,31)*.3}
 terrain.near=[];for(let i=0;i<MAX;i++){let p={};seed(p,i);tracks.push(p)}
 const va=gl.createVertexArray(),b=gl.createBuffer();gl.bindVertexArray(va);gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,28,0);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,4,gl.FLOAT,false,28,12);gl.bindVertexArray(null);
 let buf=new Float32Array((MAX*2+900)*7);
 function draw(dt,program,vp,digital){let o=0;terrain.near=islands.filter(a=>Math.abs(a.z-state.z)<460&&Math.abs(a.x-state.x)<460);
 const vertex=(x,y,z,r,g,b,a)=>{buf.set([x,y,z,r,g,b,a],o);o+=7};
 const seg=(x,z,x2,z2,alpha,cr=.20,cg=.65,cb=.72)=>{vertex(x,.085,z,cr,cg,cb,alpha*.15);vertex(x2,.085,z2,cr,cg,cb,alpha)}
 for(let i=0;i<tracks.length;i++){let p=tracks[i];p.age+=dt;if(p.age>p.life||Math.hypot(p.x-state.x,p.z-state.z)>470||terrain.height(p.x,p.z)>0){seed(p,i);continue}
 let s=surface(p.x,p.z,terrain.near),vx=s[1]*5.4,vz=s[2]*5.4;

 let turb=noise(p.x*.032,p.z*.029)-.5;vx+=turb*1.4;vz+=turb*.6;p.x+=vx*dt;p.z+=vz*dt;
 if(terrain.height(p.x,p.z)>0)continue;let a=p.bright*smooth(p.age/.6)*smooth((p.life-p.age)/1);seg(p.x-vx*p.len*.22,p.z-vz*p.len*.22,p.x,p.z,a*(.48+digital*.42))}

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
   let terrain=await makeTerrain(gl,()=>disposed,pathPoint(readState().s)),ship=makeShip(gl),state=makeSimulation(terrain),flow=makeFlow(gl,state,terrain);
   let texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,MAPW,MAPH,0,gl.RED,gl.UNSIGNED_BYTE,state.survey);
   let uniform={};for(let k of ["boat","vp","model","kind","eye","t","digital","climate","rings[0]","hazards[0]","survey"])uniform[k]=gl.getUniformLocation(pr,k);
   engine={gl,pr,lp,terrain,ship,state,flow,texture,uniform};gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE);gl.clearColor(.041,.145,.20,1);ready=true;initializing=false;dimsDirty=true;sync();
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
  gl.uniform4fv(U.boat,[state.x,state.z,f[0],f[1]]);
  gl.uniformMatrix4fv(U.model,false,identity());terrain.update(state.x,state.z);
  for(let pass of [0,2]){
   gl.uniform1i(U.kind,pass);
   if(pass===2){gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA)}
   for(let tile of terrain.tiles){
    if(pass===2&&!tile.water)continue;
    let dx=tile.x-cam.eye[0],dz=tile.z-cam.eye[2];
    if((tile.x-state.x)**2+(tile.z-state.z)**2>960**2)continue;
    let v=cam.vp,clip=v[3]*tile.x+v[11]*tile.z+v[15];
    if(clip< -235||Math.abs(v[0]*tile.x+v[8]*tile.z+v[12])>clip+260+250*w**-1*h)continue;
    gl.bindVertexArray(tile.va);gl.drawElements(gl.TRIANGLES,tile.n,gl.UNSIGNED_INT,0)
   }
  }
  gl.uniformMatrix4fv(U.model,false,m);gl.uniform1i(U.kind,1);gl.bindVertexArray(ship.va);gl.drawArrays(gl.TRIANGLES,0,ship.n);gl.disable(gl.BLEND);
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

