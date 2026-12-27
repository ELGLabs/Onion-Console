// SPDX-License-Identifier: AGPL-3.0-only
"use strict";

Object.assign(vi,{
  "Open files":"Tệp đang mở","Split view":"Chia đôi","Single view":"Một khung","Close file":"Đóng tệp",
  "Open two files to split the editor.":"Mở hai tệp để chia đôi trình soạn thảo.",
  "Close a tab before opening another file.":"Đóng một thẻ trước khi mở thêm tệp.",
  "Close the file in the editor before renaming or deleting it.":"Đóng tệp trong trình soạn thảo trước khi đổi tên hoặc xóa.",
  "Syntax highlighting":"Tô màu cú pháp","Plain text":"Văn bản thuần","Loading editor…":"Đang tải trình soạn thảo…",
  "Editor unavailable. Plain text editing is still available.":"Không tải được trình soạn mã. Bạn vẫn có thể sửa văn bản thuần.",
  "This file is too large. Transfer it using SFTP.":"Tệp quá lớn. Dùng SFTP để truyền tệp.",
  "Download binary files instead":"Hãy tải tệp nhị phân xuống","The editor requires UTF-8 text":"Trình soạn thảo cần văn bản UTF-8",
  "Use a regular name without leading dots or slashes":"Đặt tên không bắt đầu bằng dấu chấm và không chứa dấu gạch chéo",
  "File size exceeds the editor or upload limit":"Kích thước tệp vượt giới hạn biên tập hoặc tải lên",
  "Insufficient free storage":"Không đủ dung lượng trống","Save in progress.":"Đang lưu tệp.",
  "Filter files":"Lọc tệp","No matching files.":"Không tìm thấy tệp phù hợp.",
  "Enter a different file name.":"Hãy nhập tên tệp khác."
});

let editorCore;
const loadedModes=new Map();
function editorLibrary(){
  if(!editorCore){
    const style=new Promise((resolve,reject)=>{
      const link=el("link");link.rel="stylesheet";link.href=base+"codemirror.css";
      link.onload=resolve;link.onerror=reject;document.head.append(link);
    });
    editorCore=Promise.all([style,script("codemirror"),request(base+"modes.json",{},true,r=>r.json(),12000)])
      .then(values=>new Set(values[2])).catch(error=>{editorCore=null;throw error;});
  }
  return editorCore;
}
async function syntax(name){
  const modes=await editorLibrary();
  const info=CodeMirror.findModeByFileName(name);
  if(!info||!modes.has(info.mode))return null;
  const needs={htmlmixed:["xml","javascript","css"],php:["htmlmixed","clike"],markdown:["xml"],dart:["clike"]};
  function loadMode(id){
    if(!loadedModes.has(id)){
      loadedModes.set(id,Promise.all((needs[id]||[]).map(loadMode))
        .then(()=>script("mode-"+id)).catch(e=>{loadedModes.delete(id);throw e;}));
    }
    return loadedModes.get(id);
  }
  await loadMode(info.mode);
  return info;
}

async function fileManager(item){
  const docs=new Map(),pathFor=name=>[folder,name].filter(Boolean).join("/");
  let folder="",activeFile=null,secondary=null,requestNumber=0;
  const host=block("editor"),tabs=block("tabs"),panes=block("panes");
  tabs.setAttribute("aria-label",t("Open files"));
  const goBack=btn(t("Files"),()=>list());
  const split=btn(t("Split view"),()=>{
    if(secondary){secondary=null;}
    else if(docs.size>=2){secondary=[...docs.values()].find(doc=>doc!==activeFile);}
    else {notice(t("Open two files to split the editor."));return;}
    render();
  });
  const remove=btn(t("Close file"),()=>close(activeFile));
  const save=btn(t("Save file"),()=>commit(activeFile),"primary");
  const bar=block("bar editor-bar",goBack,split,remove,save);
  host.append(bar,tabs,panes);
  const picker=field("file");picker.id="filePicker";picker.required=false;
  picker.onchange=async()=>{
    const file=picker.files[0];if(!file)return;
    const path=pathFor(file.name);
    try{
      if(file.size>1048576)throw Error(t("Files over 1 MiB need SFTP."));
      const bytes=new Uint8Array(await file.arrayBuffer());let text="";
      for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
      await api("upload",{path,base64:btoa(text)});await list();
    }catch(e){notice(e.message);}finally{picker.value="";}
  };
  function dirty(doc){return !doc.revision||doc.text.value!==doc.saved;}
  function summarize(){
    item.warning=[...docs.values()].some(d=>dirty(d))?t("You have unsaved changes."):"";
    for(const doc of docs.values()){
      doc.tab.textContent=(dirty(doc)?"• ":"")+doc.path;
      doc.tab.setAttribute("aria-current",String(doc===activeFile));
    }
    save.disabled=!!activeFile?.saving;
    remove.disabled=!!activeFile?.saving;
    split.disabled=docs.size<2;
    split.textContent=secondary?t("Single view"):t("Split view");
  }
  function focus(doc){
    if(!doc)return;
    if(doc===secondary)[activeFile,secondary]=[doc,activeFile];
    else activeFile=doc;
    summarize();
  }
  async function commit(doc){
    if(!doc||doc.saving)return;
    doc.saving=true;summarize();
    const submitted=doc.text.value;
    try{
      const update=await api("save",{path:doc.path,text:submitted,revision:doc.revision});
      doc.revision=update.revision;doc.saved=submitted;
      notice(dirty(doc)?t("Saved. Newer edits are still unsaved."):t("File saved."));
    }finally{doc.saving=false;summarize();}
  }
  async function close(doc){
    if(!doc||doc.saving)return;
    if(dirty(doc)&&!await dialog(t("Discard changes?"),doc.path,t("Discard")))return;
    doc.cm?.toTextArea();docs.delete(doc.path);doc.tab.remove();doc.pane.remove();
    activeFile=secondary||[...docs.values()].at(-1);secondary=null;summarize();
    if(activeFile)render();else await list();
  }
  function refresh(){for(const doc of [activeFile,secondary])doc?.cm?.refresh();}
  item.focus=()=>requestAnimationFrame(refresh);
  item.cleanup=()=>{for(const doc of docs.values())doc.cm?.toTextArea();docs.clear();};
  function render(){
    requestNumber++;
    if(host.parentNode!==item.body)item.body.replaceChildren(host);
    panes.classList.toggle("double",!!secondary);
    panes.replaceChildren(...[activeFile,secondary].filter(Boolean).map(doc=>doc.pane));
    host.insertBefore(tabs,panes);summarize();
    activeFile.tab.scrollIntoView({block:"nearest",inline:"nearest"});
    requestAnimationFrame(refresh);
  }

  async function edit(name,create=false){
    const path=pathFor(name);
    if(docs.has(path)){
      focus(docs.get(path));render();return;
    }
    if(docs.size>=8)throw Error(t("Close a tab before opening another file."));
    const ticket=++requestNumber;
    const data=create?{text:""}:await api("read",{path});
    if(ticket!==requestNumber||!item.body.isConnected)return;
    const text=el("textarea");text.value=data.text;text.spellcheck=false;
    text.autocapitalize="off";text.setAttribute("autocorrect","off");
    text.setAttribute("aria-label",t("File contents"));
    const doc={path,text,saved:data.text,revision:data.revision};
    doc.tab=btn(path,()=>{focus(doc);render();});
    tabs.append(doc.tab);docs.set(path,doc);
    const highlight=btn(t("Syntax highlighting"),async()=>{
      if(doc.cm){
        doc.cm.toTextArea();doc.cm=null;
        highlight.textContent=t("Syntax highlighting");text.focus();return;
      }
      try{
        const info=await syntax(doc.path);
        if(docs.get(doc.path)!==doc||doc.cm||!doc.pane.isConnected)return;
        doc.cm=CodeMirror.fromTextArea(text,{
          // Android can drop edits on consecutive newlines in contenteditable.
          inputStyle:/Android/i.test(navigator.userAgent)?"textarea":CodeMirror.defaults.inputStyle,
          mode:info?.mime||"text/plain",lineNumbers:true,tabSize:4,indentUnit:4,
          lineWrapping:true,screenReaderLabel:t("File contents"),
          extraKeys:{"Ctrl-S":()=>save.click(),"Cmd-S":()=>save.click()}
        });
        doc.cm.on("change",cm=>{text.value=cm.getValue();summarize();});
        doc.cm.on("focus",()=>focus(doc));
        doc.cm.refresh();doc.cm.focus();highlight.textContent=t("Plain text");
      }catch{notice(t("Editor unavailable. Plain text editing is still available."));}
    });
    doc.pane=block("code-pane",block("bar",el("strong","",path),highlight),text);
    text.onfocus=()=>focus(doc);
    text.oninput=summarize;
    text.onkeydown=e=>{if((e.metaKey||e.ctrlKey)&&e.key==="s"){e.preventDefault();save.click();}};
    focus(doc);render();text.focus();
    if(/\.(py|js|ts|json|css|xml|html?|sh|c|cpp|ino|h|lua|md|php|rs|go|rb|ya?ml|sql)$/i.test(path))highlight.click();
  }
  async function download(path,name){
    const blob=await api("download",{path},true),link=el("a");
    link.href=URL.createObjectURL(blob);link.download=name;link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),5000);
  }
  function ensureClosed(path){
    if(docs.has(path)||[...docs.keys()].some(k=>k.startsWith(path+"/")))
      throw Error(t("Close the file in the editor before renaming or deleting it."));
  }
  async function list(next=folder){
    const ticket=++requestNumber;
    const data=await api("files",{path:next});
    if(ticket!==requestNumber)return;
    folder=data.path;
    const create=btn(t("New file"),async()=>{
      const name=await dialog(t("Create a file"),t("UTF-8 text up to 256 KiB."),t("Open editor"),t("File name"));
      if(!name)return;
      if(name.startsWith(".")||/[\\/]/.test(name)||docs.has(pathFor(name))||data.files.some(f=>f.name===name))
        throw Error(t("Enter a different file name."));
      await edit(name,true);
    },"primary");
    const mkdir=btn(t("New folder"),async()=>{
      const name=await dialog(t("Create a folder"),"",t("Create folder"),t("Folder name"));
      if(name){await api("mkdir",{path:pathFor(name)});await list();}
    });
    const controls=block("bar",create,mkdir,btn(t("Upload"),()=>picker.click()),btn(t("Refresh"),()=>list()),picker);
    if(folder)controls.prepend(btn(t("Parent folder"),()=>list(folder.split("/").slice(0,-1).join("/"))));
    const filter=field("search");filter.required=false;filter.placeholder=t("Filter files");
    filter.setAttribute("aria-label",t("Filter files"));
    const entries=block("entries");
    const renderRows=()=>{
      const key=filter.value.toLocaleLowerCase(lang);
      entries.replaceChildren();
      for(const f of data.files){
        const {name,directory}=f;
        if(!name.toLocaleLowerCase(lang).includes(key))continue;
        const path=pathFor(name);
        const open=btn(name,()=>directory?list(path):edit(name),"file-name");
        open.prepend(icon(directory?"folder":"file",true));
        const r=row(open,el("small","",directory?t("Folder"):size(f.size)));
        if(!directory)r.append(btn(t("Download"),()=>download(path,name)),btn(t("Rename"),async()=>{
          ensureClosed(path);
          const next=await dialog(t("Rename file"),"",t("Rename"),t("New name"),name);
          if(next&&next!==name){ensureClosed(pathFor(next));await api("rename",{path,name:next});await list();}
        }));
        r.append(btn(t("Delete"),async()=>{
          ensureClosed(path);
          if(await dialog(t("Delete {0}?",name),t("This cannot be undone. Only empty folders can be removed."),t("Delete"))){
            await api("delete",{path});await list();
          }
        },"danger"));
        entries.append(r);
      }
      if(!entries.childElementCount)entries.append(row(el("p","",t(key?"No matching files.":"This folder is empty."))));
    };
    filter.oninput=renderRows;renderRows();
    const view=block("stack");
    if(docs.size)view.append(tabs);
    view.append(card("/root/OmegaPI"+(folder?"/"+folder:""),block("stack",controls,
      el("small","",t("Upload or download up to 1 MiB per file. Use SFTP for larger transfers.")),filter,entries)));
    item.body.replaceChildren(view);
  }
  await list();
}
