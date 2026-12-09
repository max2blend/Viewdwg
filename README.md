# Viewdwg

Trình xem bản vẽ AutoCAD **DWG / DXF** ngay trên điện thoại và máy tính, chạy **100% offline trên trình duyệt** bằng **LibreDWG WebAssembly + Web Worker + Canvas 2D**, không tải file lên server.

## Tính năng
- Đọc trực tiếp file `.dwg` và `.dxf` không cần cài phần mềm.
- Tự động chuyển mã font CAD Việt Nam (**TCVN3 / VNI-Windows -> Unicode**) và bảng màu **AutoCAD ACI**.
- Điều khiển cảm ứng mượt: 1 ngón kéo (pan), 2 ngón phóng/thu (pinch-to-zoom), chạm đúp vừa màn hình.
- Bật/tắt Layer có tìm kiếm.
- **Đo khoảng cách (Dim)** & **Đo diện tích (Area)** có bắt điểm (Snap) vào đầu đoạn thẳng / tâm cung tròn.
- **Ghi chú tay (Quicknote)** + **Xuất / Chia sẻ ảnh PNG** gửi ngay qua Zalo/Telegram.
- Chuẩn **PWA**: cài icon ra màn hình chính iOS/Android, tự cache lõi WASM để mở bản vẽ khi mất mạng.

## Chạy thử trên máy (Local)
Chạy `start-local.cmd` hoặc mở terminal trong thư mục này:
```powershell
python -m http.server 8080 --bind 127.0.0.1
```
Mở trình duyệt vào `http://127.0.0.1:8080`.

## Đẩy lên GitHub Pages (Phương án 2)
1. Tạo repo mới tên `Viewdwg` trên GitHub (Public).
2. Chạy lệnh trong thư mục `F:\279\Anh\#Center\Open\Viewdwg`:
```powershell
git init
git add .
git commit -m "Initial Viewdwg PWA"
git branch -M main
git remote add origin https://github.com/<USERNAME>/Viewdwg.git
git push -u origin main
```
3. Vào **Settings -> Pages -> Source: Deploy from a branch -> main / (root) -> Save**.
4. Mở link `https://<USERNAME>.github.io/Viewdwg/` trên điện thoại -> bấm **Thêm vào màn hình chính** để cài thành app.
