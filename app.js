"use strict";
const VERSION="2.1.0";
const $=s=>document.querySelector(s);
const state={sid:"",tasks:[],filter:"all",timer:null,busy:false,detail:null,detailTimer:null,folder:"",folderReq:0,fileApi:null,dragging:false,opened:null};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

/* Icônes */
const ICONS={
 filter:'<circle cx="12" cy="12" r="10"/><path d="M7 9h10M8.5 12.5h7M10.5 16h3"/>',
 gear:'<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
 wifioff:'<path d="M3 3l18 18M5 12a10 10 0 0 1 5-2.7M2 8.5a15 15 0 0 1 4-2.4M19 12a10 10 0 0 0-3-2M22 8.5A15 15 0 0 0 11 5M8.5 15.5a5 5 0 0 1 6-.5M12 19h.01"/>',
 tray:'<path d="M3 13l3-8h12l3 8v6H3zM3 13h5l2 3h4l2-3h5"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 down:'<path d="M12 4v16M6 14l6 6 6-6"/>',
 up:'<path d="M12 20V4M6 10l6-6 6 6"/>',
 pause:'<path d="M8 5v14M16 5v14"/>',
 play:'<path d="M7 4l13 8-13 8z"/>',
 trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
 check:'<path d="M5 13l4 4L19 7"/>',
 alert:'<path d="M12 5v9M12 19h.01"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
 folder:'<path d="M3 6h6l2 3h10v10H3z"/>',
 on:'<circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M7 12.5l3.5 3.5L17 9" stroke="#fff"/>',
 off:'<circle cx="12" cy="12" r="10"/>'
};
const icon=(n,size=22,sw=2)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+sw+'" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+ICONS[n]+'</svg>';
document.querySelectorAll("[data-icon]").forEach(e=>e.innerHTML=icon(e.dataset.icon,e.dataset.size,e.dataset.sw));

/* API */
function describe(c){return({400:"Identifiant ou mot de passe incorrect.",401:"Compte désactivé.",402:"Permission refusée.",403:"Code de validation en deux étapes requis.",404:"Code de validation incorrect.",105:"Permission refusée ou session expirée.",106:"Session expirée.",107:"Session expirée."})[c]||"Erreur DSM (code "+c+")."}
async function send(url,opts){
 let res;try{res=await fetch(url,opts)}catch(e){throw new Error("Communication avec le relais du NAS impossible. "+e.message)}
 if(!res.ok)throw new Error("Réponse HTTP "+res.status+" du NAS.");
 let data;try{data=await res.json()}catch{throw new Error("Réponse du NAS illisible (api.php est-il exécuté par PHP ?).")}
 if(!data.success){const code=data.error?.code??-1;throw Object.assign(new Error(describe(code)),{code})}
 return data;
}
function api(path,values={},method="GET",sid=true){
 const p=new URLSearchParams(values);if(sid&&state.sid)p.set("_sid",state.sid);
 let url="./api.php?endpoint="+encodeURIComponent(path);
 if(method==="GET")return send(url+"&"+p,{method});
 return send(url,{method,headers:{"Content-Type":"application/x-www-form-urlencoded;charset=UTF-8"},body:p.toString()});
}
const TASK="DownloadStation/task.cgi",DS={api:"SYNO.DownloadStation.Task",version:"1"};

/* Formats */
function bytes(n){n=Number(n)||0;if(n<1024)return n+" o";const u=["Ko","Mo","Go","To"];let i=-1;do{n/=1024;i++}while(n>=1024&&i<3);return n.toFixed(n>=100?0:n>=10?1:2)+" "+u[i]}
function eta(s){if(!Number.isFinite(s)||s<=0)return"";if(s<60)return Math.round(s)+" s";if(s<3600)return Math.floor(s/60)+" min";if(s<86400)return Math.floor(s/3600)+" h "+String(Math.floor(s%3600/60)).padStart(2,"0");return Math.floor(s/86400)+" j"}
const transfer=t=>t.additional?.transfer||{};
function progress(t){const total=Number(t.size)||0;return total?Math.min(1,(Number(transfer(t).size_downloaded)||0)/total):(["finished","seeding"].includes(t.status)?1:0)}
const LABELS={waiting:"En attente",filehosting_waiting:"En attente",downloading:"Téléchargement",paused:"En pause",finishing:"Finalisation",finished:"Terminé",hash_checking:"Vérification",seeding:"Partage",extracting:"Extraction",error:"Erreur"};
const label=t=>LABELS[t.status]||t.status;
function look(t){return({downloading:["down","var(--orange)"],seeding:["up","var(--sys-green)"],finished:["check","var(--sys-green)"],paused:["pause","var(--sys-orange)"],error:["alert","var(--red)"]})[t.status]||["clock","var(--label2)"]}
const canResume=t=>["paused","error"].includes(t.status);
const canPause=t=>["downloading","waiting","seeding","hash_checking","filehosting_waiting"].includes(t.status);

/* Liste */
const FILTERS={all:["Tous",()=>true],active:["En cours",t=>["downloading","hash_checking","extracting","finishing"].includes(t.status)],paused:["En pause",t=>["paused","waiting","filehosting_waiting"].includes(t.status)],done:["Terminés",t=>t.status==="finished"],seeding:["En partage",t=>t.status==="seeding"],error:["En erreur",t=>t.status==="error"]};
function row(t){
 const p=progress(t),tr=transfer(t),total=Number(t.size)||0,done=Number(tr.size_downloaded)||0,[ic,color]=look(t);
 let right="";
 if(t.status==="downloading"){const v=Number(tr.speed_download)||0;right=bytes(v)+"/s"+(v&&total>done?" · "+eta((total-done)/v):"")}
 else if(t.status==="seeding")right="↑ "+bytes(tr.speed_upload)+"/s";
 const lead=canResume(t)?["resume","green","play","Reprendre"]:canPause(t)?["pause","orange","pause","Pause"]:null;
 const swipe=(a,i,txt)=>'<button type="button" class="sw-btn" data-action="'+a+'">'+icon(i)+txt+'</button>';
 return '<div class="row-wrap" data-id="'+esc(t.id)+'">'+
  (lead?'<div class="sw-lead '+lead[1]+'">'+swipe(lead[0],lead[2],lead[3])+'</div>':'')+
  '<div class="sw-trail">'+swipe("delete","trash","Supprimer")+'</div>'+
  '<div class="row"><div class="t-ico" style="--c:'+color+'">'+icon(ic,22,2.4)+'</div><div class="t-main"><div class="t-title">'+esc(t.title)+'</div><div class="t-prog"><span style="width:'+(p*100)+'%;background:'+color+'"></span></div><div class="t-line"><span>'+esc(label(t))+' · '+Math.round(p*100)+' % · '+bytes(done)+' / '+bytes(total)+'</span><span>'+esc(right)+'</span></div></div></div></div>';
}
function render(){
 const list=state.tasks.filter(FILTERS[state.filter][1]);
 $("#task-list").innerHTML=list.map(row).join("");state.opened=null;
 $("#empty").classList.toggle("hidden",list.length>0);
 $("#empty-text").textContent=state.filter==="all"?"Aucun téléchargement":"Aucun téléchargement dans ce filtre";
 const sum=k=>state.tasks.reduce((s,t)=>s+(Number(transfer(t)[k])||0),0);
 $("#sp-down").textContent=bytes(sum("speed_download"))+"/s";$("#sp-up").textContent=bytes(sum("speed_upload"))+"/s";
 $("#sp-count").textContent=list.length+(list.length>1?" tâches":" tâche");
 $("#nav-title").textContent=state.filter==="all"?"DS get":FILTERS[state.filter][0];
}
function showError(msg){$("#app-error").textContent=msg;$("#conn-error").classList.toggle("hidden",!msg)}
async function refresh(){
 if(!state.sid||state.busy)return;state.busy=true;const sid=state.sid;
 try{
  const r=await api(TASK,{...DS,method:"list",additional:"transfer",limit:"-1"});
  if(sid!==state.sid)return;
  state.tasks=r.data?.tasks||[];showError("");
  if(!state.dragging&&!state.opened&&!$(".scrim"))render();
 }catch(e){
  if(sid!==state.sid)return;
  if([106,107,119].includes(e.code)){logout(false,true);if(!await autoLogin())loginError($("#login-error").textContent||"Session expirée, reconnecte-toi.")}else showError(e.message);
 }finally{state.busy=false}
}
function connected(on){
 $("#login-view").classList.toggle("hidden",on);$("#app-view").classList.toggle("hidden",!on);
 $("#filter-btn").classList.toggle("hidden",!on);$("#settings-btn").classList.toggle("hidden",!on);
 document.documentElement.classList.toggle("is-app",on);
}
function startPolling(){clearInterval(state.timer);refresh();state.timer=setInterval(refresh,3000)}
function toast(s){const el=$("#toast");el.textContent=s;el.classList.add("show");clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove("show"),2800)}

/* Identifiants mémorisés : chiffrés (AES-GCM) avec une clé non exportable, dans IndexedDB */
function store(mode,fn){
 return new Promise((ok,ko)=>{const o=indexedDB.open("dsget",1);o.onupgradeneeded=()=>o.result.createObjectStore("auth");o.onerror=()=>ko(o.error);
  o.onsuccess=()=>{const db=o.result,tx=db.transaction("auth",mode),r=fn(tx.objectStore("auth"));tx.oncomplete=()=>{db.close();ok(r.result)};tx.onerror=tx.onabort=()=>{db.close();ko(tx.error)}}});
}
const forget=()=>store("readwrite",s=>s.delete("auto")).catch(()=>{});
async function remember(account,passwd,did){
 const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]),iv=crypto.getRandomValues(new Uint8Array(12));
 const data=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(passwd));
 await store("readwrite",s=>s.put({account,key,iv,data,did},"auto"));
}
async function authenticate(account,passwd,extra){
 const r=await api("auth.cgi",{api:"SYNO.API.Auth",version:"6",method:"login",account,passwd,session:"DownloadStation",format:"sid",...extra},"POST",false);
 state.sid=r.data.sid;sessionStorage.setItem("dsget_sid",state.sid);return r.data;
}
let relogging=null;
function autoLogin(){
 return relogging||=(async()=>{
  const c=await store("readonly",s=>s.get("auto")).catch(()=>null);if(!c)return false;
  try{
   const passwd=new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:c.iv},c.key,c.data));
   await authenticate(c.account,passwd,c.did?{device_id:c.did,device_name:"DSGet"}:{});
   connected(true);render();startPolling();return true;
  }catch(e){
   if([400,401,402,403,404].includes(e.code))await forget();
   loginError("Connexion automatique impossible : "+e.message);return false;
  }
 })().finally(()=>relogging=null);
}

/* Connexion */
function loginError(msg){$("#login-error").textContent=msg;$("#login-error-sec").classList.toggle("hidden",!msg)}
function loginReady(){$("#login-button").classList.toggle("is-empty",!($("#server").value&&$("#username").value&&$("#password").value))}
async function login(ev){
 ev.preventDefault();const btn=$("#login-button");btn.disabled=true;btn.textContent="Connexion…";loginError("");
 try{
  const account=$("#username").value,passwd=$("#password").value,auto=$("#auto").checked,extra={};
  if($("#otp").value.trim())extra.otp_code=$("#otp").value.trim();
  if(auto){extra.enable_device_token="yes";extra.device_name="DSGet"}
  const d=await authenticate(account,passwd,extra);
  if(auto)await remember(account,passwd,d.did||d.device_id).catch(()=>toast("Impossible de mémoriser les identifiants"));else await forget();
  localStorage.setItem("dsget_server",$("#server").value.trim());localStorage.setItem("dsget_user",account);
  $("#password").value="";$("#otp").value="";$("#otp-wrap").classList.add("hidden");
  connected(true);render();startPolling();
 }catch(e){loginError(e.message);if([403,404].includes(e.code))$("#otp-wrap").classList.remove("hidden")}
 finally{btn.disabled=false;btn.textContent="Se connecter";loginReady()}
}
function logout(show=true,keep=false){
 if(!keep)forget();
 clearInterval(state.timer);state.timer=null;closeDetail();closeMenu();
 document.querySelectorAll("dialog[open]").forEach(d=>d.close());
 state.sid="";state.tasks=[];state.filter="all";sessionStorage.removeItem("dsget_sid");
 render();showError("");connected(false);if(show)toast("Déconnecté");
}

/* Menus (placés dans la feuille ouverte pour rester au premier plan) */
const host=()=>[...document.querySelectorAll("dialog[open]")].pop()||document.body;
function closeMenu(){document.querySelectorAll(".scrim").forEach(e=>e.remove())}
function menu(x,y,items){
 closeMenu();const s=document.createElement("div");s.className="scrim";const m=document.createElement("div");m.className="menu";s.append(m);
 items.forEach(([text,fn,danger])=>{const b=document.createElement("button");b.type="button";b.className="menu-item"+(danger?" danger":"");b.textContent=text;b.onclick=()=>{closeMenu();fn()};m.append(b)});
 const born=Date.now();s.onclick=e=>{if(e.target===s&&Date.now()-born>400)closeMenu()};host().append(s);
 m.style.left=Math.max(12,Math.min(x,innerWidth-m.offsetWidth-12))+"px";m.style.top=Math.max(12,Math.min(y,innerHeight-m.offsetHeight-12))+"px";
}
function confirmDelete(){
 return new Promise(done=>{
  closeMenu();const s=document.createElement("div");s.className="scrim sheet-scrim";
  s.innerHTML='<div class="asheet"><div class="acard"><div class="a-title">Supprimer cette tâche ?</div><div class="a-msg">Elle sera retirée de Download Station.</div><button type="button" class="a-btn danger" data-ok>Supprimer</button></div><div class="acard"><button type="button" class="a-btn strong">Annuler</button></div></div>';
  s.onclick=e=>{const b=e.target.closest("button");if(!b&&e.target!==s)return;s.remove();done(!!b&&b.hasAttribute("data-ok"))};
  host().append(s);
 });
}
async function act(method,id){
 try{
  if(method==="delete"&&!await confirmDelete()){render();return false}
  const q={...DS,method,id};if(method==="delete")q.force_complete="false";
  await api(TASK,q);state.opened=null;await refresh();render();return true;
 }catch(e){toast("Échec : "+e.message);render();return false}
}
function taskMenu(id,x,y){
 const t=state.tasks.find(t=>t.id===id);if(!t)return;
 const items=[["Détails",()=>openDetail(id)]];
 if(canResume(t))items.push(["Reprendre",()=>act("resume",id)]);
 if(canPause(t))items.push(["Mettre en pause",()=>act("pause",id)]);
 items.push(["Supprimer",()=>act("delete",id),true]);menu(x,y,items);
}

/* Glisser et appui long */
let press=null,suppress=false;
const list=$("#task-list");
function settle(wrap,dx){
 const r=wrap.querySelector(".row");r.style.transition="transform .2s";r.style.transform=dx?"translateX("+dx+"px)":"";
 wrap.classList.toggle("sr",dx<0);wrap.classList.toggle("sl",dx>0);
 state.opened=dx?wrap:null;
}
list.addEventListener("pointerdown",e=>{
 const wrap=e.target.closest(".row-wrap");if(!wrap||e.button||e.target.closest("[data-action]"))return;
 suppress=false;
 if(state.opened){settle(state.opened,0);suppress=true;return}
 press={wrap,x:e.clientX,y:e.clientY,dx:0,swipe:false,long:setTimeout(()=>{suppress=true;taskMenu(wrap.dataset.id,press.x,press.y);press=null},500)};
});
list.addEventListener("pointermove",e=>{
 if(!press)return;const dx=e.clientX-press.x,dy=e.clientY-press.y;
 if(!press.swipe){
  if(Math.abs(dy)>10){clearTimeout(press.long);press=null;return}
  if(Math.abs(dx)<10)return;
  clearTimeout(press.long);press.swipe=true;state.dragging=true;list.setPointerCapture?.(e.pointerId);
 }
 press.dx=Math.max(-88,Math.min(press.wrap.querySelector(".sw-lead")?88:0,dx));
 const r=press.wrap.querySelector(".row");r.style.transition="none";r.style.transform="translateX("+press.dx+"px)";
 press.wrap.classList.toggle("sr",press.dx<0);press.wrap.classList.toggle("sl",press.dx>0);
});
function release(){
 if(!press)return;clearTimeout(press.long);
 if(press.swipe){suppress=true;settle(press.wrap,press.dx<-44?-88:press.dx>44?88:0)}
 press=null;state.dragging=false;
}
list.addEventListener("pointerup",release);
list.addEventListener("pointercancel",release);
list.addEventListener("click",e=>{
 const wrap=e.target.closest(".row-wrap");if(!wrap)return;
 const b=e.target.closest("[data-action]");
 if(b){state.opened=null;act(b.dataset.action,wrap.dataset.id);return}
 if(suppress){suppress=false;return}
 openDetail(wrap.dataset.id);
});
list.addEventListener("contextmenu",e=>{const w=e.target.closest(".row-wrap");if(!w)return;e.preventDefault();if(press){clearTimeout(press.long);press=null}suppress=true;taskMenu(w.dataset.id,e.clientX,e.clientY)});

/* Détails */
function openDetail(id){
 const t=state.tasks.find(t=>t.id===id);if(!t)return;
 state.detail={id,info:null};$("#detail-content").innerHTML='<div class="detail-loading"><span class="spin"></span></div>';
 $("#detail-dialog").showModal();loadDetail();
 clearInterval(state.detailTimer);state.detailTimer=setInterval(()=>{if(!$(".scrim"))loadDetail(true)},5000);
}
function closeDetail(){clearInterval(state.detailTimer);state.detailTimer=null;state.detail=null;if($("#detail-dialog").open)$("#detail-dialog").close()}
async function loadDetail(quiet=false){
 if(!state.detail)return;const d=state.detail;
 try{
  const r=await api(TASK,{...DS,method:"getinfo",id:d.id,additional:"detail,file,transfer"});
  const t=r.data?.tasks?.[0];if(!t)throw new Error("La fiche de ce téléchargement est introuvable.");
  if(state.detail!==d)return;d.info=t;renderDetail(t);
 }catch(e){if(!quiet&&state.detail===d)$("#detail-content").innerHTML='<p class="sec-f red">'+esc(e.message)+'</p>'}
}
const kv=(k,v)=>'<div class="cell kv"><span>'+k+'</span><span>'+esc(v)+'</span></div>';
const col=(k,v)=>'<div class="cell col"><span class="cap">'+k+'</span><span class="val">'+esc(v)+'</span></div>';
const sec=(title,body)=>'<div class="sec">'+(title?'<div class="sec-h">'+title+'</div>':'')+'<div class="group">'+body+'</div></div>';
const off=f=>f.wanted===false||f.priority==="skip";
const PRIO={high:"Haute",normal:"Normale",low:"Basse",skip:"Ignoré"};
function renderDetail(t){
 const a=t.additional||{},d=a.detail||{},tr=transfer(t),files=a.file||[],p=Math.round(progress(t)*100);
 const date=Number(d.create_time)?new Date(d.create_time*1000).toLocaleString("fr-FR"):"—";
 const btn=(action,text,danger)=>'<button type="button" class="cell btn'+(danger?" danger":"")+'" data-detail-action="'+action+'">'+text+'</button>';
 $("#detail-content").innerHTML=
  sec("",col("Nom",t.title)+kv("État",label(t)+" · "+p+" %")+kv("Taille",bytes(tr.size_downloaded)+" / "+bytes(t.size))+kv("Envoyé",bytes(tr.size_uploaded))+kv("Débit entrant",bytes(tr.speed_download)+"/s")+kv("Débit sortant",bytes(tr.speed_upload)+"/s"))+
  sec("Destination",'<button type="button" class="cell btn folder" id="change-destination">'+icon("folder")+'<span>'+esc(d.destination||"Choisir un dossier…")+'</span></button>')+
  sec("Informations",kv("Seeders connectés",d.connected_seeders??"—")+kv("Leechers connectés",d.connected_leechers??"—")+kv("Ajouté le",date)+col("Source",d.uri||"—"))+
  sec("Fichiers"+(files.length?" ("+files.filter(f=>!off(f)).length+" / "+files.length+")":""),files.length?files.map((f,i)=>'<div class="cell file" data-file="'+i+'"><span class="f-chk" style="color:var(--'+(off(f)?"label3":"accent")+')">'+icon(off(f)?"off":"on")+'</span><div class="f-main"><div class="f-name'+(off(f)?" off":"")+'">'+esc(f.filename)+'</div><div class="f-meta">'+bytes(f.size_downloaded)+' / '+bytes(f.size)+' · '+esc(PRIO[f.priority]||"Normale")+'</div></div></div>').join(""):'<div class="cell info">Aucune liste de fichiers disponible.</div>')+
  (files.length?'<p class="sec-f">Toucher pour inclure ou exclure, appui long pour la priorité.</p>':'')+
  sec("",(canResume(t)?btn("resume","Reprendre"):btn("pause","Mettre en pause"))+btn("delete","Supprimer",true));
}
async function fileApi(){
 if(state.fileApi)return state.fileApi;
 const name="SYNO.DownloadStation2.Task.BT.File";
 const r=await api("query.cgi",{api:"SYNO.API.Info",version:"1",method:"query",query:name},"GET",false);
 const info=r.data?.[name];if(!info?.path||!info?.maxVersion)throw new Error("La gestion des fichiers n'est pas disponible sur ce DSM.");
 return state.fileApi={endpoint:String(info.path).split("/").pop(),version:info.maxVersion};
}
async function setPriority(index,priority){
 try{
  const f=await fileApi();
  await api(f.endpoint,{api:"SYNO.DownloadStation2.Task.BT.File",version:f.version,method:"set_priority",task_id:JSON.stringify(state.detail.id),index:JSON.stringify([Number(index)]),priority:JSON.stringify(priority)},"POST");
  toast(priority==="skip"?"Fichier ignoré":"Priorité modifiée");
 }catch(e){toast("Modification impossible : "+e.message)}
 await loadDetail();
}
const fileOf=el=>state.detail?.info?.additional?.file?.[el.dataset.file];
function priorityMenu(el,x,y){const f=fileOf(el);if(!f)return;const index=f.index??Number(el.dataset.file);menu(x,y,Object.entries(PRIO).map(([k,v])=>[k==="skip"?"Ignorer":"Priorité "+v.toLowerCase(),()=>setPriority(index,k)]))}
const content=$("#detail-content");let hold=null,held=false,start=[0,0];
content.addEventListener("pointerdown",e=>{const el=e.target.closest("[data-file]");held=false;if(!el)return;start=[e.clientX,e.clientY];hold=setTimeout(()=>{held=true;priorityMenu(el,start[0],start[1])},500)});
content.addEventListener("pointermove",e=>{if(Math.hypot(e.clientX-start[0],e.clientY-start[1])>10)clearTimeout(hold)});
["pointerup","pointercancel"].forEach(n=>content.addEventListener(n,()=>clearTimeout(hold)));
content.addEventListener("contextmenu",e=>{const el=e.target.closest("[data-file]");if(!el)return;e.preventDefault();clearTimeout(hold);held=true;priorityMenu(el,e.clientX,e.clientY)});
content.addEventListener("click",async e=>{
 const el=e.target.closest("[data-file]");
 if(el){if(held){held=false;return}const f=fileOf(el);if(f)setPriority(f.index??Number(el.dataset.file),off(f)?"normal":"skip");return}
 if(e.target.closest("#change-destination")){openFolders();return}
 const a=e.target.closest("[data-detail-action]");
 if(a&&state.detail){const m=a.dataset.detailAction;if(await act(m,state.detail.id)){if(m==="delete")closeDetail();else loadDetail()}}
});

/* Dossiers */
function openFolders(){$("#folder-dialog").showModal();loadFolders("")}
async function loadFolders(path){
 const box=$("#folder-list"),req=++state.folderReq;state.folder=path;
 box.innerHTML='<div class="center-spin"><span class="spin"></span></div>';$("#folder-error").textContent="";
 $("#folder-title").textContent=path?path.split("/").pop():"Dossiers partagés";$("#folder-choose").classList.toggle("is-empty",!path);
 try{
  const base={api:"SYNO.FileStation.List",version:"2"};
  const r=await api("entry.cgi",path?{...base,method:"list",folder_path:path,filetype:"dir",limit:"1000",sort_by:"name"}:{...base,method:"list_share",onlywritable:"true"});
  if(req!==state.folderReq)return;
  const rows=r.data?.shares||r.data?.files||[];
  const item=(p,name)=>'<button type="button" class="cell btn folder" data-folder="'+esc(p)+'">'+icon("folder")+'<span>'+esc(name)+'</span></button>';
  const up=path?item(path.slice(0,path.lastIndexOf("/")),"‹ Dossier parent"):"";
  box.innerHTML=sec("",up+(rows.map(x=>item(x.path,x.name)).join("")||'<div class="cell info">Aucun sous-dossier.</div>'));
 }catch(e){if(req!==state.folderReq)return;box.innerHTML="";$("#folder-error").textContent=e.message}
}
async function chooseFolder(){
 if(!state.folder||!state.detail)return;
 try{await api(TASK,{...DS,version:"2",method:"edit",id:state.detail.id,destination:state.folder.replace(/^\/+|\/+$/g,"")},"POST");$("#folder-dialog").close();toast("Dossier de destination modifié");loadDetail()}
 catch(e){$("#folder-error").textContent=e.message}
}

/* Ajout */
function addReady(){
 const file=$("#torrent").files[0];
 $("#torrent-name").textContent=file?.name||"";$("#torrent-name-cell").classList.toggle("hidden",!file);
 $("#add-submit").classList.toggle("is-empty",!file&&!$("#uri").value.trim());
}
function upload(endpoint,file){
 const form=new FormData();Object.entries({...DS,method:"create",_sid:state.sid}).forEach(([k,v])=>form.append(k,v));form.append("file",file,file.name);
 return send("./api.php?endpoint="+encodeURIComponent(endpoint),{method:"POST",body:form});
}
async function add(ev){
 ev.preventDefault();const links=$("#uri").value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean),file=$("#torrent").files[0];
 if(!links.length&&!file){$("#add-error").textContent="Saisis un lien ou sélectionne un fichier torrent.";return}
 const btn=$("#add-submit");btn.disabled=true;btn.textContent="Envoi…";$("#add-error").textContent="";
 try{
  let count=0;
  for(const uri of links){
   try{await api(TASK,{...DS,method:"create",uri},"POST")}
   catch(e){if(!e.code)throw e;await api("entry.cgi",{api:"SYNO.DownloadStation2.Task",version:"2",method:"create",type:'"url"',url:JSON.stringify([uri]),destination:'""',create_list:"false"},"POST")}
   count++;
  }
  if(file){try{await upload("entry.cgi",file)}catch(e){if(!e.code)throw e;await upload(TASK,file)}count++}
  $("#uri").value="";$("#torrent").value="";addReady();$("#add-dialog").close();toast(count+" téléchargement(s) ajouté(s)");await refresh();
 }catch(e){$("#add-error").textContent=e.message}
 finally{btn.disabled=false;btn.textContent="Ajouter"}
}

/* Événements */
$("#login-form").addEventListener("submit",login);
$("#login-form").addEventListener("input",loginReady);
$("#filter-btn").addEventListener("click",()=>menu(12,$("#filter-btn").getBoundingClientRect().bottom+4,Object.entries(FILTERS).map(([k,[name]])=>[(k===state.filter?"✓ ":"")+name,()=>{state.filter=k;render()}])));
$("#settings-btn").addEventListener("click",()=>{$("#set-server").textContent=localStorage.getItem("dsget_server")||location.host;$("#set-user").textContent=localStorage.getItem("dsget_user")||"—";$("#settings-dialog").showModal()});
$("#settings-close").addEventListener("click",()=>$("#settings-dialog").close());
$("#logout").addEventListener("click",()=>logout());
$("#detail-close").addEventListener("click",closeDetail);
$("#detail-dialog").addEventListener("cancel",closeDetail);
$("#folder-cancel").addEventListener("click",()=>$("#folder-dialog").close());
$("#folder-choose").addEventListener("click",chooseFolder);
$("#folder-list").addEventListener("click",e=>{const b=e.target.closest("[data-folder]");if(b)loadFolders(b.dataset.folder)});
$("#add-open").addEventListener("click",()=>{$("#add-error").textContent="";addReady();$("#add-dialog").showModal()});
$("#add-cancel").addEventListener("click",()=>$("#add-dialog").close());
$("#add-form").addEventListener("submit",add);
$("#uri").addEventListener("input",addReady);
$("#torrent").addEventListener("change",addReady);
$("#torrent-pick").addEventListener("click",()=>$("#torrent").click());

/* Démarrage */
$("#server").value=localStorage.getItem("dsget_server")||location.host;
$("#username").value=localStorage.getItem("dsget_user")||"";
$("#login-version").textContent="Version "+VERSION;$("#set-version").textContent=VERSION;
loginReady();
state.sid=sessionStorage.getItem("dsget_sid")||"";
if(state.sid){connected(true);render();startPolling()}else autoLogin();
if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(e=>console.warn("SW",e)));
window.addEventListener("pagehide",()=>{clearInterval(state.timer);state.timer=null});
window.addEventListener("pageshow",()=>{if(state.sid&&!state.timer)startPolling()});
