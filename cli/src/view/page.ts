/**
 * The page `praxiflow view` serves: one self-contained HTML document with
 * inline CSS and JavaScript and no external request, so it needs no build
 * step and no runtime dependency. It draws what GET /api/data returns; every
 * string from the project goes in through textContent, never as HTML.
 */

export function renderViewPage(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>Praxis view</title>
<style>${STYLE}</style>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top">
  <div class="brand">
    <span class="mark" aria-hidden="true"></span>
    <div>
      <h1 id="title">Praxis view</h1>
      <p id="subtitle" class="muted">Loading the project…</p>
    </div>
  </div>
  <button type="button" id="refresh" class="ghost">Refresh</button>
</header>
<nav class="tabs" role="tablist" aria-label="Panels">
  <button type="button" role="tab" id="tab-architecture" aria-controls="architecture" aria-selected="true">Architecture</button>
  <button type="button" role="tab" id="tab-health" aria-controls="health" aria-selected="false" tabindex="-1">Health</button>
  <button type="button" role="tab" id="tab-api" aria-controls="api" aria-selected="false" tabindex="-1">API and env</button>
</nav>
<main id="main">
  <p id="status" class="notice" role="status" aria-live="polite"></p>
  <section id="architecture" role="tabpanel" aria-labelledby="tab-architecture" tabindex="0">
    <div class="split">
      <div class="card map-card">
        <div class="card-head">
          <h2>Layers and allowed imports</h2>
          <p class="muted small">An arrow points from a layer to one it may import. Dashed: only another feature's public entry. Red: doctor --architecture findings.</p>
        </div>
        <div id="map" class="map"></div>
      </div>
      <aside class="card detail" aria-labelledby="detail-title">
        <h2 id="detail-title">Explain</h2>
        <div id="detail"><p class="muted">Choose a layer, a feature module or a finding to see what praxiflow explain says about it.</p></div>
      </aside>
    </div>
    <div class="card">
      <h2>Architecture findings <span id="violation-count" class="count"></span></h2>
      <ul id="violations" class="findings"></ul>
    </div>
  </section>
  <section id="health" role="tabpanel" aria-labelledby="tab-health" tabindex="0" hidden>
    <div class="grid">
      <div class="card">
        <h2>doctor</h2>
        <ul id="checklist" class="checklist"></ul>
      </div>
      <div class="card">
        <h2>Verify</h2>
        <p id="verify-note" class="muted"></p>
        <button type="button" id="verify" class="primary">Run verify --fast</button>
        <ol id="verify-steps" class="steps" aria-live="polite"></ol>
      </div>
    </div>
    <div class="card">
      <h2>Problems <span id="problem-count" class="count"></span></h2>
      <ul id="problems" class="findings"></ul>
    </div>
    <div class="grid">
      <div class="card"><h2>Edited since generation</h2><ul id="edited" class="files"></ul></div>
      <div class="card"><h2>Changed by an upgrade</h2><ul id="upgraded" class="files"></ul></div>
    </div>
  </section>
  <section id="api" role="tabpanel" aria-labelledby="tab-api" tabindex="0" hidden>
    <div class="card">
      <h2>Routes <span id="route-count" class="count"></span></h2>
      <p id="api-note" class="muted"></p>
      <div id="routes"></div>
    </div>
    <div class="card">
      <h2>Capabilities</h2>
      <ul id="capabilities" class="chips"></ul>
    </div>
    <div class="card">
      <h2>Environment variables</h2>
      <p id="env-note" class="muted small"></p>
      <div id="env"></div>
    </div>
  </section>
</main>
<script>${SCRIPT}</script>
</body>
</html>
`;
}

const STYLE = `
:root{color-scheme:light dark;--bg:#f6f7f9;--card:#fff;--ink:#14171c;--muted:#5b6472;--line:#dde1e7;--accent:#2f5bd3;--accent-ink:#fff;--soft:#eef2fb;--bad:#c62828;--bad-soft:#fdecec;--warn:#9a5b00;--warn-soft:#fff4e0;--good:#1b7a3d;--good-soft:#e7f5ec;--box:#fafbfc;--focus:#2f5bd3}
@media (prefers-color-scheme:dark){:root{--bg:#0f1115;--card:#171a20;--ink:#e8ebf0;--muted:#9aa3b2;--line:#2a2f38;--accent:#7c9cff;--accent-ink:#0f1115;--soft:#1d2433;--bad:#ff6b6b;--bad-soft:#3a1d1f;--warn:#f0b35a;--warn-soft:#352a17;--good:#5fd08a;--good-soft:#16301f;--box:#1c2027;--focus:#7c9cff}}
*{box-sizing:border-box}
html,body{margin:0}
body{background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
code,.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.9em}
.skip{position:absolute;left:-999px;top:0;background:var(--card);padding:8px 12px;z-index:9}
.skip:focus{left:8px}
:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
.top{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:20px 24px 8px;max-width:1440px;margin:0 auto}
.brand{display:flex;gap:12px;align-items:center;min-width:0}
.mark{width:28px;height:28px;border-radius:8px;background:linear-gradient(135deg,var(--accent),#8a5cf6);flex:none}
h1{font-size:20px;margin:0;line-height:1.2;overflow-wrap:anywhere}
h2{font-size:15px;margin:0 0 10px}
p{margin:0 0 8px}
.muted{color:var(--muted)}
.small{font-size:13px}
.tabs{display:flex;gap:4px;padding:8px 24px 0;max-width:1440px;margin:0 auto;border-bottom:1px solid var(--line);overflow-x:auto}
.tabs button{background:none;border:0;border-bottom:2px solid transparent;color:var(--muted);font:inherit;font-weight:600;padding:10px 12px;cursor:pointer;white-space:nowrap}
.tabs button[aria-selected=true]{color:var(--ink);border-bottom-color:var(--accent)}
main{max-width:1440px;margin:0 auto;padding:16px 24px 48px}
section{display:flex;flex-direction:column;gap:16px}
section[hidden]{display:none}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px;min-width:0}
.card-head{margin-bottom:8px}
.split{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:16px}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
@media (max-width:900px){.split,.grid{grid-template-columns:minmax(0,1fr)}.top,.tabs,main{padding-left:16px;padding-right:16px}}
.map{overflow-x:auto;-webkit-overflow-scrolling:touch}
.map svg{display:block;width:100%;height:auto}
@media (max-width:900px){.map svg{width:auto;max-width:none!important}}
.layer rect.box{fill:var(--box);stroke:var(--line);stroke-width:1.5}
.layer.any rect.box{stroke-dasharray:5 4}
.layer.bad rect.box{stroke:var(--bad);stroke-width:2}
.layer:hover rect.box,.layer:focus rect.box,.layer.active rect.box{stroke:var(--accent);stroke-width:2}
.layer:focus{outline:none}
.layer text{fill:var(--ink);font-size:13px}
.layer .sub{fill:var(--muted);font-size:11px}
.layer .badge{fill:var(--bad)}
.layer .badge-text{fill:#fff;font-size:11px;font-weight:700}
.chip rect{fill:var(--soft);stroke:none}
.chip text{font-size:12px;fill:var(--ink)}
.chip:hover rect,.chip:focus rect{fill:var(--accent)}
.chip:hover text,.chip:focus text{fill:var(--accent-ink)}
.chip:focus{outline:none}
.edge{fill:none;stroke:var(--muted);stroke-width:1.3;opacity:.55}
.edge.public{stroke-dasharray:4 4}
.edge.hot{stroke:var(--accent);opacity:1;stroke-width:2}
.arrowhead{fill:var(--muted)}
.detail h3{font-size:14px;margin:14px 0 4px}
.detail ul{margin:0;padding-left:18px}
.detail dl{display:grid;grid-template-columns:auto 1fr;gap:4px 10px;margin:0}
.detail dt{color:var(--muted)}
.detail dd{margin:0;overflow-wrap:anywhere}
.findings,.files,.checklist,.steps{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.finding{border-left:3px solid var(--bad);background:var(--bad-soft);padding:8px 10px;border-radius:6px;overflow-wrap:anywhere}
.finding.warning{border-color:var(--warn);background:var(--warn-soft)}
.finding .where{font-weight:600}
.finding button{all:unset;cursor:pointer;font-weight:600;color:var(--bad);text-decoration:underline;text-underline-offset:2px}
.finding.warning button{color:var(--warn)}
.finding button:focus-visible{outline:2px solid var(--focus)}
.files li{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px;overflow-wrap:anywhere}
.checklist>li{display:flex;gap:10px;align-items:flex-start}
.dot{flex:none;width:22px;height:22px;border-radius:50%;display:inline-grid;place-items:center;font-size:12px;font-weight:700;color:#fff;margin-top:1px}
.dot.ok{background:var(--good)}.dot.bad{background:var(--bad)}.dot.warn{background:var(--warn)}.dot.info{background:var(--muted)}
.steps>li{display:flex;gap:10px;align-items:flex-start;overflow-wrap:anywhere}
.steps .findings{margin-top:6px}
.count{color:var(--muted);font-weight:400}
.chips{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:6px}
.chips li{background:var(--soft);border-radius:999px;padding:3px 10px;font-size:13px}
button.primary,button.ghost{font:inherit;font-weight:600;border-radius:8px;padding:8px 14px;cursor:pointer}
button.primary{background:var(--accent);color:var(--accent-ink);border:0}
button.primary[disabled]{opacity:.6;cursor:progress}
button.ghost{background:var(--card);color:var(--ink);border:1px solid var(--line)}
.notice:empty{display:none}
.notice{background:var(--soft);border-radius:8px;padding:8px 12px}
.group{margin-top:12px}
.group h3{font-size:14px;margin:0 0 6px}
table{width:100%;border-collapse:collapse;font-size:14px;table-layout:fixed}
th.narrow{width:84px}
[role=tabpanel]:focus:not(:focus-visible){outline:none}
th,td{text-align:left;padding:6px 8px;border-top:1px solid var(--line);vertical-align:top;overflow-wrap:anywhere}
th{color:var(--muted);font-weight:600;font-size:12px}
.method{display:inline-block;min-width:58px;font-weight:700;font-size:12px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.m-GET{color:var(--good)}.m-POST{color:var(--accent)}.m-DELETE{color:var(--bad)}.m-PUT,.m-PATCH{color:var(--warn)}
.missing{color:var(--bad);font-weight:600}
.present{color:var(--good);font-weight:600}
@media (max-width:600px){.hide-sm{display:none}}
@media (prefers-reduced-motion:no-preference){.edge,.layer rect.box,.tabs button{transition:stroke .15s,opacity .15s,border-color .15s}}
`;

const SCRIPT = `
(function(){
"use strict";
var NS="http://www.w3.org/2000/svg";
var data=null;
if(location.search.indexOf("session=")>=0){history.replaceState(null,"",location.pathname+location.hash);}
function $(id){return document.getElementById(id);}
function el(tag,attrs,children){var n=document.createElement(tag);setAll(n,attrs,children);return n;}
function svg(tag,attrs,children){var n=document.createElementNS(NS,tag);setAll(n,attrs,children);return n;}
function setAll(n,attrs,children){
  if(attrs)for(var k in attrs){if(attrs[k]===null||attrs[k]===undefined)continue;if(k==="text")n.textContent=attrs[k];else if(k==="onclick")n.addEventListener("click",attrs[k]);else n.setAttribute(k,attrs[k]);}
  (children||[]).forEach(function(c){if(c)n.appendChild(typeof c==="string"?document.createTextNode(c):c);});
}
function clear(n){while(n.firstChild)n.removeChild(n.firstChild);}
function plural(n,w){return n+" "+w+(n===1?"":"s");}
function status(text){$("status").textContent=text||"";}

/* Tabs */
var tabs=["architecture","health","api"];
function select(name,focus){
  tabs.forEach(function(t){var b=$("tab-"+t),on=t===name;b.setAttribute("aria-selected",String(on));b.tabIndex=on?0:-1;$(t).hidden=!on;});
  if(focus)$("tab-"+name).focus();
  if(location.hash!=="#"+name)history.replaceState(null,"","#"+name);
}
tabs.forEach(function(t,i){
  var b=$("tab-"+t);
  b.addEventListener("click",function(){select(t);});
  b.addEventListener("keydown",function(e){
    if(e.key==="ArrowRight"||e.key==="ArrowLeft"){e.preventDefault();select(tabs[(i+(e.key==="ArrowRight"?1:tabs.length-1))%tabs.length],true);}
    if(e.key==="Home"){e.preventDefault();select(tabs[0],true);}
    if(e.key==="End"){e.preventDefault();select(tabs[tabs.length-1],true);}
  });
});
var initial=location.hash.slice(1);select(tabs.indexOf(initial)>=0?initial:"architecture");

function getJson(url){return fetch(url,{credentials:"same-origin",headers:{accept:"application/json"}}).then(function(r){return r.json().then(function(b){if(!r.ok)throw new Error(b&&b.error||("HTTP "+r.status));return b;});});}

function load(){
  status("Reading the project (doctor --architecture)…");
  return getJson("/api/data").then(function(d){data=d;render();status("");}).catch(function(e){status("Could not read the project: "+e.message);});
}
$("refresh").addEventListener("click",load);

function render(){
  $("title").textContent=data.project.name;
  var parts=[data.stack];if(data.frontend)parts.push(data.frontend);
  parts.push("written by Praxis "+(data.project.writtenBy||"(unrecorded)"));
  $("subtitle").textContent=parts.join(" · ");
  document.title=data.project.name+" · Praxis view";
  renderMap();renderViolations();renderHealth();renderApi();
}

/* Architecture map */
function ranks(layers){
  var byId={},rank={};layers.forEach(function(l){byId[l.id]=l;});
  function deps(l){return l.mayImport.filter(function(m){return m!=="*";}).map(function(m){return m.split(":")[0];}).filter(function(id){return id!==l.id&&byId[id];});}
  var any=layers.filter(function(l){return l.mayImport.indexOf("*")>=0;});
  function visit(l,seen){
    if(rank[l.id]!==undefined)return rank[l.id];
    if(seen[l.id])return 0;seen[l.id]=true;
    var r=0;deps(l).forEach(function(id){r=Math.max(r,visit(byId[id],seen)+1);});
    rank[l.id]=r;return r;
  }
  layers.forEach(function(l){if(any.indexOf(l)<0)visit(l,{});});
  var max=0;Object.keys(rank).forEach(function(k){max=Math.max(max,rank[k]);});
  any.forEach(function(l){rank[l.id]=max+1;});
  return rank;
}
function explainTarget(layer){
  var p=layer.paths[0]||"";var segs=[];p.split("/").some(function(s){if(/[*?{[]/.test(s))return true;segs.push(s);return false;});
  var rel=segs.join("/");var root=data.architecture.root;return root?(rel?root+"/"+rel:root):rel;
}
function renderMap(){
  var map=$("map");clear(map);var a=data.architecture;
  if(!a.record){map.appendChild(el("p",{class:"muted",text:a.note||"No architecture record."}));return;}
  var rank=ranks(a.layers),cols=[];
  a.layers.forEach(function(l){var r=rank[l.id]||0;(cols[r]=cols[r]||[]).push(l);});
  var bad={};a.violations.forEach(function(v){if(v.layer)bad[v.layer]=(bad[v.layer]||0)+1;});
  var W=150,GAP=46,PAD=8,features=a.modules?a.modules.features:[];
  function height(l){return 58+(a.modules&&l.id===a.modules.layer?features.length*26+(features.length?6:0):0);}
  var pos={},colX=PAD,maxH=0;
  cols.forEach(function(col){var y=PAD;(col||[]).forEach(function(l){var h=height(l);pos[l.id]={x:colX,y:y,w:W,h:h};y+=h+20;});maxH=Math.max(maxH,y);colX+=W+GAP;});
  var width=colX-GAP+PAD,heightAll=maxH+PAD-20;
  var root=svg("svg",{viewBox:"0 0 "+width+" "+heightAll,width:width,height:heightAll,style:"max-width:"+width+"px",role:"group","aria-label":"Architecture layers; arrows point to the layers each may import"});
  root.appendChild(svg("defs",null,[svg("marker",{id:"arrow",viewBox:"0 0 10 10",refX:"9",refY:"5",markerWidth:"7",markerHeight:"7",orient:"auto-start-reverse"},[svg("path",{d:"M0,0 L10,5 L0,10 z",class:"arrowhead"})])]));
  var edgeLayer=svg("g",{"aria-hidden":"true"});root.appendChild(edgeLayer);
  var edgeEls=[];
  a.edges.forEach(function(e){
    if(e.from===e.to)return;var f=pos[e.from],t=pos[e.to];if(!f||!t)return;
    var x1=f.x,y1=f.y+24,x2=t.x+t.w,y2=t.y+24,mx=(x1+x2)/2;
    var p=svg("path",{d:"M"+x1+","+y1+" C"+mx+","+y1+" "+mx+","+y2+" "+x2+","+y2,class:"edge"+(e.publicOnly?" public":""),"marker-end":"url(#arrow)"});
    p.dataset.from=e.from;p.dataset.to=e.to;edgeLayer.appendChild(p);edgeEls.push(p);
  });
  function hot(id,on){edgeEls.forEach(function(p){if(p.dataset.from===id||p.dataset.to===id)p.classList.toggle("hot",on);});}
  a.layers.forEach(function(l){
    var p=pos[l.id];var any=l.mayImport.indexOf("*")>=0;var n=bad[l.id]||0;
    var label=l.id+" layer"+(any?", may import any layer":"")+(n?", "+plural(n,"finding"):"");
    var g=svg("g",{class:"layer"+(any?" any":"")+(n?" bad":""),tabindex:"0",role:"button","aria-label":label,transform:"translate("+p.x+","+p.y+")"});
    g.appendChild(svg("rect",{class:"box",width:p.w,height:p.h,rx:"10"}));
    g.appendChild(svg("text",{x:"12",y:"22","font-weight":"700",text:l.id}));
    var sub=any?"may import any layer":(l.mayImport.length?"imports "+l.mayImport.filter(function(m){return m.split(":")[0]!==l.id;}).length+" layer(s)":"imports nothing");
    g.appendChild(svg("text",{x:"12",y:"42",class:"sub",text:sub}));
    if(n){g.appendChild(svg("circle",{cx:p.w-16,cy:"18",r:"11",class:"badge"}));g.appendChild(svg("text",{x:p.w-16,y:"22","text-anchor":"middle",class:"badge-text",text:String(n)}));}
    g.addEventListener("click",function(){showLayer(l);});
    g.addEventListener("keydown",function(e){if(e.key==="Enter"||e.key===" "){e.preventDefault();showLayer(l);}});
    g.addEventListener("mouseenter",function(){hot(l.id,true);});g.addEventListener("mouseleave",function(){hot(l.id,false);});
    g.addEventListener("focus",function(){hot(l.id,true);});g.addEventListener("blur",function(){hot(l.id,false);});
    root.appendChild(g);
    if(a.modules&&l.id===a.modules.layer){
      features.forEach(function(f,i){
        var c=svg("g",{class:"chip",tabindex:"0",role:"button","aria-label":"Feature module "+f,transform:"translate("+(p.x+12)+","+(p.y+56+i*26)+")"});
        c.appendChild(svg("rect",{width:p.w-24,height:"22",rx:"11"}));
        c.appendChild(svg("text",{x:"10",y:"15",text:f}));
        var target=a.modules.root+"/"+f;var rootDir=a.root;
        function go(e){if(e)e.stopPropagation();explainPath(rootDir?rootDir+"/"+target:target,"Feature module "+f);}
        c.addEventListener("click",go);
        c.addEventListener("keydown",function(e){if(e.key==="Enter"||e.key===" "){e.preventDefault();go(e);}});
        root.appendChild(c);
      });
    }
  });
  map.appendChild(root);
}
function showLayer(l){
  var d=$("detail");clear(d);
  d.appendChild(el("h3",{text:"Layer "+l.id}));
  d.appendChild(el("p",{text:l.description}));
  d.appendChild(el("h3",{text:"Paths"}));d.appendChild(list(l.paths,true));
  d.appendChild(el("h3",{text:"May import"}));d.appendChild(list(l.mayImport.length?l.mayImport:["nothing outside itself"]));
  if(l.generators.length){d.appendChild(el("h3",{text:"Generators"}));d.appendChild(list(l.generators.map(function(g){return "praxiflow add "+g;}),true));}
  var target=explainTarget(l);if(target)explainPath(target,null,true);
}
function list(items,mono){var u=el("ul");items.forEach(function(i){u.appendChild(el("li",null,[mono?el("code",{text:i}):i]));});return u;}
function explainPath(target,heading,append){
  var d=$("detail");
  if(!append){clear(d);if(heading)d.appendChild(el("h3",{text:heading}));}
  var box=el("div",null,[el("p",{class:"muted small",text:"praxiflow explain "+target+"…"})]);d.appendChild(box);
  getJson("/api/explain?path="+encodeURIComponent(target)).then(function(x){
    clear(box);
    box.appendChild(el("h3",{text:"praxiflow explain "+x.path}));
    var dl=el("dl");
    function row(k,v){dl.appendChild(el("dt",{text:k}));dl.appendChild(el("dd",{text:v}));}
    row("Exists",x.exists);row("Layer",x.layer?x.layer.id:"outside every layer");
    if(x.feature)row("Feature",x.feature.name+(x.feature.isPublic?" (public entry)":""));
    if(x.generator)row("Generator",x.generator);
    box.appendChild(dl);
    if(x.rules.length){box.appendChild(el("h3",{text:"Rules"}));box.appendChild(list(x.rules));}
    if(x.mayImport.length){box.appendChild(el("h3",{text:"May import"}));box.appendChild(list(x.mayImport));}
    if(x.importedBy.length){box.appendChild(el("h3",{text:"Imported by"}));box.appendChild(list(x.importedBy));}
    if(x.docs.length){box.appendChild(el("h3",{text:"Read"}));box.appendChild(list(x.docs,true));}
  }).catch(function(e){clear(box);box.appendChild(el("p",{class:"missing",text:e.message}));});
}
function findingItem(f,clickable){
  var where=f.file?(f.file+(f.line?":"+f.line:"")):"project";
  var head=clickable&&f.file?el("button",{type:"button",text:where,onclick:function(){select("architecture");explainPath(f.file,"Finding in "+where);$("detail").scrollIntoView({block:"nearest"});}}):el("span",{class:"where",text:where});
  var li=el("li",{class:"finding "+(f.severity==="error"?"error":"warning")},[head,f.rule?el("span",{class:"mono small",text:"  "+f.rule}):null,el("div",{text:f.message})]);
  if(f.fix)li.appendChild(el("div",{class:"small muted",text:"Fix: "+f.fix}));
  return li;
}
function renderViolations(){
  var u=$("violations");clear(u);var v=data.architecture.violations;
  $("violation-count").textContent="("+v.length+")";
  if(!data.architecture.record){u.appendChild(el("li",{class:"muted",text:"No architecture record, so there are no layer rules to check."}));return;}
  if(!v.length){u.appendChild(el("li",{class:"present",text:"No findings: the code follows praxis.architecture.json."}));return;}
  v.forEach(function(f){u.appendChild(findingItem(f,true));});
}

/* Health */
function check(kind,title,detail){return el("li",null,[el("span",{class:"dot "+kind,"aria-hidden":"true",text:kind==="ok"?"✓":kind==="bad"?"!":kind==="warn"?"!":"i"}),el("div",null,[el("strong",{text:title}),detail?el("div",{class:"small muted",text:detail}):null])]);}
function renderHealth(){
  var h=data.health,f=h.files,c=$("checklist");clear(c);
  var av=data.architecture.violations.length;
  c.appendChild(check(h.errors?"bad":"ok",h.errors?plural(h.errors,"error"):"No errors","praxiflow doctor --architecture"+(h.warnings?", "+plural(h.warnings,"warning"):"")+(av?"; "+plural(av,"architecture finding")+" on the Architecture tab":"")));
  if(h.fingerprints==="valid"){
    c.appendChild(check("ok",f.untouched+" of "+f.tracked+" files untouched","Still exactly as Praxis wrote them (fingerprints)"));
    c.appendChild(check(f.edited.length?"info":"ok",plural(f.edited.length,"file")+" edited","Your changes since generation; praxiflow diff shows them"));
    c.appendChild(check(f.upgraded.length?"warn":"ok",plural(f.upgraded.length,"file")+" changed by an upgrade","Today's templates write them differently; praxiflow upgrade --dry-run"));
  }else{
    c.appendChild(check("warn","Fingerprints "+h.fingerprints,"Without valid fingerprints doctor compares with today's templates; praxiflow doctor --fix records them"));
  }
  var problems=h.problems;
  c.appendChild(check(problems.length?(problems.some(function(p){return p.severity==="error";})?"bad":"warn"):"ok",plural(problems.length,"problem"),"Drift and known defects, listed below"));
  var u=$("problems");clear(u);$("problem-count").textContent="("+problems.length+")";
  if(!problems.length)u.appendChild(el("li",{class:"present",text:"None."}));
  problems.forEach(function(p){u.appendChild(findingItem(p,false));});
  fileList($("edited"),f.edited,h.fingerprints==="valid"?"None.":"Unknown without fingerprints.");
  fileList($("upgraded"),f.upgraded,"None.");
  $("verify-note").textContent=h.verify.note||"";
}
function fileList(u,files,empty){clear(u);if(!files.length)u.appendChild(el("li",{class:"muted",text:empty}));files.forEach(function(f){u.appendChild(el("li",{text:f}));});}

var running=false;
$("verify").addEventListener("click",function(){
  if(running)return;running=true;var b=$("verify");b.disabled=true;b.textContent="Running verify --fast…";
  var steps=$("verify-steps");clear(steps);
  function done(){running=false;b.disabled=false;b.textContent="Run verify --fast";}
  fetch("/api/verify",{method:"POST",credentials:"same-origin",headers:{accept:"text/event-stream"}}).then(function(r){
    if(!r.ok||!r.body)return r.text().then(function(t){throw new Error(t||("HTTP "+r.status));});
    var reader=r.body.getReader(),dec=new TextDecoder(),buf="";
    function pump(){return reader.read().then(function(x){
      if(x.done){done();return;}
      buf+=dec.decode(x.value,{stream:true});var i;
      while((i=buf.indexOf("\\n\\n"))>=0){var chunk=buf.slice(0,i);buf=buf.slice(i+2);handle(chunk);}
      return pump();
    });}
    return pump();
  }).catch(function(e){steps.appendChild(check("bad","verify could not run",e.message));done();});
  function handle(chunk){
    var name="message",payload="";chunk.split("\\n").forEach(function(line){if(line.indexOf("event: ")===0)name=line.slice(7);else if(line.indexOf("data: ")===0)payload+=line.slice(6);});
    var d;try{d=JSON.parse(payload);}catch(e){return;}
    if(name==="phase")steps.appendChild(el("li",{class:"small muted",text:"Phase: "+d.phase}));
    else if(name==="phase-skipped")steps.appendChild(el("li",{class:"small muted",text:"Phase "+d.phase+" left out ("+d.reason+")"}));
    else if(name==="step"){var li=check(d.ok?"ok":"bad",d.title,(d.ok?"passed":"failed")+" in "+(d.durationMs/1000).toFixed(1)+" s");
      if(!d.ok&&d.findings.length){var u=el("ul",{class:"findings"});d.findings.slice(0,20).forEach(function(f){u.appendChild(findingItem({severity:"error",file:f.file,line:f.line,rule:f.rule,message:f.message,fix:f.fix},false));});li.lastChild.appendChild(u);}
      steps.appendChild(li);}
    else if(name==="step-skipped")steps.appendChild(check("info",d.title,"skipped: "+d.reason));
    else if(name==="done")steps.appendChild(check(d.ok?"ok":"bad",d.ok?"verify passed":"verify found problems",plural(d.steps.length,"step")+" ran"));
    else if(name==="error")steps.appendChild(check("bad","verify could not run",d.message));
  }
});

/* API and env */
function renderApi(){
  var a=data.api,r=$("routes");clear(r);
  var count=a.groups.reduce(function(n,g){return n+g.routes.length;},0);
  $("route-count").textContent=a.contract?"("+count+")":"";
  $("api-note").textContent=a.contract?("From "+a.contract+(a.note?". "+a.note:"")):(a.note||"");
  a.groups.forEach(function(g){
    var t=el("table");t.appendChild(el("thead",null,[el("tr",null,[el("th",{scope:"col",class:"narrow",text:"Method"}),el("th",{scope:"col",text:"Path"}),el("th",{scope:"col",class:"hide-sm",text:"Summary"})])]));
    var tb=el("tbody");g.routes.forEach(function(x){tb.appendChild(el("tr",null,[el("td",null,[el("span",{class:"method m-"+x.method,text:x.method})]),el("td",null,[el("code",{text:x.path})]),el("td",{class:"hide-sm",text:x.summary||x.operationId||""})]));});
    t.appendChild(tb);
    r.appendChild(el("div",{class:"group"},[el("h3",{text:g.name+" ("+g.routes.length+")"}),t]));
  });
  var c=$("capabilities");clear(c);
  if(!a.capabilities.length)c.appendChild(el("li",{text:"None enabled"}));
  a.capabilities.forEach(function(x){c.appendChild(el("li",{text:x}));});
  var env=$("env");clear(env);
  var missing=0;a.env.forEach(function(g){g.variables.forEach(function(v){if(!v.inEnv)missing++;});});
  $("env-note").textContent=(a.envFiles.length?"Checked against "+a.envFiles.join(", ")+": ":"No .env file yet, so every variable is missing (copy .env.example to .env). ")+plural(missing,"variable")+" missing. Names only: values are never read into this page.";
  if(!a.env.length)env.appendChild(el("p",{class:"muted",text:"No module declares environment variables."}));
  a.env.forEach(function(g){
    var t=el("table");t.appendChild(el("thead",null,[el("tr",null,[el("th",{scope:"col",text:"Variable"}),el("th",{scope:"col",class:"narrow",text:"In .env"})])]));
    var tb=el("tbody");g.variables.forEach(function(v){tb.appendChild(el("tr",null,[el("td",null,[el("code",{text:v.name})]),el("td",{class:v.inEnv?"present":"missing",text:v.inEnv?"set":"missing"})]));});
    t.appendChild(tb);
    env.appendChild(el("div",{class:"group"},[el("h3",null,[g.module+" ",el("span",{class:"muted small",text:g.file})]),t]));
  });
}
load();
})();
`;
