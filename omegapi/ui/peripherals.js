// SPDX-License-Identifier: AGPL-3.0-only
"use strict";
// Loaded only when opening an expansion. No probes on launch.
Object.assign(vi, {
"Select UART mode in PWM Control, then refresh.":"Chọn chế độ UART trong phần điều khiển PWM, sau đó làm mới.",
"GPIO bus":"Bus GPIO","Attach bus":"Gắn bus","Release bus":"Nhả bus","Data pin":"Chân dữ liệu",
"Select a free pin wired to a powered sensor with a pull-up to 3.3 V. Check the Dock pinout first.":"Chọn chân trống đã nối với cảm biến có nguồn và điện trở kéo lên 3,3 V. Kiểm tra sơ đồ chân của Dock trước.",
"Allow a few seconds for discovery, then refresh devices.":"Chờ vài giây để phát hiện cảm biến, sau đó cập nhật thiết bị.",
"Disconnect this 1-Wire bus?":"Ngắt bus 1-Wire này?","This releases GPIO{0} and stops sampling its sensors.":"Thao tác này nhả GPIO{0} và ngừng lấy mẫu từ các cảm biến trên chân này.",
"No general GPIOs are available.":"Không còn chân GPIO đa dụng trống.",
"Read sensor":"Đọc cảm biến","Temperature":"Nhiệt độ","Relative humidity":"Độ ẩm tương đối","Pressure":"Áp suất","Sensor":"Cảm biến",
"Choose the attached module and address before sampling.":"Chọn đúng mô-đun đã gắn và địa chỉ trước khi lấy mẫu.",
"The BME280 may wake for a single measurement.":"BME280 có thể thức dậy để đo một lần.",
"Read thermal grid":"Đọc lưới nhiệt","Select a cell to inspect its temperature.":"Chọn một ô để xem nhiệt độ.",
"Pixel {0}, {1}":"Ô {0}, {1}","Minimum":"Thấp nhất","Maximum":"Cao nhất",
"Select the expansion attached to bus 0. No signal is sent until you choose an operation.":"Chọn bo mở rộng trên bus 0. Chỉ khi bạn chọn thao tác, bo mới gửi tín hiệu.",
"I²C bus 0 is unavailable.":"Không có bus I²C số 0.","Refresh devices":"Cập nhật thiết bị","I²C address":"Địa chỉ I²C",
"Operation completed.":"Đã thực hiện.","Check the expansion, its I²C address and the connection to the board.":"Kiểm tra bo mở rộng, địa chỉ I²C và dây nối.",
"Channel":"Kênh","Read both relays":"Đọc cả hai relay","Initialize":"Khởi tạo","Turn off":"Tắt","Turn on":"Bật",
"Initialize both relays in the off state.":"Khởi tạo cả hai relay ở trạng thái tắt.","This changes a physical output. Check the load and wiring first.":"Thao tác này thay đổi đầu ra vật lý. Hãy kiểm tra tải và dây nối.",
"ADC Expansion":"Bo mở rộng ADC","Read voltage":"Đọc điện áp","Battery voltage":"Điện áp pin",
"Check the switch and select the I²C address printed on the board.":"Kiểm tra công tắc và chọn địa chỉ I²C ghi trên bo.",
"Apply output":"Áp dụng đầu ra","Sleep":"Tạm dừng","Delay (%)":"Độ trễ (%)","All 16 channels use the same frequency. Initialization clears the outputs.":"Cả 16 kênh dùng chung tần số. Khi khởi tạo, mọi đầu ra sẽ tắt.",
"Output settings":"Cấu hình đầu ra","Row":"Hàng","Column":"Cột","Text":"Văn bản","Write to display":"Ghi lên màn hình","Clear display":"Xóa màn hình",
"Brightness":"Độ sáng","Set brightness":"Đặt độ sáng","Invert":"Đảo màu","Normal":"Bình thường","Dim":"Giảm sáng",
"Scroll":"Cuộn","Stop":"Dừng","Left":"Trái","Right":"Phải","Diagonal left":"Chéo trái","Diagonal right":"Chéo phải",
"Use 1 to 168 printable ASCII characters for the OLED.":"Dùng 1 đến 168 ký tự ASCII in được cho OLED.",
"1-Wire thermometers":"Nhiệt kế 1-Wire","Read temperature":"Đọc nhiệt độ","No 1-Wire thermometers are attached.":"Không có nhiệt kế 1-Wire nào được gắn.",
"Voltage":"Điện áp","Read battery":"Đọc điện áp pin","Voltage only. The Dock indicator pins are left untouched.":"Chỉ đo điện áp. Các chân đèn báo trên Dock được giữ nguyên.",
"Address":"Địa chỉ","Confirm the peripheral operation first.":"Hãy xác nhận thao tác trên thiết bị.",
"Confirm":"Xác nhận","Relay":"Relay","Readings":"Kết quả đo","No readings yet.":"Chưa có kết quả đo.",
"Command in progress…":"Đang thực hiện…","Channel {0}":"Kênh {0}","No valid temperature sample.":"Không nhận được nhiệt độ hợp lệ.",
"Check your input.":"Hãy kiểm tra dữ liệu đã nhập.","Output":"Đầu ra","Display":"Màn hình","Channel {0} is {1}":"Kênh {0} đang {1}"
});
function numeric(min,max,value,step=1){
  const n=field("number",value);n.min=min;n.max=max;n.step=step;return n;
}
function addresses(low,high,start=low){
  return select(Array.from({length:high-low+1},(_,i)=>"0x"+(low+i).toString(16)), "0x"+start.toString(16));
}
async function peripheral(item,kind){
  const ports=await api("ports"), body=item.body;
  if(!body.isConnected)return;
  const refresh=btn(t("Refresh devices"),()=>peripheral(item,kind));
  if(kind==="webcam")return cameraView(item,ports,refresh);
  if(kind==="gps"||kind==="serial")return serialView(item,kind,ports,refresh);
  const shell=block("stack");
  body.replaceChildren(shell);
  const output=el("output","measurement",t("No readings yet."));
  output.setAttribute("aria-live","polite");
  const report=(value,error=false)=>{output.classList.toggle("error",error);output.textContent=value;if(output.isConnected)output.scrollIntoView({block:"nearest"});};
  const results=card(t("Readings"),output);
  let busy=false;
  function action(name,get,explanation="",style=""){
    return btn(t(name),async()=>{
      if(busy)return;
      const params=get();
      if(!params)return;
      if(explanation&&!await dialog(t(name),t(explanation),t("Confirm")))return;
      busy=true;report(t("Command in progress…"));
      try{
        const data=await api("expansion",{...params,kind,confirm:true});
        if(data.voltage!==undefined)report(fmt(data.voltage)+" V");
        else if(data.RELAY0)report([0,1].map(ch=>t("Channel {0} is {1}",ch,t(data["RELAY"+ch].toLowerCase()))).join(" · "));
        else report(t("Operation completed."));
      }catch(e){report(e.message,true);}
      finally{busy=false;}
    },style);
  }
  const warning="This changes a physical output. Check the load and wiring first.";
  const range=n=>{if(!n.reportValidity())throw Error(t("Check your input."));return n.valueAsNumber;};
  const intro=el("p","",t("Select the expansion attached to bus 0. No signal is sent until you choose an operation."));
  if(!ports.i2c&&kind!=="temperature"&&kind!=="power"){
    shell.append(card(t("Peripherals"),el("p","",t("I²C bus 0 is unavailable.")),refresh));return;
  }
  if(kind==="qwiic"){
    const grid=addresses(104,105,105), env=addresses(118,119,119);
    const title=t("Choose the attached module and address before sampling.");
    const load=async(mode,address)=>{
      if(busy)return;
      const warning=mode==="bme280"?" "+t("The BME280 may wake for a single measurement."):"";
      if(!await dialog(mode.toUpperCase()+" · "+address.value,title+warning,t("Confirm")))return;
      busy=true;report(t("Command in progress…"));
      try{
        const data=await api("expansion",{kind,mode,address:Number(address.value),confirm:true});
        if(data.pixels){
          const values=data.pixels,chart=block("thermal"),reading=el("output");
          const low=Math.min(...values),high=Math.max(...values);
          values.forEach((v,i)=>{
            const info=t("Pixel {0}, {1}",Math.floor(i/8)+1,i%8+1)+" · "+fmt(v)+" °C";
            const point=btn("",()=>{reading.textContent=info;});
            point.style.background="hsl("+(239-226*(v-low)/Math.max(.25,high-low))+" 78% 53%)";
            point.title=info;point.setAttribute("aria-label",info);point.onfocus=()=>{reading.textContent=info;};
            chart.append(point);
          });
          output.replaceChildren(details([[t("Minimum"),fmt(low)+" °C"],[t("Maximum"),fmt(high)+" °C"]]),chart,reading);
          reading.textContent=t("Select a cell to inspect its temperature.");
        }else output.replaceChildren(details([[t("Temperature"),fmt(data.celsius)+" °C"],[t("Relative humidity"),fmt(data.humidity)+" %"],[t("Pressure"),fmt(data.hPa)+" hPa"]]));
        output.scrollIntoView({block:"nearest"});
      }catch(e){report(e.message,true);}finally{busy=false;}
    };
    shell.append(el("p","",title),block("split",
      card("BME280",block("stack",label(t("I²C address"),env),btn(t("Read sensor"),()=>load("bme280",env),"primary"))),
      card("AMG8833",block("stack",label(t("I²C address"),grid),btn(t("Read thermal grid"),()=>load("amg8833",grid),"primary")))),results);
  }
  if(kind==="relay"){
    const address=addresses(32,39,39);
    const common=()=>({address:Number(address.value)});
    const controls=card(t("Relay"),block("stack",intro,label(t("I²C address"),address),
      block("bar",action("Read both relays",()=>({...common(),mode:"read"}),"","primary"),
      action("Initialize",()=>({...common(),mode:"init"}),"Initialize both relays in the off state."))));
    for(const ch of [0,1]){
      const set=state=>({...common(),mode:"set",channel:ch,state});
      controls.append(row(el("strong","",t("Channel {0}",ch)),action("Turn on",()=>set(1),warning),action("Turn off",()=>set(0),warning)));
    }
    shell.append(controls,results);
  }

  if(kind==="adc"){
    const address=addresses(72,73), ch=select([0,1,2,3],0);
    const read=()=>({mode:"read",address:Number(address.value),channel:Number(ch.value)});
    shell.append(card(t("ADC Expansion"),block("stack",el("p","",t("Check the switch and select the I²C address printed on the board.")),
      block("split",label(t("I²C address"),address),label(t("Channel"),ch)),
      action("Read voltage",read,"","primary"))),results,adcMonitor(item,address));
  }
  if(kind==="power"){
    if(ports.carrier){
      await loadDockAssets();
      if(["power","power-2"].includes(ports.carrier))shell.append(batteryPanel(ports.carrier,request=>api("control",{...request,dock:ports.carrier})));
      else shell.append(card(t("Connected Dock"),el("p","",t("Switch to a Power Dock in GPIO Tool to use its battery indicator.")),btn(t("Open GPIO Tool"),()=>openApp("gpio"))));
    }
    if(ports.carrier==="power")return;
    if(!ports.i2c){shell.append(card("Power Dock 2",el("p","",t("I²C bus 0 is unavailable."))));return;}
    shell.append(card("Power Dock 2",block("stack",el("p","",t("Voltage only. The Dock indicator pins are left untouched.")),
      action("Read battery",()=>({mode:"read"}),"","primary"))),results);
  }
  if(kind==="servo"){
    const ch=select(Array.from({length:16},(_,i)=>i),0), hz=numeric(24,1526,50),duty=numeric(0,100,0,.01),delay=numeric(0,100,0,.01);
    shell.append(card("PWM Expansion · 0x5a",block("stack",el("p","",t("All 16 channels use the same frequency. Initialization clears the outputs.")),
      block("split",label(t("Channel"),ch),label(t("Frequency (Hz)"),hz),label(t("Duty cycle (%)"),duty),label(t("Delay (%)"),delay)),
      block("bar",action("Apply output",()=>({mode:"set",channel:Number(ch.value),hz:range(hz),duty:range(duty),delay:range(delay)}),warning,"primary"),
      action("Initialize",()=>({mode:"init"}),warning),action("Sleep",()=>({mode:"sleep"}),warning)))),results);
  }
  if(kind==="oled"){
    const line=numeric(0,7,0), col=numeric(0,20,0), text=field("text"),bright=numeric(0,255,160);
    text.maxLength=168;text.placeholder="OmegaPI";
    const scroll=select(["Left","Right","Diagonal left","Diagonal right","Stop"],"Stop");
    const dir=["left","right","diagonal-left","diagonal-right","stop"];
    const screen=block("stack",intro,block("bar",action("Initialize",()=>({mode:"init"}),warning),
      action("Clear display",()=>({mode:"clear"}),warning)),
      label(t("Text"),text),block("split",label(t("Row"),line),label(t("Column"),col)),
      action("Write to display",()=>({mode:"write",text:text.value,row:range(line),column:range(col)}),"","primary"));
    const options=block("stack",label(t("Brightness"),bright),action("Set brightness",()=>({mode:"brightness",value:range(bright)})),
      block("bar",action("Invert",()=>({mode:"invert",state:1})),action("Normal",()=>({mode:"invert",state:0})),
        action("Turn on",()=>({mode:"power",state:1})),action("Turn off",()=>({mode:"power",state:0}))),
      label(t("Scroll"),scroll),action("Apply changes",()=>({mode:"scroll",direction:dir[scroll.selectedIndex]})));
    shell.append(block("split",card("OLED · 0x3c",screen),card(t("Display"),options)),results);
  }
  if(kind==="temperature"){
    const names=ports.thermometers;
    const sensors=card(t("1-Wire thermometers"),refresh);
    if(ports.w1){
      const warning=t("Select a free pin wired to a powered sensor with a pull-up to 3.3 V. Check the Dock pinout first.");
      const gpio=card(t("GPIO bus"));
      if(ports.w1==="off"&&ports.w1pins?.length){
        const pin=select(ports.w1pins,14);
        gpio.append(block("stack",el("p","",warning),row(label(t("Data pin"),pin),btn(t("Attach bus"),async()=>{
          if(!await dialog(t("Attach bus")+" · GPIO"+pin.value,warning,t("Confirm")))return;
          await api("control",{kind:"w1",dock:ports.carrier,mode:"attach",pin:Number(pin.value),confirm:true});
          await peripheral(item,kind);
        },"primary"))));
      }else if(ports.w1==="off")gpio.append(el("p","",t("No general GPIOs are available.")));
      else gpio.append(block("stack",row(el("strong","","GPIO"+ports.w1),btn(t("Release bus"),async()=>{
        if(!await dialog(t("Disconnect this 1-Wire bus?"),t("This releases GPIO{0} and stops sampling its sensors.",ports.w1),t("Release bus")))return;
        await api("control",{kind:"w1",dock:ports.carrier,mode:"off",confirm:true});
        await peripheral(item,kind);
      })),el("small","",t("Allow a few seconds for discovery, then refresh devices."))));
      shell.append(gpio);
    }
    if(!names.length)sensors.append(el("p","",t("No 1-Wire thermometers are attached.")));
    for(const sensor of names){
      const value=el("output","","—");
      sensors.append(row(el("strong","",sensor),value,btn(t("Read temperature"),async()=>{
        const data=await api("temperature",{sensor});value.textContent=fmt(data.celsius)+" °C";
      })));
    }
    shell.append(sensors);
  }
}
Object.assign(vi,{
"Connect a USB webcam with MJPEG support, then refresh.":"Cắm webcam USB hỗ trợ MJPEG rồi cập nhật thiết bị.",
"Take photo":"Chụp ảnh","Live view":"Xem trực tiếp","Stop preview":"Dừng xem","Download photo":"Tải ảnh xuống",
"USB camera":"Camera USB","The preview stops when you switch apps. Nothing is saved on the board.":"Xem trực tiếp dừng khi chuyển ứng dụng. Ảnh không được lưu trên bo.",
"Photo resolution":"Độ phân giải ảnh","Board default":"Mặc định của bo",
"Choose a listed camera resolution.":"Chọn độ phân giải có trong danh sách.",
"One frame at a time.":"Tải từng khung hình.","Camera timed out.":"Camera phản hồi quá chậm.","Camera is busy.":"Camera đang bận.",
"Check the camera connection and MJPEG support.":"Kiểm tra kết nối camera và khả năng hỗ trợ MJPEG.",
"Connect the GPS Expansion to USB.":"Cắm bo GPS vào USB.","Read fix":"Đọc vị trí",
"No satellite fix yet. Try again with a clear view of the sky.":"Chưa định vị được. Hãy thử lại ở nơi thoáng trời.",
"Latitude":"Vĩ độ","Longitude":"Kinh độ","Satellites":"Vệ tinh","Altitude":"Độ cao","Serial port":"Cổng nối tiếp",
"Read sample":"Đọc mẫu","Baud rate":"Tốc độ baud","No serial data received.":"Chưa nhận được dữ liệu nối tiếp.",
"Only read a port that is free. A sample consumes data that another reader may need.":"Chỉ đọc cổng đang trống. Dữ liệu mẫu đã đọc sẽ không còn cho ứng dụng khác.",
"GPS data stays on your local network.":"Dữ liệu GPS chỉ ở trong mạng nội bộ.",
"Start preview":"Bắt đầu xem","Capture in progress…":"Đang chụp ảnh…","Serial sample":"Mẫu dữ liệu nối tiếp"
});
Object.assign(vi,{
"Time-lapse":"Chụp định kỳ","Seconds between shots":"Số giây giữa các ảnh","Photos":"Số ảnh","Start time-lapse":"Bắt đầu chụp","Stop time-lapse":"Dừng chụp",
"Save photos to the SD card?":"Lưu ảnh vào thẻ SD?","Saved {0} of {1} in {2}":"Đã lưu {0}/{1} ảnh trong {2}",
"Open Files & Editor":"Mở Tệp và soạn thảo","Time-lapse requires a Persistent card.":"Chụp định kỳ cần thẻ SD lưu dữ liệu.",
"Leave 32 MiB free on the board.":"Hãy để trống ít nhất 32 MiB trên bo.",
"Save up to {0} photos in Files & Editor. Keep this app in the foreground.":"Lưu tối đa {0} ảnh trong Tệp và soạn thảo. Giữ ứng dụng này ở phía trước.",
"Live images stay in your browser. Time-lapse saves JPEG files in your workspace. Both stop when you leave this app.":"Ảnh trực tiếp chỉ ở trên trình duyệt. Chụp định kỳ lưu tệp JPEG vào thư mục làm việc. Cả hai dừng khi bạn rời ứng dụng."
});
function cameraView(item,ports,refresh){
  if(!ports.camera){
    item.body.replaceChildren(card(t("USB camera"),el("p","",t("Connect a USB webcam with MJPEG support, then refresh.")),refresh));return;
  }
  let url="",active="",timer,busy=false,closed=false,sequence=null;
  const frame=el("img","preview");frame.alt=t("USB camera");frame.hidden=true;
  const state=el("p","",""),save=el("a","",t("Download photo")),progress=el("p");
  state.setAttribute("role","status");progress.setAttribute("role","status");
  save.download="omega.jpg";save.hidden=true;
  const interval=numeric(2,3600,10), count=numeric(2,120,12);
  const resolution=select(["Board default","320x240","640x480","800x600","1280x720"],"Board default");
  resolution.setAttribute("aria-label",t("Photo resolution"));
  function controls(){
    single.disabled=busy||!!active;
    resolution.disabled=busy||!!active;
    play.disabled=active==="series"||(!active&&busy);
    play.textContent=active==="live"?t("Stop preview"):t("Live view");
    lapse.disabled=active==="live"||(!active&&busy);
    lapse.textContent=active==="series"?t("Stop time-lapse"):t("Start time-lapse");
    interval.disabled=count.disabled=active==="series";
  }
  const stop=()=>{active="";clearTimeout(timer);controls();};
  const capture=async()=>{
    if(busy||closed)return;
    const series=active==="series"?sequence:null;
    busy=true;controls();
    if(!url)state.textContent=t("Capture in progress…");
    try{
      const options=series?{series:series.path,frame:series.saved+1}:{};
      if(resolution.selectedIndex>0)options.resolution=resolution.value;
      const image=await api("camera",{confirm:true,...options},true);
      if(closed)return;
      if(url)URL.revokeObjectURL(url);
      url=URL.createObjectURL(image);frame.src=url;save.href=url;
      frame.hidden=save.hidden=false;state.textContent=size(image.size);
      if(series){
        series.saved++;
        progress.textContent=t("Saved {0} of {1} in {2}",series.saved,series.count,series.path);
        if(series.saved>=series.count)stop();
      }
    }catch(e){stop();state.textContent=e.message;}
    finally{busy=false;controls();}
    if(active&&!closed)timer=setTimeout(capture,series?series.interval:600);
  };
  const single=btn(t("Take photo"),capture,"primary");
  const play=btn(t("Live view"),()=>{
    if(active){stop();return;}
    if(busy)return;
    active="live";capture();
  });
  const lapse=btn(t("Start time-lapse"),async()=>{
    if(active){stop();return;}
    if(busy||!interval.reportValidity()||!count.reportValidity())return;
    if(!await dialog(t("Save photos to the SD card?"),t("Save up to {0} photos in Files & Editor. Keep this app in the foreground.",count.value),t("Confirm")))return;
    const path="timelapse-"+Date.now();
    busy=true;controls();
    try{await api("mkdir",{path});}
    finally{busy=false;controls();}
    if(closed||document.hidden||item.view.hidden)return;
    sequence={saved:0,path,count:count.valueAsNumber,interval:interval.valueAsNumber*1000};
    active="series";capture();
  });
  const hide=()=>{if(document.hidden||item.view.hidden)stop();};
  document.addEventListener("visibilitychange",hide);
  item.blur=stop;
  item.cleanup=()=>{closed=true;stop();document.removeEventListener("visibilitychange",hide);if(url)URL.revokeObjectURL(url);};
  const panel=block("stack",block("split",label(t("Seconds between shots"),interval),label(t("Photos"),count)),
    block("bar",lapse,btn(t("Open Files & Editor"),()=>openApp("editor"))),progress);
  item.body.replaceChildren(block("",card(t("USB camera"),block("stack",
    el("p","",t("Live images stay in your browser. Time-lapse saves JPEG files in your workspace. Both stop when you leave this app.")),
    label(t("Photo resolution"),resolution),block("bar",single,play,save),state,frame)),card(t("Time-lapse"),ports.persistent?panel:el("p","",t("Time-lapse requires a Persistent card.")))));
}

function serialView(item,kind,ports,refresh){
  const gps=kind==="gps";
  if(gps&&!ports.gps){
    item.body.replaceChildren(card("GPS",el("p","",t("Connect the GPS Expansion to USB.")),refresh));return;
  }
  const form=block("stack",el("p","",gps?t("GPS data stays on your local network."):t("Only read a port that is free. A sample consumes data that another reader may need.")));
  const baud=select([1200,2400,4800,9600,19200,38400,57600,115200,230400],9600);
  const uart1=ports.carrier==="arduino-2"?"UART1 · Arduino Dock":"UART1";
  const available=[...(ports.dock?[uart1]:[]),...(ports.uart2===false?[]:["UART2"])];
  if(!gps&&!available.length){
    item.body.replaceChildren(card(t("Serial monitor"),el("p","",t("Select UART mode in PWM Control, then refresh.")),refresh));return;
  }
  const port=select(available,available[0]);
  if(!gps)form.append(label(t("Serial port"),port));
  form.append(label(t("Baud rate"),baud));
  const data=block("stack");
  const read=btn(gps?t("Read fix"):t("Read sample"),async()=>{
    const params={port:gps?"gps":port.value==="UART2"?"uart2":"dock",baud:Number(baud.value),confirm:true};
    data.replaceChildren(el("p","",t("Loading…")));
    try{
      const sample=await api("serial",params);
      if(gps){
        if(!sample.signal){data.replaceChildren(el("p","",t("No satellite fix yet. Try again with a clear view of the sky.")));return;}
        const rows=[[t("Latitude"),sample.latitude],[t("Longitude"),sample.longitude]];
        if(sample.altitude!=null)rows.push([t("Altitude"),sample.altitude+" m"]);
        if(sample.speed!=null)rows.push([t("Speed"),sample.speed+" km/h"]);
        if(sample.course!=null)rows.push([t("Course"),sample.course+"°"]);
        if(sample.satellites!=null)rows.push([t("Satellites"),sample.satellites]);
        if(sample.utc)rows.push(["UTC",sample.utc]);
        data.replaceChildren(details(rows));
      }else data.replaceChildren(el("pre","sample",sample.text||t("No serial data received.")));
    }catch(e){data.replaceChildren(el("p","error",e.message));}
  },"primary");
  form.append(read,data);
  item.body.replaceChildren(card(gps?"GPS":t("Serial monitor"),form));
}
Object.assign(vi,{
"Four-channel history":"Biểu đồ bốn kênh","Start monitoring":"Bắt đầu đo","Stop monitoring":"Dừng đo","Clear readings":"Xóa mẫu đo","Samples":"Số mẫu","Download CSV":"Tải CSV",
"Read A0–A3 from the selected ADC until you stop or leave the app.":"Đo A0–A3 trên bộ ADC đã chọn đến khi bạn dừng hoặc rời ứng dụng.",
"Last {0} samples":"{0} mẫu gần nhất","Voltage in volts":"Điện áp (V)"
});
function adcMonitor(item, address){
  let timer,active=false,pending=false,closed=false;
  const history=[],colors=["#5e3ed5","#b84314","#087e6f","#bd326f"];
  const plot=el("canvas","adc-plot"),caption=el("p"),range=select([10,20,30],20),rows=block("bar");
  plot.width=800;plot.height=312;plot.setAttribute("aria-label",t("Voltage in volts"));
  const draw=()=>{
    const ctx=plot.getContext("2d"),samples=history.slice(-Number(range.value));
    ctx.clearRect(0,0,800,312);rows.replaceChildren();
    plot.hidden=csv.disabled=clear.disabled=caption.hidden=!samples.length;
    if(!samples.length)return;
    const all=samples.flatMap(s=>s.volts);
    const bottom=Math.min(0,Math.floor(Math.min(...all))),top=Math.max(1,Math.ceil(Math.max(...all)));
    const y=v=>278-(v-bottom)/(top-bottom)*246;
    ctx.font="23px system-ui";ctx.textBaseline="middle";ctx.fillStyle="#5e5874";ctx.lineWidth=1;
    for(let i=0;i<5;i++){
      const n=bottom+(top-bottom)*i/4;
      ctx.fillText(fmt(n),0,y(n));ctx.strokeStyle="#d5d3e5";
      ctx.beginPath();ctx.moveTo(86,y(n));ctx.lineTo(780,y(n));ctx.stroke();
    }
    colors.forEach((color,channel)=>{
      const label=el("strong","","A"+channel+" · "+fmt(samples.at(-1).volts[channel])+" V");
      label.style.color=color;rows.append(label);
      ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=4;
      samples.forEach(({volts},i)=>{
        const x=86+694*i/(Number(range.value)-1);
        ctx.lineTo(x,y(volts[channel]));ctx.fillStyle=color;
        ctx.fillRect(x-4,y(volts[channel])-4,8,8);
      });
      ctx.stroke();
    });
    caption.textContent=t("Last {0} samples",samples.length)+" · "+samples[0].time.slice(11,19)+"–"+samples.at(-1).time.slice(11,19)+" UTC";
  };
  const stop=()=>{active=false;clearTimeout(timer);address.disabled=pending;record.textContent=t("Start monitoring");};
  const sample=async()=>{
    if(!active||pending||closed)return;
    pending=true;
    try{
      const {volts}=await api("expansion",{kind:"adc",mode:"sample",address:Number(address.value),confirm:true});
      if(!active||closed)return;
      if(volts?.length!==4||!volts.every(Number.isFinite))throw Error(t("Check the expansion, its I²C address and the connection to the board."));
      history.push({time:new Date().toISOString(),volts});if(history.length>30)history.shift();draw();
    }catch(e){stop();notice(e.message);}
    finally{pending=false;address.disabled=active;}
    if(active)timer=setTimeout(sample,1200);
  };
  const record=btn(t("Start monitoring"),()=>{
    if(active){stop();return;}
    if(pending)return;
    active=true;address.disabled=true;record.textContent=t("Stop monitoring");sample();
  },"primary");
  const clear=btn(t("Clear readings"),()=>{history.length=0;draw();});
  const csv=btn(t("Download CSV"),()=>{
    const lines=history.map(s=>[s.time,...s.volts].join(","));
    const link=el("a");link.download="omega-adc.csv";
    link.href=URL.createObjectURL(new Blob(["UTC,A0_V,A1_V,A2_V,A3_V\n"+lines.join("\n")+"\n"],{type:"text/csv"}));
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000);
  });
  const hide=()=>{if(document.hidden)stop();};
  item.blur=stop;item.cleanup=()=>{closed=true;stop();document.removeEventListener("visibilitychange",hide);};
  document.addEventListener("visibilitychange",hide);range.onchange=draw;address.onchange=()=>{stop();history.length=0;draw();};draw();
  return card(t("Four-channel history"),block("stack",el("p","",t("Read A0–A3 from the selected ADC until you stop or leave the app.")),row(label(t("Samples"),range),record),rows,plot,caption,block("bar",clear,csv)));
}
