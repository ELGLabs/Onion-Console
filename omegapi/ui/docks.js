// SPDX-License-Identifier: AGPL-3.0-only
"use strict";
// Read-only until the user requests a specific operation.
Object.assign(vi,{
"Dock and pins":"Dock và sơ đồ chân","Connected Dock":"Dock đang dùng","Use this Dock":"Dùng Dock này",
"Use {0}?":"Dùng {0}?","Match the board label. A wrong selection may drive a reset or battery line. This saves the profile without changing signals.":"Đối chiếu tên in trên bo. Chọn sai có thể khiến chân reset hoặc báo pin bị điều khiển nhầm. Bước này chỉ lưu cấu hình.",
"Check the label on your Dock. The module cannot detect it automatically.":"Xem tên trên Dock. Omega không tự nhận diện được loại Dock.",
"Expansion header":"Hàng chân mở rộng","Omega socket":"Chân cắm Omega","Module pads":"Chân trên mô-đun",
"Top row":"Hàng trên","Bottom row":"Hàng dưới","Left side":"Cạnh trái","Right side":"Cạnh phải",
"Top edge":"Cạnh trên","Bottom edge":"Cạnh dưới",
"Follow the Onion diagram, with 5V above GND on the left. Select a contact to see its function.":"Nhìn theo sơ đồ Onion, bên trái là 5V trên GND. Chạm vào một chân để xem chức năng.",
"Module viewed from above, antenna at the top. Both columns run from top to bottom.":"Nhìn từ trên xuống, ăng-ten ở phía trên. Cả hai cột đều đọc từ trên xuống.",
"Module viewed from above, U.FL at lower right. Read horizontal edges left to right.":"Nhìn từ trên xuống, đầu U.FL ở góc dưới bên phải. Hai cạnh ngang đọc từ trái sang phải.",
"This Dock has no 30-pin expansion header.":"Dock này không có hàng 30 chân mở rộng.",
"Signal":"Tín hiệu","Ground":"Đất","Power":"Nguồn","Shared":"Dùng chung","Reserved":"Dành riêng",
"Input only":"Chỉ đọc","GPIO available":"Dùng được GPIO","Input and output":"Đọc và ghi",
"Select a contact":"Chọn chân","Not connected":"Không nối","Hardware reset":"Reset phần cứng",
"Active function":"Chức năng hiện tại","Pin number":"Số GPIO","More pins":"Chân khác",
"Check your wiring before driving a pin. GPIO logic is 3.3 V.":"Kiểm tra mạch trước khi xuất tín hiệu. GPIO dùng mức logic 3,3 V.",
"Other SoC pins may require a custom carrier. They are not on this header.":"Các chân SoC khác có thể cần bo riêng. Các chân này không nằm trên hàng chân mở rộng.",
"Use the Dock kernel to switch additional groups.":"Dùng kernel hỗ trợ Dock để chuyển thêm nhóm chân.",
"Release outputs and close the bus before changing its pins.":"Nhả đầu ra và đóng bus trước khi đổi chức năng chân.",
"Group":"Nhóm","Physical pins":"Chân vật lý","Select GPIO":"Chọn GPIO","Available pins":"Chân có thể dùng",
"Switch pins":"Chuyển chức năng","Switch {0} to {1}?":"Chuyển {0} sang {1}?",
"Select a PWM function above to enable its channel.":"Chọn chức năng PWM ở trên để dùng kênh tương ứng.",
"Dock RGB LED":"Đèn RGB trên Dock","Color":"Màu","Set color":"Đặt màu","Apply {0} to the LED?":"Đổi đèn sang màu {0}?",
"Release the RGB LED?":"Nhả các chân đèn RGB?","Red":"Đỏ","Green":"Xanh lá","Blue":"Xanh dương",
"The LED is active low. The three color channels share GPIO17, 16 and 15.":"Đèn sáng ở mức thấp. Ba kênh màu dùng GPIO17, 16 và 15.",
"Battery indicator":"Đèn báo pin","Show battery level":"Hiện mức pin","Light the indicator?":"Bật đèn báo pin?",
"This briefly pulses GPIO{0}.":"Thao tác này phát một xung ngắn trên GPIO{0}.",
"Indicator activated.":"Đã bật đèn báo pin.","Battery level":"Mức pin",
"ATmega headers":"Hàng chân ATmega","These belong to the ATmega328P. D0/D1 share UART1, A4/A5 share I²C, and D11–D13 share the programmer.":"Các chân này thuộc ATmega328P. D0/D1 nối UART1, A4/A5 nối I²C và D11–D13 dùng chung với mạch nạp.",
"Digital":"Chân số","Analog":"Chân tương tự","Open GPIO Tool":"Mở công cụ GPIO",
"Select Arduino Dock 2 in GPIO Tool to use the programmer.":"Chọn Arduino Dock 2 trong công cụ GPIO để dùng mạch nạp.",
"The active Dock is {0}.":"Dock hiện tại là {0}.","Switch to a Power Dock in GPIO Tool to use its battery indicator.":"Chọn Power Dock trong công cụ GPIO để dùng đèn báo pin.",
"Read the GPIO table first.":"Xem sơ đồ GPIO trước.","View pins":"Xem chân","Reset V+":"Nguồn reset",
"Dock selection changed. Refresh and retry.":"Đã đổi Dock. Hãy cập nhật rồi thử lại.",
"Contact {0}":"Vị trí {0}","Fixed":"Cố định","No pins are free in this mode.":"Chưa có chân trống trong chế độ này.",
"Current profile":"Cấu hình hiện tại","Stop the 1-Wire bus first.":"Hãy ngắt bus 1-Wire trước."
});
const dockStyle=new Promise((resolve,reject)=>{
  const link=el("link");link.rel="stylesheet";link.href=base+"docks.css";
  link.onload=resolve;link.onerror=()=>reject(new Error(t("Could not load this app. Try again.")));
  document.head.append(link);
});
async function renderDock(item,app){
  const [data]=await Promise.all([api("hardware"),dockStyle]);
  if(data.carrier?.names)boardStatus.dockProfile=data.carrier.names[data.carrier.id];
  const refresh=()=>renderDock(item,app);
  const control=async request=>api("control",{...request,dock:data.carrier?.id});
  if(app==="gpio")return showGPIO(item,data,control,refresh);
  if(app==="pwm")return showPWM(item,data,control,refresh);
  return showArduino(item,data,control);
}

function dockSelector(board,control,refresh){
  const choose=el("select");
  for(const [id,name] of Object.entries(board.names))choose.add(new Option(name,id,false,id===board.id));
  const apply=btn(t("Use this Dock"),async()=>{
    const name=choose.value;
    if(name===board.id)return;
    if(!await dialog(t("Use {0}?",board.names[name]),t("Match the board label. A wrong selection may drive a reset or battery line. This saves the profile without changing signals."),t("Use this Dock")))return;
    await control({kind:"dock",mode:"set",name,confirm:true});
    await refresh();
    notice(t("The active Dock is {0}.",board.names[name]));
  },"primary");
  apply.disabled=true;
  choose.onchange=()=>{apply.disabled=choose.value===board.id;};
  return block("dock-select",label(t("Connected Dock"),choose),apply,btn(t("Refresh pins"),refresh));
}
function functionPicker(board,data,control,refresh,only){
  const options=board?.options||{pwm0:["pwm","gpio"],uart2:["uart","gpio","pwm23"]};
  const names=Object.keys(options).filter(g=>options[g].length>1&&(!only||g===only));
  if(!names.length)return null;
  const group=select(names,names[0]),mode=el("select"),pins=el("small"),active=tag("",false);
  const apply=btn(t("Switch"),async()=>{
    const name=group.value,fn=mode.value;
    if(fn===data.mux[name])return;
    if(!await dialog(t("Switch {0} to {1}?",name,fn),pins.textContent+" · "+t("Release outputs and close the bus before changing its pins."),t("Switch pins")))return;
    await control({kind:"mux",mode:name,function:fn,confirm:true});
    await refresh();
  });
  const update=()=>{
    const name=group.value,current=data.mux[name];
    active.textContent=current||t("Unavailable");
    mode.replaceChildren();
    for(const choice of options[name])mode.add(new Option(choice,choice,false,choice===current));
    mode.onchange=()=>{apply.disabled=mode.value===current;};mode.onchange();
    const affected=Object.keys(board?.groups||{}).filter(p=>board.groups[p]===name);
    pins.textContent=affected.length?affected.map(p=>"GPIO"+p).join(" · "):name;
  };
  group.onchange=update;update();
  return block("pin-functions",block("bar",pins,active),block("dock-select",label(t("Group"),group),label(t("Function"),mode),apply));
}
function pinControl(data,pin,control){
  const state=tag(t(data.modes[pin]),false);
  state.setAttribute("aria-live","polite");
  const buttons=block("bar");
  const action=async(mode,value)=>{
    if(mode==="set"&&!await dialog(t("Drive GPIO{0} {1}?",pin,t(value?"high":"low")),t("Only continue if the connected circuit permits this output."),t("Set output")))return;
    const controls=buttons.querySelectorAll("button");
    controls.forEach(n=>n.disabled=true);
    try{
      const res=await control({kind:"gpio",pin,mode,value,confirm:mode==="set"});
      state.textContent=mode==="get"?(res.output==="1"?t("High"):t("Low")):t(res.hardware.modes[pin]);
      state.classList.toggle("dim",mode!=="get");
    }finally{controls.forEach(n=>n.disabled=false);}
  };
  const writable=!data.carrier||data.carrier.outputs.includes(pin);
  buttons.append(btn(t("Read"),()=>action("get")),btn(t("Input"),()=>action("input")));
  if(writable)buttons.append(btn(t("High"),()=>action("set",1)),btn(t("Low"),()=>action("set",0)));
  buttons.append(btn(t("Release"),()=>action("release")));
  return block("row line-control",el("strong","","GPIO"+pin),state,buttons);
}
function pinout(board,data,control,refresh,selected){
  const names={expansion:["Expansion header","Top row","Bottom row"],socket:["Omega socket","Left side","Right side"],smd:["Module pads","Top edge","Right side","Bottom edge"]};
  if(!names[board.layout])return el("p","hint",t("This Dock has no 30-pin expansion header."));
  const [title,...edges]=names[board.layout];
  const guide={expansion:"Follow the Onion diagram, with 5V above GND on the left. Select a contact to see its function.",socket:"Module viewed from above, antenna at the top. Both columns run from top to bottom.",smd:"Module viewed from above, U.FL at lower right. Read horizontal edges left to right."};
  const grid=block("pads "+board.layout),inspector=block("pin-inspector");
  const buttons=[];
  function show(button,pin,index,edge){
    for(const n of buttons)n.setAttribute("aria-pressed",String(n===button));
    const num=Number.isInteger(pin),name=num?"GPIO"+pin:pin;
    const role=num?(board.reserved[pin]||board.labels[pin]):({"GND":"Ground","RST":"Hardware reset","N/C":"Not connected","5V":"Power","3.3V":"Power","VIN":"Power","VOUT":"Power"}[pin]||"Signal");
    const group=board.groups[pin];
    const active=data.pins.includes(pin);
    const status=active?(board.outputs.includes(pin)?"Input and output":"Input only"):board.reserved[pin]?"Reserved":group?data.mux[group]:"Fixed";
    const summary=block("bar",el("b","",active? t("GPIO available"):name),tag(t(status),active));
    if(role)summary.append(el("span","",t(role)));
    summary.append(el("small","",t(edge)+" · "+t("Contact {0}",index+1)));
    inspector.replaceChildren(summary);
    if(active)inspector.append(pinControl(data,pin,control));
    if(!active&&group&&data.mux[group]==="gpio"&&!board.reserved[pin])inspector.append(el("small","",t("Stop the 1-Wire bus first.")));
    if(group&&board.options[group]?.length>1)inspector.append(functionPicker(board,data,control,refresh,group));
  }


  let initial;
  const heads=block("pad-heads "+board.layout,...edges.map(e=>el("b","",t(e))));
  if(board.layout==="expansion"){
    heads.firstChild.textContent=t("Top row")+" · 5V";
    heads.lastChild.textContent=t("Bottom row")+" · GND";
  }
  for(const [r,contacts] of board.rows.entries()){
    const strip=block("contact-strip");
    strip.setAttribute("role","group");strip.setAttribute("aria-label",t(edges[r]));
    contacts.forEach((pin,i)=>{
      const num=Number.isInteger(pin);
      const state=data.pins.includes(pin)?"free":num?(board.reserved[pin]?"fixed":"shared"):pin==="GND"?"ground":["5V","3.3V","VIN","VOUT","VFLASH"].includes(pin)?"supply":"signal";
      const caption=num?("GPIO"+pin):pin;
      const b=btn("",()=>show(b,pin,i,edges[r]),"contact "+state);
      b.dataset.pad=String(pin);
      b.addEventListener("click",ev=>{
        if(ev.isTrusted)inspector.scrollIntoView({block:"nearest"});
      });
      b.setAttribute("aria-label",t(edges[r])+" · "+(i+1)+" · "+caption);
      b.append(el("i"),el("span","",pin));
      strip.append(b);buttons.push(b);
      if(!initial||pin===selected)initial=b;
    });
    grid.append(strip);
  }
  const key=block("pin-key");
  for(const [tone,name] of [["free","GPIO"],["shared","Shared"],["fixed","Reserved"],["supply","Power"],["ground","Ground"]]){
    key.append(block(tone,el("i"),el("span","",t(name))));
  }
  initial?.click();
  return block("pinout",el("h3","",t(title)),el("p","hint",t(guide[board.layout])),heads,grid,key,inspector);
}
function rgbPanel(control){
  const color=field("color","#c83f6c"),code=el("code","",color.value.toUpperCase());
  color.oninput=()=>{code.textContent=color.value.toUpperCase();};
  const description=t("The LED is active low. The three color channels share GPIO17, 16 and 15.");
  const apply=async value=>{
    if(!await dialog(value==="release"?t("Release the RGB LED?"):t("Apply {0} to the LED?",value),description,t("Confirm")))return;
    const result=await control({kind:"dock",mode:"rgb",color:value,confirm:true});
    notice(result.output||t("Release"));
  };
  return card(t("Dock RGB LED"),el("p","",description),row(label(t("Color"),color),code,btn(t("Set color"),()=>apply(color.value),"primary"),btn(t("Release"),()=>apply("release"))));
}
function batteryPanel(id,control){
  const msg=t("This briefly pulses GPIO{0}.",id==="power"?19:16),out=el("output");
  const run=async()=>{
    if(!await dialog(t("Light the indicator?"),msg,t("Confirm")))return;
    const res=await control({kind:"dock",mode:"battery",confirm:true});
    const level=res.output.match(/([1-4])\/4/);
    out.textContent=level?t("Battery level")+" · "+level[0]:t("Indicator activated.");
  };
  return card(t("Battery indicator"),el("p","",msg),row(btn(t("Show battery level"),run),out));
}
function avrHeader(){
  const list=details([[t("Digital"),"D0 – D13"],[t("Analog"),"A0 – A5"],["UART1","D0 ↔ GPIO45 · D1 ↔ GPIO46"],["I²C","A4 ↔ GPIO5 · A5 ↔ GPIO4"],["ISP","D11 ↔ GPIO16 · D12 ↔ GPIO17 · D13 ↔ GPIO15"],["RESET","GPIO19"]]);
  return card(t("ATmega headers"),el("p","",t("These belong to the ATmega328P. D0/D1 share UART1, A4/A5 share I²C, and D11–D13 share the programmer.")),list);
}
function showGPIO(item,data,control,refresh){
  const board=data.carrier,content=block("dock-content");
  if(board){
    content.dataset.profile=board.id;
    const heading=card(t("Dock and pins"),dockSelector(board,control,refresh),el("small","",t("Check the label on your Dock. The module cannot detect it automatically.")));
    heading.append(pinout(board,data,control,refresh,board.rows.flat().find(p=>p===0)??data.pins[0]));
    heading.append(el("p","hint",t("Check your wiring before driving a pin. GPIO logic is 3.3 V.")));
    if(!board.newKernel)heading.append(el("small","",t("Use the Dock kernel to switch additional groups.")));
    content.append(heading);
    if(board.id==="expansion")content.append(rgbPanel(control));
    if(["power","power-2"].includes(board.id))content.append(batteryPanel(board.id,control));
    if(board.id==="arduino-2")content.append(avrHeader());
  }
  const others=data.pins.filter(pin=>!board?.rows.flat().includes(pin));
  if(others.length){
    const pins=card(t(board?"More pins":"General GPIOs"),el("small","",t("Other SoC pins may require a custom carrier. They are not on this header.")));
    for(const pin of others)pins.append(pinControl(data,pin,control));
    content.append(pins);
  }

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
  content.append(light);
  item.body.replaceChildren(content);
}

function showPWM(item,info,control,refresh){
  const groups=card(t("Pin functions"),el("p","",t("Release outputs and close the bus before changing its pins.")));
  const picker=functionPicker(info.carrier,info,control,refresh);
  if(picker)groups.append(picker);
  const routes=info.carrier?Object.entries(info.carrier.channels).map(([ch,p])=>[Number(ch),p]):[[0,18],[2,20],[3,21]];
  if(!routes.length)groups.append(el("small","",t("Select a PWM function above to enable its channel.")));
  const channels=block("split");
  for(const [channel,pad] of routes){
    const hz=field("number",1000),duty=field("number",50);hz.min=10;hz.max=1000000;duty.min=0;duty.max=100;
    const apply=async mode=>{
      if(mode==="set"&&(!hz.reportValidity()||!duty.reportValidity()||!await dialog(t("Enable PWM on GPIO{0}?",pad),t("{0} Hz at {1}% duty cycle.",hz.value,duty.value),t("Enable PWM"))))return;
      await control({kind:"pwm",mode,channel,confirm:true,hz:Number(hz.value),percent:Number(duty.value)});notice(t("PWM{0} updated.",channel));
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
      await control({kind:"soft-pwm",mode,pin:target,hz:Number(hz.value),percent:Number(duty.value),confirm:true});
      await refresh();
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
function showArduino(item,info,control){
  if(info.carrier && info.carrier.id!=="arduino-2"){
    item.body.replaceChildren(block("",card("Arduino Dock 2",el("p","",t("Select Arduino Dock 2 in GPIO Tool to use the programmer.")),btn(t("Open GPIO Tool"),()=>openApp("gpio")))));
    return;
  }
  const out=el("pre");
  const run=async mode=>{
    if(await dialog(t("Reset the ATmega328P?"),t("This interrupts the sketch. Neither operation writes program memory."),mode==="signature"?t("Read signature"):t("Reset Dock"))){
      const res=await control({kind:"arduino",mode,confirm:true});out.textContent=res.output||t("Reset complete.");
    }
  };
  item.body.replaceChildren(block("",card("Arduino Dock 2",block("stack",
    tag(info.dock?t("UART1 available"):t("UART1 unavailable"),info.dock),
    el("p","",t("A signature read uses the Dock ISP pins and resets the microcontroller. The expected chip signature is 0x1e950f.")),
    block("bar",btn(t("Read signature"),()=>run("signature")),btn(t("Reset Dock"),()=>run("reset"))),out)),
    avrHeader(),...(info.carrier&&info.dock?[avrPanel(control)]:[]),card(t("Serial monitor"),block("stack",el("p","",t("Open Terminal and select the sketch baud rate. Press Ctrl+A, then Ctrl+X to exit picocom.")),el("code","","omega arduino serial 115200"),btn(t("Open Terminal"),()=>openApp("terminal"))))));
}

Object.assign(vi,{
"Arduino pins":"Chân Arduino","Pull-up":"Kéo lên","ADC read":"Đọc ADC","Duty (0–255)":"Mức PWM (0–255)",
"Apply PWM":"Phát PWM","Pin":"Chân","Run {0} on {1}?":"Thực hiện {0} trên {1}?",
"Requires the optional OmegaDockGPIO sketch on the ATmega328P. Close other UART1 programs first. No sketch is installed from this panel.":"Cần nạp trước sketch OmegaDockGPIO tùy chọn trên ATmega328P. Đóng các chương trình dùng UART1. Bảng này không nạp sketch.",
"Check the 5 V Arduino circuit first. The output stays active until changed or reset.":"Kiểm tra mạch Arduino 5 V. Đầu ra giữ nguyên cho đến khi đổi hoặc reset.",
"Waiting for the sketch…":"Đang chờ sketch…",
"OmegaDockGPIO sketch not detected. No command sent.":"Chưa nhận được tín hiệu của sketch OmegaDockGPIO. Chưa gửi lệnh.",
"Close UART1 before using Arduino pins":"Đóng các chương trình dùng UART1 trước khi dùng chân Arduino."
});
function avrPanel(control){
  const digital=Array.from({length:12},(_,i)=>"D"+(i+2));
  const pin=select([...digital,"A0","A1","A2","A3"],"D2");
  const output=el("output"),buttons=block("bar"),duty=field("number",128);
  duty.min=0;duty.max=255;duty.step=1;
  const warning=t("Requires the optional OmegaDockGPIO sketch on the ATmega328P. Close other UART1 programs first. No sketch is installed from this panel.");
  const pwmBar=block("bar",label(t("Duty (0–255)"),duty));
  output.setAttribute("aria-live","polite");
  function command(label,mode,value){
    return btn(t(label),async()=>{
      const target=pin.value;
      if(mode==="pwm"&&!duty.reportValidity())return;
      const detail=mode==="read"||mode==="analog"?warning:t("Check the 5 V Arduino circuit first. The output stays active until changed or reset.");
      if(!await dialog(t("Run {0} on {1}?",t(label),target),detail,t("Confirm")))return;
      const controls=[...buttons.querySelectorAll("button"),...pwmBar.querySelectorAll("button"),pin,duty];
      controls.forEach(c=>c.disabled=true);output.textContent=t("Waiting for the sketch…");
      try{
        const answer=await control({kind:"avr",pin:target,mode,value:mode==="pwm"?duty.valueAsNumber:value,confirm:true});
        const valueText=mode==="analog"?answer.output+" / 1023":mode==="read"?t(answer.output==="1"?"High":"Low"):mode==="pwm"?"PWM "+answer.output+" / 255":t(label);
        output.textContent=target+" · "+valueText;
      }catch(error){output.textContent=t(error.message);}
      finally{controls.forEach(c=>c.disabled=false);}
    });
  }
  const adc=command("ADC read","analog");
  buttons.append(command("Read","read"),adc,command("Input","input"),command("Pull-up","pullup"),command("High","write",1),command("Low","write",0));
  pwmBar.append(command("Apply PWM","pwm"));
  pin.onchange=()=>{
    adc.hidden=!pin.value.startsWith("A");
    pwmBar.hidden=!["D3","D5","D6","D9","D10","D11"].includes(pin.value);
    output.textContent="";
  };
  pin.onchange();
  return card(t("Arduino pins"),block("stack avr-controls",el("p","hint",warning),label(t("Pin"),pin),buttons,pwmBar,output));
}
