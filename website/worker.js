// Cloudflare Worker. Bind FILES to berry-windows-downloads.
const html=String.raw`<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Berry — Your offline workspace for Windows</title><link rel=icon href=/icon.svg><style>
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:24px}body{margin:auto;width:min(1160px,92%);font:16px/1.55 "Segoe UI",Arial,sans-serif;color:#1c1b20}a{color:inherit;text-decoration:none}header,footer,.brand,.actions,nav,.btn,.bar,button{display:flex;align-items:center;gap:12px}header,footer,.bar{justify-content:space-between}header{height:86px}.brand{font-size:27px;letter-spacing:-1.4px;font-weight:700;gap:8px}img{width:35px}nav{gap:32px;font-weight:500;font-size:15px}.btn{background:#202025;color:white;padding:10px 19px;border-radius:10px;font-weight:600;justify-content:center;transition:.2s}.btn:hover{transform:translateY(-2px);box-shadow:0 5px 12px #21174120}nav a:hover,summary:hover{color:#6844e8}main{text-align:center;position:relative;padding:76px 0 66px}h1,h2,h3,p{margin:0}h1{font-size:clamp(58px,7.2vw,99px);letter-spacing:-.076em;line-height:1.02;font-weight:650}em{font:italic 1.09em/.95 Georgia,serif;letter-spacing:-.065em;color:#6844e8;position:relative}em svg{position:absolute;width:103%;bottom:-5%;left:0}main p{max-width:530px;margin:30px auto;font-size:20px;color:#605f67;letter-spacing:-.4px}.actions{justify-content:center;margin-bottom:13px}.actions .btn{padding:15px 24px}.purple{background:#6947eb;box-shadow:0 3px 6px #6844e831,inset 0 1px 2px #ffffff60}.white{background:white;color:#222;border:1px solid #dad9df}small,footer,.bar{color:#696772;font-size:13px}small a{text-decoration:underline;text-underline-offset:3px}.art{width:17%;position:absolute;top:37%;left:0;stroke:#201d29;stroke-width:3;stroke-linecap:round;stroke-linejoin:round;fill:none;animation:float 6s ease-in-out infinite}.right{left:auto;right:0;animation-delay:-3s}@keyframes float{50%{transform:translateY(-8px) rotate(2deg)}}
#preview{max-width:1010px;margin:auto;border:1px solid #dbd9e3;border-radius:18px;overflow:hidden;box-shadow:0 0 0 8px #f6f5fa,0 24px 72px #3522571c;display:grid;grid-template-columns:22% 1fr;font-size:15px}.side{background:#f8f8fa;padding:22px 14px;border-right:1px solid #eee}.side .brand{font-size:20px;margin:0 10px 33px}.side img{width:26px}button{border:0;background:none;width:100%;font:inherit;color:#5a5961;padding:10px 14px;border-radius:8px;cursor:pointer;margin:3px 0}button:hover{background:#eeedf2}button[aria-pressed=true]{background:#ebe6ff;color:#5f3cdc;font-weight:600}.bar{height:56px;padding:0 24px;border-bottom:1px solid #eee}.cover{display:block;width:100%;height:118px}.paper{padding:25px 8% 42px;min-height:305px}h3{font-size:32px;letter-spacing:-1.4px}.paper p{color:#63616b;margin:5px 0 18px}.row{display:flex;align-items:center;gap:12px;padding:11px 0;border-top:1px solid #eee}.row span{margin-left:auto;color:#726e7b;font-size:13px}input{accent-color:#6947eb;width:17px;height:17px;cursor:pointer}.row:has(:checked){text-decoration:line-through;color:#73717c}section{max-width:760px;margin:105px auto}h2{font-size:clamp(34px,5vw,52px);letter-spacing:-.06em;margin-bottom:25px}details,footer{border-top:1px solid #e5e4e9;padding:23px 0}summary{cursor:pointer;font-size:19px;font-weight:600;letter-spacing:-.5px}details p{margin:14px 0;color:#565560}code{overflow-wrap:anywhere}footer a{font-weight:600}
@media(max-width:850px){.art{width:13%;top:54%}.side{padding:16px 6px}button{padding:9px;gap:5px}}
@media(max-width:700px){nav,.art,.side .brand{display:none}header{height:70px}.brand{font-size:23px}header .btn{font-size:14px}main{padding:56px 0 50px}h1{font-size:10.2vw}main p{font-size:17px;max-width:370px;margin:23px auto}.actions{gap:7px;flex-wrap:wrap}.actions .btn{font-size:14px;padding:13px 12px;gap:7px}#preview{display:block;font-size:14px}.side{display:flex;padding:6px 3px;justify-content:space-evenly}button{width:auto;font-size:12px;flex-direction:column;padding:6px}.bar{height:42px;padding:0 12px;font-size:11px}.cover{height:75px}.paper{padding:18px 5%}h3{font-size:25px}section{margin:65px auto}.row{gap:6px}footer{flex-wrap:wrap}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;scroll-behavior:auto!important;transition:none!important}}
</style><header><a class=brand href="/"><img src=/icon.svg alt="">Berry</a><nav><a href=#preview>Explore Berry</a><a href=#faq>FAQ</a></nav><a class=btn href=/download download>Download ↓</a></header>
<main><svg aria-hidden=true class=art viewBox="0 0 200 200"><g transform="rotate(-14 100 100)"><path fill="#c1efa1" d="M94 63Q82 18 135 20Q137 59 94 63Z"/><path d="M94 63L117 38M95 63Q87 31 65 30"/><g fill="#ad98ff"><circle cx="93" cy="129" r="37"/><circle cx="59" cy="93" r="36"/><circle cx="129" cy="93" r="36"/></g><path stroke="white" stroke-width="6" d="M37 84q4-10 15-11M110 81q5-8 13-9"/><path d="M81 139q9 12 22 0M76 131v-4m31 4v-4" stroke-width="4"/></g><path d="M17 34h24M29 22v24m128 106h16m-8-8v16M156 43l9-13m1 22 15-6"/></svg>
<svg aria-hidden=true class="art right" viewBox="0 0 200 200"><g transform="rotate(13 100 100)"><rect x="38" y="44" width="108" height="132" rx="9" fill="#a38afc"/><rect x="38" y="34" width="108" height="134" rx="9" fill="white"/><path fill="#e1d8ff" d="M38 43q0-13 12-13h87q9 0 9 9v118H48q-10 0-10 8Z"/><path d="M60 31v125M30 54h16M30 75h16M30 96h16M30 117h16M30 138h16M77 61h49m-49 13h30"/><path fill="#ffda75" d="M110 133l36-98q5-12 19-5t3 14l-40 96-21 16Z"/><path d="M110 133l18 7m14-95 20 8m-13-4-33 85M109 147l6 3"/></g><path d="M36 17v19m-10-9h21m113 104q12-2 13-17 1 16 13 17-12 1-13 17-1-16-13-17Z"/></svg>
<h1>All your work.<br>One <em>private<svg viewBox="0 0 300 20"><path fill="#ae95ff" d="M1 16Q110 -9 299 10Q305 15 283 14Q130 5 5 20Z"/></svg></em> space.</h1>
<p>Write notes, plan your day, and keep passwords in an encrypted vault. Berry works offline on Windows.</p>
<div class=actions><a class="btn purple" href=/download download><svg width=18 height=18 fill=white viewBox="0 0 19 19"><path d="M0 0h9v9H0zm10 0h9v9h-9zM0 10h9v9H0zm10 0h9v9h-9z"/></svg>Download for Windows</a><a class="btn white" href="https://github.com/Ahamedsharaf/orsen-folio" title="Private repository · Access required"><svg width=20 height=20 viewBox="0 0 24 24"><path d="M12 0a12 12 0 0 0-4 23.3c.6.1.8-.2.8-.6V20c-3.5.7-4-1.6-4-1.6-1-2-2-1.6-2-2.2 2-.7 2.4 2.2 4.1 2.2 1 0 1.5-.2 1.9-.5.1-.8.4-1.3.8-1.6-3.4-.4-5.6-1.8-5.6-6 0-1.3.5-2.4 1.3-3.3-.2-.4-.6-1.7.1-3.3 0 0 1-.3 3.6 1.3q3-.8 6 0c2.6-1.6 3.6-1.3 3.6-1.3.7 1.6.3 2.9.1 3.3.8.9 1.3 2 1.3 3.3 0 4.2-2.2 5.6-5.6 6 .6.5.9 1.3.9 2.5v3.9c0 .4.2.7.8.6A12 12 0 0 0 12 0"/></svg>GitHub ↗</a></div>
<small>v1.0.2 · x64 · 84 MB · <a href=#release>Unsigned installer</a> · Private repo</small></main><div id=preview><div class=side><div class=brand><img src=/icon.svg alt="">Berry</div><button aria-pressed="true"><svg width=18 height=18 viewBox="0 0 24 24" fill=none stroke=currentColor stroke-width=1.8 stroke-linejoin=round><path d="M3 10l9-7 9 7v11h-7v-7h-4v7H3Z"/></svg>Home</button><button aria-pressed="false"><svg width=18 height=18 viewBox="0 0 24 24" fill=none stroke=currentColor stroke-width=1.8 stroke-linejoin=round><path d="M5 2h10l5 5v15H5ZM8 11h9M8 15h6"/></svg>Notes</button><button aria-pressed="false"><svg width=18 height=18 viewBox="0 0 24 24" fill=none stroke=currentColor stroke-width=1.8 stroke-linejoin=round><path d="M2 6h13v13H2ZM15 10l7-4v12l-7-4Z"/></svg>Meetings</button><button aria-pressed="false"><svg width=18 height=18 viewBox="0 0 24 24" fill=none stroke=currentColor stroke-width=1.8 stroke-linejoin=round><path d="M19 13v8H3V5h12M8 11l4 4L22 3"/></svg>Tasks</button><button aria-pressed="false"><svg width=18 height=18 viewBox="0 0 24 24" fill=none stroke=currentColor stroke-width=1.8 stroke-linejoin=round><path d="M4 10h16v11H4ZM7 10V7a5 5 0 0110 0v3m-5 4v3"/></svg>Vault</button></div><div><div class=bar><span>My workspace  /  <b id=crumb>Home</b></span> Interactive preview</div>
<svg class=cover viewBox="0 0 800 130" preserveAspectRatio="xMidYMid slice" aria-hidden=true><rect width="800" height="130" fill="#eeeaff"/><circle cx="553" cy="64" r="39" fill="#ffc972"/><path fill="#cec1fe" d="M0 80Q123 17 280 75T570 77T800 35V130H0Z"/><path fill="#9d86ea" d="M0 67Q105 45 242 92T504 90T800 78V130H0Z"/><path fill="#6953b4" d="M0 93Q130 61 349 130H0M372 130Q634 52 800 96V130Z"/><path fill="#423479" d="M0 97Q105 91 192 130H0M645 130Q758 78 800 87V130Z"/><path stroke="#312659" stroke-width="2" fill="none" d="M318 38q10-2 14 6 4-9 14-9m12 19q7 0 10 5 3-6 10-6m26-23q6 0 9 5 3-6 9-6"/></svg>
<div class=paper aria-live=polite></div></div></div>
<section id=faq><h2>Good to know</h2>
<details><summary>Can I work without Wi-Fi?</summary><p>Yes. Berry saves your workspace on your PC. You can write, organise tasks and open your Vault offline. Keep a separate backup if you move computers.</p></details>
<details><summary>What belongs in the Vault?</summary><p>Use the encrypted Vault for private items such as email and social account passwords. The website preview uses sample data only.</p></details>
<details><summary>Who can open the GitHub link?</summary><p>The repository is private. Only invited collaborators can open it. Anyone can download Berry here without a GitHub account.</p></details>
<details id=release open><summary>Windows download and verification</summary><p>Berry 1.0.2 for 64-bit Windows is unsigned. Windows may show an unknown publisher warning. Check the file with PowerShell before opening it.</p><code>Get-FileHash .\Berry-Setup-1.0.2-x64.exe -Algorithm SHA256</code><p>Expected SHA-256</p><code>33737a1d34e56a16f0fc14dc88328af33d1dc3c463df90fccbfcf3ddc6aaf95f</code></details></section>
<footer><span>© 2026 Orsen Labs</span><a href=/download download>Download Berry ↓</a><a href="#">Back to top ↑</a></footer>
<script>
const pages=[
['Good morning, Alex','Here’s what’s on your desk today.','Weekly planning|9:30 AM','Studio moodboard|Notes','Review the first draft|Today'],
['Notes','Keep the rough ideas alongside the finished work.','Studio moodboard|Just now','Field notes from Kandy|Yesterday','Reading list|Friday'],
['Meetings','Keep the agenda and follow-up notes together.','Weekly planning|9:30 AM','Design review|1:00 PM','Client check-in|3:30 PM'],
['Today’s tasks','Tick a task to try it out.','Draft the agenda|Morning','Review the first draft|Today','Send the brief|Today'],
['Encrypted Vault','Sample accounts • Passwords hidden','Personal email|••••••••','Studio account|••••••••','Social media|••••••••']];
const buttons=[...document.querySelectorAll('button')],checked=new Set([0]);
function show(i){
buttons.forEach((b,j)=>b.setAttribute('aria-pressed',i===j));
document.querySelector('#crumb').textContent=buttons[i].textContent;
const [title,desc,...rows]=pages[i],paper=document.querySelector('.paper');
paper.innerHTML='<h3>'+title+'</h3><p>'+desc+'</p>'+rows.map((r,j)=>{
const [a,b]=r.split('|');return '<label class=row>'+(i===3?'<input type=checkbox '+(checked.has(j)?'checked':'')+'>':'<i style="color:#6947eb">✦</i>')+a+'<span>'+b+'</span></label>'}).join('');
paper.querySelectorAll('input').forEach((el,j)=>el.onchange=()=>el.checked?checked.add(j):checked.delete(j));
}
buttons.forEach((b,i)=>{b.onclick=()=>show(i);b.onkeydown=e=>{if(!/^Arrow/.test(e.key))return;e.preventDefault();let j=(i+(/Right|Down/.test(e.key)?1:4))%5;buttons[j].focus();show(j)}});show(0)
</script></html>`;
const icon=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" role="img" aria-labelledby="title">
  <title id="title">Berry Windows application icon</title>
  <rect x="2" y="2" width="124" height="124" rx="28" fill="#6947EB" />
  <g fill="#FFFFFF" transform="translate(19.2 19.2) scale(.7)">
    <path d="M61 30C56 18 66 7 83 9C86 23 75 32 61 30Z" />
    <circle cx="41" cy="55" r="21" />
    <circle cx="87" cy="55" r="21" />
    <circle cx="64" cy="95" r="21" />
  </g>
</svg>`;
export default {
 async fetch(req,{FILES}){
 const path=new URL(req.url).pathname;
 if(!['GET','HEAD'].includes(req.method))return new Response(null,{status:405});
 if(path==='/download'){
 const key='Berry-Setup-1.0.2-x64.exe';
 const obj=req.method==='HEAD'?await FILES.head(key):await FILES.get(key,{range:req.headers});
 if(!obj||obj.size!==83991000||obj.etag!=='3cdeeb34ecb7f2772ec220c3153b3d34')return new Response('Unavailable',{status:503});
 const headers={'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="'+key+'"','Accept-Ranges':'bytes','Content-Length':String(obj.size),'ETag':obj.httpEtag,'X-Content-Type-Options':'nosniff'};
 const range=obj.range;
 if(range&&range.length!==obj.size){
 headers['Content-Range']='bytes '+range.offset+'-'+(range.offset+range.length-1)+'/'+obj.size;
 headers['Content-Length']=String(range.length);
 return new Response(obj.body,{status:206,headers});
 }
 return new Response(obj.body||null,{headers});
 }
 if(path==='/icon.svg')return new Response(icon,{headers:{'Content-Type':'image/svg+xml'}});
 if(path!=='/')return new Response('Not found',{status:404});
 return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"}})
 }
};