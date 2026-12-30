(globalThis.TURBOPACK||(globalThis.TURBOPACK=[])).push(["object"==typeof document?document.currentScript:void 0,18542,a=>{"use strict";var b=a.i(43476),c=a.i(71645);let d=a=>{let b=/^#?([0-9a-f]{6})$/i.exec(a.trim()),c=b?parseInt(b[1],16):818166;return[(c>>16&255)/255,(c>>8&255)/255,(255&c)/255]},e=`
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}`,f=`
precision highp float;
varying vec2 vUv;
uniform vec2 uRes;
uniform sampler2D uText;
uniform sampler2D uOrb;
uniform vec3 uGround;
uniform vec2 uSkyOff;
uniform vec3 uO;
uniform float uT;
uniform float uTextOn;
uniform float uOrbOn;
uniform float uRingA;
uniform float uRingP;
uniform vec3 uOrbTex;
uniform vec3 uShade;
uniform vec3 uHalo;

// The ground: one blue, a very soft lift toward the bottom and a wide pool of light (the far plane).
vec3 groundAt(vec2 p) {
  vec2 s = (p - uSkyOff) / uRes;
  vec3 g = mix(uGround, mix(uGround, vec3(1.0), 0.32), smoothstep(0.62, 1.05, s.y) * 0.7);
  vec2 lq = (s - vec2(0.5, 0.42)) * vec2(uRes.x / uRes.y, 1.0);
  g = mix(g, mix(uGround, vec3(1.0), 0.18), exp(-dot(lq, lq) * 3.2) * 0.5);
  return g;
}
float textA(vec2 p) {
  return texture2D(uText, p / uRes).a * uTextOn;
}
// The ball's warm palette: deep red, red, orange, coral, pale streak.
vec3 warm(float s) {
  vec3 c = mix(vec3(0.43, 0.04, 0.05), vec3(0.75, 0.14, 0.06), smoothstep(0.0, 0.3, s));
  c = mix(c, vec3(0.93, 0.31, 0.11), smoothstep(0.3, 0.55, s));
  c = mix(c, vec3(1.0, 0.54, 0.38), smoothstep(0.55, 0.8, s));
  return mix(c, vec3(1.0, 0.84, 0.76), smoothstep(0.8, 1.0, s));
}
float key(vec3 c) {
  return smoothstep(0.38, 0.93, dot(c, vec3(0.299, 0.587, 0.114)) - 0.5 * (c.r - c.b));
}
vec3 sceneAt(vec2 p) {
  vec4 t = texture2D(uText, p / uRes) * uTextOn;
  return mix(groundAt(p), t.rgb, t.a);
}

void main() {
  vec2 p = vUv * uRes;
  vec2 c = uO.xy;
  float R = uO.z;
  vec2 v = p - c;
  vec2 q = v / R;
  float d = length(q);

  // The type and ground near the ball swell toward its rim, with a faint rainbow split.
  vec3 col;
  float near = (1.0 - smoothstep(1.0, 1.75, d)) * uOrbOn;
  if (near > 0.0) {
    float m = 1.0 - 0.13 * near * near;
    float ca = 0.0035 * near;
    col = vec3(sceneAt(c + v * (m - ca)).r, sceneAt(c + v * m).g, sceneAt(c + v * (m + ca)).b);
  } else {
    col = sceneAt(p);
  }

  // Its soft shadow on the type, light from the upper left, and the warm caustic inside it.
  vec2 sq = (v - vec2(0.2, 0.5) * R) / (R * vec2(1.0, 0.92));
  float sh = 1.0 - smoothstep(0.3, 1.22, length(sq));
  col *= mix(vec3(1.0), uShade, sh * 0.5 * uOrbOn);
  vec2 cq = (v - vec2(0.34, 0.98) * R) / (R * vec2(0.46, 0.2));
  col += vec3(1.0, 0.55, 0.3) * exp(-dot(cq, cq) * 1.6) * 0.16 * uOrbOn;
  // The light around it: a pale halo on the blue, a touch of its warmth near the rim.
  float halo = exp(-max(d - 1.0, 0.0) * 2.4) * step(1.0, d) * uOrbOn;
  col = mix(col, uHalo, halo * 0.34);
  col += vec3(0.5, 0.18, 0.05) * 0.05 * exp(-max(d - 1.0, 0.0) * 9.0) * step(1.0, d) * uOrbOn;

  // Ripples while it rings.
  if (uRingA > 0.0) {
    for (int k = 0; k < 2; k++) {
      float ph = fract(uRingP + float(k) * 0.5);
      float rr = 1.04 + ph * 1.1;
      float band = exp(-pow((d - rr) / 0.022, 2.0)) * (1.0 - ph) * (1.0 - ph);
      col = mix(col, vec3(1.0), band * uRingA * 0.55 * step(1.0, d));
    }
  }

  if (d < 1.0) {
    // Seen through the glass: the type magnified, with a chromatic edge.
    float m = 0.5 + 0.3 * d * d;
    float ca = 0.04 * d * d;
    vec3 ta = vec3(textA(c + v * (m - ca)), textA(c + v * m), textA(c + v * (m + ca)));

    // The marbled interior: a slow turn, a slower swirl that winds and unwinds, and a gentle flow.
    float ang = uT * 0.07 + 0.55 * sin(uT * 0.16) * (1.0 - d) * (1.0 - d);
    float cs = cos(ang);
    float sn = sin(ang);
    vec2 r = vec2(cs * q.x - sn * q.y, sn * q.x + cs * q.y);
    r += 0.055 * (1.0 - d * d) * vec2(sin(r.y * 3.3 + uT * 0.41), sin(r.x * 2.9 - uT * 0.37));
    vec3 sw = texture2D(uOrb, uOrbTex.xy + r * uOrbTex.z * 0.94).rgb;
    vec3 orb = warm(0.1 + 0.8 * key(sw));
    // Volume: lit from the upper left, deeper toward the lower right rim.
    float lit = dot(normalize(vec3(q, sqrt(max(0.0, 1.0 - d * d)))), normalize(vec3(-0.45, -0.55, 0.7)));
    orb *= 0.62 + 0.5 * clamp(lit, 0.0, 1.0);
    orb = mix(orb, orb * vec3(0.55, 0.32, 0.4), smoothstep(0.7, 1.0, d) * smoothstep(-0.2, 0.6, q.x + q.y) * 0.7);
    // The type through it, warm white.
    orb = mix(orb, vec3(1.0, 0.92, 0.86), ta * 0.82);
    // Gloss that stays put: the window highlight and sparkles from the image, a soft spot, a thin rim.
    vec3 fx = texture2D(uOrb, uOrbTex.xy + q * uOrbTex.z * 0.985).rgb;
    float hi = smoothstep(0.86, 0.99, min(fx.r, min(fx.g, fx.b)));
    orb = mix(orb, vec3(1.0, 0.95, 0.92), hi * 0.42);
    vec2 gq = (q - vec2(-0.36, -0.44)) / vec2(0.34, 0.24);
    orb += vec3(1.0, 0.9, 0.85) * exp(-dot(gq, gq) * 1.4) * 0.3;
    orb = mix(orb, vec3(1.0, 0.72, 0.6), smoothstep(0.9, 1.0, d) * smoothstep(0.2, -0.6, q.x + q.y) * 0.5);
    float e = smoothstep(1.0, 1.0 - 2.4 / R, d);
    col = mix(col, orb, e * uOrbOn);
  }
  gl_FragColor = vec4(col, 1.0);
}`,g=[{label:"Product",href:"#product"},{label:"How it works",href:"#how"},{label:"FAQ",href:"#faqs"}];function h({brand:a="Praxis",line1:j="Your whole stack,",line2:k="composed to order.",lede:l="Pick a framework, a backend, a database and a deploy target. Praxis validates the set and writes one coherent repository.",cta:m="Watch it compose",busy:n="Resolving…",done:o="Composed",command:p="npx praxiflow",speaker:q="praxis",result:r="Resolved 8 modules, composed them in staging, then wrote my-app/. Nothing partial.",links:s=g,navCta:t={label:"Agent Wiki",href:"https://github.com/sidhxntt/Praxis/wiki/Agent-Guide"},stat:u=["40","landing-page styles ship with the CLI"],meta:v="Next.js · Vite · Vue · Astro · Angular · Express",ground:w="#2563eb",accent:x="#bfdbfe",ink:y="#1d4ed8",deep:z="#172554",shade:A="#99a8db",halo:B="#dbeafe",drift:C=1,orb:D="",sound:E=!0,onCta:F,demo:G=!0,altLabel:H,onAlt:I,grain:J="data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='200' height='200' filter='url(%23n)'/></svg>",softwareGL:K=!0,ball:L=!0}){let M,N=(0,c.useRef)(null),O=(0,c.useRef)(null),P=(0,c.useRef)(null),Q=(0,c.useRef)(null),R=(0,c.useRef)(null),S=(0,c.useRef)({x:0,y:0,on:!1}),T=(0,c.useRef)(-1),U=(0,c.useRef)(C),V=(0,c.useRef)(d(w)),W=(0,c.useRef)(d(A)),X=(0,c.useRef)(d(B));(0,c.useEffect)(()=>{U.current=C,V.current=d(w),W.current=d(A),X.current=d(B)},[C,w,A,B]);let[Y,Z]=(0,c.useState)(!1),[$,_]=(0,c.useState)("idle"),[aa,ab]=(0,c.useState)(""),[ac,ad]=(0,c.useState)(!1),ae=(0,c.useRef)([]),af=(M=(0,c.useRef)(null),(0,c.useEffect)(()=>()=>void M.current?.close().catch(()=>{}),[]),(0,c.useCallback)(a=>{if(!E||"1"===document.documentElement.dataset.cdMute)return;let b=navigator.userActivation;if(!b||b.hasBeenActive)try{let b,c=window.AudioContext??window.webkitAudioContext;if(!c)return;let d=M.current??=new c;"suspended"===d.state&&d.resume();let e=d.currentTime+(a.at??0),f=Math.min(a.d??.04,.06),g=d.createGain();if(g.gain.setValueAtTime(1e-4,e),g.gain.exponentialRampToValueAtTime(Math.min(a.g??.03,.06),e+(a.noise?.006:.005)),g.gain.exponentialRampToValueAtTime(1e-4,e+f),g.connect(d.destination),a.noise){let c=d.createBuffer(1,Math.ceil(d.sampleRate*f),d.sampleRate),e=c.getChannelData(0);for(let a=0;a<e.length;a++)e[a]=2*Math.random()-1;let h=d.createBufferSource();h.buffer=c;let i=d.createBiquadFilter();i.type="bandpass",i.frequency.value=a.f,i.Q.value=1.4,h.connect(i).connect(g),b=h}else{let c=d.createOscillator();c.type=a.type??"sine",c.frequency.setValueAtTime(a.f,e),a.to&&c.frequency.exponentialRampToValueAtTime(a.to,e+f),c.connect(g),b=c}b.start(e),b.stop(e+f+.01)}catch{}},[E]));(0,c.useEffect)(()=>()=>ae.current.forEach(a=>window.clearTimeout(a)),[]);let ag=(0,c.useCallback)(()=>{if(F?.(),!G||"idle"!==$)return;ae.current.forEach(a=>window.clearTimeout(a)),ae.current=[],_("ring"),ab(""),T.current=performance.now();for(let a=0;a<2;a++)for(let b=0;b<9;b++)af({f:520+40*b+60*a,d:.03,g:.018,at:.75*a+.05*b});af({f:2600,noise:!0,d:.03,g:.03,at:1.55}),af({f:660,d:.06,g:.026,type:"triangle",at:1.64}),af({f:990,d:.06,g:.022,type:"triangle",at:1.74});let a=r.split(" ");ae.current.push(window.setTimeout(()=>{_("live"),a.forEach((b,c)=>ae.current.push(window.setTimeout(()=>ab(a.slice(0,c+1).join(" ")),85*c)))},1550)),ae.current.push(window.setTimeout(()=>{_("idle"),ab("")},5200))},[af,G,F,r,$]),ah=(0,c.useCallback)(()=>{af({f:1320,d:.03,g:.02,type:"triangle"}),navigator.clipboard?.writeText(p).then(()=>{ad(!0),ae.current.push(window.setTimeout(()=>ad(!1),1600))},()=>{})},[af,p]);(0,c.useEffect)(()=>{let a,b=N.current,c=O.current;if(!L||!b||!c)return;let d=window.matchMedia("(prefers-reduced-motion: reduce)").matches,g=c.getContext("webgl",{antialias:!1,alpha:!1,premultipliedAlpha:!1});if(!g)return;if(!K){let a=g.getExtension("WEBGL_debug_renderer_info"),b=String(a?g.getParameter(a.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER));if(/swiftshader|llvmpipe|softpipe|software|basic render/i.test(b))return void g.getExtension("WEBGL_lose_context")?.loseContext()}let h=(a,b)=>{let c=g.createShader(a);return g.shaderSource(c,b),g.compileShader(c),c},i=g.createProgram();if(g.attachShader(i,h(g.VERTEX_SHADER,e)),g.attachShader(i,h(g.FRAGMENT_SHADER,f)),g.linkProgram(i),!g.getProgramParameter(i,g.LINK_STATUS))return;g.useProgram(i);let j=g.createBuffer();g.bindBuffer(g.ARRAY_BUFFER,j),g.bufferData(g.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),g.STATIC_DRAW);let k=g.getAttribLocation(i,"aPos");g.enableVertexAttribArray(k),g.vertexAttribPointer(k,2,g.FLOAT,!1,0,0);let l={res:g.getUniformLocation(i,"uRes"),ground:g.getUniformLocation(i,"uGround"),skyOff:g.getUniformLocation(i,"uSkyOff"),o:g.getUniformLocation(i,"uO"),t:g.getUniformLocation(i,"uT"),textOn:g.getUniformLocation(i,"uTextOn"),orbOn:g.getUniformLocation(i,"uOrbOn"),ringA:g.getUniformLocation(i,"uRingA"),ringP:g.getUniformLocation(i,"uRingP"),orbTex:g.getUniformLocation(i,"uOrbTex"),shade:g.getUniformLocation(i,"uShade"),halo:g.getUniformLocation(i,"uHalo")};g.uniform1i(g.getUniformLocation(i,"uText"),1),g.uniform1i(g.getUniformLocation(i,"uOrb"),2),g.uniform3f(l.orbTex,.49705,.50312,.4634);let m=a=>{let b=g.createTexture();return g.activeTexture(g.TEXTURE0+a),g.bindTexture(g.TEXTURE_2D,b),g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR),g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.LINEAR),g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE),g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE),g.texImage2D(g.TEXTURE_2D,0,g.RGBA,1,1,0,g.RGBA,g.UNSIGNED_BYTE,new Uint8Array([0,0,0,0])),b},n=m(1),o=m(2),p=0,q=0,r=!1;(a=new Image).decoding="async",a.onload=()=>{r||(g.activeTexture(g.TEXTURE0+2),g.bindTexture(g.TEXTURE_2D,o),g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,a),(()=>p=1)(),M())},a.src=D;let s=document.createElement("canvas"),t=s.getContext("2d"),u={w:1,h:1,restX:0,restY:0,r:1,hx:0,ax:0,yLow:0},v=1,w=()=>{let a=P.current,d=Q.current,e=R.current;if(!a||!d||!e)return;let f=b.offsetWidth,h=b.offsetHeight,i=b.getBoundingClientRect(),j=f/Math.max(1,i.width),k=a=>{let b=a.getBoundingClientRect();return{x:(b.left-i.left)*j,y:(b.top-i.top)*j,w:b.width*j,h:b.height*j}},m=Math.max(1,Math.round(f*(v=Math.min(2,window.devicePixelRatio||1)))),o=Math.max(1,Math.round(h*v));(c.width!==m||c.height!==o)&&(c.width=m,c.height=o);let p=k(a),r=k(d),w=k(e),x=p.w/2;u={w:f,h,restX:p.x+p.w/2,restY:p.y+p.h/2,r:x,hx:r.x+r.w/2,ax:r.w*(f<640?.26:.4),yLow:Math.max(p.y+p.h/2,w.y-x-10)},t&&(s.width=m,s.height=o,t.setTransform(v,0,0,v,0,0),t.clearRect(0,0,f,h),d.querySelectorAll("[data-w]").forEach(a=>{let b=getComputedStyle(a),c=k(a);t.font=`${b.fontStyle} ${b.fontWeight} ${b.fontSize} ${b.fontFamily}`,t.letterSpacing="normal"===b.letterSpacing?"0px":b.letterSpacing,t.fillStyle=b.color,t.textBaseline="alphabetic";let d=t.measureText("Hg"),e=d.fontBoundingBoxAscent||.9*parseFloat(b.fontSize),f=d.fontBoundingBoxDescent||.25*parseFloat(b.fontSize);t.fillText(a.textContent??"",c.x,c.y+c.h*e/(e+f))}),g.activeTexture(g.TEXTURE1),g.bindTexture(g.TEXTURE_2D,n),g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,s),q=1,g.viewport(0,0,m,o),g.uniform2f(l.res,m,o),M())},x=9.5,y=0,z=0,A=!0,B=!1,C=+!!d,E={x:0,y:0},F={x:0,y:0},G=!1,H=a=>{z=0;let b=y?Math.min(.05,(a-y)/1e3):0;y=a,d||(x+=b,C=Math.min(1,C+b/1.1));let c=1-Math.pow(1-C,3),e=2*Math.PI/30*Math.max(.2,U.current),f=x*e,h=d?u.restX:u.hx+u.ax*Math.sin(f),i=d?u.restY:u.restY+(u.yLow-u.restY)*(.5+.5*Math.sin(2*f-.6)),j=S.current,k=1-Math.exp(-(2.6*b)),m=j.on&&!d?Math.max(-130,Math.min(130,(j.x-h)*.28)):0,n=j.on&&!d?Math.max(-70,Math.min(70,(j.y-i)*.22)):0;E.x+=(m-E.x)*k,E.y+=(n-E.y)*k;let o=j.on?j.x/u.w*2-1:0,r=j.on?j.y/u.h*2-1:0,s=16*o+(d?0:6*Math.sin(.23*x)),t=10*r+(d?0:3*Math.cos(.19*x));F.x+=(s-F.x)*(d?1:k),F.y+=(t-F.y)*(d?1:k),h+=E.x-F.x,i=Math.min(u.yLow+6,i+E.y)-F.y;let w=0,A=0,D=0;if(T.current>0){let b=(a-T.current)/1e3;b<1.5&&(w=.04*(.5-.5*Math.cos(2*Math.PI*b/.75))),A=b<1.5?Math.min(1,b/.15):Math.max(0,1-(b-1.5)/.7),D=b/.75,b>2.4&&(T.current=-1)}let I=u.r*(.94+.06*c)*(1+w);i+=(1-c)*18,g.uniform3f(l.o,h*v,i*v,I*v),g.uniform2f(l.skyOff,(.4*F.x+(d?0:.022*Math.sin(.075*x)*u.w))*v,.4*F.y*v),g.uniform3fv(l.ground,V.current),g.uniform3fv(l.shade,W.current),g.uniform3fv(l.halo,X.current),g.uniform1f(l.t,x),g.uniform1f(l.textOn,q),g.uniform1f(l.orbOn,p*c),g.uniform1f(l.ringA,A),g.uniform1f(l.ringP,D),g.drawArrays(g.TRIANGLES,0,3),!G&&q&&p&&(G=!0,Z(!0)),B&&!d&&(z=requestAnimationFrame(H))},I=()=>{B||!A||document.hidden||(B=!0,y=0,z=requestAnimationFrame(H))},J=()=>{B=!1,z&&cancelAnimationFrame(z),z=0};function M(){!d&&B||z||(z=requestAnimationFrame(H))}let Y=new ResizeObserver(w);Y.observe(b),w(),document.fonts?.ready.then(()=>!r&&w());let $=()=>!r&&w();document.fonts?.addEventListener?.("loadingdone",$);let _=new IntersectionObserver(([a])=>{(A=a.isIntersecting)&&!d?I():J()});_.observe(b);let aa=()=>document.hidden?J():!d&&I();return document.addEventListener("visibilitychange",aa),d?M():I(),()=>{r=!0,J(),Y.disconnect(),_.disconnect(),document.removeEventListener("visibilitychange",aa),document.fonts?.removeEventListener?.("loadingdone",$),g.deleteTexture(n),g.deleteTexture(o),g.deleteBuffer(j),g.deleteProgram(i)}},[L,D,K]);let ai=a=>a.split(" ").map((a,c,d)=>(0,b.jsxs)("span",{children:[(0,b.jsx)("span",{"data-w":"",children:a}),c<d.length-1?" ":""]},c));return(0,b.jsxs)("section",{ref:N,className:`pxh${Y?" pxh-live":""}${L?"":" pxh-noball"}`,style:{"--pxh-accent":x,"--pxh-ground":w,"--pxh-ink":y,"--pxh-deep":z,"--pxh-grain":`url("${J}")`},onPointerMove:a=>{let b=N.current;if(!b||"touch"===a.pointerType)return;let c=b.getBoundingClientRect(),d=b.offsetWidth/Math.max(1,c.width);S.current={x:(a.clientX-c.left)*d,y:(a.clientY-c.top)*d,on:!0}},onPointerLeave:()=>{S.current={...S.current,on:!1}},id:"home","aria-label":a,children:[(0,b.jsx)("style",{children:i}),L&&(0,b.jsx)("canvas",{ref:O,className:"pxh-gl","aria-hidden":"true"}),(0,b.jsx)("div",{className:"pxh-grain","aria-hidden":"true"}),(0,b.jsxs)("header",{className:"pxh-nav",children:[(0,b.jsxs)("a",{className:"pxh-logo",href:"#home",children:[(0,b.jsx)("span",{className:"pxh-dot","aria-hidden":"true"}),a]}),(0,b.jsx)("nav",{className:"pxh-links","aria-label":"Main",children:s.map(a=>(0,b.jsx)("a",{href:a.href,children:a.label},a.href))}),(0,b.jsx)("a",{className:"pxh-try",href:t.href,children:t.label})]}),(0,b.jsxs)("div",{className:"pxh-stage",children:[L&&(0,b.jsx)("div",{ref:P,className:"pxh-slot","aria-hidden":"true",children:(0,b.jsx)("img",{className:"pxh-orbimg",src:D,alt:"",draggable:!1})}),(0,b.jsxs)("h1",{ref:Q,className:"pxh-h",children:[(0,b.jsx)("span",{className:"pxh-l1",children:ai(j)})," ",(0,b.jsx)("span",{className:"pxh-l2",children:ai(k)})]}),(0,b.jsx)("p",{ref:R,className:"pxh-p",children:l}),(0,b.jsxs)("div",{className:"pxh-cta",children:[(0,b.jsxs)("button",{type:"button",className:"pxh-btn pxh-main",onClick:ag,"aria-live":"polite","data-state":$,children:[(0,b.jsx)("span",{className:"pxh-ico","aria-hidden":"true",children:(0,b.jsxs)("svg",{viewBox:"0 0 16 16",width:"15",height:"15",fill:"none",stroke:"currentColor",strokeWidth:"1.8",strokeLinecap:"round",strokeLinejoin:"round",children:[(0,b.jsx)("path",{d:"M2.5 4l4 4-4 4"}),(0,b.jsx)("path",{d:"M8.5 12.5h5"})]})}),"ring"===$?n:"live"===$?o:m]}),I?(0,b.jsx)("button",{type:"button",className:"pxh-btn pxh-alt",onClick:I,children:H}):(0,b.jsxs)("button",{type:"button",className:"pxh-btn pxh-alt pxh-cmd",onClick:ah,"aria-label":`Copy ${p}`,children:[(0,b.jsx)("span",{className:"pxh-sigil","aria-hidden":"true",children:"$"}),p,(0,b.jsx)("span",{className:"pxh-copied","aria-live":"polite",children:ac?"Copied":""})]}),(0,b.jsx)("p",{className:"pxh-said","aria-live":"polite",children:aa?(0,b.jsxs)(b.Fragment,{children:[(0,b.jsx)("b",{children:q})," ",aa]}):null})]})]}),(0,b.jsxs)("footer",{className:"pxh-foot",children:[(0,b.jsxs)("span",{className:"pxh-stat",children:[(0,b.jsx)("i",{"aria-hidden":"true"})," ",(0,b.jsx)("b",{children:u[0]})," ",u[1]]}),(0,b.jsx)("span",{className:"pxh-meta",children:v})]})]})}let i=`

.pxh {
  container-type: inline-size;
  width: 100%;
  height: var(--design-h, 100svh);
  min-height: 640px;
  position: relative;
  overflow: hidden;
  isolation: isolate;
  color: #fff;
  font-family: "Inter Tight", ui-sans-serif, system-ui, sans-serif;
  background: linear-gradient(180deg, var(--pxh-ground) 0%, var(--pxh-ground) 62%, color-mix(in srgb, var(--pxh-ground) 78%, #fff) 108%);
  -webkit-font-smoothing: antialiased;
}
.pxh-gl {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: 0;
  opacity: 0;
  transition: opacity .5s ease;
}
.pxh-live .pxh-gl { opacity: 1; }
.pxh-noball {
  background:
    radial-gradient(62% 58% at 50% 44%, color-mix(in srgb, #fff 20%, transparent), transparent 72%),
    linear-gradient(180deg, var(--pxh-ground) 0%, var(--pxh-ground) 62%, color-mix(in srgb, var(--pxh-ground) 78%, #fff) 108%);
}
.pxh-grain {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  opacity: .12;
  mix-blend-mode: overlay;
  background-image: var(--pxh-grain);
}

.pxh-nav {
  position: absolute;
  left: 44px;
  right: 44px;
  top: 30px;
  z-index: 5;
  display: flex;
  align-items: center;
  gap: 30px;
  font-size: 14px;
  font-weight: 500;
}
.pxh-logo {
  margin-right: auto;
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 18px;
  font-weight: 600;
  color: inherit;
  text-decoration: none;
  letter-spacing: -.01em;
}
.pxh-dot { width: 16px; height: 16px; border-radius: 50%; background: #fff; }
.pxh-links { display: flex; gap: 28px; }
.pxh-links a { color: inherit; opacity: .78; text-decoration: none; transition: opacity .2s; }
.pxh-links a:hover { opacity: 1; }
.pxh-try {
  text-decoration: none;
  font: inherit;
  font-size: 13.5px;
  border: 0;
  cursor: pointer;
  padding: 10px 18px;
  border-radius: 999px;
  background: #fff;
  color: var(--pxh-ink);
  transition: transform .18s ease, background .2s;
}
.pxh-try:hover { background: color-mix(in srgb, var(--pxh-ground) 9%, #fff); }
.pxh-try:active { transform: scale(.97); }

.pxh-stage {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 64px 24px 44px;
  pointer-events: none;
}
.pxh-stage > * { pointer-events: auto; }
.pxh-slot {
  --orb: clamp(170px, 22.9cqi, 340px);
  width: var(--orb);
  height: var(--orb);
  margin-bottom: 20px;
  flex: none;
  pointer-events: none;
}
.pxh-orbimg {
  width: 100%;
  height: 100%;
  display: block;
  filter: hue-rotate(-28deg) saturate(1.9) brightness(.92) drop-shadow(0 40px 50px color-mix(in srgb, var(--pxh-deep) 30%, transparent));
  transition: opacity .5s ease;
}
.pxh-live .pxh-orbimg { opacity: 0; }
.pxh-h {
  margin: 0;
  font-weight: 500;
  transition: opacity .5s ease;
}
.pxh-live .pxh-h { opacity: 0; }
.pxh-l1 {
  display: block;
  font-size: min(74px, 9.6cqi);
  letter-spacing: -.045em;
  line-height: 1;
}
.pxh-l2 {
  display: block;
  font-family: "Instrument Serif", ui-serif, Georgia, serif;
  font-style: italic;
  font-weight: 400;
  font-size: min(96px, 11.8cqi);
  line-height: 1;
  letter-spacing: -.02em;
  color: var(--pxh-accent);
}
.pxh-p {
  margin: 22px auto 0;
  max-width: 470px;
  font-size: 16px;
  line-height: 1.5;
  color: rgba(255, 255, 255, .84);
}
.pxh-cta {
  position: relative;
  margin-top: 26px;
  display: flex;
  gap: 12px;
  justify-content: center;
}
.pxh-btn {
  font: inherit;
  font-size: 15px;
  font-weight: 500;
  border: 0;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 9px;
  padding: 14px 24px;
  border-radius: 999px;
  transition: transform .18s ease, box-shadow .2s, background .2s;
}
.pxh-btn:active { transform: scale(.97); }
.pxh-main {
  background: #fff;
  color: var(--pxh-ink);
  min-width: 176px;
  justify-content: center;
  box-shadow: 0 10px 26px -12px color-mix(in srgb, var(--pxh-deep) 60%, transparent);
}
.pxh-main:hover { background: color-mix(in srgb, var(--pxh-ground) 6%, #fff); }
.pxh-main[data-state="ring"] .pxh-ico { animation: pxh-ring .375s ease-in-out infinite alternate; }
.pxh-ico { display: inline-flex; }
.pxh-alt {
  background: rgba(255, 255, 255, .14);
  color: #fff;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .42);
}
.pxh-alt:hover { background: rgba(255, 255, 255, .22); }
.pxh-cmd { position: relative; }
.pxh-sigil { opacity: .6; margin-right: -3px; }
.pxh-copied {
  position: absolute;
  left: 50%;
  bottom: calc(100% + 8px);
  transform: translateX(-50%);
  font-size: 12px;
  color: var(--pxh-accent);
  pointer-events: none;
}
.pxh-btn:focus-visible, .pxh-try:focus-visible, .pxh-links a:focus-visible, .pxh-logo:focus-visible {
  outline: 2px solid var(--pxh-accent);
  outline-offset: 3px;
}
.pxh-said {
  position: absolute;
  top: calc(100% + 16px);
  left: 50%;
  transform: translateX(-50%);
  width: max-content;
  max-width: min(560px, 90cqi);
  margin: 0;
  font-size: 14.5px;
  line-height: 1.45;
  color: #fff;
  min-height: 1.45em;
}
.pxh-said b { color: var(--pxh-accent); font-weight: 600; margin-right: 4px; }
@keyframes pxh-ring { from { transform: rotate(-10deg); } to { transform: rotate(10deg); } }

.pxh-foot {
  position: absolute;
  left: 44px;
  right: 44px;
  bottom: 26px;
  z-index: 3;
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12.5px;
  color: rgba(255, 255, 255, .78);
}
.pxh-stat { display: inline-flex; align-items: center; gap: 6px; }
.pxh-stat b { font-weight: 600; color: #fff; font-variant-numeric: tabular-nums; }
.pxh-stat i { width: 7px; height: 7px; border-radius: 50%; background: #7dffc4; box-shadow: 0 0 0 3px rgba(125, 255, 196, .25); }

@container (max-width: 860px) {
  .pxh-links { display: none; }
  .pxh-meta { display: none; }
  .pxh-foot { justify-content: center; }
}
@container (max-width: 640px) {
  .pxh-nav { left: 20px; right: 20px; top: 22px; }
  .pxh-stage { padding: 80px 20px 96px; }
  .pxh-slot { --orb: clamp(150px, 50cqi, 220px); margin-bottom: 26px; }
  .pxh-p { font-size: 15px; max-width: 310px; margin-top: 18px; }
  .pxh-cta { margin-top: 22px; gap: 8px; }
  .pxh-btn { padding: 13px 18px; font-size: 14.5px; }
  .pxh-main { min-width: 0; }
  .pxh-said { font-size: 13.5px; width: 86cqi; }
  .pxh-foot { bottom: 22px; left: 20px; right: 20px; }
}

@media (prefers-reduced-motion: reduce) {
  .pxh-gl, .pxh-h, .pxh-orbimg { transition: none; }
  .pxh-main[data-state="ring"] .pxh-ico { animation: none; }
}
`,j={src:a.i(37713).default,width:200,height:200,blurWidth:0,blurHeight:0},k="https://github.com/sidhxntt/Praxis",l=["Next.js","Vite (React)","Vue","Astro","Angular","TypeScript","JavaScript"];function m(){return(0,b.jsx)("svg",{"aria-hidden":"true",viewBox:"0 0 24 24",children:(0,b.jsx)("path",{d:"M5 12h14M14 7l5 5-5 5"})})}function n(){return(0,b.jsx)("svg",{"aria-hidden":"true",viewBox:"0 0 24 24",children:(0,b.jsx)("path",{d:"M6 6l12 12M18 6 6 18"})})}function o(){return(0,b.jsxs)("svg",{"aria-hidden":"true",viewBox:"0 0 24 24",children:[(0,b.jsx)("circle",{cx:"11",cy:"11",r:"6.5"}),(0,b.jsx)("path",{d:"m16 16 4 4"})]})}function p(){return(0,b.jsx)("svg",{"aria-hidden":"true",viewBox:"0 0 24 24",children:(0,b.jsx)("path",{d:"M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M10 14v6"})})}let q={desktop:{w:1440,h:900,label:"Desktop"},phone:{w:390,h:844,label:"Phone"}};function r({style:a,device:d}){let e=(0,c.useRef)(null),[f,g]=(0,c.useState)({w:0,h:0}),[h,i]=(0,c.useState)(!1),[j,k]=(0,c.useState)(!0);(0,c.useEffect)(()=>{let a=e.current;if(!a)return;let b=new ResizeObserver(([a])=>g({w:a.contentRect.width,h:a.contentRect.height}));return b.observe(a),()=>b.disconnect()},[]),(0,c.useEffect)(()=>i(!1),[a.id,d]),(0,c.useEffect)(()=>{let b=new AbortController;return k(!0),fetch(`/media-status/${a.id}.json`,{signal:b.signal}).then(a=>a.json()).then(a=>k(a.film)).catch(()=>void 0),()=>b.abort()},[a.id]);let l=q[d],m="desktop"===d?Math.max:Math.min,n=f.w&&f.h?m(f.w/l.w,f.h/l.h):0,o="phone"===d?a.previews.mobile:a.previews.desktop;return(0,b.jsxs)("div",{className:"live-stage",ref:e,"data-device":d,children:[n>0&&(0,b.jsxs)("div",{className:"live-device",style:{width:l.w*n,height:l.h*n},children:[!h&&(0,b.jsx)("img",{className:"live-poster",src:`/${o.path}`,alt:"","aria-hidden":"true"}),(0,b.jsx)("iframe",{id:"preview-frame",className:"live-frame",src:`/live/${a.id}/`,title:`${a.label} live preview`,onLoad:()=>i(!0),style:{width:l.w,height:l.h,transform:`scale(${n})`}},`${a.id}-${d}`)]}),!j&&(0,b.jsx)("p",{className:"live-offline",role:"status",children:"Showing stills: the film needs an internet connection."})]})}a.s(["default",0,function(){let[a,d]=(0,c.useState)([]),[e,f]=(0,c.useState)("loading"),[g,i]=(0,c.useState)(""),[s,t]=(0,c.useState)(""),[u,v]=(0,c.useState)(!1),[w,x]=(0,c.useState)(null),[y,z]=(0,c.useState)("desktop"),[A,B]=(0,c.useState)("idle"),[C,D]=(0,c.useState)(!1),E=(0,c.useRef)(null),F=(0,c.useRef)(null),G=(0,c.useRef)(null),H=(0,c.useRef)(!1),I=async()=>{f("loading");try{let a=await fetch("/catalog.json");if(!a.ok)throw Error(`the catalog answered ${a.status}`);d(await a.json()),f("ready")}catch{f("failed")}};(0,c.useEffect)(()=>void I(),[]),(0,c.useEffect)(()=>(document.body.classList.toggle("drawer-open",u),()=>document.body.classList.remove("drawer-open")),[u]),(0,c.useEffect)(()=>{let a=()=>D(window.scrollY>.85*window.innerHeight);return a(),window.addEventListener("scroll",a,{passive:!0}),()=>window.removeEventListener("scroll",a)},[]);let J=(0,c.useMemo)(()=>[...new Set(a.flatMap(a=>a.traits))].sort(),[a]),K=(0,c.useMemo)(()=>a.filter(a=>!s||a.traits.includes(s)).filter(a=>!g.trim()||[a.label,a.description,...a.traits].join(" ").toLowerCase().includes(g.trim().toLowerCase())),[a,g,s]),L=()=>{F.current?.showModal(),G.current?.focus(),v(!0)},M=()=>F.current?.close(),N=()=>{i(""),t("")};return(0,b.jsxs)(b.Fragment,{children:[(0,b.jsx)("div",{className:"site-nav","data-shown":C,"aria-hidden":!C,children:(0,b.jsxs)("header",{children:[(0,b.jsxs)("a",{className:"site-nav-logo",href:"#home",tabIndex:C?0:-1,children:[(0,b.jsx)("span",{"aria-hidden":"true"}),"Praxis"]}),(0,b.jsxs)("nav",{"aria-label":"Sections",children:[(0,b.jsx)("a",{href:"#gallery",tabIndex:C?0:-1,children:"Browse"}),(0,b.jsx)("a",{href:"#frameworks",tabIndex:C?0:-1,children:"Frameworks"})]}),(0,b.jsx)("button",{type:"button",className:"pill pill-brand",tabIndex:C?0:-1,onClick:L,children:"Search & filter"})]})}),(0,b.jsx)(h,{brand:"Praxis",line1:"Choose a direction,",line2:"then make it yours.",lede:"Scroll through each landing page, film included, then send your choice straight back to the waiting Praxis CLI.",cta:"Browse directions",demo:!1,onCta:()=>document.getElementById("library")?.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"}),altLabel:"Search & filter",onAlt:L,links:[{label:"Browse",href:"#gallery"},{label:"Frameworks",href:"#frameworks"},{label:"Praxis",href:k}],navCta:{label:"View on GitHub",href:k},stat:[a.length?String(a.length):"",1===a.length?"landing page":"landing pages"],meta:"Next.js · Vite · Vue · Astro · Angular",grain:j.src,sound:!1,ball:!1}),(0,b.jsx)("section",{id:"frameworks",className:"frameworks","aria-label":"Framework compatibility",children:(0,b.jsxs)("div",{className:"compatibility",children:[(0,b.jsxs)("p",{children:[(0,b.jsx)("strong",{children:"The same page on every framework."})," Each template is one framework-free page with a thin wrapper for Next.js, Vite, Vue, Astro and Angular, in TypeScript or JavaScript (Angular in TypeScript)."]}),(0,b.jsx)("ul",{"aria-label":"Supported frameworks",children:l.map(a=>(0,b.jsx)("li",{children:a},a))})]})}),(0,b.jsxs)("main",{id:"library",children:[(0,b.jsxs)("section",{className:"gallery-actions","aria-label":"Gallery controls",children:[(0,b.jsxs)("div",{children:[(0,b.jsx)("p",{className:"eyebrow",children:"Landing page library"}),(0,b.jsxs)("h2",{className:"display",children:["Explore every ",(0,b.jsx)("em",{children:"page."})]})]}),(0,b.jsxs)("div",{className:"gallery-action-buttons",children:[(0,b.jsx)("p",{id:"count","aria-live":"polite",children:"ready"===e?`${K.length} of ${a.length} styles`:"loading"===e?"Loading styles":"Styles not loaded"}),(0,b.jsxs)("button",{id:"open-filters",className:"open-filters",type:"button","aria-expanded":u,"aria-controls":"filter-drawer",onClick:L,children:[(0,b.jsx)(p,{}),(0,b.jsx)("span",{children:"Search & filter"}),(g||s)&&(0,b.jsx)("i",{"aria-label":"Filters active"})]})]})]}),(0,b.jsx)("section",{id:"gallery",className:"gallery","aria-label":"Landing-page styles",children:K.map(a=>(0,b.jsxs)("button",{type:"button",className:"card",onClick:()=>{x(a),z(window.matchMedia("(max-width: 860px)").matches?"phone":"desktop"),B("idle"),E.current?.showModal()},children:[(0,b.jsxs)("span",{className:"swatch-wrap",children:[(0,b.jsx)("img",{className:"swatch",src:`/${a.previews.thumbnail.path}`,alt:a.previews.thumbnail.alt,loading:"lazy",width:"640",height:"400"}),(0,b.jsxs)("span",{className:"preview-hint",children:["View full preview ",(0,b.jsx)(m,{})]})]}),(0,b.jsxs)("span",{className:"card-copy",children:[(0,b.jsxs)("span",{className:"card-heading",children:[(0,b.jsx)("h2",{children:a.label}),(0,b.jsx)("span",{className:"theme-dot","data-theme":a.theme,title:`${a.theme} theme`,"aria-hidden":"true"})]}),(0,b.jsx)("p",{children:a.description}),(0,b.jsx)("span",{className:"card-traits",children:a.traits.map(a=>(0,b.jsx)("span",{className:"tag",children:a},a))})]})]},a.id))}),"loading"===e&&(0,b.jsx)("p",{id:"catalog-loading",className:"empty",role:"status",children:"Loading the landing pages…"}),"failed"===e&&(0,b.jsxs)("p",{id:"catalog-error",className:"empty",role:"alert",children:["The landing pages could not be loaded. Check that Praxis is still waiting in your terminal, then ",(0,b.jsx)("button",{type:"button",onClick:I,children:"try again"}),"."]}),"ready"===e&&0===K.length&&(0,b.jsxs)("p",{id:"empty",className:"empty",children:["No directions match those filters. ",(0,b.jsx)("button",{type:"button",onClick:N,children:"Clear them"})," and explore them all."]})]}),(0,b.jsxs)("footer",{className:"gallery-foot",children:[(0,b.jsxs)("span",{children:[(0,b.jsx)("span",{className:"dot","aria-hidden":"true"}),"Praxis"]}),(0,b.jsx)("span",{children:"Nothing about your project leaves your machine. Pick a direction and the CLI carries on."})]}),(0,b.jsx)("dialog",{id:"filter-drawer",className:"filter-drawer",ref:F,"aria-label":"Search and filter landing-page styles",onClose:()=>v(!1),onPointerDown:a=>{H.current=a.target===F.current},onClick:a=>{H.current&&a.target===F.current&&M()},children:(0,b.jsxs)("div",{className:"filter-panel",children:[(0,b.jsxs)("header",{children:[(0,b.jsxs)("div",{children:[(0,b.jsx)("p",{className:"eyebrow",children:"Refine library"}),(0,b.jsxs)("h2",{className:"display",children:["Find your ",(0,b.jsx)("em",{children:"direction."})]})]}),(0,b.jsx)("button",{className:"drawer-close",type:"button","aria-label":"Close filters",onClick:M,children:(0,b.jsx)(n,{})})]}),(0,b.jsxs)("label",{className:"search-field",children:[(0,b.jsx)("span",{children:"Search styles"}),(0,b.jsx)(o,{}),(0,b.jsx)("input",{id:"search",ref:G,type:"search",value:g,onChange:a=>i(a.target.value),onKeyDown:a=>{"Escape"!==a.key||a.nativeEvent.isComposing||(a.preventDefault(),M())},placeholder:"Search by style, mood, or industry",autoComplete:"off"})]}),(0,b.jsxs)("div",{className:"drawer-section-heading",children:[(0,b.jsx)("span",{children:"Visual traits"}),(0,b.jsx)("span",{children:J.length})]}),(0,b.jsx)("div",{id:"traits",className:"traits","aria-label":"Filter by trait",children:J.map(a=>(0,b.jsx)("button",{type:"button","aria-pressed":s===a,onClick:()=>t(s===a?"":a),children:a},a))}),(0,b.jsxs)("footer",{children:[(0,b.jsx)("button",{id:"clear-filters",className:"clear-filters",type:"button",onClick:N,children:"Clear filters"}),(0,b.jsxs)("button",{className:"show-results pill pill-brand",type:"button",onClick:M,children:["Show ",K.length," directions"]})]})]})}),(0,b.jsxs)("dialog",{id:"preview",ref:E,"aria-labelledby":"preview-title",onClose:()=>x(null),onClick:a=>{a.target===E.current&&E.current?.close()},children:[(0,b.jsx)("button",{className:"close",type:"button","aria-label":"Close preview",onClick:()=>E.current?.close(),children:(0,b.jsx)(n,{})}),w&&(0,b.jsxs)(b.Fragment,{children:[(0,b.jsxs)("div",{className:"preview-art",children:[(0,b.jsxs)("div",{className:"preview-art-bar",children:[(0,b.jsxs)("span",{className:"preview-dots","aria-hidden":"true",children:[(0,b.jsx)("i",{}),(0,b.jsx)("i",{}),(0,b.jsx)("i",{})]}),(0,b.jsxs)("span",{className:"preview-live",children:[(0,b.jsx)("b",{"aria-hidden":"true"}),"Live preview"]}),(0,b.jsxs)("span",{className:"preview-tools",children:[(0,b.jsx)("span",{className:"device-toggle",role:"group","aria-label":"Preview size",children:Object.keys(q).map(a=>(0,b.jsx)("button",{type:"button","aria-pressed":y===a,onClick:()=>z(a),children:q[a].label},a))}),(0,b.jsx)("a",{className:"open-full",href:`/live/${w.id}/`,target:"_blank",rel:"noopener",children:"Full size"})]})]}),(0,b.jsx)(r,{style:w,device:y})]}),(0,b.jsxs)("aside",{className:"preview-copy",children:[(0,b.jsxs)("div",{className:"preview-copy-main",children:[(0,b.jsxs)("span",{className:"eyebrow",id:"preview-theme",children:[w.theme," direction"]}),(0,b.jsx)("h2",{id:"preview-title",className:"display",children:w.label}),(0,b.jsx)("p",{id:"preview-description",className:"preview-description",children:w.description}),(0,b.jsx)("div",{id:"preview-traits",className:"traits","aria-label":"Template traits",children:w.traits.map(a=>(0,b.jsx)("span",{className:"tag",children:a},a))}),(0,b.jsxs)("dl",{id:"preview-details",className:"preview-details",children:[(0,b.jsxs)("div",{children:[(0,b.jsx)("dt",{children:"Frameworks"}),(0,b.jsx)("dd",{children:"Next.js, Vite, Vue, Astro, Angular"})]}),(0,b.jsxs)("div",{children:[(0,b.jsx)("dt",{children:"Responsive"}),(0,b.jsx)("dd",{children:"Desktop and mobile layouts included"})]}),(0,b.jsxs)("div",{children:[(0,b.jsx)("dt",{children:"Handoff"}),(0,b.jsx)("dd",{children:"One component, its film and stills, and its design system in DESIGN.md"})]})]})]}),(0,b.jsxs)("div",{className:"selection-panel",children:[(0,b.jsxs)("button",{id:"select",className:"select",type:"button",disabled:"sending"===A||"selected"===A,onClick:async()=>{if(w){B("sending");try{if(!(await fetch("/select",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({id:w.id})})).ok)throw Error("selection rejected");B("selected")}catch{B("error")}}},children:[(0,b.jsx)("span",{children:"sending"===A?"Sending selection…":"selected"===A?"Direction selected":"error"===A?"Try again":"Use this direction"}),(0,b.jsx)(m,{})]}),(0,b.jsx)("p",{id:"status",role:"status",children:"selected"===A?"Selected. You can return to the terminal.":"error"===A?"The CLI is no longer waiting. Return to the terminal and try again.":"Your CLI will continue as soon as you choose."})]})]})]})]})]})}],18542)}]);