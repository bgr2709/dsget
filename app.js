const $=s=>document.querySelector(s);
const state={base:"",sid:"",tasks:[],filter:"all",timer:null};
// Conserve la session uniquement dans l’onglet courant : elle survit à F5, mais pas à la fermeture de l’onglet.
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function normalize(s){let v=s.trim().replace(/\/+$/,"");if(!/^https?:\/\//i.test(v))v="https://"+v;return new URL(v).origin+new URL(v).pathname.replace(/\/+$/,"")}
function params(o){return new URLSearchParams(Object.entries(o).filter(([,v])=>v!==undefined&&v!==null))}
async function api(path,values={},method="GET",sid=true){
 const p={...values};if(sid&&state.sid)p._sid=state.sid;
 let url="./api.php?endpoint="+encodeURIComponent(path),opts={method,headers:{}};
 if(method==="GET")url+="&"+params(p).toString();
 else{opts.headers["Content-Type"]="application/x-www-form-urlencoded;charset=UTF-8";opts.body=params(p).toString()}
 let response;
 try{response=await fetch(url,opts)}catch(e){throw new Error("Communication avec le relais du NAS impossible. Vérifie que api.php est bien installé dans le dossier DSGet. Détail : "+e.message)}
 if(!response.ok)throw new Error("Réponse HTTP "+response.status+" du NAS.");
 let data;try{data=await response.json()}catch{throw new Error("Réponse du NAS illisible (JSON attendu).")}
 if(!data.success)throw Object.assign(new Error(describe(data.error?.code??-1)),{code:data.error?.code});
 return data;
}
function describe(c){return ({400:"Identifiant ou mot de passe incorrect.",401:"Compte désactivé.",402:"Permission refusée.",403:"Code de validation en deux étapes requis.",404:"Code de validation incorrect.",105:"Session expirée.",106:"Session expirée.",107:"Session expirée."})[c]||"Erreur DSM (code "+c+")."}
function bytes(n){n=Number(n)||0;if(n<1024)return n+" o";const u=["Ko","Mo","Go","To"];let i=-1;do{n/=1024;i++}while(n>=1024&&i<u.length-1);return n.toFixed(n>=100?0:n>=10?1:2)+" "+u[i]}
function eta(sec){if(!Number.isFinite(sec)||sec<=0)return "";if(sec<60)return Math.round(sec)+" s";if(sec<3600)return Math.floor(sec/60)+" min";if(sec<86400)return Math.floor(sec/3600)+" h "+String(Math.floor(sec%3600/60)).padStart(2,"0");return Math.floor(sec/86400)+" j"}
function progress(t){const total=Number(t.size)||0,done=Number(t.additional?.transfer?.size_downloaded)||0;return total>0?Math.min(1,done/total):(["finished","seeding"].includes(t.status)?1:0)}
function label(t){return ({waiting:"En attente",filehosting_waiting:"En attente",downloading:"Téléchargement",paused:"En pause",finishing:"Finalisation",finished:"Terminé",hash_checking:"Vérification",seeding:"Partage",extracting:"Extraction",error:"Erreur"})[t.status]||t.status}
function symbol(t){return ({downloading:"↓",finished:"✓",seeding:"↑",paused:"Ⅱ",error:"!",hash_checking:"◌",extracting:"◌"})[t.status]||"◷"}
function speed(t){const tr=t.additional?.transfer||{};if(t.status==="downloading")return bytes(tr.speed_download||0)+"/s";if(t.status==="seeding")return "↑ "+bytes(tr.speed_upload||0)+"/s";return ""}
function matches(t){switch(state.filter){case"active":return["downloading","hash_checking","extracting","finishing"].includes(t.status);case"paused":return["paused","waiting","filehosting_waiting"].includes(t.status);case"done":return t.status==="finished";case"seeding":return t.status==="seeding";case"error":return t.status==="error";default:return true}}
function render(){
 const list=state.tasks.filter(matches);$("#task-list").innerHTML=list.map(t=>{const p=progress(t),tr=t.additional?.transfer||{},total=Number(t.size)||0,done=Number(tr.size_downloaded)||0;const canPause=["downloading","waiting","seeding","hash_checking","filehosting_waiting"].includes(t.status),canResume=["paused","error"].includes(t.status);
 return '<article class="task"><div class="task-top"><div class="task-symbol">'+symbol(t)+'</div><div class="task-main"><div class="task-title">'+esc(t.title)+'</div><div class="task-status">'+esc(label(t))+' · '+Math.round(p*100)+' % · '+bytes(done)+' / '+bytes(total)+'</div></div><div class="task-actions">'+(canPause?'<button class="icon-button" data-action="pause" data-id="'+esc(t.id)+'" title="Pause">Ⅱ</button>':'')+(canResume?'<button class="icon-button" data-action="resume" data-id="'+esc(t.id)+'" title="Reprendre">▶</button>':'')+'<button class="icon-button" data-action="delete" data-id="'+esc(t.id)+'" title="Supprimer">×</button></div></div><div class="progress"><span style="width:'+(p*100)+'%"></span></div><div class="task-bottom"><span>'+esc(speed(t))+'</span><span>'+(t.status==="downloading"&&Number(tr.speed_download)>0?esc(eta((total-done)/Number(tr.speed_download))):"")+'</span></div></article>'}).join("");
 $("#empty").classList.toggle("hidden",list.length!==0);$("#last-refresh").textContent="Mis à jour à "+new Date().toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit",second:"2-digit"});
}
function connected(on){$("#login-view").classList.toggle("hidden",on);$("#app-view").classList.toggle("hidden",!on);$("#connection").innerHTML='<i style="background:'+(on?"#34d399":"#64748b")+'"></i><span>'+(on?"Connecté":"Déconnecté")+'</span>'}
function toast(s){const el=$("#toast");el.textContent=s;el.classList.add("show");clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove("show"),2800)}
function startPolling(){clearInterval(state.timer);state.timer=null;refresh();state.timer=setInterval(refresh,3000)}
async function login(ev){ev.preventDefault();const btn=$("#login-button");btn.disabled=true;btn.textContent="Connexion…";$("#login-error").textContent="";try{state.base=normalize($("#server").value);localStorage.setItem("dsget_server",state.base);const f={api:"SYNO.API.Auth",version:"6",method:"login",account:$("#username").value,passwd:$("#password").value,session:"DownloadStation",format:"sid"};if($("#otp").value.trim())f.otp_code=$("#otp").value.trim();const r=await api("auth.cgi",f,"POST",false);state.sid=r.data.sid;sessionStorage.setItem("dsget_sid",state.sid);sessionStorage.setItem("dsget_base",state.base);$("#password").value="";$("#otp").value="";$("#otp-wrap").classList.add("hidden");connected(true);startPolling()}catch(e){$("#login-error").textContent=e.message;if(e.code===403)$("#otp-wrap").classList.remove("hidden")}finally{btn.disabled=false;btn.textContent="Se connecter"}}
async function refresh(){try{const r=await api("DownloadStation/task.cgi",{api:"SYNO.DownloadStation.Task",version:"1",method:"list",additional:"transfer",limit:"-1"});state.tasks=r.data?.tasks||[];$("#app-error").textContent="";render()}catch(e){$("#app-error").textContent=e.message;if([105,106,107,403].includes(e.code))logout(false)}}
async function act(method,id){try{if(method==="delete"&&!confirm("Supprimer cette tâche de Download Station ?"))return;const q={api:"SYNO.DownloadStation.Task",version:"1",method,id};if(method==="delete")q.force_complete="false";await api("DownloadStation/task.cgi",q);await refresh()}catch(e){toast("Échec : "+e.message)}}
async function add(ev){ev.preventDefault();const text=$("#uri").value.trim(),file=$("#torrent").files[0];if(!text&&!file){$("#add-error").textContent="Saisis un lien ou sélectionne un fichier torrent.";return}const btn=$("#add-submit");btn.disabled=true;btn.textContent="Envoi…";$("#add-error").textContent="";try{let count=0;for(const uri of text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)){try{await api("DownloadStation/task.cgi",{api:"SYNO.DownloadStation.Task",version:"1",method:"create",uri},"POST");count++}catch(e){if(!e.code)throw e;const urls=JSON.stringify([uri]);await api("entry.cgi",{api:"SYNO.DownloadStation2.Task",version:"2",method:"create",type:'"url"',url:urls,destination:'""',create_list:"false"},"POST");count++}}
 if(file){const form=new FormData();form.append("api","SYNO.DownloadStation.Task");form.append("method","create");form.append("version","1");form.append("_sid",state.sid);form.append("file",file,file.name);const url="./api.php?endpoint=entry.cgi";let res;try{res=await fetch(url,{method:"POST",body:form})}catch(e){throw new Error("Envoi torrent impossible : "+e.message)}const data=await res.json();if(!data.success)throw new Error(describe(data.error?.code??-1));count++}
 $("#uri").value="";$("#torrent").value="";$("#add-dialog").close();toast(count+" téléchargement(s) ajouté(s)");await refresh()
 }catch(e){$("#add-error").textContent=e.message}finally{btn.disabled=false;btn.textContent="Ajouter"}}
function logout(show=true){clearInterval(state.timer);state.sid="";sessionStorage.removeItem("dsget_sid");sessionStorage.removeItem("dsget_base");state.tasks=[];connected(false);$("#task-list").innerHTML="";$("#app-error").textContent="";if(show)toast("Déconnecté")}
$("#login-form").addEventListener("submit",login);
$("#filters").addEventListener("click",e=>{const b=e.target.closest("[data-filter]");if(!b)return;state.filter=b.dataset.filter;document.querySelectorAll(".filter").forEach(x=>x.classList.toggle("active",x===b));render()});
$("#task-list").addEventListener("click",e=>{const b=e.target.closest("[data-action]");if(b)act(b.dataset.action,b.dataset.id)});
$("#add-open").addEventListener("click",()=>$("#add-dialog").showModal());
$("#add-close").addEventListener("click",()=>$("#add-dialog").close());
$("#add-cancel").addEventListener("click",()=>$("#add-dialog").close());
$("#add-form").addEventListener("submit",add);
$("#logout").addEventListener("click",()=>logout());
// Restaure la session après un rechargement de page (F5), sans conserver le mot de passe.
(function restoreSession(){const sid=sessionStorage.getItem("dsget_sid"),base=sessionStorage.getItem("dsget_base");if(!sid||!base)return;state.sid=sid;state.base=base;connected(true);startPolling()})();
const savedServer=localStorage.getItem("dsget_server");if(savedServer)$("#server").value=savedServer;
if("serviceWorker"in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(e=>console.warn("SW",e)));
window.addEventListener("pagehide",()=>{clearInterval(state.timer);state.timer=null});
window.addEventListener("pageshow",()=>{if(state.sid&&!state.timer)startPolling()});
