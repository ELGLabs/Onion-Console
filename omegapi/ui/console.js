// SPDX-License-Identifier: AGPL-3.0-only
"use strict";
const $=selector=>document.querySelector(selector);
const views=new Map(), catalog=new Map(), shortcuts=new Map();
const base="/OnionOS/";
let active="", user=false, sessionTimer, noticeTimer, loadingTerm;
const numberFormat=new Intl.NumberFormat(lang,{maximumFractionDigits:2});
const fmt=n=>numberFormat.format(n);
const size=n=>n>=1048576?fmt(n/1048576)+" MiB":n>=1024?fmt(n/1024)+" KiB":n+" B";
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
const glyphs={
  folder:["M2 6q0-2 2-2h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2z M3 10h18"],
  file:["M5 2h9l5 5v15H5z M14 2v6h5 M9 13h6 M9 17h6"],
  webcam:["M3 7h12v11H3z M15 10l6-3v11l-6-3z M6 4h6","#7999ff","#3847ad"],
  gps:["M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0 M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0","#fb9382","#c43b72"],
  serial:["M4 5h16l2 4-3 9H5L2 9z M7 10h.1 M12 10h.1 M17 10h.1 M9 14h.1 M15 14h.1","#5c9cdb","#274a83"],
  oled:["M3 4h18v13H3z M8 21h8 M12 17v4 M7 9h10 M7 12h5","#55bad9","#1362ad"],
  relay:["M4 6h6v12H4z M14 6h6v12h-6z M7 3v3 M17 3v3 M7 18v3 M17 18v3 M7 10h.1 M17 14h.1","#ffa183","#d3455e"],
  servo:["M4 5h16v14H4z M8 9h8 M8 12h8 M8 15h8 M1 8h3 M1 12h3 M1 16h3 M20 8h3 M20 12h3 M20 16h3","#c47ce4","#7d40b6"],
  power:["M2 6h17v12H2z M22 10v4 M12 8l-3 4h4l-3 4","#87d678","#198357"],
  adc:["M3 3v18h18 M6 15l5-6 4 4 6-8","#7da7ff","#4854dd"],
  temperature:["M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0z M12 10v8 M18 6h3 M18 10h2","#ffac61","#c34457"],
  qwiic:["M3 5h18v14H3z M7 9h4v6H7z M15 9h2 M15 12h2 M15 15h2 M7 2v3 M17 2v3 M7 19v3 M17 19v3","#f68986","#b82b50"],
  home:["M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z"],
  globe:["M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20 M2 12h20 M12 2c6 5 6 15 0 20-6-5-6-15 0-20"],
  terminal:["M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2 M6 9l3 3-3 3 M12 15h5","#655699","#302859"],
  editor:["M2 7V5q0-2 2-2h5l3 3h8q2 0 2 2v3 M2 7v11q0 2 2 2h7 M3 10h12 M14 19l6-6 2 2-6 6-3 1z","#ffc96c","#ed7933"],
  wifi:["M2 8a16 16 0 0 1 20 0 M5 12a11 11 0 0 1 14 0 M8 16a6 6 0 0 1 8 0 M12 20h.01","#3ccfee","#2471de"],
  gpio:["M5 5h14v14H5z M9 9h6v6H9z M9 2v3 M15 2v3 M9 19v3 M15 19v3 M2 9h3 M19 9h3 M2 15h3 M19 15h3","#39cfab","#058e81"],
  pwm:["M2 17h4V7h6v10h6V7h4 M2 3v18","#f89cbd","#c33c82"],
  dock:["M3 5h18v14H3z M7 9h3v6H7z M14 9h3v6h-3z M8 2v3 M16 2v3 M8 19v3 M16 19v3","#58bfde","#146a96"],
  status:["M2 12h5l3-8 4 16 3-8h5","#83adff","#4f56d7"],
  settings:["M10 3h4l.6 2.5 2 .9L19 5.2l2 3.6-2 1.8v2.8l2 1.8-2 3.6-2.4-1.2-2 .9L14 21h-4l-.6-2.5-2-.9L5 18.8l-2-3.6 2-1.8v-2.8L3 8.8 5 5.2l2.4 1.2 2-.9z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0","#ae9bf2","#6544b6"],
  calculator:["M6 2h12a2 2 0 0 1 2 2v16q0 2-2 2H6q-2 0-2-2V4q0-2 2-2 M8 7h8 M8 12h.1 M12 12h.1 M16 12h.1 M8 16h.1 M12 16h.1 M16 16h.1","#ffb968","#eb623e"],
  "resistor-calculator":["M2 12h3 M19 12h3 M5 9l2-2h10l2 2v6l-2 2H7l-2-2z M9 7v10 M12 7v10 M16 7v10","#dd945b","#ad4e48"]
};
function icon(key,small=false){
  const [shape,a,b]=glyphs[key]||glyphs.home;
  const ns="http://www.w3.org/2000/svg",s=document.createElementNS(ns,"svg"),p=document.createElementNS(ns,"path");
  s.setAttribute("viewBox","0 0 24 24");s.setAttribute("aria-hidden","true");p.setAttribute("d",shape);s.append(p);
  if(small)return s;
  const tile=block("glyph",s);tile.style.setProperty("--a",a);tile.style.setProperty("--b",b);return tile;
}
for(const n of document.querySelectorAll(".language")){
  const next=lang==="en"?"vi":"en";
  n.lang=next;n.setAttribute("aria-label",next==="vi"?"Tiếng Việt":"English");
  n.replaceChildren(icon("globe",true),next.toUpperCase());
  n.onclick=async()=>{
    const pending=[...views.values()].some(v=>v.warning);
    if(pending){
      if(!await dialog(t("Switch language"),t("Discard unsaved changes and close open terminals to switch languages?"),t("Continue")))return;
    }
    if(remember("omega.locale",next)){
      for(const v of views.values())v.warning="";
      location.reload();
    }
    else notice(t("Allow site storage to remember this setting."));
  };
}

function notice(msg){
  const n=$("#notice");n.textContent=msg;n.hidden=false;clearTimeout(noticeTimer);
  noticeTimer=setTimeout(()=>n.hidden=true,5600);
}
function dialog(title,desc,action=t("Continue"),field="",value=""){
  const d=$("#dialog");
  if(d.open)return Promise.resolve(null);
  const form=el("form"),heading=el("h2","",title);heading.id="dialogTitle";
  const ok=el("button","primary",action);ok.type="submit";form.append(heading);
  if(desc)form.append(el("p","",desc));
  const input=el("input");if(field){const l=el("label","",field);input.value=value;input.required=true;input.maxLength=150;l.append(input);form.append(l);}
  const cancel=btn(t("Cancel"),()=>d.close("cancel"));form.append(block("bar",cancel,ok));
  form.onsubmit=e=>{e.preventDefault();d.close("ok");};
  d.replaceChildren(form);d.returnValue="cancel";d.showModal();(field?input:cancel).focus();
  return new Promise(resolve=>{d.onclose=()=>resolve(d.returnValue==="ok"?(field?input.value:true):null);});
}
// Reuse the board's HTTPS connection on Android. A dropped response never
// means a write failed, so automatic retries are limited to read operations.
const reads=new Set(["status","session","hardware","files","read","download","ports","temperature"]);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
$("#sshCommand").textContent="ssh root@"+location.hostname;
const linkAdvice=t("Stay on the Omega Wi-Fi even without Internet. Check the certificate at {0} and try again.",location.origin+"/");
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
        throw new ResponseError(reply.status,body.error?t(body.error):t("Request failed (HTTP {0}).",reply.status));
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
      let msg=error.name==="AbortError"?t("Board response timed out.")+" ":t("Connection to the board was interrupted.")+" ";
      if(!safe)msg+=t("Check whether the last action completed before repeating it.")+" ";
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
      const msg=$("#loginError");msg.hidden=false;msg.textContent=t("Session expired. Sign in again.");
    }
    throw e;
  }
}
function reconnect(){
  if(!user)return;
  api("session").then(()=>notice(t("Connected to the Omega."))).catch(e=>{if(user)notice(e.message);});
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
  if(active!==id){$("#notice").hidden=true;views.get(active)?.blur?.();}
  active=id;
  $("#launcher").hidden=id!=="home";
  if(id==="home")$("#launcher").scrollTop=0;
  for(const [key,item] of views)item.view.hidden=id!==key;
  for(const [key,n] of shortcuts)n.setAttribute("aria-current",String(key===id));
  shortcuts.get(id)?.scrollIntoView({block:"nearest",inline:"nearest"});
  document.title=id==="home"?"OmegaPI Console":catalog.get(id).name+" · OmegaPI";
  views.get(id)?.focus?.();
}
async function closeApp(id){
  const item=views.get(id);
  if(!item)return;
  if(item.warning && !await dialog(t("Close this app?"),item.warning,t("Close app")))return;
  item.cleanup?.();item.view.remove();views.delete(id);
  shortcuts.get(id)?.remove();shortcuts.delete(id);show("home");
}
async function openApp(id){
  if(id==="home"||views.has(id)){
    show(id);
    if(views.get(id)?.failed)await views.get(id).retry();
    return;
  }
  if(!desktop.installed.includes(id)){manageApps();return;}
  const app=catalog.get(id);
  const title=el("h2","",app.name);
  const top=block("title",icon(id,true),title,btn(t("Close"),()=>closeApp(id)));
  const body=block("content"),view=el("section","view panel");view.dataset.app=id;
  view.append(top,body);$("#views").append(view);shortcut(id,app.name);
  const item={body,view};views.set(id,item);show(id);
  async function render(){
    item.failed=false;
    body.replaceChildren(el("p","",t("Loading…")));
    try{await app.start(item);}
    catch(e){item.failed=true;body.replaceChildren(block("box stack",el("p","error",e.message),btn(t("Try again"),render)));}
  }
  item.retry=render;
  await render();
}


function hiddenApps(){
  try{return new Set(JSON.parse(localStorage.getItem("hiddenApps")||"[]").filter(id=>catalog.has(id)));}catch{return new Set();}
}
let desktop={installed:[],optional:[],setup:true};
function launcher(){
  const grid=$("#apps"),hidden=hiddenApps();grid.replaceChildren();
  const selected=[...catalog].filter(([id])=>desktop.installed.includes(id));
  if(selected.every(([id])=>hidden.has(id)))hidden.clear();
  for(const [id,app] of selected){
    if(hidden.has(id))continue;
    const button=btn("",()=>openApp(id));button.dataset.app=id;
    button.append(icon(id),el("span","",app.name));grid.append(button);
  }
  $("#setup").hidden=desktop.setup;
}
async function applyDesktop(mode,app){
  desktop=await api("desktop",{mode,app,confirm:true});
  launcher();
}
function setupGuide(){
  const d=$("#dialog"),title=el("h2","",t("Set up your Omega"));title.id="dialogTitle";
  const open=btn(t("Set up Wi-Fi"),()=>{d.close();return openApp("wifi");},"primary");
  const updates=btn(t("Check for updates"),()=>{d.close();return openApp("settings");});
  const later=btn(t("Later"),()=>d.close());
  const done=btn(t("Finish setup"),async()=>{await applyDesktop("finish");d.close();});
  d.replaceChildren(block("stack",title,
    el("p","",t("Your Debian login is ready. Set a private access point password and add a router, or keep using the Omega offline.")),
    open,updates,block("bar",later,done)));
  d.showModal();
}
function manageApps(){
  const d=$("#dialog"),h=el("h2","",t("Manage apps"));h.id="dialogTitle";
  const hidden=hiddenApps(),box=block("stack",h,el("p","",t("Choose which apps appear on this browser. Install and remove optional apps for all users of this board.")));
  const msg=el("p","error");msg.hidden=true;msg.setAttribute("role","alert");
  const rows=block("install-list");
  const save=btn(t("Save layout"),()=>{
    if(!remember("hiddenApps",JSON.stringify([...hidden]))){msg.hidden=false;msg.textContent=t("Allow site storage to remember this setting.");return;}
    d.close();launcher();
  },"primary");
  function sync(){save.disabled=desktop.installed.every(id=>hidden.has(id));}
  const draw=()=>{
    rows.replaceChildren();
    for(const [id,app] of catalog){
      const installed=desktop.installed.includes(id);
      const label=el("label","bar"),c=el("input");c.type="checkbox";c.checked=installed&&!hidden.has(id);c.disabled=!installed;
      c.onchange=()=>{c.checked?hidden.delete(id):hidden.add(id);sync();};
      label.append(c,app.name);
      const button=btn(installed?t("Remove"):t("Install"),async()=>{
        if(installed&&views.has(id)){
          msg.hidden=false;msg.textContent=t("Close this app first. Your files will be kept.");return;
        }
        msg.hidden=true;
        box.querySelectorAll("button").forEach(b=>b.disabled=true);
        try{
          await applyDesktop(installed?"remove":"install",id);
          if(!installed)hidden.delete(id);
          draw();
        }catch(e){msg.textContent=e.message;msg.hidden=false;}
        finally{box.querySelectorAll("button").forEach(b=>b.disabled=false);sync();}
      },installed?"danger":"primary");
      button.setAttribute("aria-label",button.textContent+" "+app.name);
      const line=row(label);
      if(desktop.optional.includes(id))line.append(button);
      else line.append(tag(t("Built in"),false));
      rows.append(line);
    }
    sync();
  };
  draw();
  box.append(rows,msg,block("bar",btn(t("Cancel"),()=>d.close()),save));
  d.replaceChildren(box);d.showModal();
}
function updateStatus(s){
  $("#system").textContent="Debian "+s.debian+"  /  "+(s.persistent?t("Persistent SD"):t("Temporary RAM"));
  $("#network").replaceChildren(icon("wifi",true),el("span","",s.ssid||t("Access point")));$("#host").textContent=s.hostname;
  $("#release").textContent="OmegaPI "+s.version+"  ·  "+s.kernel;
}
async function enter(){
  reset();
  const s=await api("status");
  const list=await request(base+"apps.json",{},true,r=>r.json(),12000);
  const names=new Map(list.map(a=>[a.id,a.name]));
  for(const [id,name,start] of [
    ["terminal",null,terminal],["editor",t("Files & Editor"),files],["wifi","Wi-Fi",wifi],
    ["gpio",null,gpio],["pwm",null,pwm],["dock","Arduino Dock",dock],["status",t("System"),statusApp],
    ["settings",null,settings],["calculator",null,calculator],["resistor-calculator",null,resistor],
    ...Object.entries({oled:"OLED Control",relay:"Relay Control",servo:"PWM Expansion",adc:"Sensor Monitor",power:"Power Dock 2",temperature:"1-Wire",webcam:"Webcam",gps:"GPS",serial:"Serial monitor",qwiic:"SparkFun Qwiic"})
      .map(([id,name])=>[id,t(name),item=>loadPeripheral(item,id)])]){
    catalog.set(id,{name:name||t(names.get(id)),start});
  }
  desktop=s.desktop||{installed:[...catalog.keys()],optional:[],setup:true};
  user=true;updateStatus(s);shortcut("home",t("Applications"));launcher();show("home");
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
$("#setup").onclick=setupGuide;
$("#out").onclick=async()=>{
  if([...views.values()].some(item=>item.warning) && !await dialog(t("Sign out?"),t("Open terminals and unsaved changes will be lost."),t("Sign out")))return;
  try{await api("logout");reset();}catch{notice(t("Cannot reach the board to sign out. Try again."));}
};
window.addEventListener("beforeunload",e=>{if([...views.values()].some(i=>i.warning)){e.preventDefault();e.returnValue=true;}});
function card(title,...children){return block("box",el("h3","",title),...children);}
function row(...children){return block("row",...children);}
function label(text,input){const n=el("label","",text);n.append(input);return n;}
function select(choices,initial){
  const n=el("select");
  for(const value of choices)n.add(new Option(t(String(value)),value,false,String(value)===String(initial)));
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
let peripheralScript;
async function loadPeripheral(item,kind){
  if(!peripheralScript)peripheralScript=script("peripherals").catch(error=>{peripheralScript=null;throw error;});
  await peripheralScript;
  await peripheral(item,kind);
}
function script(name){
  return new Promise((resolve,reject)=>{
    const element=el("script");element.src=base+name+".js";element.onload=resolve;
    element.onerror=()=>reject(new Error(t("Could not load this app. Try again.")));document.head.append(element);
  });
}
async function terminal(item){
  if(!loadingTerm){
    const style=new Promise((resolve,reject)=>{
      const node=el("link");node.rel="stylesheet";node.href=base+"xterm.css";
      node.onload=resolve;node.onerror=()=>reject(new Error(t("Could not load terminal files.")));
      document.head.append(node);
    });
    loadingTerm=Promise.all([style,script("xterm").then(()=>script("addon-fit"))])
      .catch(e=>{loadingTerm=null;throw e;});
  }
  await loadingTerm;
  if(!item.body.isConnected)return;
  const root=item.view,host=item.body;host.replaceChildren();host.className="console";
  root.classList.add("terminal");
  const indicator=el("span","",t("Connecting…"));
  const term=new Terminal({cursorBlink:false,scrollback:600,fontSize:matchMedia("(max-width:600px)").matches?13:15,
     fontFamily:"ui-monospace, Menlo, Consolas, monospace",theme:{background:"#160f2c",foreground:"#f6f1ff",cursor:"#ffbcdc"}});
  const fit=new FitAddon.FitAddon();term.loadAddon(fit);term.open(host);
  // Android sends a 229 keydown before each plain insert. xterm's delayed
  // textarea diffs can see several inserts at once and replay their suffixes.
  // Consume the actual edit once. Keep IME composition and paste in xterm.
  if(/Android/i.test(navigator.userAgent)){
    let editing=false;
    term.attachCustomKeyEventHandler(event=>{
      editing=event.type==="keydown"&&event.keyCode===229;
      return !editing;
    });
    term.element.addEventListener("input",event=>{
      if(!editing||event.isComposing)return;
      editing=false;
      if(event.inputType==="insertText"&&event.data)term.input(event.data);
      else if(event.inputType==="deleteContentBackward")term.input("\x7f");
      else return;
      event.stopPropagation();
    },true);
  }
  let socket;
  const encoder=new TextEncoder();
  const send=s=>{if(socket?.readyState===1)socket.send(encoder.encode(s));};
  const resize=()=>{if(!root.hidden&&host.clientWidth>24&&host.clientHeight>36){fit.fit();if(socket?.readyState===1&&term.rows>=2&&term.cols>=10)socket.send(JSON.stringify([term.rows,term.cols]));}};
  const obs=new ResizeObserver(resize);obs.observe(host);
  const connect=()=>{
    if(socket && socket.readyState<2)return;
    term.reset();indicator.textContent=t("Connecting…");
    socket=new WebSocket("wss://"+location.host+"/terminal");
    socket.binaryType="arraybuffer";
    socket.onopen=()=>{indicator.textContent=t("Connected");item.warning=t("Closing the terminal ends this login.");resize();term.focus();};
    socket.onmessage=e=>term.write(new Uint8Array(e.data));
    socket.onclose=e=>{
      indicator.textContent=e.code===4001?t("Session expired"):e.code===1000?t("Signed out"):t("Disconnected. Check Wi-Fi and reconnect.");
      item.warning="";
    };
  };
  term.onData(send);
  const key=(name,code)=>{
    const n=btn(name,()=>{send(code);term.focus();});
    n.classList.add("terminal-key");
    n.onpointerdown=e=>e.preventDefault();
    return n;
  };
  root.insertBefore(block("termbar",indicator,key("Esc","\x1b"),key("Tab","\t"),key("Ctrl+C","\x03"),key("↑","\x1b[A"),key("↓","\x1b[B"),key("←","\x1b[D"),key("→","\x1b[C"),btn(t("Reconnect"),connect)),host);
  root.append(el("div","termHint",t("Sign in again at the Debian login prompt. Type exit to end the session.")));
  item.focus=()=>{resize();term.focus();};item.cleanup=()=>{obs.disconnect();socket?.close();term.dispose();};
  connect();
}


let fileScript;
async function files(item){
  if(!fileScript)fileScript=script("editor").catch(e=>{fileScript=null;throw e;});
  await fileScript;
  await fileManager(item);
}
async function statusApp(item){
  const s=await api("status");updateStatus(s);
  const usage=(title,total,free)=>{
    const m=el("meter");m.max=total;m.value=total-free;m.setAttribute("aria-label",title);
    return card(title,el("p","",t("{0} used of {1}",size(total-free),size(total))),m);
  };
  const uptime=Math.floor(s.uptime/3600)+"h "+Math.floor(s.uptime/60)%60+"m";
  const info=card(t("Board"),details([[t("Hostname"),s.hostname],["Debian",s.debian+" · "+s.arch],[t("Kernel"),s.kernel],[t("Uptime"),uptime],[t("Load average (1 min)"),s.load.toFixed(2)],[t("Root"),s.root.join(" ")],[t("Time zone"),s.zone]]));
  const devices=card(t("Peripherals"),...Object.entries(s.devices).map(([k,v])=>row(el("strong","",t(k)),tag(v?t("Present"):t("Unavailable"),v))));
  const extra=[];
  if(s.ethernet&&s.devices.Ethernet){
    const modes={off:t("Off"),client:t("DHCP client"),router:t("Router"),host:t("DHCP host"),bridge:t("Wi-Fi bridge")};
    extra.push(card(t("Ethernet"),details([
      [t("Cable"),s.ethernet.carrier?t("Connected"):t("No link")],
      [t("Current mode"),modes[s.ethernet.mode]],
      [t("At next boot"),modes[s.ethernet.saved]]
    ])));
  }
  if(s.usb?.length)extra.push(card(t("USB storage"),...s.usb.map(drive=>row(
    el("code","",drive.path),el("span","",drive.kind),
    tag(drive.readonly?t("Read only"):t("Read and write"),!drive.readonly)))));
  item.body.replaceChildren(block("stack",block("bar",el("strong","",s.persistent?t("Persistent storage"):t("Changes reset at reboot")),btn(t("Refresh"),()=>statusApp(item))),
    block("split",usage(t("Memory"),s.memory.MemTotal,s.memory.MemAvailable),usage(t("Root storage"),s.total,s.free)),...(extra.length?[block("split",...extra)]:[]),block("split",info,devices)));
}


async function wifi(item,pending=false){
  const net=data=>api("wifi",data);
  const {status,saved,ap}=await net({action:"overview"});
  const refresh=()=>wifi(item,pending);
  async function update(data){
    await net(data);
    await wifi(item,true);
    notice(t("Saved. Tap Apply changes to use the new settings."));
  }
  const sharing=status.sharing?t(status.uplink==="lan0"?"On via Ethernet":"On via Wi-Fi"):status.ap?t("Local only"):t("Off");
  const activeAddress=status.address||location.hostname;
  const nextAddress=ap.results[0]?.address||activeAddress;
  const addressChange=activeAddress!==nextAddress;
  const current=card(t("Current connections"),details([[t("Local access point"),status.ap||t("Off")],[t("Router"),status.station||t("Not connected")],[t("Internet sharing"),sharing],["SSH",status.ssh?"root@"+activeAddress:t("Stopped")],...(status.local?[["mDNS",status.local]]:[])]));
  if(status.station&&Number.isFinite(status.signal)){
    current.append(row(el("strong","",t("Router signal")),tag(status.signal+" dBm",status.signal>=-75)));
    if(status.signal < -75)current.append(el("p","hint",t("Weak signal. Check the antenna and move the Omega closer to the router.")));
  }
  const applyHint=pending?t("Saved changes are waiting. Apply them to restart Wi-Fi and reconnect."):t("When the Omega joins a router, it shares the connection on its own Wi-Fi. Applying settings restarts Wi-Fi.");
  const changes=card(pending?t("Ready to apply"):t("Apply saved networks"),block("stack",el("p","",status.persistent?applyHint:t("Use a Persistent card to save profiles. For this RAM session, use omega wifi in Terminal.")),
    btn(t("Refresh status"),refresh)));
  const reconnectTo=t("After reconnecting, open https://{0}/ and verify the new certificate with omega-web fingerprint.",nextAddress);
  if(addressChange)changes.lastChild.append(el("p","hint",reconnectTo));
  if(status.persistent)changes.lastChild.append(btn(t("Apply changes"),async()=>{
    if(await dialog(t("Restart Wi-Fi?"),t("Save your work first. This closes the console and SSH. The Omega will try saved routers, then bring back its access point on the same channel. Reconnect to {0} when it appears.",ap.results[0]?.ssid||t("the board"))+(addressChange?" "+reconnectTo:""),t("Restart Wi-Fi"))){
      await net({action:"reload"});reset();
      if(addressChange){$("#loginError").textContent=reconnectTo;$("#loginError").hidden=false;}
      else notice(t("Reconnect to {0} and sign in again.",ap.results[0]?.ssid||t("the board")));
    }
  },"primary"));
  const area=block("",block("split",current,changes));item.body.replaceChildren(area);

  function networkForm(role,existing){
    const isAP=role==="ap";
    const name=field("text",existing?.ssid||"");name.maxLength=32;name.autocomplete="off";
    const password=field("password");password.minLength=8;password.maxLength=63;password.autocomplete="new-password";
    const channel=select(Array.from({length:11},(_,i)=>i+1),existing?.channel||6);
    const address=field("text",nextAddress);
    address.autocomplete="off";address.inputMode="decimal";
    address.pattern="192[.]168[.](0|[1-9][0-9]?|1[0-9]{2}|2[0-4][0-9]|25[0-5])[.]1";
    const form=el("form","stack");
    form.append(label(t("Network name (SSID)"),name),label(t("WPA2 passphrase"),password));
    const hidden=field("checkbox");hidden.required=false;hidden.checked=!!existing?.hidden;
    if(isAP){
      password.required=!existing;
      name.oninput=()=>{password.required=!existing||existing.ssid!==name.value;};
      const visibility=el("label","bar");visibility.append(hidden,t("Hide network name"));
      form.append(el("small","",t("Leave the password empty to keep it when the name stays the same.")),
        label(t("Channel when offline"),channel),visibility,label(t("Access point IP"),address),
        el("small","",t("Use a different subnet from your router. For example, 192.168.9.1.")));
    }
    const msg=el("p","error");msg.hidden=true;
    const submit=el("button","primary",isAP?t("Save access point"):t("Save network"));
    form.append(el("small","",t("2.4 GHz · WPA2 Personal · 8–63 characters")),msg,submit,
      el("small","",t("Save first, then tap Apply changes to restart Wi-Fi.")));
    form.onsubmit=async e=>{
      e.preventDefault();submit.disabled=true;msg.hidden=true;
      try{
        if(new TextEncoder().encode(name.value).length>32)throw Error(t("Network names can use up to 32 UTF-8 bytes."));
        await update({action:"set",role,ssid:name.value,...(password.value?{password:password.value}:{}),...(isAP?{channel:Number(channel.value),hidden:hidden.checked,address:address.value}:{})});
      }
      catch(err){msg.textContent=err.message;msg.hidden=false;}finally{password.value="";submit.disabled=false;}
    };
    return {form,select:ssid=>{name.value=ssid;password.focus();form.scrollIntoView({block:"center"});}};
  }
  const station=networkForm("station"), hotspot=networkForm("ap",ap.results[0]);
  const matches=block("");
  const scan=btn(t("Scan networks"),async()=>{
    matches.replaceChildren(el("p","",t("Scanning 2.4 GHz networks…")));
    try{
      const data=await net({action:"scan"});
      matches.replaceChildren();
      matches.append(el("p","",data.results.length?data.results.length===1?t("1 network found on 2.4 GHz."):t("{0} networks found on 2.4 GHz.",data.results.length):t("No networks found on channels 1–11. Scan again or enter a name manually.")));
      for(const f of data.results){
        const r=row(el("strong","",f.ssid),el("small","",f.signal+" dBm · "+t("ch")+" "+f.channel));
        if(status.persistent)r.append(f.encryption==="psk2"?btn(t("Choose"),()=>station.select(f.ssid)):tag(t("Unsupported"),false));
        matches.append(r);
      }
    }catch(e){matches.replaceChildren(el("p","error",e.message));}
  },"primary");
  const profiles=card(t("Saved routers"),el("p","",t("The Omega tries networks in order. The access point uses the connected router’s channel.")));
  saved.results.forEach((s,i)=>{
    const params={ssid:s.ssid,role:"station"};
    const up=btn(t("Move up"),()=>update({...params,action:"priority",move:"up"}));up.disabled=i===0;
    const down=btn(t("Move down"),()=>update({...params,action:"priority",move:"down"}));down.disabled=i===saved.results.length-1;
    const toggle=btn(s.enabled===false?t("Enable"):t("Disable"),()=>update({...params,action:s.enabled===false?"enable":"disable"}));
    profiles.append(row(el("strong","",(i+1)+". "+s.ssid),tag(s.enabled===false?t("Disabled"):t("Enabled"),s.enabled!==false),toggle,up,down,btn(t("Edit"),()=>station.select(s.ssid)),
      btn(t("Remove"),async()=>{if(await dialog(t("Forget {0}?",s.ssid),t("This removes the saved profile."),t("Forget network")))await update({...params,action:"remove"});},"danger")));
  });
  if(!saved.results.length)profiles.append(row(el("small","",t("No saved routers."))));
  const scanBox=card(t("Nearby networks"),block("stack",scan,matches));
  if(pending){
    area.firstChild.prepend(changes);
    area.append(scanBox);
    changes.scrollIntoView({block:"start"});
  }else area.prepend(scanBox);
  if(status.persistent)area.append(block("split",card(t("Join a router"),station.form),card(t("Local access point"),hotspot.form)),profiles);
}
async function gpio(item){
  const data=await api("hardware");
  const light=card(t("System LED"),block("bar",...["on","off","heartbeat"].map(mode=>btn(t(mode),()=>led(mode)))));
  async function led(mode,options={}){
    const buttons=light.querySelectorAll("button");
    buttons.forEach(b=>b.disabled=true);
    try{
      await api("control",{kind:"led",mode,...options});
      notice(mode==="morse"?t("Message complete."):t("LED set to {0}.",t(mode)));
    }finally{buttons.forEach(b=>b.disabled=false);}
  }
  const on=field("number",500),off=field("number",120),message=field("text","SOS");
  for(const num of [on,off]){num.min=1;num.max=60000;}
  message.maxLength=8;message.pattern="[a-zA-Z0-9 ]{1,8}";
  light.append(row(label(t("On (ms)"),on),label(t("Off (ms)"),off),btn(t("timer"),async()=>{
    if(on.reportValidity()&&off.reportValidity())await led("timer",{on:Number(on.value),off:Number(off.value)});
  })),row(label(t("Morse (A–Z, 0–9)"),message),btn(t("Blink once"),async()=>{
    if(message.reportValidity())await led("morse",{message:message.value});
  })));
  const pins=card(t("General GPIOs"),el("p","",t("Shared pins appear in GPIO mode. Check your circuit before driving a pin.")),btn(t("Refresh pins"),()=>gpio(item)));
  for(const pin of data.pins){
    const state=tag(t(data.modes[pin]),false);
    const action=async(mode,value)=>{
      if(mode==="set" && !await dialog(t("Drive GPIO{0} {1}?",pin,t(value?"high":"low")),t("Only continue if the connected circuit permits this output."),t("Set output")))return;
      const res=await api("control",{kind:"gpio",pin,mode,value});
      state.textContent=mode==="get"?(res.output==="1"?t("High"):t("Low")):t(res.hardware.modes[pin]);
    };
    pins.append(row(el("strong","","GPIO"+pin),state,btn(t("Read"),()=>action("get")),btn(t("Input"),()=>action("input")),btn(t("High"),()=>action("set",1)),btn(t("Low"),()=>action("set",0)),btn(t("Release"),()=>action("release"))));
  }
  item.body.replaceChildren(block("",light,pins));
}


async function pwm(item){
  const info=await api("hardware");
  const groups=card(t("Pin functions"),el("p","",t("Changing uart2 also changes GPIO20 and GPIO21. Release occupied channels first.")));
  for(const [group,choices] of Object.entries({pwm0:["pwm","gpio"],uart2:["uart","gpio","pwm23"]})){
    const m=select(choices,info.mux[group]);
    groups.append(row(el("strong","",group+" · "+(info.mux[group]||t("Unavailable"))),label(t("Function"),m),btn(t("Switch"),async()=>{
      if(await dialog(t("Switch {0} to {1}?",group,m.value),t("This changes the function of the physical pins."),t("Switch pins"))){
        await api("control",{kind:"mux",mode:group,function:m.value,confirm:true});await pwm(item);
      }
    })));
  }
  const channels=block("split");
  for(const [channel,pad] of [[0,18],[2,20],[3,21]]){
    const hz=field("number",1000),duty=field("number",50);hz.min=10;hz.max=1000000;duty.min=0;duty.max=100;
    const apply=async mode=>{
      if(mode==="set"&&(!hz.reportValidity()||!duty.reportValidity()||!await dialog(t("Enable PWM on GPIO{0}?",pad),t("{0} Hz at {1}% duty cycle.",hz.value,duty.value),t("Enable PWM"))))return;
      await api("control",{kind:"pwm",mode,channel,hz:Number(hz.value),percent:Number(duty.value)});notice(t("PWM{0} updated.",channel));
    };
    channels.append(card("PWM"+channel+" · GPIO"+pad,block("stack",label(t("Frequency (Hz)"),hz),label(t("Duty cycle (%)"),duty),block("bar",btn(t("Enable"),()=>apply("set"),"primary"),btn(t("Disable"),()=>apply("off"))))));
  }
  if(info.softPins?.length){
    const pin=select(info.softPins,info.pulsing?.[0]??14),hz=field("number",50),duty=field("number",50);
    hz.min=1;hz.max=1000;duty.min=0;duty.max=100;
    const apply=async mode=>{
      if(mode==="set"&&(!hz.reportValidity()||!duty.reportValidity()))return;
      const target=Number(pin.value);
      const prompt=mode==="set"?t("Enable PWM on GPIO{0}?",target):t("Release GPIO{0}?",target);
      const detail=mode==="set"?t("{0} Hz at {1}% duty cycle.",hz.value,duty.value):t("This stops software PWM and returns the pin to input.");
      if(!await dialog(prompt,detail,t("Confirm")))return;
      await api("control",{kind:"soft-pwm",mode,pin:target,hz:Number(hz.value),percent:Number(duty.value),confirm:true});
      await pwm(item);
      notice(t("GPIO{0} updated.",target));
    };
    const active=(info.pulsing||[]).map(p=>"GPIO"+p).join(", ");
    channels.append(card(t("Software PWM"),block("stack",el("small","",t("For indicator LEDs only. Timing varies under load.")),
      label(t("General GPIO"),pin),label(t("Frequency (Hz)"),hz),label(t("Duty cycle (%)"),duty),
      block("bar",btn(t("Start pulses"),()=>apply("set"),"primary"),btn(t("Release"),()=>apply("off"))),
      el("p","",active?t("Pulsing on {0}",active):t("No active pulses.")))));
  }
  item.body.replaceChildren(block("",groups,channels));
}
async function dock(item){
  const info=await api("hardware"),out=el("pre");
  const run=async mode=>{
    if(await dialog(t("Reset the ATmega328P?"),t("This interrupts the sketch. Neither operation writes program memory."),mode==="signature"?t("Read signature"):t("Reset Dock"))){
      const res=await api("control",{kind:"arduino",mode,confirm:true});out.textContent=res.output||t("Reset complete.");
    }
  };
  item.body.replaceChildren(block("",card("Arduino Dock 2",block("stack",
    tag(info.dock?t("UART1 available"):t("UART1 unavailable"),info.dock),
    el("p","",t("A signature read uses the Dock ISP pins and resets the microcontroller. The expected chip signature is 0x1e950f.")),
    block("bar",btn(t("Read signature"),()=>run("signature")),btn(t("Reset Dock"),()=>run("reset"))),out)),
    card(t("Serial monitor"),block("stack",el("p","",t("Open Terminal and select the sketch baud rate. Press Ctrl+A, then Ctrl+X to exit picocom.")),el("code","","omega arduino serial 115200"),btn(t("Open Terminal"),()=>openApp("terminal"))))));
}
async function settings(item){
  const s=await api("status");updateStatus(s);
  const zone=el("select");
  zone.add(new Option(s.zone,s.zone));zone.disabled=true;
  const name=field("text",s.hostname);name.maxLength=63;name.autocomplete="off";
  const save=async(mode,value)=>{
    const info=await api("settings",{mode,value,confirm:true});updateStatus(info);
    await settings(item);notice(t("Settings saved."));
  };
  const hostname=card(t("Device name"),block("stack",label(t("Hostname"),name),
    el("small","",t("This changes the Debian hostname. Your Wi-Fi name stays the same.")),
    btn(t("Save hostname"),async()=>{
      if(name.reportValidity()&&await dialog(t("Change hostname?"),s.hostname+" → "+name.value,t("Save hostname")))await save("hostname",name.value);
    },"primary")));
  const choose=btn(t("Choose time zone"),async()=>{
    const data=await api("settings",{mode:"zones"});
    zone.replaceChildren(...data.zones.map(z=>new Option(z,z,false,z===s.zone)));
    zone.disabled=false;choose.hidden=true;saveZone.hidden=false;zone.focus();
  });
  const saveZone=btn(t("Save time zone"),()=>save("timezone",zone.value),"primary");saveZone.hidden=true;
  const clock=block("stack");
  clock.setAttribute("aria-live","polite");
  const checkClock=btn(t("Check board clock"),async()=>{
    const data=await api("settings",{mode:"clock"});
    const state=!data.available?t("Time client unavailable"):!data.running?t("Stopped"):
      data.synchronized?t("Synchronized"):t("Waiting for a time source");
    clock.replaceChildren(details([[t("Local time"),data.local.replace("T"," ")],["NTP",state]]));
  });
  const time=card(t("Time zone"),block("stack",label(t("Region and city"),zone),row(choose,saveZone,checkClock),clock));
  const update=block("stack");
  const check=btn(t("Check for updates"),async()=>{
    try{
      const data=await api("settings",{mode:"release",confirm:true});
      const text=el("p","",t("Installed {0} · Published {1}",data.installed,data.available));
      const link=el("a","",t("Open release on GitHub"));link.href=data.url;link.rel="noreferrer noopener";link.target="_blank";
      update.replaceChildren(text,link);
    }catch(e){update.replaceChildren(el("p","error",e.message));}
  });
  const power=btn(t("Restart board"),async()=>{
    const typed=await dialog(t("Restart board?"),t("This stops all running programs. Save your work and type {0} to confirm.",s.hostname),t("Restart board"),t("Hostname"));
    if(typed===null)return;
    if(typed!==s.hostname)throw Error(t("Type the current hostname to restart."));
    await api("settings",{mode:"reboot",confirm:true,hostname:typed});
    reset();notice(t("Restart requested. Wait for the Omega Wi-Fi to return."));
  },"danger");
  const setup=card(t("Setup"),block("stack",
    row(el("strong","",t("1. Debian password")),tag(t("Signed in"))),
    row(el("strong","",t("2. Access point and router")),btn(t("Set up Wi-Fi"),()=>openApp("wifi"))),
    row(el("strong","",t("3. Storage and devices")),btn(t("Check system"),()=>openApp("status")))));
  const password=card(t("Change your password"),block("stack",el("p","",t("Run passwd in Terminal. This also updates SSH and console access and ends existing web sessions.")),btn(t("Open Terminal"),()=>openApp("terminal"))));
  const about=card(t("About"),details([["Console","OmegaPI "+s.version],[t("Web address"),location.origin],[t("Workspace"),"/root/OmegaPI"],[t("Certificate fingerprint"),"omega-web fingerprint"]]));
  const versions=card(t("Updates"),block("stack",el("p","",t("Check GitHub for an OmegaPI release. This requires Internet and does not install anything.")),check,update));
  item.body.replaceChildren(block("stack",block("split",hostname,time),block("split",setup,password),block("split",versions,about),
    card(t("Power"),block("bar",el("p","grow",s.persistent?t("Save your work before restarting."):t("Changes reset at reboot")),power))));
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
  [t("First digit"),t("Second digit"),t("Multiplier"),t("Tolerance")].forEach((name,i)=>{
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
