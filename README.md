# Tụ Họp — Nhắn tin & Gọi thoại/video nội bộ cho bạn bè

Ứng dụng web nhắn tin thời gian thực gọn nhẹ, hỗ trợ **chat 1-1, chat nhóm, gọi thoại/video và chia sẻ màn hình** (WebRTC), chạy trực tiếp bằng Node.js + Express + Socket.IO + SQLite tích hợp sẵn (`node:sqlite`, không cần cài database ngoài).

## Tính năng chính

- **Đăng ký / Đăng nhập & Phân quyền Admin**
  - Tài khoản đăng ký đầu tiên tự động trở thành **Admin**.
  - Admin có thể cấp/hạ quyền Admin, **đổi tên hiển thị & tên đăng nhập**, khóa/mở khóa tài khoản, đặt lại mật khẩu, xóa tài khoản thành viên và xóa nhóm chat.
- **Nhắn tin 1-1 & Nhóm chat**
  - Tự động tham gia **Phòng Chung** ngay khi đăng ký.
  - Tạo nhóm mới, đổi tên nhóm, thêm/mời thành viên ra khỏi nhóm, rời nhóm, **xóa nhóm (Trưởng nhóm & Admin đều xóa được, trừ Phòng Chung mặc định)**, **đặt biệt danh** riêng trong từng cuộc trò chuyện.
  - **Xóa lịch sử tin nhắn & Xóa bạn bè**: xóa lịch sử trò chuyện **chỉ phía tôi** (ẩn tin cũ bằng mốc thời gian) hoặc **xóa cho mọi người** (áp dụng cho chat 1-1 và Trưởng nhóm/Admin trong nhóm, tự dọn tệp đính kèm không còn dùng); **xóa bạn bè** (xóa đoạn chat 1-1 và ẩn khỏi danh sách nhắn riêng) kèm nút **+ Kết bạn lại** ngay trong hộp thoại nhắn tin 1-1.
  - Gửi ảnh (kéo thả, dán từ clipboard hoặc chọn tệp), tệp đính kèm (tối đa 15MB), **tin nhắn thoại** (ghi âm trực tiếp), hỗ trợ **xem trước khi gửi** (xem ảnh/chú thích, nghe lại bản ghi âm, xem trước link YouTube trước khi bấm Gửi), và **kho 28 Sticker tiếng Việt** (3 bộ: *Hội bạn*, *Cảm xúc*, *Ăn chơi*), hỗ trợ **tạo sticker meme từ ảnh riêng** và **chế độ Thả bay** khắp màn hình chat & cuộc gọi.
  - **Tạo bình chọn (Poll)** (chọn 1 hoặc nhiều đáp án), **ghim tin nhắn**, **sửa tin nhắn đã gửi**, **tag `@username`** có gợi ý tự động, **trạng thái Đã xem** bằng avatar nhỏ, và **xem trước link YouTube** ngay trong khung chat.
  - **Tin nhắn tự hủy**: hẹn giờ tự xóa (10s / 30s / 1 phút / 5 phút) ngay trên khung nhập tin nhắn, đếm ngược trực tiếp và tự xóa vĩnh viễn trên server.
  - **Ảnh đại diện nhóm, Chủ đề màu sắc, Hình nền & Hiệu ứng nền động**: đổi ảnh đại diện cho từng nhóm chat, chọn 6 tông màu chủ đề, 4 họa tiết nền (hoặc ảnh nền riêng) kèm **6 hiệu ứng nền động** (*Cực quang, Tuyết rơi, Hoa anh đào, Đom đóm, Bong bóng, Sao băng*) — đồng bộ trực tiếp cho cả phòng.
  - **Kho Ảnh / Tệp / Link chung**: xem lại toàn bộ ảnh (có lightbox), tệp/bản ghi âm và link đã chia sẻ trong phòng ngay tại ngăn Thông tin.
  - **Cài như App (PWA) & Thông báo nổi**: cài đặt ra màn hình chính điện thoại/máy tính, bật nút chuông để nhận thông báo nổi khi có tin nhắn hoặc cuộc gọi đến lúc ở tab khác.
  - **Âm thanh thông báo tin nhắn**: tự động phát chuông mỗi khi có tin nhắn mới (kể cả khi đang mở phòng chat), hỗ trợ **5 kiểu chuông** (*Bọt nước, Chuông nhẹ, Du dương, Tinh tinh, 8-bit*), chỉnh âm lượng, nghe thử và bật/tắt nhanh ngay nút loa ở thanh trên.
  - **Upload ảnh đại diện thật & 6 Khung viền Avatar động** (*Vòng lửa, Hoa anh đào, Cầu vồng Neon, Vàng hoàng gia, Tuyết băng, Dải ngân hà*) trong phần Hồ sơ cá nhân.
  - **Hệ thống Role nhóm kiểu Discord**: Trưởng nhóm và Admin có thể tạo các Role có màu sắc & biểu tượng riêng (vd: *👑 VIP, 🎮 Game thủ, 🦉 Cú đêm...*) và gắn cho từng thành viên — hiển thị ngay cạnh tên trong khung chat và danh sách thành viên.
  - Trả lời (reply) tin nhắn, thả cảm xúc emoji, thu hồi tin nhắn, tìm kiếm tin nhắn, trạng thái Online/Offline, đang nhập (typing) và đếm tin chưa đọc.
  - **Cảnh báo phím chụp/lưu/in màn hình**: tự gửi thông báo vào phòng chat khi phát hiện phím tắt chụp màn hình (`PrintScreen`, `Cmd+Shift+3/4/5`, `Win+Shift+S`), lưu (`Ctrl+S`) hoặc in trang (`Ctrl+P`) *(phạm vi hỗ trợ trên trình duyệt máy tính — không bắt được nút cứng điện thoại hoặc phần mềm quay màn hình ngoài)*.
- **Giải trí cùng hội bạn**
  - **Chiếu trình duyệt / Màn hình (Go Live kiểu Discord)**: chia sẻ 1 tab Chrome/Edge (kèm âm thanh tab) hoặc toàn màn hình trực tiếp qua WebRTC cho cả phòng cùng xem mọi trang web (TikTok, phim, đọc báo, Shopee...) mà không cần bật mic/camera.
  - **Nhúng trang web chung (Web Embed)**: dán link `https://` hoặc mã `<iframe>` để cả phòng cùng mở chung ngay trong Góc Giải Trí (có sẵn gợi ý Wikipedia VN, Windy, Excalidraw, Desmos, Photopea; có hộp cát bảo mật `sandbox`, lịch sử web đã nhúng, toàn màn hình và nút mở tab mới nếu trang gốc chặn nhúng).
  - **Xem & Nghe nhạc chung (Playlist hàng đợi)**: dán link YouTube để xem/nghe đồng bộ (phát/tạm dừng/tua), **thêm nhiều bài vào hàng đợi phát nối tiếp**, chuyển bài tiếp, xóa bài và đổi chế độ lặp (Tắt / Lặp hàng đợi / Lặp 1 bài).
  - **Cờ Caro 15×15**: mời bạn đấu trực tiếp trong phòng chat, tự nhận diện 5 quân thắng và đếm điểm.
  - **Cờ Vua (Chess)**: chơi 2 người hoặc tự đánh/tập luyện trực tiếp trong phòng chat với đầy đủ luật chuẩn FIDE (chiếu, chiếu hết, nhập thành, bắt tốt qua đường, phong cấp Hậu/Xe/Tượng/Mã, đầu hàng, lật bàn và biên bản nước đi).
  - **Nối Từ & Đố Vui Nhanh**:
    - **Nối Từ**: nối cụm 2 tiếng tiếng Việt có đếm ngược (15s/20s/30s), tự kiểm tra từ trùng/sai tiếng, có chế độ tập luyện 1 người, cộng điểm thưởng cho người giữ từ cuối.
    - **Đố Vui Nhanh**: 48 câu hỏi trắc nghiệm 4 chủ đề (*Việt Nam & Đời sống*, *Khoa học & Vũ trụ*, *Đố mẹo & Giải trí*, *Công nghệ & Game*), chấm điểm theo tốc độ và bảng vàng cuối ván.
  - **Bảng vẽ chung**: vẽ tự do theo thời gian thực (hỗ trợ chuột & cảm ứng), tẩy/đổi màu/cỡ nét và gửi thẳng bức vẽ vào chat.
- **Gọi thoại / Video / Chia sẻ màn hình (WebRTC)**
  - Gọi trực tiếp 1-1 hoặc gọi nhóm nhiều người ngay trong phòng chat.
  - Thông báo cuộc gọi đến kèm chuông, thanh thông báo "Cuộc gọi đang diễn ra — Tham gia ngay".
  - Nút bật/tắt Mic, bật/tắt Camera, Chia sẻ màn hình, Thu nhỏ cuộc gọi để vừa gọi vừa nhắn tin.
- **Giao diện thân thiện**
  - Thiết kế ấm áp, hỗ trợ chế độ Sáng/Tối và hiển thị tốt trên cả máy tính lẫn điện thoại.

## Cách chạy

Mở terminal tại thư mục dự án:

```powershell
cd c:\Users\tacon\Documents\nhantin-noibo
npm.cmd install
npm.cmd start
```

> **Lưu ý trên Windows PowerShell:** dùng `npm.cmd` (thay vì `npm`) nếu máy đang chặn script `.ps1`, hoặc chạy trực tiếp `node src/server.js`.

Mở trình duyệt tại `http://localhost:3000`.

## Cho bạn bè truy cập cùng mạng Wi-Fi / LAN (và gọi điện)

1. Xem địa chỉ **Mạng LAN** in trên màn hình terminal khi khởi động server (ví dụ `http://192.168.1.10:3000`).
2. **Quan trọng khi gọi Mic/Camera từ máy khác:** Trình duyệt yêu cầu kết nối **HTTPS** trên địa chỉ IP LAN để cho phép truy cập Micro & Camera. Hãy chạy:

```powershell
npm.cmd run start:https
```

Server sẽ tự tạo chứng chỉ tự ký (self-signed) trong `data/certs/` và chạy tại `https://<IP-máy-bạn>:3443`. Khi bạn bè mở lần đầu, trình duyệt sẽ hỏi cảnh báo bảo mật do chứng chỉ tự ký — chỉ cần chọn **Nâng cao (Advanced) → Tiếp tục truy cập (Proceed)**.

*(Trên cùng máy chạy server `http://localhost:3000`, gọi thoại/video hoạt động ngay không cần HTTPS.)*

## Lưu dữ liệu vĩnh viễn trên Render bằng PostgreSQL miễn phí (Neon / Supabase)

Ứng dụng tự động hỗ trợ **2 chế độ database**:
- **Không đặt `DATABASE_URL`**: dùng **SQLite (`node:sqlite`)** cục bộ cho máy tính cá nhân.
- **Có đặt `DATABASE_URL`**: dùng **PostgreSQL** bền vững — **không bao giờ mất tài khoản, nhóm, tin nhắn, ảnh, avatar, sticker tự tạo hay file ghi âm** kể cả khi Render ngủ hoặc khởi động lại!

Cách bật trên **Render** (dùng [Neon.tech](https://neon.tech) miễn phí trọn đời, không cần thẻ):
1. Đăng ký [neon.tech](https://neon.tech) → tạo **New Project** (chọn Region **Singapore** cho nhanh) → copy chuỗi **Connection string** (`postgresql://...`).
2. Vào **Render** → dịch vụ `nhantin-noibo` → tab **Environment** → thêm biến:
   - **Key**: `DATABASE_URL`
   - **Value**: dán chuỗi `postgresql://...` vừa copy.
3. Lưu lại (Render tự deploy lại). Mở `https://<ten-web>.onrender.com/api/health`, thấy `"db": "postgres"` là thành công!

## Chạy kiểm thử tự động

```powershell
npm.cmd test
```
