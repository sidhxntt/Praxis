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
<script>${THEME_SCRIPT}</script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<div class="wrap">
<header class="top">
  <span class="logo"><span class="mark" aria-hidden="true"></span>Praxis view</span>
  <span class="tag hide-sm">Read-only, on this machine</span>
  <button type="button" id="refresh" class="pill line">Refresh</button>
  <button type="button" id="theme" class="icon" aria-label="Switch between light and dark">
    <svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/></svg>
    <svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4"/></svg>
  </button>
</header>
<main id="main">
  <section class="overview" aria-label="Overview">
    <div class="headline">
      <h1><span id="title">Praxis view</span> <em>at a glance</em></h1>
      <p id="subtitle">Loading the project…</p>
    </div>
    <div class="stats">
      <button type="button" class="stat" id="stat-health"><span class="stat-label">Health</span><strong>…</strong><small>doctor --architecture</small></button>
      <button type="button" class="stat" id="stat-findings"><span class="stat-label">Findings</span><strong>…</strong><small>architecture rules</small></button>
      <button type="button" class="stat" id="stat-files"><span class="stat-label">Edited files</span><strong>…</strong><small>since generation</small></button>
      <button type="button" class="stat" id="stat-env"><span class="stat-label">Missing env</span><strong>…</strong><small>variables</small></button>
    </div>
  </section>
  <nav class="tabs" role="tablist" aria-label="Panels">
    <button type="button" role="tab" id="tab-architecture" aria-controls="architecture" aria-selected="true">Architecture<span class="badge" id="badge-architecture" hidden></span></button>
    <button type="button" role="tab" id="tab-health" aria-controls="health" aria-selected="false" tabindex="-1">Health<span class="badge" id="badge-health" hidden></span></button>
    <button type="button" role="tab" id="tab-api" aria-controls="api" aria-selected="false" tabindex="-1">API and env<span class="badge" id="badge-api" hidden></span></button>
  </nav>
  <p id="status" class="notice" role="status" aria-live="polite"></p>
  <section id="architecture" class="panel" role="tabpanel" aria-labelledby="tab-architecture" tabindex="0">
    <div class="split">
      <div class="card map-card">
        <h2>Layers and <em>allowed imports</em></h2>
        <p class="muted small">An arrow points from a layer to one it may import. Choose a layer or a feature module to explain it.</p>
        <ul class="legend small muted" aria-hidden="true">
          <li><i class="key"></i>may import</li>
          <li><i class="key dashed"></i>only another feature's public entry</li>
          <li><i class="key red"></i>doctor --architecture findings</li>
        </ul>
        <div id="map" class="map"></div>
      </div>
      <div class="side">
        <div class="card findings-card">
          <h2>Architecture <em>findings</em> <span id="violation-count" class="count"></span></h2>
          <ul id="violations" class="findings"></ul>
        </div>
        <aside class="card detail" aria-labelledby="detail-title">
          <h2 id="detail-title"><em>Explain</em></h2>
          <div id="detail"><p class="muted">Choose a layer, a feature module or a finding to see what praxiflow explain says about it.</p></div>
        </aside>
      </div>
    </div>
  </section>
  <section id="health" class="panel" role="tabpanel" aria-labelledby="tab-health" tabindex="0" hidden>
    <div class="grid">
      <div class="col">
        <div class="card">
          <h2>doctor</h2>
          <ul id="checklist" class="checklist"></ul>
        </div>
        <div class="card">
          <h2>Problems <span id="problem-count" class="count"></span></h2>
          <ul id="problems" class="findings"></ul>
        </div>
      </div>
      <div class="col">
        <div class="card tint">
          <h2>Verify</h2>
          <p id="verify-note" class="muted"></p>
          <button type="button" id="verify" class="pill brand">Run verify --fast</button>
          <ol id="verify-steps" class="steps" aria-live="polite"></ol>
        </div>
        <div class="card" id="edited-card"><h2>Edited since generation</h2><ul id="edited" class="files"></ul></div>
        <div class="card"><h2>Changed by an upgrade</h2><ul id="upgraded" class="files"></ul></div>
      </div>
    </div>
  </section>
  <section id="api" class="panel" role="tabpanel" aria-labelledby="tab-api" tabindex="0" hidden>
    <div class="grid">
      <div class="col">
        <div class="card">
          <h2>Routes <span id="route-count" class="count"></span></h2>
          <p id="api-note" class="muted"></p>
          <div id="routes"></div>
        </div>
      </div>
      <div class="col">
        <div class="card">
          <h2>Capabilities</h2>
          <ul id="capabilities" class="chips"></ul>
        </div>
        <div class="card" id="env-card">
          <h2>Environment <em>variables</em></h2>
          <p id="env-note" class="muted small"></p>
          <div id="env"></div>
        </div>
      </div>
    </div>
  </section>
</main>
</div>
<script>${SCRIPT}</script>
</body>
</html>
`;
}

/** Light or dark before the first paint: the remembered choice, else the system's. A cookie, because the port (and with it localStorage) changes each run. */
const THEME_SCRIPT = `(function(){var m=/(?:^|; )praxis_theme=(light|dark)/.exec(document.cookie);if(m)document.documentElement.setAttribute("data-theme",m[1]);})();`;

const DARK = "color-scheme:dark;--paper:#0a1330;--card:#111d42;--tint:#16244f;--ink:#e7edfb;--muted:#a9b7da;--line:rgba(200,216,255,.13);--line-strong:rgba(200,216,255,.26);--brand-text:#8db2ff;--brand-soft:#2b4fb0;--hero:#163383;--hero-end:#132c73;--tile:#1a2b60;--tile-ink:#e7edfb;--tile-muted:#b4c4ee;--bad:#ff9ca2;--bad-soft:#35193a;--warn:#ffc978;--warn-soft:#332b2c;--good:#7be0a6;--good-soft:#123445;--shadow:rgba(2,6,23,.7);--sun:block;--moon:none";

const STYLE = `
:root{color-scheme:light;--paper:#f3f7ff;--card:#fff;--tint:#eaf1ff;--ink:#0b1630;--muted:#55617c;--line:rgba(11,22,48,.09);--line-strong:rgba(11,22,48,.17);--brand:#2563eb;--brand-text:#1d4ed8;--brand-soft:#bfdbfe;--hero:#2563eb;--hero-end:#1d4ed8;--tile:#fff;--tile-ink:#0b1630;--tile-muted:#55617c;--bad:#b4232a;--bad-soft:#fdecee;--warn:#8a5200;--warn-soft:#fff3dd;--good:#136c37;--good-soft:#e3f5ea;--shadow:rgba(23,37,84,.35);--sun:none;--moon:block;--sans:"Praxis Sans","Inter Tight",ui-sans-serif,system-ui,sans-serif;--serif:"Praxis Serif","Instrument Serif",ui-serif,Georgia,serif;--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){${DARK}}}
:root[data-theme=dark]{${DARK}}
*{box-sizing:border-box}
html,body{margin:0}
body{background:var(--paper);color:var(--ink);font:15px/1.5 var(--sans);-webkit-font-smoothing:antialiased}
::selection{background:var(--brand-soft);color:var(--ink)}
button{font:inherit;color:inherit;cursor:pointer}
code,.mono{font-family:var(--mono);font-size:.88em}
.wrap{max-width:1320px;margin:0 auto;padding:12px 24px 56px}
.skip{position:absolute;left:-999px;top:0;background:var(--card);padding:8px 12px;border-radius:999px;z-index:9}
.skip:focus{left:8px;top:8px}
:focus-visible{outline:2px solid var(--brand-text);outline-offset:2px}
h1,h2,h3,p{margin:0}
h1,h2{font-weight:500;letter-spacing:-.035em;line-height:1.1}
h1 em,h2 em{font-family:var(--serif);font-style:italic;font-weight:400;letter-spacing:-.01em;font-size:1.14em}
h2{font-size:19px;margin-bottom:10px}
h2 em{color:var(--brand-text)}
h3{font-size:13px;font-weight:600;margin:16px 0 6px}
p{margin-bottom:8px}
.muted{color:var(--muted)}
.small{font-size:13px}

.top{display:flex;align-items:center;gap:10px;padding:7px 7px 7px 20px;border-radius:999px;background:var(--card);box-shadow:inset 0 0 0 1px var(--line),0 12px 30px -22px var(--shadow)}
.logo{display:flex;align-items:center;gap:9px;margin-right:auto;font-size:16px;font-weight:600;letter-spacing:-.01em;white-space:nowrap}
.mark{width:14px;height:14px;border-radius:50%;background:var(--brand)}
.tag{font-size:12.5px;color:var(--muted);margin-right:6px}
.pill{display:inline-flex;align-items:center;gap:8px;min-height:38px;padding:8px 18px;border:0;border-radius:999px;font-size:14px;font-weight:500;transition:background .2s,transform .18s}
.pill:active{transform:scale(.97)}
.pill.line{background:transparent;box-shadow:inset 0 0 0 1px var(--line-strong)}
.pill.line:hover{background:var(--tint)}
.pill.brand{background:var(--brand);color:#fff;box-shadow:0 10px 24px -12px var(--shadow)}
.pill.brand:hover{background:#1d4ed8}
.pill[disabled]{opacity:.65;cursor:progress}
.icon{display:grid;place-items:center;width:38px;height:38px;padding:0;border:0;border-radius:50%;background:transparent}
.icon:hover{background:var(--tint)}
.icon svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.icon .sun{display:var(--sun)}.icon .moon{display:var(--moon)}

.overview{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:20px 32px;margin-top:14px;padding:28px 28px 22px;border-radius:28px;color:#fff;background:radial-gradient(60% 90% at 22% 0%,rgba(255,255,255,.2),transparent 70%),linear-gradient(160deg,var(--hero),var(--hero-end))}
.headline{flex:1 1 300px;min-width:0}
h1{font-size:clamp(30px,4.4vw,46px);overflow-wrap:anywhere}
h1 em{color:#dbeafe;white-space:nowrap}
#subtitle{margin:8px 0 0;color:rgba(255,255,255,.9);font-size:14.5px}
.stats{display:grid;grid-template-columns:repeat(4,minmax(128px,1fr));gap:10px;flex:2 1 560px}
.stat{display:flex;flex-direction:column;align-items:flex-start;gap:2px;min-width:0;padding:12px 15px;border:0;border-radius:18px;background:var(--tile);color:var(--tile-ink);text-align:left;transition:transform .2s}
.stat:hover{transform:translateY(-2px)}
.overview :focus-visible{outline-color:#fff}
.stat-label{font-size:12.5px;font-weight:500;color:var(--tile-muted)}
.stat strong{font-size:23px;font-weight:600;letter-spacing:-.03em;line-height:1.2}
.stat small{font-size:12px;color:var(--tile-muted)}
.stat[data-state]::before{content:"";align-self:flex-end;width:9px;height:9px;margin-bottom:-13px;border-radius:50%;background:var(--good)}
.stat[data-state=bad]::before{background:var(--bad)}
.stat[data-state=warn]::before{background:var(--warn)}
.stat[data-state=bad] strong{color:var(--bad)}

.tabs{display:flex;gap:4px;width:max-content;max-width:100%;margin:16px 0;padding:4px;overflow-x:auto;border-radius:999px;background:var(--card);box-shadow:inset 0 0 0 1px var(--line)}
.tabs button{display:inline-flex;align-items:center;gap:7px;padding:8px 18px;border:0;border-radius:999px;background:transparent;color:var(--muted);font-size:14px;font-weight:500;white-space:nowrap}
.tabs button:hover{color:var(--ink)}
.tabs button:focus-visible{outline-offset:-3px}
.tabs button[aria-selected=true]{background:var(--brand);color:#fff}
.tabs button[aria-selected=true]:focus-visible{outline-color:#fff}
.badge,.count{display:inline-block;min-width:20px;padding:0 6px;border-radius:999px;font:600 12px/20px var(--sans);letter-spacing:0;text-align:center}
.badge{background:var(--bad-soft);color:var(--bad)}
.badge[hidden]{display:none}
.count{background:var(--tint);color:var(--brand-text);vertical-align:2px}
.count:empty{display:none}
.notice{margin:0 0 14px;padding:10px 16px;border-radius:14px;background:var(--tint)}
.notice:empty{display:none}

.panel[hidden]{display:none}
.panel:focus:not(:focus-visible){outline:none}
.card{min-width:0;padding:20px;border-radius:24px;background:var(--card);box-shadow:inset 0 0 0 1px var(--line)}
.card.tint{background:var(--tint)}
.split{display:grid;grid-template-columns:minmax(0,1fr) 380px;gap:14px;align-items:start}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;align-items:start}
.col,.side{display:flex;flex-direction:column;gap:14px;min-width:0}
.side{position:sticky;top:12px;max-height:calc(100vh - 24px)}
.findings-card{flex:none;max-height:45%;overflow:auto}
.detail{flex:1 1 auto;min-height:200px;overflow:auto}

.legend{display:flex;flex-wrap:wrap;gap:4px 16px;margin:0 0 14px;padding:0;list-style:none}
.legend li{display:flex;align-items:center;gap:6px}
.key{width:20px;border-top:2px solid var(--brand-text)}
.key.dashed{border-top-style:dashed}
.key.red{width:10px;height:10px;border:0;border-radius:50%;background:var(--bad)}
.empty>p,.empty>.legend{display:none}
.map{position:relative}
.rows{display:flex;flex-direction:column;gap:8px;margin:0;padding:0 0 0 92px;list-style:none}
.edges{position:absolute;left:0;top:0;overflow:visible;pointer-events:none}
.edge{fill:none;stroke:var(--brand-text);stroke-width:1.4;opacity:.38}
.edge.public{stroke-dasharray:4 4}
.edge.hot{stroke-width:2.2;opacity:1}
.map.picking .edge:not(.hot){opacity:.1}
.arrowhead{fill:var(--brand-text)}
.layer{position:relative;padding:10px 16px;border-radius:18px;background:var(--paper);box-shadow:inset 0 0 0 1px var(--line);transition:box-shadow .15s,background .15s}
.layer.any{box-shadow:none;border:1.5px dashed var(--line-strong)}
.layer.bad{background:var(--bad-soft);box-shadow:inset 0 0 0 1.5px var(--bad)}
.layer.target{background:var(--tint)}
.layer:hover,.layer.active{box-shadow:inset 0 0 0 2px var(--brand-text)}
.layer-head{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:2px 12px}
.layer-name{padding:0;border:0;background:none;font-size:16px;font-weight:600;letter-spacing:-.02em;text-align:left}
.layer-name::after{content:"";position:absolute;inset:0;border-radius:18px}
.layer-name:focus-visible{outline:none}
.layer-name:focus-visible::after{outline:2px solid var(--brand-text);outline-offset:2px}
.imports{font-size:12.5px;color:var(--brand-text);font-weight:500}
.layer-desc{margin:2px 0 0;font-size:13px;color:var(--muted)}
.layer-bad{margin-left:8px;color:var(--bad);font-size:12px;font-weight:600}
.modules{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.module{position:relative;z-index:1;padding:5px 13px;border:0;border-radius:999px;background:var(--card);box-shadow:inset 0 0 0 1px var(--line-strong);font-size:13px;font-weight:500}
.module:hover,.module.active{background:var(--brand);box-shadow:none;color:#fff}

.detail h3:first-child{margin-top:0}
.detail ul{margin:0;padding-left:18px;overflow-wrap:anywhere}
.detail .explained{margin-top:16px;padding-top:14px;border-top:1px solid var(--line)}
.detail .explained h3:first-child{font-family:var(--mono);font-size:12.5px;color:var(--brand-text);overflow-wrap:anywhere}
.detail dl{display:grid;grid-template-columns:auto 1fr;gap:4px 14px;margin:0}
.detail dt{color:var(--muted)}
.detail dd{margin:0;overflow-wrap:anywhere}

.findings,.files,.checklist,.steps{display:flex;flex-direction:column;gap:8px;margin:0;padding:0;list-style:none}
.finding{padding:11px 14px;border-radius:14px;background:var(--bad-soft);overflow-wrap:anywhere;font-size:14px}
.finding.warning{background:var(--warn-soft)}
.finding .where{font-weight:600}
.finding button{padding:0;border:0;background:none;color:var(--bad);font-weight:600;text-align:left;text-decoration:underline;text-underline-offset:3px;overflow-wrap:anywhere}
.finding.warning button,.finding.warning .rule{color:var(--warn)}
.rule{display:inline-block;margin-left:8px;color:var(--bad)}
.files li{padding:6px 12px;border-radius:10px;background:var(--paper);font-family:var(--mono);font-size:12.5px;overflow-wrap:anywhere}
.files li.muted{padding:0;background:none;font:inherit;color:var(--muted)}
.checklist>li,.steps>li{display:flex;gap:12px;align-items:flex-start;overflow-wrap:anywhere}
.checklist>li>div,.steps>li>div{min-width:0}
.steps{margin-top:14px}
.steps:empty{display:none}
.steps .findings{margin-top:8px}
.dot{flex:none;display:inline-grid;place-items:center;width:22px;height:22px;margin-top:1px;border-radius:50%;font-size:12px;font-weight:700}
.dot.ok{background:var(--good-soft);color:var(--good)}.dot.bad{background:var(--bad-soft);color:var(--bad)}.dot.warn{background:var(--warn-soft);color:var(--warn)}.dot.info{background:var(--tint);color:var(--brand-text)}

.chips{display:flex;flex-wrap:wrap;gap:6px;margin:0;padding:0;list-style:none}
.chips li{padding:4px 12px;border-radius:999px;background:var(--tint);color:var(--brand-text);font-size:13px;font-weight:500}
.group{margin-top:18px}
.group h3{margin-top:0}
table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:13.5px}
th.narrow{width:80px}
th,td{padding:7px 6px;border-top:1px solid var(--line);text-align:left;vertical-align:top;overflow-wrap:anywhere}
th{color:var(--muted);font-size:12px;font-weight:500}
.method,.state{display:inline-block;padding:1px 9px;border-radius:999px;font-size:11.5px;font-weight:700;background:var(--tint);color:var(--brand-text)}
.method{font-family:var(--mono)}
.m-GET,.state.present{background:var(--good-soft);color:var(--good)}
.m-DELETE,.state.missing{background:var(--bad-soft);color:var(--bad)}
.m-PUT,.m-PATCH{background:var(--warn-soft);color:var(--warn)}
.missing{color:var(--bad);font-weight:500}
.present{color:var(--good);font-weight:500}

@media (max-width:1000px){
  .split,.grid{grid-template-columns:minmax(0,1fr)}
  .side{display:contents}
  .findings-card{order:-1;max-height:340px}
  .detail{min-height:0;overflow:visible}
  .stats{grid-template-columns:repeat(2,minmax(0,1fr));flex-basis:100%}
}
@media (max-width:600px){
  .wrap{padding:8px 12px 40px}
  .hide-sm{display:none}
  .top{padding-left:16px;gap:4px}
  .overview{padding:18px 14px 14px;border-radius:22px;gap:14px}
  .headline{flex-basis:100%}
  .stat{padding:10px 12px}
  .stat strong{font-size:20px}
  .tabs{width:100%;margin:12px 0}
  .tabs button{flex:1 0 auto;justify-content:center;padding:8px 12px}
  .card{padding:14px;border-radius:20px}
  .rows{padding-left:40px}
  .layer{padding:11px 12px}
}
@media (prefers-reduced-motion:no-preference){.edge,.stat{transition:opacity .2s,stroke-width .2s,transform .2s}}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
`;

const SCRIPT = `
(function(){
"use strict";
var NS="http://www.w3.org/2000/svg";
var data=null,drawEdges=function(){};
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
function select(name,focus,quiet){
  tabs.forEach(function(t){var b=$("tab-"+t),on=t===name;b.setAttribute("aria-selected",String(on));b.tabIndex=on?0:-1;$(t).hidden=!on;});
  if(focus)$("tab-"+name).focus();
  if(!quiet&&location.hash!=="#"+name)history.replaceState(null,"","#"+name);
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
var initial=location.hash.slice(1);select(tabs.indexOf(initial)>=0?initial:"architecture",false,true);

/* Light or dark follows the system until the toggle says otherwise. */
var systemDark=window.matchMedia("(prefers-color-scheme: dark)");
$("theme").addEventListener("click",function(){
  var root=document.documentElement,system=systemDark.matches?"dark":"light";
  var next=(root.getAttribute("data-theme")||system)==="dark"?"light":"dark";
  if(next===system){root.removeAttribute("data-theme");document.cookie="praxis_theme=; Path=/; Max-Age=0; SameSite=Strict";}
  else{root.setAttribute("data-theme",next);document.cookie="praxis_theme="+next+"; Path=/; Max-Age=31536000; SameSite=Strict";}
});

/* The package's own fonts, read as bytes so the content security policy stays as it is. */
[["Praxis Sans","/fonts/inter-tight.woff2",{weight:"100 900"}],["Praxis Serif","/fonts/instrument-serif-italic.woff2",{style:"italic"}]].forEach(function(f){
  if(!window.FontFace)return;
  fetch(f[1],{credentials:"same-origin"}).then(function(r){if(!r.ok)throw new Error("HTTP "+r.status);return r.arrayBuffer();})
    .then(function(bytes){return new FontFace(f[0],bytes,f[2]).load();}).then(function(face){document.fonts.add(face);drawEdges();}).catch(function(){});
});

/* The overview's tiles open what they count. */
function jump(tab,id){select(tab);if(id)$(id).scrollIntoView({block:"nearest"});}
$("stat-health").addEventListener("click",function(){jump("health");});
$("stat-findings").addEventListener("click",function(){jump("architecture","violations");});
$("stat-files").addEventListener("click",function(){jump("health","edited-card");});
$("stat-env").addEventListener("click",function(){jump("api","env-card");});
function stat(id,value,note,state){var s=$(id);s.querySelector("strong").textContent=value;if(note)s.querySelector("small").textContent=note;if(state)s.setAttribute("data-state",state);else s.removeAttribute("data-state");}
function badge(id,n){var b=$("badge-"+id);b.textContent=String(n);b.hidden=!n;}
function missingEnv(){var m=0,t=0;data.api.env.forEach(function(g){g.variables.forEach(function(v){t++;if(!v.inEnv)m++;});});return {missing:m,total:t};}
function renderOverview(){
  var h=data.health,a=data.architecture,v=a.violations.length,env=missingEnv();
  stat("stat-health",h.errors?plural(h.errors,"error"):h.warnings?plural(h.warnings,"warning"):"Healthy",null,h.errors?"bad":h.warnings?"warn":"ok");
  stat("stat-findings",a.record?String(v):"None",a.record?"architecture rules":"no layer rules here",a.record?(v?"bad":"ok"):null);
  stat("stat-files",h.fingerprints==="valid"?String(h.files.edited.length):"Unknown",h.fingerprints==="valid"?"since generation":"fingerprints "+h.fingerprints,null);
  stat("stat-env",String(env.missing),"of "+plural(env.total,"variable"),env.missing?"warn":"ok");
  badge("architecture",v);badge("health",h.problems.length);badge("api",0);
}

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
  renderOverview();renderMap();renderViolations();renderHealth();renderApi();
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
/* One row per layer, the ones that import the most on top, so every arrow can run down the left side. */
var chosen=null,cards={},edgeEls=[];
function light(id,on){
  var map=$("map");id=on?id:chosen;
  map.classList.toggle("picking",!!id);
  edgeEls.forEach(function(e){e.path.classList.toggle("hot",e.from===id);});
  Object.keys(cards).forEach(function(k){cards[k].classList.toggle("target",edgeEls.some(function(e){return e.from===id&&e.to===k;}));});
}
function choose(node,id){
  Array.prototype.forEach.call($("map").querySelectorAll(".active"),function(n){n.classList.remove("active");});
  node.classList.add("active");chosen=id;light(id,true);
}
function reveal(){if(window.matchMedia("(max-width:1000px)").matches)$("detail-title").scrollIntoView({block:"start"});}
function renderMap(){
  var map=$("map");clear(map);map.classList.remove("picking");var a=data.architecture;cards={};edgeEls=[];chosen=null;drawEdges=function(){};
  map.parentNode.classList.toggle("empty",!a.record);
  if(!a.record){map.appendChild(el("p",{class:"muted",text:a.note||"No architecture record."}));return;}
  var rank=ranks(a.layers);
  var order=a.layers.map(function(l,i){return {l:l,i:i};}).sort(function(x,y){return (rank[y.l.id]||0)-(rank[x.l.id]||0)||x.i-y.i;}).map(function(x){return x.l;});
  var bad={};a.violations.forEach(function(v){if(v.layer)bad[v.layer]=(bad[v.layer]||0)+1;});
  var rows=el("ul",{class:"rows","aria-label":"Architecture layers; arrows point to the layers each may import"}),index={};
  order.forEach(function(l,i){
    index[l.id]=i;
    var any=l.mayImport.indexOf("*")>=0,n=bad[l.id]||0;
    var others=l.mayImport.filter(function(m){return m.split(":")[0]!==l.id;}).map(function(m){var p=m.split(":");return p[1]?p[0]+" (public)":p[0];});
    if(l.mayImport.indexOf(l.id+":public")>=0)others.push("other features (public)");
    var sub=any?"may import any layer":(others.length?"imports "+others.join(", "):"imports nothing");
    var name=el("button",{type:"button",class:"layer-name",text:l.id,"aria-label":l.id+" layer, "+sub+(n?", "+plural(n,"finding"):"")});
    var card=el("li",{class:"layer"+(any?" any":"")+(n?" bad":"")},[
      el("div",{class:"layer-head"},[el("span",null,[name,n?el("span",{class:"layer-bad",text:plural(n,"finding")}):null]),el("span",{class:"imports",text:sub})]),
      el("p",{class:"layer-desc",text:l.description})]);
    name.addEventListener("click",function(){choose(card,l.id);showLayer(l);reveal();});
    card.addEventListener("mouseenter",function(){light(l.id,true);});card.addEventListener("mouseleave",function(){light(l.id,false);});
    name.addEventListener("focus",function(){light(l.id,true);});name.addEventListener("blur",function(){light(l.id,false);});
    if(a.modules&&l.id===a.modules.layer&&a.modules.features.length){
      card.appendChild(el("div",{class:"modules"},a.modules.features.map(function(f){
        var target=a.modules.root+"/"+f;
        var chip=el("button",{type:"button",class:"module",text:f,"aria-label":"Feature module "+f});
        chip.addEventListener("click",function(){choose(chip,l.id);explainPath(a.root?a.root+"/"+target:target,"Feature module "+f);reveal();});
        return chip;
      })));
    }
    cards[l.id]=card;rows.appendChild(card);
  });
  var overlay=svg("svg",{class:"edges","aria-hidden":"true"},[svg("defs",null,[svg("marker",{id:"arrow",viewBox:"0 0 10 10",refX:"9",refY:"5",markerWidth:"9",markerHeight:"9",markerUnits:"userSpaceOnUse",orient:"auto"},[svg("path",{d:"M0,0 L10,5 L0,10 z",class:"arrowhead"})])])]);
  a.edges.forEach(function(e){
    if(e.from===e.to||!cards[e.from]||!cards[e.to])return;
    var path=svg("path",{class:"edge"+(e.publicOnly?" public":""),"marker-end":"url(#arrow)"});
    overlay.appendChild(path);edgeEls.push({from:e.from,to:e.to,path:path});
  });
  map.appendChild(overlay);map.appendChild(rows);
  drawEdges=function(){
    var gutter=parseFloat(getComputedStyle(rows).paddingLeft);
    if(!rows.offsetWidth)return;
    overlay.setAttribute("width",gutter);overlay.setAttribute("height",rows.offsetHeight);
    var longest=1;edgeEls.forEach(function(e){longest=Math.max(longest,Math.abs(index[e.to]-index[e.from]));});
    edgeEls.forEach(function(e){
      var y1=cards[e.from].offsetTop+18,y2=cards[e.to].offsetTop+32;
      var reach=(10+(gutter-16)*Math.abs(index[e.to]-index[e.from])/longest)/0.75,x=gutter-reach;
      e.path.setAttribute("d","M"+gutter+","+y1+" C"+x+","+y1+" "+x+","+y2+" "+(gutter-1)+","+y2);
    });
  };
  drawEdges();
  if(window.ResizeObserver)new ResizeObserver(function(){drawEdges();}).observe(rows);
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
  var box=el("div",{class:append?"explained":null},[el("p",{class:"muted small",text:"praxiflow explain "+target+"…"})]);d.appendChild(box);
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
  var li=el("li",{class:"finding "+(f.severity==="error"?"error":"warning")},[head,f.rule?el("span",{class:"rule mono small",text:f.rule}):null,el("div",{text:f.message})]);
  if(f.fix)li.appendChild(el("div",{class:"small muted",text:"Fix: "+f.fix}));
  return li;
}
function renderViolations(){
  var u=$("violations");clear(u);var v=data.architecture.violations;
  $("violation-count").textContent=data.architecture.record?String(v.length):"";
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
  var u=$("problems");clear(u);$("problem-count").textContent=String(problems.length);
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
  $("route-count").textContent=a.contract?String(count):"";
  $("api-note").textContent=a.contract?("From "+a.contract+(a.note?". "+a.note:"")):(a.note||"");
  a.groups.forEach(function(g){
    var t=el("table");t.appendChild(el("thead",null,[el("tr",null,[el("th",{scope:"col",class:"narrow",text:"Method"}),el("th",{scope:"col",text:"Path"}),el("th",{scope:"col",class:"hide-sm",text:"Summary"})])]));
    var tb=el("tbody");g.routes.forEach(function(x){tb.appendChild(el("tr",null,[el("td",null,[el("span",{class:"method m-"+x.method,text:x.method})]),el("td",null,[el("code",{text:x.path})]),el("td",{class:"hide-sm",text:x.summary||x.operationId||""})]));});
    t.appendChild(tb);
    r.appendChild(el("div",{class:"group"},[el("h3",null,[g.name+" ",el("span",{class:"count",text:String(g.routes.length)})]),t]));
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
    var tb=el("tbody");g.variables.forEach(function(v){tb.appendChild(el("tr",null,[el("td",null,[el("code",{text:v.name})]),el("td",null,[el("span",{class:"state "+(v.inEnv?"present":"missing"),text:v.inEnv?"set":"missing"})])]));});
    t.appendChild(tb);
    env.appendChild(el("div",{class:"group"},[el("h3",null,[g.module+" ",el("span",{class:"muted small",text:g.file})]),t]));
  });
}
load();
})();
`;
