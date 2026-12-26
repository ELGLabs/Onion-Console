// SPDX-License-Identifier: AGPL-3.0-only
"use strict";
const $=selector=>document.querySelector(selector);
const views=new Map(), catalog=new Map(), shortcuts=new Map();
const base="/OnionOS/";
let active="", user=false, sessionTimer, noticeTimer, loadingTerm;
const fmt=n=>new Intl.NumberFormat("en",{maximumFractionDigits:1}).format(n);
const size=n=>n>=1048576?fmt(n/1048576)+" MiB":n>=1024?fmt(n/1024)+" KiB":n+" B";
const svg={home:"M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",wifi:"M2 8a16 16 0 0 1 20 0 M5 12a11 11 0 0 1 14 0 M8 16a6 6 0 0 1 8 0 M12 20h.01",status:"M2 12h5l3-8 4 16 3-8h5",dock:"M3 5h18v14H3z M7 9h3v6H7z M14 9h3v6h-3z M8 2v3 M16 2v3 M8 19v3 M16 19v3"};
function el(tag,cls,text){
  const n=document.createElement(tag);
  if(cls)n.className=cls;
  if(text!=null)n.textContent=text;
  return n;
}
function block(cls,...children){const n=el("div",cls);n.append(...children);return n;}
function btn(text,fn,cls=""){
  const n=el("button",cls,text);n.type="button";
  n.onclick=async e=>{n.disabled=true;try{await fn(e);}catch(err){notice(err.message);}finally{n.disabled=false;}};
  return n;
}
function icon(key,dock=false){
  if(svg[key]){
    const ns="http://www.w3.org/2000/svg",s=document.createElementNS(ns,"svg"),p=document.createElementNS(ns,"path");
    s.setAttribute("viewBox","0 0 24 24");s.setAttribute("aria-hidden","true");
    p.setAttribute("d",svg[key]);p.setAttribute("stroke","currentColor");p.setAttribute("stroke-width","2");p.setAttribute("stroke-linecap","round");p.setAttribute("stroke-linejoin","round");p.setAttribute("fill","none");s.append(p);
    return dock?s:block("glyph",s);
  }
  const img=el("img");img.src=base+key+".png";img.alt="";return img;
}
function notice(msg){
  const n=$("#notice");n.textContent=msg;n.hidden=false;clearTimeout(noticeTimer);
  noticeTimer=setTimeout(()=>n.hidden=true,5600);
}
function dialog(title,desc,action="Continue",field="",value=""){
  const d=$("#dialog");
  if(d.open)return Promise.resolve(null);
  const form=el("form"),heading=el("h2","",title);heading.id="dialogTitle";
  const ok=el("button","primary",action);ok.type="submit";form.append(heading);
  if(desc)form.append(el("p","",desc));
  const input=el("input");if(field){const l=el("label","",field);input.value=value;input.required=true;input.maxLength=150;l.append(input);form.append(l);}
  const cancel=btn("Cancel",()=>d.close("cancel"));form.append(block("bar",cancel,ok));
  form.onsubmit=e=>{e.preventDefault();d.close("ok");};
  d.replaceChildren(form);d.returnValue="cancel";d.showModal();(field?input:cancel).focus();
  return new Promise(resolve=>{d.onclose=()=>resolve(d.returnValue==="ok"?(field?input.value:true):null);});
}
// Reuse the board's HTTPS connection on Android. A dropped response never
// means a write failed, so automatic retries are limited to read operations.
const reads=new Set(["status","session","hardware","files","read","download"]);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const linkAdvice="Stay on the Omega Wi-Fi even without Internet. Check the certificate at https://192.168.3.1/ and try again.";
function connectionState(ok){
  const banner=$("#connection");
  if(banner)banner.hidden=ok;
}
class ResponseError extends Error{
  constructor(status,message){super(message);this.status=status;}
}
async function request(url,options,safe,decode,timeout){
  const attempts=safe?3:1;
  for(let index=0;index<attempts;index++){
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),timeout);
    try{
      const reply=await fetch(url,{...options,signal:controller.signal,credentials:"same-origin",cache:"no-store"});
      if(!reply.ok){
        const body=await reply.json().catch(()=>({}));
        throw new ResponseError(reply.status,body.error||"Request failed (HTTP "+reply.status+").");
      }
      const result=await decode(reply);
      connectionState(true);
      return result;
    }catch(error){
      if(error instanceof ResponseError){
        if(index+1<attempts&&[502,503,504].includes(error.status)){
          await sleep(450*(index+1));continue;
        }
        throw error;
      }
      if(index+1<attempts){await sleep([450,1200][index]);continue;}
      connectionState(false);
      let msg=error.name==="AbortError"?"Board response timed out. ":"Connection to the board was interrupted. ";
      if(!safe)msg+="Check whether the last action completed before repeating it. ";
      throw new Error(msg+linkAdvice);
    }finally{clearTimeout(timer);}
  }
}
async function api(action,data={},download=false){
  const safe=reads.has(action)||(action==="wifi"&&["list","status","overview","scan"].includes(data.action))||
    (action==="control"&&data.kind==="gpio"&&["get","direction"].includes(data.mode));
  const options={method:"POST",headers:{"Content-Type":"application/json","X-Omega":"console"},body:JSON.stringify(data)};
  try{
    return await request("/api/"+action,options,safe,r=>download?r.blob():r.json(),safe?23000:50000);
  }catch(e){
    if(e.status===401&&action!=="login"&&user){
      reset();
      const msg=$("#loginError");msg.hidden=false;msg.textContent="Session expired. Sign in again.";
    }
    throw e;
  }
}
function reconnect(){
  if(!user)return;
  api("session").then(()=>notice("Connected to the Omega.")).catch(e=>{if(user)notice(e.message);});
}

function reset(){
  user=false;
  connectionState(true);
  clearInterval(sessionTimer);
  for(const item of views.values()){item.cleanup?.();item.view.remove();}
  views.clear();shortcuts.clear();active="";
  $("#dock").replaceChildren();$("#apps").replaceChildren();$("#login").reset();
  $("#desktop").hidden=true;$("#welcome").hidden=false;
  $("#loginError").hidden=true;$("#notice").hidden=true;if($("#dialog").open)$("#dialog").close("cancel");
  document.title="OmegaPI Console";
}
function shortcut(id,label){
  const n=btn("",()=>openApp(id));n.append(icon(id,true));n.title=label;n.setAttribute("aria-label",label);
  $("#dock").append(n);shortcuts.set(id,n);
}
function show(id){
  active=id;
  $("#launcher").hidden=id!=="home";
  for(const [key,item] of views)item.view.hidden=id!==key;
  for(const [key,n] of shortcuts)n.setAttribute("aria-current",String(key===id));
  document.title=id==="home"?"OmegaPI Console":catalog.get(id).name+" · OmegaPI";
  views.get(id)?.focus?.();
}
async function closeApp(id){
  const item=views.get(id);
  if(!item)return;
  if(item.warning && !await dialog("Close this app?",item.warning,"Close app"))return;
  item.cleanup?.();item.view.remove();views.delete(id);
  shortcuts.get(id)?.remove();shortcuts.delete(id);show("home");
}
async function openApp(id){
  if(id==="home"||views.has(id)){
    show(id);
    if(views.get(id)?.failed)await views.get(id).retry();
    return;
  }
  const app=catalog.get(id);
  const title=el("h2","",app.name);
  const top=block("title",icon(id,true),title,btn("Close",()=>closeApp(id)));
  const body=block("content"),view=el("section","view panel");
  view.append(top,body);$("#views").append(view);shortcut(id,app.name);
  const item={body,view};views.set(id,item);show(id);
  async function render(){
    item.failed=false;
    body.replaceChildren(el("p","","Loading…"));
    try{await app.start(item);}
    catch(e){item.failed=true;body.replaceChildren(block("box stack",el("p","error",e.message),btn("Try again",render)));}
  }
  item.retry=render;
  await render();
}


function hiddenApps(){
  try{return new Set(JSON.parse(localStorage.getItem("hiddenApps")||"[]"));}catch{return new Set();}
}
function launcher(){
  const grid=$("#apps"),hidden=hiddenApps();grid.replaceChildren();
  for(const [id,app] of catalog){
    if(hidden.has(id))continue;
    const button=btn("",()=>openApp(id));button.append(icon(id),el("span","",app.name));grid.append(button);
  }
}
function manageApps(){
  const d=$("#dialog"),h=el("h2","","Manage apps");h.id="dialogTitle";
  const visible=hiddenApps(),box=block("stack",h,el("p","","Choose the apps shown on this browser’s home screen."));
  for(const [id,app] of catalog){
    const label=el("label","bar"),c=el("input");c.type="checkbox";c.checked=!visible.has(id);
    c.onchange=()=>c.checked?visible.delete(id):visible.add(id);label.append(c,app.name);box.append(label);
  }
  const save=btn("Save layout",()=>{if(visible.size===catalog.size)return;
    localStorage.setItem("hiddenApps",JSON.stringify([...visible]));d.close();launcher();},"primary");
  box.onchange=()=>save.disabled=visible.size===catalog.size;
  box.append(block("bar",btn("Cancel",()=>d.close()),save));d.replaceChildren(box);d.showModal();
}
function updateStatus(s){
  $("#system").textContent="Debian "+s.debian+"  /  "+(s.persistent?"Persistent SD":"Temporary RAM");
  $("#network").textContent=s.ssid||"Access point";$("#host").textContent=s.hostname;
  $("#release").textContent="OmegaPI "+s.version+"  ·  "+s.kernel;
}
async function enter(){
  reset();
  const s=await api("status");
  const list=await request(base+"apps.json",{},true,r=>r.json(),12000);
  const names=new Map(list.map(a=>[a.id,a.name]));
  for(const [id,name,start] of [
    ["terminal",null,terminal],["editor","Files & Editor",files],["wifi","Wi-Fi",wifi],
    ["gpio",null,gpio],["pwm",null,pwm],["dock","Arduino Dock",dock],["status","System",statusApp],
    ["settings",null,settings],["calculator",null,calculator],["resistor-calculator",null,resistor]]){
    catalog.set(id,{name:name||names.get(id),start});
  }
  user=true;updateStatus(s);shortcut("home","Applications");launcher();show("home");
  $("#desktop").hidden=false;$("#welcome").hidden=true;
  sessionTimer=setInterval(()=>{if(!document.hidden)api("session").catch(()=>{});},30000);
}
$("#login").onsubmit=async e=>{
  e.preventDefault();const f=e.target,b=f.querySelector("button"),msg=$("#loginError");msg.hidden=true;b.disabled=true;
  try{await api("login",Object.fromEntries(new FormData(f)));await enter();}
  catch(error){msg.textContent=error.message;msg.hidden=false;}
  finally{f.elements.password.value="";b.disabled=false;}
};
$("#recheck").onclick=reconnect;
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&user)api("session").catch(()=>{});});
window.addEventListener("online",()=>{if(user)api("session").catch(()=>{});});
$("#home").onclick=()=>show("home");
$("#manage").onclick=manageApps;
$("#out").onclick=async()=>{
  if([...views.values()].some(item=>item.warning) && !await dialog("Sign out?","Open terminals and unsaved changes will be lost.","Sign out"))return;
  try{await api("logout");reset();}catch{notice("Cannot reach the board to sign out. Try again.");}
};
window.addEventListener("beforeunload",e=>{if([...views.values()].some(i=>i.warning)){e.preventDefault();e.returnValue=true;}});
function card(title,...children){return block("box",el("h3","",title),...children);}
function row(...children){return block("row",...children);}
function label(text,input){const n=el("label","",text);n.append(input);return n;}
function select(choices,initial){
  const n=el("select");
  for(const value of choices)n.add(new Option(value,value,false,String(value)===String(initial)));
  return n;
}
function field(type,value=""){
  const n=el("input");n.type=type;n.value=value;n.required=true;return n;
}
function tag(text,on=true){return el("span","status-label"+(on?"":" dim"),text);}
function details(pairs){
  const list=el("dl");
  for(const [a,b] of pairs)list.append(el("dt","",a),el("dd","",b));
  return list;
}
function script(name){
  return new Promise((resolve,reject)=>{
    const element=el("script");element.src=base+name+".js";element.onload=resolve;
    element.onerror=()=>reject(new Error("Could not load terminal files."));document.head.append(element);
  });
}
async function terminal(item){
  if(!loadingTerm)loadingTerm=script("xterm").then(()=>script("addon-fit")).catch(e=>{loadingTerm=null;throw e;});
  await loadingTerm;
  if(!item.body.isConnected)return;
  const root=item.view,host=item.body;host.replaceChildren();host.className="console";
  root.classList.add("terminal");
  const indicator=el("span","","Connecting…");
  const term=new Terminal({cursorBlink:false,scrollback:600,fontSize:matchMedia("(max-width:600px)").matches?13:15,
     fontFamily:"ui-monospace, Menlo, Consolas, monospace",theme:{background:"#101c26",foreground:"#e5eef0",cursor:"#5ff1c3"}});
  const fit=new FitAddon.FitAddon();term.loadAddon(fit);term.open(host);
  let socket;
  const encoder=new TextEncoder();
  const send=s=>{if(socket?.readyState===1)socket.send(encoder.encode(s));};
  const resize=()=>{if(!root.hidden&&host.clientWidth>10){fit.fit();if(socket?.readyState===1)socket.send(JSON.stringify([term.rows,term.cols]));}};
  const obs=new ResizeObserver(resize);obs.observe(host);
  const connect=()=>{
    if(socket && socket.readyState<2)return;
    term.reset();indicator.textContent="Connecting…";
    socket=new WebSocket("wss://"+location.host+"/terminal");
    socket.binaryType="arraybuffer";
    socket.onopen=()=>{indicator.textContent="Connected";item.warning="Closing the terminal ends this login.";resize();term.focus();};
    socket.onmessage=e=>term.write(new Uint8Array(e.data));
    socket.onclose=e=>{
      indicator.textContent=e.code===4001?"Session expired":e.code===1000?"Signed out":"Disconnected. Check Wi-Fi and reconnect.";
      item.warning="";
    };
  };
  term.onData(send);
  const key=(name,code)=>btn(name,()=>{send(code);term.focus();});
  root.insertBefore(block("termbar",indicator,key("Esc","\x1b"),key("Tab","\t"),key("Ctrl+C","\x03"),key("↑","\x1b[A"),key("↓","\x1b[B"),btn("Reconnect",connect)),host);
  root.append(el("div","termHint","Sign in again at the Debian login prompt. Type exit to end the session."));
  item.focus=()=>{resize();term.focus();};item.cleanup=()=>{obs.disconnect();socket?.close();term.dispose();};
  connect();
}


async function files(item){
  let path="";
  const join=name=>[path,name].filter(Boolean).join("/");
  const picker=field("file");picker.id="filePicker";picker.required=false;
  picker.onchange=async()=>{
    const file=picker.files[0];if(!file)return;
    try{
      if(file.size>1048576)throw Error("Files over 1 MiB need SFTP.");
      const bytes=new Uint8Array(await file.arrayBuffer());let text="";
      for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
      await api("upload",{path:join(file.name),base64:btoa(text)});await list();
    }catch(e){notice(e.message);}finally{picker.value="";}
  };
  async function edit(name,create=false){
    const full=join(name);
    let data=create?{text:""}:await api("read",{path:full});
    const text=el("textarea");text.value=data.text;text.spellcheck=false;text.setAttribute("aria-label","File contents");
    const save=btn("Save file",async()=>{
      const submitted=text.value;
      const update=await api("save",{path:full,text:submitted,revision:data.revision});
      data.revision=update.revision;data.text=submitted;
      item.warning=text.value===submitted?"":"You have unsaved changes.";
      notice(item.warning?"Saved. Newer edits are still unsaved.":"File saved.");
    },"primary");
    text.oninput=()=>item.warning="You have unsaved changes.";
    text.onkeydown=e=>{if((e.metaKey||e.ctrlKey)&&e.key==="s"){e.preventDefault();save.click();}};
    const back=btn("Files",async()=>{
      if(item.warning && !await dialog("Discard changes?",full,"Discard"))return;
      item.warning="";await list();
    });
    item.body.replaceChildren(block("editor",block("bar",back,el("strong","",full),save),text));
    text.focus();
  }
  async function download(name){
    const blob=await api("download",{path:join(name)},true),link=el("a");
    link.href=URL.createObjectURL(blob);link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000);
  }
  async function list(next=path){
    const data=await api("files",{path:next});path=data.path;
    const folder=btn("New folder",async()=>{const name=await dialog("Create a folder","","Create folder","Folder name");if(name){await api("mkdir",{path:join(name)});await list();}});
    const create=btn("New file",async()=>{const name=await dialog("Create a file","UTF-8 text up to 256 KiB.","Open editor","File name");if(name)await edit(name,true);},"primary");
    const bar=block("bar",el("strong","","/root/OmegaPI"+(path?"/"+path:"")),create,folder,
        btn("Upload",()=>picker.click()),btn("Refresh",()=>list()),picker);
    const box=block("box",bar,row(el("small","","Upload or download up to 1 MiB per file. Use SFTP for larger transfers.")));
    if(path)box.append(row(btn("↑ Parent folder",()=>list(path.split("/").slice(0,-1).join("/")))));
    for(const f of data.files){
      const name=f.name;
      const r=row(btn((f.directory?"▸ ":"")+name,()=>f.directory?list(join(name)):edit(name),"file-name"),el("small","",f.directory?"Folder":size(f.size)));
      if(!f.directory)r.append(btn("Download",()=>download(name)),btn("Rename",async()=>{
        const next=await dialog("Rename file","","Rename","New name",name);
        if(next&&next!==name){await api("rename",{path:join(name),name:next});await list();}
      }));
      r.append(btn("Delete",async()=>{
        if(await dialog("Delete "+name+"?","This cannot be undone. Only empty folders can be removed.","Delete")){
          await api("delete",{path:join(name)});await list();
        }
      },"danger"));box.append(r);
    }
    if(!data.files.length)box.append(row(el("p","","This folder is empty.")));
    item.body.replaceChildren(block("",box));
  }
  await list();
}
async function statusApp(item){
  const s=await api("status");updateStatus(s);
  const usage=(title,total,free)=>{
    const m=el("meter");m.max=total;m.value=total-free;m.setAttribute("aria-label",title);
    return card(title,el("p","",size(total-free)+" used of "+size(total)),m);
  };
  const uptime=Math.floor(s.uptime/3600)+"h "+Math.floor(s.uptime/60)%60+"m";
  const info=card("Board",details([["Hostname",s.hostname],["Debian",s.debian+" · "+s.arch],["Kernel",s.kernel],["Uptime",uptime],["Load average (1 min)",s.load.toFixed(2)],["Root",s.root.join(" ")],["Time zone",s.zone]]));
  const devices=card("Peripherals",...Object.entries(s.devices).map(([k,v])=>row(el("strong","",k),tag(v?"Present":"Unavailable",v))));
  item.body.replaceChildren(block("stack",block("bar",el("strong","",s.persistent?"Persistent storage":"Changes reset at reboot"),btn("Refresh",()=>statusApp(item))),
    block("split",usage("Memory",s.memory.MemTotal,s.memory.MemAvailable),usage("Root storage",s.total,s.free)),block("split",info,devices)));
}


async function wifi(item,pending=false){
  const net=data=>api("wifi",data);
  const {status,saved,ap}=await net({action:"overview"});
  const refresh=()=>wifi(item,pending);
  async function update(data){
    await net(data);
    await wifi(item,true);
    notice("Saved. Tap Apply changes to use the new settings.");
  }
  const sharing=status.sharing?"On via Wi-Fi":status.ap?"Local only":"Off";
  const current=card("Current connections",details([["Local access point",status.ap||"Off"],["Router",status.station||"Not connected"],["Internet sharing",sharing],["SSH",status.ssh?"root@192.168.3.1":"Stopped"]]));
  const applyHint=pending?"Saved changes are waiting. Apply them to restart Wi-Fi and reconnect.":"When the Omega joins a router, it shares the connection on its own Wi-Fi. Applying settings restarts Wi-Fi.";
  const changes=card(pending?"Ready to apply":"Apply saved networks",block("stack",el("p","",status.persistent?applyHint:"Use a Persistent card to save profiles. For this RAM session, use omega wifi in Terminal."),
    btn("Refresh status",refresh)));
  if(status.persistent)changes.lastChild.append(btn("Apply changes",async()=>{
    if(await dialog("Restart Wi-Fi?","Save your work first. This closes the console and SSH. The Omega will try saved routers, then bring back its access point on the same channel. Reconnect to "+(ap.results[0]?.ssid||"the board")+" when it appears.","Restart Wi-Fi")){
      await net({action:"reload"});reset();notice("Reconnect to "+(ap.results[0]?.ssid||"the board")+" and sign in again.");
    }
  },"primary"));
  const area=block("",block("split",current,changes));item.body.replaceChildren(area);

  function networkForm(role,existing){
    const isAP=role==="ap";
    const name=field("text",existing?.ssid||"");name.maxLength=32;name.autocomplete="off";
    const password=field("password");password.minLength=8;password.maxLength=63;password.autocomplete="new-password";
    const channel=select(Array.from({length:11},(_,i)=>i+1),existing?.channel||6);
    const form=el("form","stack");
    form.append(label("Network name (SSID)",name),label("WPA2 passphrase",password));
    if(isAP)form.append(label("Channel when offline",channel));
    const msg=el("p","error");msg.hidden=true;
    const submit=el("button","primary",isAP?"Save access point":"Save network");
    form.append(el("small","","2.4 GHz · WPA2 Personal · 8–63 characters"),msg,submit,
      el("small","","Save first, then tap Apply changes to restart Wi-Fi."));
    form.onsubmit=async e=>{
      e.preventDefault();submit.disabled=true;msg.hidden=true;
      try{await update({action:"set",role,ssid:name.value,password:password.value,...(isAP?{channel:Number(channel.value)}:{})});}
      catch(err){msg.textContent=err.message;msg.hidden=false;}finally{password.value="";submit.disabled=false;}
    };
    return {form,select:ssid=>{name.value=ssid;password.focus();form.scrollIntoView({block:"center"});}};
  }
  const station=networkForm("station"), hotspot=networkForm("ap",ap.results[0]);
  const matches=block("");
  const scan=btn("Scan networks",async()=>{
    matches.replaceChildren(el("p","","Scanning 2.4 GHz networks…"));
    try{
      const data=await net({action:"scan"});
      matches.replaceChildren();
      matches.append(el("p","",data.results.length?data.results.length+(data.results.length===1?" network":" networks")+" found on 2.4 GHz.":"No networks found on channels 1–11. Scan again or enter a name manually."));
      for(const f of data.results){
        const r=row(el("strong","",f.ssid),el("small","",f.signal+" dBm · ch "+f.channel));
        if(status.persistent)r.append(f.encryption==="psk2"?btn("Choose",()=>station.select(f.ssid)):tag("Unsupported",false));
        matches.append(r);
      }
    }catch(e){matches.replaceChildren(el("p","error",e.message));}
  },"primary");
  const profiles=card("Saved routers",el("p","","The Omega tries networks in order. The access point uses the connected router’s channel."));
  saved.results.forEach((s,i)=>{
    const params={ssid:s.ssid,role:"station"};
    const up=btn("Move up",()=>update({...params,action:"priority",move:"up"}));up.disabled=i===0;
    const down=btn("Move down",()=>update({...params,action:"priority",move:"down"}));down.disabled=i===saved.results.length-1;
    profiles.append(row(el("strong","",(i+1)+". "+s.ssid),up,down,btn("Edit",()=>station.select(s.ssid)),
      btn("Remove",async()=>{if(await dialog("Forget "+s.ssid+"?","This removes the saved profile.","Forget network"))await update({...params,action:"remove"});},"danger")));
  });
  if(!saved.results.length)profiles.append(row(el("small","","No saved routers.")));
  const scanBox=card("Nearby networks",block("stack",scan,matches));
  if(pending){
    area.firstChild.prepend(changes);
    area.append(scanBox);
    changes.scrollIntoView({block:"start"});
  }else area.prepend(scanBox);
  if(status.persistent)area.append(block("split",card("Join a router",station.form),card("Local access point",hotspot.form)),profiles);
}
async function gpio(item){
  const data=await api("hardware");
  const light=card("System LED",block("bar",...["on","off","heartbeat","timer"].map(mode=>btn(mode,async()=>{
    await api("control",{kind:"led",mode});notice("LED set to "+mode+".");
  }))));
  const pins=card("General GPIOs",el("p","","Only the eight general pins are listed. Check the circuit before driving a pin."));
  for(const pin of data.pins){
    const state=tag(data.modes[pin],false);
    const action=async(mode,value)=>{
      if(mode==="set" && !await dialog("Drive GPIO"+pin+" "+(value?"high":"low")+"?","Only continue if the connected circuit permits this output.","Set output"))return;
      const res=await api("control",{kind:"gpio",pin,mode,value});
      state.textContent=mode==="get"?(res.output==="1"?"High":"Low"):res.hardware.modes[pin];
    };
    pins.append(row(el("strong","","GPIO"+pin),state,btn("Read",()=>action("get")),btn("Input",()=>action("input")),btn("High",()=>action("set",1)),btn("Low",()=>action("set",0)),btn("Release",()=>action("release"))));
  }
  item.body.replaceChildren(block("",light,pins));
}


async function pwm(item){
  const info=await api("hardware");
  const groups=card("Pin functions",el("p","","Changing uart2 also changes GPIO20 and GPIO21. Release occupied channels first."));
  for(const [group,choices] of Object.entries({pwm0:["pwm","gpio"],uart2:["uart","gpio","pwm23"]})){
    const m=select(choices,info.mux[group]);
    groups.append(row(el("strong","",group+" · "+(info.mux[group]||"Unavailable")),label("Function",m),btn("Switch",async()=>{
      if(await dialog("Switch "+group+" to "+m.value+"?","This changes the function of the physical pins.","Switch pins")){
        await api("control",{kind:"mux",mode:group,function:m.value,confirm:true});await pwm(item);
      }
    })));
  }
  const channels=block("split");
  for(const [channel,pad] of [[0,18],[2,20],[3,21]]){
    const hz=field("number",1000),duty=field("number",50);hz.min=10;hz.max=1000000;duty.min=0;duty.max=100;
    const apply=async mode=>{
      if(mode==="set"&&!await dialog("Enable PWM on GPIO"+pad+"?",hz.value+" Hz at "+duty.value+"% duty cycle.","Enable PWM"))return;
      await api("control",{kind:"pwm",mode,channel,hz:Number(hz.value),percent:Number(duty.value)});notice("PWM"+channel+" updated.");
    };
    channels.append(card("PWM"+channel+" · GPIO"+pad,block("stack",label("Frequency (Hz)",hz),label("Duty cycle (%)",duty),block("bar",btn("Enable",()=>apply("set"),"primary"),btn("Disable",()=>apply("off"))))));
  }
  item.body.replaceChildren(block("",groups,channels));
}
async function dock(item){
  const info=await api("hardware"),out=el("pre");
  const run=async mode=>{
    if(await dialog("Reset the ATmega328P?","This interrupts the sketch. Neither operation writes program memory.",mode==="signature"?"Read signature":"Reset Dock")){
      const res=await api("control",{kind:"arduino",mode,confirm:true});out.textContent=res.output||"Reset complete.";
    }
  };
  item.body.replaceChildren(block("",card("Arduino Dock 2",block("stack",
    tag(info.dock?"UART1 available":"UART1 unavailable",info.dock),
    el("p","","A signature read uses the Dock ISP pins and resets the microcontroller. The expected chip signature is 0x1e950f."),
    block("bar",btn("Read signature",()=>run("signature")),btn("Reset Dock",()=>run("reset"))),out)),
    card("Serial monitor",block("stack",el("p","","Open Terminal and select the sketch baud rate. Press Ctrl+A, then Ctrl+X to exit picocom."),el("code","","omega arduino serial 115200"),btn("Open Terminal",()=>openApp("terminal"))))));
}
async function settings(item){
  const s=await api("status");updateStatus(s);
  item.body.replaceChildren(block("",card("Setup",block("stack",
    el("p","","Configure your Omega from its local network. Keep the serial cable connected when changing Wi-Fi."),
    row(el("strong","","1. Debian password"),tag("Signed in")),
    row(el("strong","","2. Access point and router"),btn("Set up Wi-Fi",()=>openApp("wifi"))),
    row(el("strong","","3. Storage and devices"),btn("Check system",()=>openApp("status"))))),
    card("Change your password",block("stack",el("p","","Run passwd in Terminal. This also updates SSH and console access and ends existing web sessions."),btn("Open Terminal",()=>openApp("terminal")))),
    card("About",details([["Console","OmegaPI "+s.version],["Web address","https://192.168.3.1"],["Workspace","/root/OmegaPI"],["Certificate fingerprint","omega-web fingerprint"],["Updates","Install a matching OmegaPI console package. OpenWrt firmware is incompatible."]]))));
}
function calculator(item){
  const screen=el("output","","0"),pad=block("keypad");
  let value="",left,op;
  const math={"+":(a,b)=>a+b,"−":(a,b)=>a-b,"×":(a,b)=>a*b,"÷":(a,b)=>a/b};
  const baseInfo=el("pre");
  const update=()=>{
    screen.textContent=value||String(left??0);
    const n=Number(screen.textContent);
    baseInfo.textContent=Number.isSafeInteger(n)?"HEX  "+n.toString(16).toUpperCase()+"\nBIN  "+n.toString(2):"";
  };
  const press=k=>{
    if(k==="AC"){value="";left=undefined;op=null;}
    else if(k==="DEL")value=value.slice(0,-1);
    else if(k==="±")value=String(-(Number(value||left)||0));
    else if(k in math||k==="="){
      if(value!=="")left=op?math[op](left,Number(value)):Number(value);
      if(!Number.isFinite(left))left=0;
      value="";op=k==="="?null:k;
    }else if(value.length<16&&!(k==="."&&value.includes(".")))value+=k==="."&&!value?"0.":k;
    update();
  };
  for(const k of ["AC","DEL","±","÷","7","8","9","×","4","5","6","−","1","2","3","+","0",".","="])pad.append(btn(k,()=>press(k),k==="="?"primary":""));
  update();item.body.replaceChildren(block("box calc",screen,pad,baseInfo));
}
function resistor(item){
  const colors=["Black","Brown","Red","Orange","Yellow","Green","Blue","Violet","Gray","White","Gold","Silver"];
  const display=block("resistor"),output=el("output"),bar=block("stack");
  const strips=[],choices=[];
  ["First digit","Second digit","Multiplier","Tolerance"].forEach((name,i)=>{
    const stripe=el("span");display.append(stripe);strips.push(stripe);
    const opts=i===3?["Brown","Red","Green","Blue","Violet","Gray","Gold","Silver"]:i===2?colors:colors.slice(i===0?1:0,10);
    const input=select(opts,["Brown","Black","Red","Gold"][i]);choices.push(input);bar.append(label(name,input));
  });
  const update=()=>{
    const [a,b,c,t]=choices.map((s,i)=>{strips[i].style.backgroundColor=s.value;return colors.indexOf(s.value);});
    const value=(a*10+b)*10**(c<10?c:9-c),tol={1:1,2:2,5:.5,6:.25,7:.1,8:.05,10:5,11:10}[t];
    output.textContent=(value>=1e6?fmt(value/1e6)+" MΩ":value>=1e3?fmt(value/1e3)+" kΩ":Number(value.toFixed(2))+" Ω")+" ±"+tol+"%";
  };
  bar.onchange=update;update();item.body.replaceChildren(block("box calc",display,output,bar));
}
api("session").then(enter).catch(()=>{});
