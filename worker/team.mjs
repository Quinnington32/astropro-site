// LeaseEscape team page: what needs doing for each student. The page holds no data; it asks for the access key.
export const TEAM_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>LeaseEscape team</title><link rel="stylesheet" href="/api/sublease/team.css"></head><body>
<h1>LeaseEscape <span>team to-do</span></h1>
<form id="in"><input id="key" type="password" autocomplete="off" placeholder="Access key" required><button>Open</button></form>
<p id="msg" role="status"></p><div id="stats"></div><div id="list"></div>
<script src="/api/sublease/team.js"></script></body></html>`;

export const TEAM_CSS = `body{margin:0 auto;max-width:760px;padding:20px;background:#06080f;color:#eef2ff;font:15px/1.45 system-ui,sans-serif}h1{font-size:24px}h1 span{color:#3ef0ff}
input{padding:10px;border-radius:10px;border:1px solid #222c52;background:#0d1224;color:#eef2ff;margin:0 8px 8px 0}button{padding:10px 14px;border:0;border-radius:10px;background:#3ef0ff;color:#06121a;font-weight:700;cursor:pointer}
button.done{background:#161e3d;color:#7be3a8}.card{background:#0d1224;border:1px solid #222c52;border-radius:14px;padding:14px;margin:10px 0}.todo{border-color:#ffb454}.mute{color:#97a1c6;font-size:13px}a{color:#3ef0ff}
#stats{display:flex;gap:10px;flex-wrap:wrap}#stats .card{flex:1;min-width:130px}#stats b{display:block;font-size:24px}.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px}.row input{width:80px;margin:0}`;

// Text is set with textContent only, so nothing a student types can run here.
export const TEAM_JS = `(()=>{
let key="";try{key=sessionStorage.getItem("le-team")||""}catch(e){}
const $=(id)=>document.getElementById(id);
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
const api=async(path,body)=>{const r=await fetch("/api/admin/sublease/"+path,{method:body?"POST":"GET",headers:{Authorization:"Bearer "+key,"content-type":"application/json"},body:body?JSON.stringify(body):undefined});const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||"Something went wrong.");return j};
async function load(){
  try{
    const d=await api("todo");$("in").hidden=true;$("msg").textContent="";
    try{sessionStorage.setItem("le-team",key)}catch(e){}
    const open=d.items.filter(i=>!i.pages||!i.groups);
    $("stats").replaceChildren(...[["Need Facebook",open.length],["Live listings",d.items.length],["Picked partner sites",d.items.filter(i=>i.sites.length).length]].map(([l,n])=>{const c=el("div",null,"card");c.append(el("b",n),el("span",l,"mute"));return c}));
    $("list").replaceChildren(...[...open,...d.items.filter(i=>i.pages&&i.groups)].map(card));
    if(!d.items.length)$("list").append(el("p","No live listings yet."));
  }catch(e){$("msg").textContent=e.message;$("in").hidden=false}
}
function card(i){
  const c=el("div",null,"card"+(i.pages&&i.groups?"":" todo"));
  c.append(el("strong",i.title||"Untitled"),el("div",[i.market,i.rent?"$"+i.rent+"/mo":"",i.email,"listed "+String(i.created).slice(0,10)].filter(Boolean).join(" · "),"mute"));
  const a=el("a","Open listing");a.href="/sublease-listing.html?id="+encodeURIComponent(i.id);a.target="_blank";a.rel="noopener";c.append(a);
  if(i.sites.length)c.append(el("div","Wants to be sent to: "+i.sites.join(", "),"mute"));
  const row=el("div",null,"row");
  const pages=el("button",i.pages?"✓ Posted on our 2 pages":"Mark posted on our 2 pages",i.pages?"done":"");
  pages.onclick=()=>save({id:i.id,pages:!i.pages});
  const n=el("input");n.type="number";n.min="0";n.max="500";n.value=i.groups||"";n.placeholder="# groups";n.setAttribute("aria-label","Number of groups");
  const g=el("button",i.groups?"✓ Update group count":"Save groups posted",i.groups?"done":"");
  g.onclick=()=>{if(n.value!=="")save({id:i.id,groups:Number(n.value)})};
  row.append(pages,n,g);c.append(row);return c;
}
async function save(body){try{await api("boost",body);await load()}catch(e){$("msg").textContent=e.message}}
$("in").onsubmit=(e)=>{e.preventDefault();key=$("key").value.trim();load()};
if(key)load();
})();`;
