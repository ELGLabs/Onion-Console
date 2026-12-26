// SPDX-License-Identifier: AGPL-3.0-only
"use strict";
// Interface strings only. Never translate text coming from the device or editor.
const vi={
"Router signal":"Tín hiệu bộ định tuyến","Weak signal. Check the antenna and move the Omega closer to the router.":"Tín hiệu yếu. Kiểm tra ăng-ten và đưa Omega đến gần bộ định tuyến.",
"Enabled":"Đang bật","Disabled":"Đã tắt","Hide network name":"Ẩn tên mạng",
"Leave the password empty to keep it when the name stays the same.":"Nếu không đổi tên mạng, để trống mật khẩu để giữ mật khẩu hiện tại.",
"Network names can use up to 32 UTF-8 bytes.":"Tên mạng tối đa 32 byte UTF-8.",
"Webcam":"Camera USB","Board operation failed. Check the device and pin mode.":"Thao tác thất bại. Kiểm tra thiết bị và chế độ chân.",
"Close app":"Đóng ứng dụng","Could not load this app. Try again.":"Không thể tải ứng dụng. Hãy thử lại.",
"OLED Control":"Màn hình OLED","Relay Control":"Điều khiển relay","PWM Expansion":"Bo PWM","Sensor Monitor":"Cảm biến ADC",
"Allow site storage to remember this setting.":"Cho phép lưu dữ liệu trang web để ghi nhớ cài đặt này.",
"Changing uart2 also changes GPIO20 and GPIO21. Release occupied channels first.":"Đổi uart2 cũng thay đổi GPIO20 và GPIO21. Hãy nhả các kênh đang dùng trước.",
"Skip to content":"Đến nội dung","Username":"Tên đăng nhập","Password":"Mật khẩu","Sign in":"Đăng nhập","First time here?":"Lần đầu sử dụng?",
"Set a new root password over USB serial or SSH, then sign in here.":"Đặt mật khẩu root mới qua USB serial hoặc SSH, rồi đăng nhập tại đây.",
"Source":"Mã nguồn","Sign out":"Đăng xuất","Stay connected to the Omega Wi-Fi even without Internet.":"Giữ kết nối Wi-Fi của Omega ngay cả khi không có Internet.",
"Retry connection":"Kết nối lại","Open apps":"Ứng dụng đang mở","Applications":"Ứng dụng","Manage apps":"Quản lý ứng dụng",
"Home":"Trang chính","Terminal":"Terminal","Files & Editor":"Tệp và soạn thảo","GPIO Tool":"Chân GPIO","PWM Control":"Tín hiệu PWM",
"System":"Hệ thống","Settings":"Cài đặt","Calculator":"Máy tính","Resistor Calculator":"Tính điện trở","Cancel":"Hủy","Continue":"Tiếp tục",
"Close":"Đóng","Loading…":"Đang tải…","Try again":"Thử lại","Close this app?":"Đóng ứng dụng này?","Save layout":"Lưu bố cục",
"Choose the apps shown on this browser’s home screen.":"Chọn ứng dụng hiện trên trang chính của trình duyệt này.",
"Persistent SD":"Lưu trên thẻ SD","Temporary RAM":"Chạy trong RAM","Access point":"Điểm phát","Sign out?":"Đăng xuất?",
"Open terminals and unsaved changes will be lost.":"Các phiên Terminal sẽ đóng và thay đổi chưa lưu sẽ mất.",
"Cannot reach the board to sign out. Try again.":"Không thể kết nối với bo để đăng xuất. Hãy thử lại.",
"Session expired. Sign in again.":"Phiên đã hết hạn. Vui lòng đăng nhập lại.","Connected to the Omega.":"Đã kết nối với Omega.",
"Could not load terminal files.":"Không tải được Terminal.","Connecting…":"Đang kết nối…","Connected":"Đã kết nối",
"Closing the terminal ends this login.":"Đóng Terminal sẽ kết thúc phiên đăng nhập này.",
"Session expired":"Phiên đã hết hạn","Signed out":"Đã đăng xuất","Disconnected. Check Wi-Fi and reconnect.":"Mất kết nối. Hãy kiểm tra Wi-Fi và kết nối lại.",
"Reconnect":"Kết nối lại","Sign in again at the Debian login prompt. Type exit to end the session.":"Đăng nhập tại dấu nhắc Debian. Gõ exit để kết thúc phiên.",
"Files over 1 MiB need SFTP.":"Dùng SFTP cho tệp lớn hơn 1 MiB.","File contents":"Nội dung tệp","Save file":"Lưu tệp",
"You have unsaved changes.":"Bạn có thay đổi chưa lưu.","Saved. Newer edits are still unsaved.":"Đã lưu. Thay đổi mới hơn chưa được lưu.",
"File saved.":"Đã lưu tệp.","Files":"Tệp","Discard changes?":"Bỏ thay đổi?","Discard":"Bỏ thay đổi","New folder":"Thư mục mới","Create a folder":"Tạo thư mục",
"Create folder":"Tạo thư mục","Folder name":"Tên thư mục","New file":"Tệp mới","Create a file":"Tạo tệp","UTF-8 text up to 256 KiB.":"Văn bản UTF-8 tối đa 256 KiB.",
"Open editor":"Mở trình soạn thảo","File name":"Tên tệp","Upload":"Tải lên","Refresh":"Làm mới","Upload or download up to 1 MiB per file. Use SFTP for larger transfers.":"Tải lên hoặc xuống tối đa 1 MiB mỗi tệp. Dùng SFTP cho tệp lớn hơn.",
"Parent folder":"Thư mục cha","Folder":"Thư mục","Download":"Tải xuống","Rename":"Đổi tên","Rename file":"Đổi tên tệp","New name":"Tên mới",
"Delete":"Xóa","Delete {0}?":"Xóa {0}?","This cannot be undone. Only empty folders can be removed.":"Không thể hoàn tác. Chỉ có thể xóa thư mục trống.",
"This folder is empty.":"Thư mục này trống.","Board":"Bo mạch","Hostname":"Tên máy","Kernel":"Nhân Linux","Uptime":"Thời gian chạy",
"Load average (1 min)":"Tải trung bình (1 phút)","Root":"Phân vùng gốc","Time zone":"Múi giờ","Peripherals":"Thiết bị ngoại vi","Present":"Có sẵn",
"Unavailable":"Không có","Persistent storage":"Lưu trữ lâu dài","Changes reset at reboot":"Thay đổi sẽ mất khi khởi động lại",
"Memory":"Bộ nhớ RAM","Root storage":"Dung lượng phân vùng gốc","{0} used of {1}":"Đã dùng {0} trên {1}",
"Saved. Tap Apply changes to use the new settings.":"Đã lưu. Nhấn Áp dụng để dùng cài đặt mới.","On via Wi-Fi":"Đang chia sẻ qua Wi-Fi","Local only":"Chỉ mạng nội bộ",
"Off":"Tắt","Current connections":"Kết nối hiện tại","Local access point":"Điểm phát nội bộ","Router":"Bộ định tuyến","Not connected":"Chưa kết nối",
"Internet sharing":"Chia sẻ Internet","Stopped":"Đã dừng","Ready to apply":"Sẵn sàng áp dụng","Apply saved networks":"Áp dụng mạng đã lưu",
"Saved changes are waiting. Apply them to restart Wi-Fi and reconnect.":"Thay đổi đã lưu đang chờ. Nhấn Áp dụng để khởi động lại Wi-Fi và kết nối lại.",
"When the Omega joins a router, it shares the connection on its own Wi-Fi. Applying settings restarts Wi-Fi.":"Omega chia sẻ kết nối của bộ định tuyến qua Wi-Fi riêng. Khi áp dụng, Wi-Fi sẽ khởi động lại.",
"Use a Persistent card to save profiles. For this RAM session, use omega wifi in Terminal.":"Dùng thẻ Persistent để lưu mạng. Trong phiên RAM này, dùng omega wifi ở Terminal.",
"Refresh status":"Cập nhật trạng thái","Apply changes":"Áp dụng","Restart Wi-Fi?":"Khởi động lại Wi-Fi?","Restart Wi-Fi":"Khởi động lại Wi-Fi",
"Save your work first. This closes the console and SSH. The Omega will try saved routers, then bring back its access point on the same channel. Reconnect to {0} when it appears.":"Hãy lưu công việc trước. Web và SSH sẽ đóng. Omega sẽ thử các mạng đã lưu rồi phát lại Wi-Fi trên cùng kênh. Kết nối lại với {0} khi mạng xuất hiện.",
"the board":"bo mạch","Reconnect to {0} and sign in again.":"Kết nối lại với {0} và đăng nhập lại.",

"Network name (SSID)":"Tên mạng (SSID)","WPA2 passphrase":"Mật khẩu WPA2","Channel when offline":"Kênh khi ngoại tuyến","Save access point":"Lưu điểm phát",
"Save network":"Lưu mạng","2.4 GHz · WPA2 Personal · 8–63 characters":"2,4 GHz · WPA2 cá nhân · 8–63 ký tự",
"Save first, then tap Apply changes to restart Wi-Fi.":"Lưu trước, sau đó nhấn Áp dụng để khởi động lại Wi-Fi.",
"Scan networks":"Quét mạng","Scanning 2.4 GHz networks…":"Đang quét mạng 2,4 GHz…","{0} networks found on 2.4 GHz.":"Tìm thấy {0} mạng 2,4 GHz.",
"1 network found on 2.4 GHz.":"Tìm thấy 1 mạng 2,4 GHz.","No networks found on channels 1–11. Scan again or enter a name manually.":"Không thấy mạng ở các kênh 1–11. Quét lại hoặc nhập tên mạng.",
"Choose":"Chọn","Unsupported":"Không hỗ trợ","Saved routers":"Mạng đã lưu","The Omega tries networks in order. The access point uses the connected router’s channel.":"Omega thử các mạng theo thứ tự và phát Wi-Fi trên cùng kênh với bộ định tuyến.",
"Move up":"Lên","Move down":"Xuống","Edit":"Sửa","Remove":"Xóa","Forget {0}?":"Quên {0}?","This removes the saved profile.":"Thao tác này xóa cấu hình đã lưu.",
"Forget network":"Quên mạng","No saved routers.":"Chưa có mạng nào được lưu.","Nearby networks":"Mạng xung quanh","Join a router":"Kết nối với bộ định tuyến",
"System LED":"Đèn LED hệ thống","on":"Bật","off":"Tắt","heartbeat":"Nhịp tim","timer":"Nhấp nháy","LED set to {0}.":"Đã chuyển LED sang chế độ {0}.",
"General GPIOs":"Chân GPIO","Only the eight general pins are listed. Check the circuit before driving a pin.":"Danh sách gồm 8 chân đa dụng. Kiểm tra mạch trước khi xuất tín hiệu.",
"Read":"Đọc","Input":"Đầu vào","High":"Cao","Low":"Thấp","Release":"Nhả","unclaimed":"Chưa dùng","in":"Đầu vào","out":"Đầu ra",
"Drive GPIO{0} {1}?":"Đặt GPIO{0} mức {1}?","Only continue if the connected circuit permits this output.":"Chỉ tiếp tục khi mạch đã kết nối cho phép mức này.","Set output":"Đặt đầu ra",
"Pin multiplexing":"Chức năng chân","Function":"Chức năng","Switch":"Chuyển","Switch {0} to {1}?":"Chuyển {0} sang {1}?","This changes the function of the physical pins.":"Thao tác này thay đổi chức năng của các chân trên bo.","Switch pins":"Chuyển chân",
"Enable PWM on GPIO{0}?":"Bật PWM trên GPIO{0}?","Enable PWM":"Bật PWM","PWM{0} updated.":"Đã cập nhật PWM{0}.","Frequency (Hz)":"Tần số (Hz)","Duty cycle (%)":"Chu kỳ hoạt động (%)","Enable":"Bật","Disable":"Tắt",
"Reset the ATmega328P?":"Khởi động lại ATmega328P?","This interrupts the sketch. Neither operation writes program memory.":"Chương trình Arduino sẽ bị ngắt. Bộ nhớ chương trình được giữ nguyên.",
"Read signature":"Đọc mã chip","Reset Dock":"Khởi động lại Dock","Reset complete.":"Đã khởi động lại.","UART1 available":"UART1 có sẵn","UART1 unavailable":"Không có UART1",
"A signature read uses the Dock ISP pins and resets the microcontroller. The expected chip signature is 0x1e950f.":"Đọc mã chip sử dụng các chân ISP trên Dock và khởi động lại vi điều khiển. Mã chip dự kiến là 0x1e950f.",
"Serial monitor":"Theo dõi cổng nối tiếp","Open Terminal and select the sketch baud rate. Press Ctrl+A, then Ctrl+X to exit picocom.":"Mở Terminal và chọn tốc độ baud tương ứng. Nhấn Ctrl+A, sau đó Ctrl+X để thoát picocom.",
"Open Terminal":"Mở Terminal","Setup":"Thiết lập","Configure your Omega from its local network. Keep the serial cable connected when changing Wi-Fi.":"Cấu hình Omega từ mạng nội bộ. Giữ cáp nối tiếp khi thay đổi Wi-Fi.",
"1. Debian password":"1. Mật khẩu Debian","Signed in":"Đã đăng nhập","2. Access point and router":"2. Điểm phát và bộ định tuyến","Set up Wi-Fi":"Thiết lập Wi-Fi",
"3. Storage and devices":"3. Lưu trữ và thiết bị","Check system":"Xem hệ thống","Change your password":"Đổi mật khẩu",
"Run passwd in Terminal. This also updates SSH and console access and ends existing web sessions.":"Chạy passwd trong Terminal. Mật khẩu SSH và web cũng thay đổi, các phiên web đang mở sẽ kết thúc.",
"About":"Thông tin","Web address":"Địa chỉ web","Workspace":"Thư mục làm việc","Certificate fingerprint":"Vân tay chứng chỉ","Updates":"Cập nhật",
"Install a matching OmegaPI console package. OpenWrt firmware is incompatible.":"Cài gói OmegaPI Console tương thích. Firmware OpenWrt không dùng được trên Debian.",
"Black":"Đen","Brown":"Nâu","Red":"Đỏ","Orange":"Cam","Yellow":"Vàng","Green":"Xanh lá","Blue":"Xanh dương","Violet":"Tím","Gray":"Xám","White":"Trắng","Gold":"Vàng kim","Silver":"Bạc",
"First digit":"Chữ số đầu","Second digit":"Chữ số thứ hai","Multiplier":"Hệ số nhân","Tolerance":"Sai số",

"Stay on the Omega Wi-Fi even without Internet. Check the certificate at https://192.168.3.1/ and try again.":"Giữ kết nối Wi-Fi Omega ngay cả khi không có Internet. Kiểm tra chứng chỉ tại https://192.168.3.1/ rồi thử lại.",
"Board response timed out.":"Bo phản hồi quá chậm.","Connection to the board was interrupted.":"Kết nối tới bo bị gián đoạn.",
"Check whether the last action completed before repeating it.":"Kiểm tra kết quả trước khi lặp lại thao tác.",
"Wait a minute before signing in again.":"Chờ một phút rồi đăng nhập lại.",
"Sign in with the current root password. Change the initial password over SSH or UART first.":"Dùng mật khẩu root hiện tại. Hãy đổi mật khẩu ban đầu qua SSH hoặc UART trước.",
"Sign in to continue.":"Đăng nhập để tiếp tục.","A file with this name already exists.":"Đã có tệp cùng tên.","File or device unavailable.":"Tệp hoặc thiết bị không khả dụng.",
"Cannot open this item. Check permissions or whether the folder is empty.":"Không thể mở mục này. Kiểm tra quyền truy cập và thư mục.",
"Wi-Fi is busy. Wait for the current operation to finish.":"Wi-Fi đang bận. Hãy đợi thao tác hiện tại hoàn tất.",
"Invalid pin, channel or value":"Chân, kênh hoặc giá trị không hợp lệ","File changed. Reopen it before saving.":"Tệp đã thay đổi. Hãy mở lại trước khi lưu.",
"Save an access point on a Persistent card first.":"Hãy lưu điểm phát vào thẻ Persistent trước.",
"Wi-Fi scan timed out. Try again in a few seconds.":"Quét mạng hết thời gian. Thử lại sau vài giây.",
"Operation failed. Check the board log.":"Thao tác thất bại. Xem nhật ký trên bo.",
"Discard unsaved changes and close open terminals to switch languages?":"Bỏ thay đổi chưa lưu và đóng các phiên Terminal để đổi ngôn ngữ?",
"Switch language":"Đổi ngôn ngữ","Language":"Ngôn ngữ","ch":"kênh","System LED and pins":"Đèn LED và chân cắm",
"Pin functions":"Chức năng chân","Arduino Dock UART":"UART của Arduino Dock","SD card":"Thẻ SD","high":"cao","low":"thấp",
"Use UART2 or PWM on GPIO20/21. Changing the mux affects the whole group.":"Chọn UART2 hoặc PWM trên GPIO20/21. Thay đổi này áp dụng cho cả nhóm.",
"Request failed (HTTP {0}).":"Yêu cầu thất bại (HTTP {0})."
};
function preference(key,fallback){
  try{return localStorage.getItem(key)||fallback;}catch{return fallback;}
}
function remember(key,value){
  try{localStorage.setItem(key,value);return true;}catch{return false;}
}
const lang=preference("omega.locale",navigator.language).toLowerCase().startsWith("vi")?"vi":"en";
function t(key,...args){
  const text=lang==="vi"&&Object.hasOwn(vi,key)?vi[key]:key;
  return args.length?text.replace(/\{(\d+)\}/g,(_,n)=>String(args[+n])):text;
}
document.documentElement.lang=lang;
for(const n of document.querySelectorAll("[data-i18n]"))n.textContent=t(n.textContent);
for(const n of document.querySelectorAll("[aria-label]"))n.setAttribute("aria-label",t(n.getAttribute("aria-label")));
