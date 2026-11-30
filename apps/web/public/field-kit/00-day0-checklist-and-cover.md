# BỘ KIT TÁC CHIẾN THỰC ĐỊA DAY 0 — SADECBLOOM G1 (BATCH 1: INT-01 → INT-10)

> **Trạng thái:** Sẵn sàng in ấn & sử dụng ngoại tuyến (`OFFLINE_FALLBACK`) | **Engineering Expansion:** `FROZEN`  
> **Ranh giới bất biến:** `FD-04 = CONFIRMED HOLD` (0 ghi âm, 0 chụp sổ/Zalo khách, 0 PII) · `FD-05 = HOLD` (0 thu tiền, 0 nhận cọc, 0 ký hợp đồng) · Trần chi tiêu tiền mặt Tranche A: `≤ 1.000.000 VNĐ`.

---

## 1. CHECKLIST DAY 0 TỐI GIẢN (2,5 GIỜ ĐỂ CHỐT `APPROVED_DAY_1`)

- **[00:00 – 00:30] Khóa quyết định quản trị (30 phút)**
  - [ ] Xác nhận khớp SHA-256 2 tệp PDF gốc (`FD-01`):
    - `research-261129-1117-sadecbloom-b2b-v1.pdf`: `bec3e90987825a8f1d7e47ad2a17a4307b3a44aec71b8dc9152a469842e6f4f3`
    - `prd-261129-1117-sadecbloom-mvp.pdf`: `c8acfdc8360c448061dae49a3c967e0a9c901954a2035d6d3c7942eb8aa9cacd`
  - [ ] Ký đóng `FD-01`: `______________________` (Ngày: `____/____/2026`)
  - [ ] Khóa cứng bảng quy đổi **4 mức `W0..W3`** bên dưới cho toàn bộ `INT-01..INT-10`.

- **[00:30 – 01:15] Ghim tuyến đường công khai & Đặt lịch 3 Nhà thầu (45 phút)**
  - [ ] Mở Google Maps khu vực **Tân Quy Đông & An Hòa (TP. Sa Đéc)**, ghim **12 vựa quanh năm** có biển hiệu công khai chuyên *cây công trình / kiểng nội thất / hoa giấy sỉ* (loại hộ chỉ trồng hoa Tết) + **1 điểm neo** (Hội quán Hoa kiểng Tân Quy Đông hoặc bãi chành xe ghép cây ĐT848). *(Chỉ dùng dẫn đường di chuyển, KHÔNG lưu tên/SĐT vào phiếu khảo sát.)*
  - [ ] Gọi **6 công ty thiết kế & thi công cảnh quan** tại TP.HCM / Bình Dương / Đồng Nai (nguồn website công khai) để chốt **3 lịch hẹn 15 phút** với Trưởng phòng Thu mua / Dự toán (QS) vào Ngày 4–6.

- **[01:15 – 02:00] In ấn bộ Kit vật lý (`< 80.000 VNĐ`, 45 phút)**
  - [ ] In & ép plastic mờ chống chói nắng: `01-mock-quote-seller-a4.html` (1 tờ) + `02-mock-boq-buyer-a4.html` (1 tờ).
  - [ ] In **15 bản** `03-offline-interview-sheet-a4.html` (2 mặt A4, 10 mã `INT-01..10` + 5 bản dự phòng, mọi ô trống 100%).
  - [ ] Chuẩn bị **15 danh thiếp cá nhân của Founder** có dòng trống `Mã tham chiếu: INT-__` + **1 bút đỏ** (cho khách gạch sửa tờ mẫu) + **1 bút xanh** (Founder ghi phiếu).

- **[02:00 – 02:30] Diễn tập khô & Chốt `APPROVED_DAY_1` (30 phút)**
  - [ ] Đọc to 1 lượt câu phá băng 20 giây + bài test đọc 5 quy cách cây + cửa thoát 90 giây.
  - [ ] Kiểm tra điện thoại đã tắt hoàn toàn phím tắt ghi âm ngoài màn hình khóa (`FD-04`).
  - [ ] Chốt `FD-03 = APPROVED_DAY_1`: `____/____/2026` · Tiền mặt mang theo: `__________ VNĐ` (`≤ 1.000.000 VNĐ`).
  - [ ] Chữ ký Founder: `______________________`

---

## 2. BẢNG KHÓA QUY ĐỔI WTP DUY NHẤT (`W0..W3` — KHỚP 100% DATABASE)

> Khớp trực tiếp với `packages/shared/src/index.ts` và `apps/api/src/field-pilot-worker-routes.ts`. **KHÔNG dùng `W4` trên phiếu này.**

| Mức | Định nghĩa chứng cứ cứng | Tính vào G1? |
| :--- | :--- | :---: |
| **`W0`** | Không đau báo giá / không quan tâm / từ chối thẳng. | **KHÔNG** |
| **`W1`** | Khen xã giao, nhận có đau, hoặc nói *"gửi xem thử / miễn phí thì dùng"* nhưng **không xác nhận mức giá cụ thể** hoặc không phải người quyết định chi. | **KHÔNG** |
| **`W2`** | **Đúng người quyết chi** + có sự cố sai giá/quy cách/trễ báo giá thật trong 30 ngày qua + **xác nhận rõ sẵn sàng chi một mức giá cụ thể** (`A1: 1,5M`, `B: 299k/th`, hoặc `C: 499k/th`) khi sản phẩm mở bán. | **CÓ** *(khi `topThreePain = YES`)* |
| **`W3`** | Đạt đủ `W2` **VÀ vượt qua bài test công sức tại chỗ:** đọc miệng ngay 5 quy cách cây khó để điền thử tờ mẫu + chốt lịch hẹn cụ thể hoặc tự cầm danh thiếp để chủ động nhắn mã `INT-xx` qua Zalo công việc của Founder. | **CÓ (Mạnh nhất)** |

---

## 3. KỊCH BẢN TÁC CHIẾN HIỆN TRƯỜNG

### Khung giờ vàng tại Sa Đéc
- **Nên đi:** `09:30–11:15` và `15:30–17:15` (sau giờ xe tải đóng bầu và sau giờ ngủ trưa).
- **Điểm neo sáng Ngày 1 (`08:00–09:00`):** Uống cà phê tại Hội quán Hoa kiểng Tân Quy Đông hoặc bãi chành xe ĐT848, hỏi tài xế/chủ quán vựa nào xuất cây công trình đi Sài Gòn quanh năm.

### Câu mở lời phá băng 20 giây (Tuyệt đối không dùng từ "khảo sát / thanh tra / kiểm toán")
> *"Chào anh/chị, em là [Tên], kỹ sư phần mềm từ Sài Gòn xuống Tân Quy Đông tìm hiểu cách các vựa cây công trình báo giá sỉ đi tỉnh để làm công cụ giúp nhà vườn đỡ mất công gõ Zalo từng cây. Em không bán phân thuốc, không thu tiền gì hết, không ghi âm hay chụp sổ sách vựa mình đâu — chỉ xin đúng 10 phút lúc vựa vắng xe tải nhờ anh/chị coi giùm tờ phơi báo giá mẫu giả lập này xem em làm có trật chỗ nào so với nghề cây kiểng thực tế không ạ."*

### Bài test "Tốn công 3 phút" tại bàn trà (Lọc lời khen xã giao miền Tây)
Khi khách gật đầu đồng ý mức giá `A1` hoặc `B`, hỏi ngay:
> *"Để em kiểm tra xem khung báo giá này có hợp đúng hàng vựa mình không, anh/chị đọc miệng giúp em 5 quy cách cây công trình/kiểng lá mà khách sỉ hay bắt bẻ nhất (không cần tên khách hay giá mật) để em ghi thử lên tờ mẫu này ngay bây giờ nhé?"*
- **Đọc vanh vách cỡ chậu, hoành gốc, cao thoát thân, cước xe ghép** → Tín hiệu thật (`W3`).
- **Thoái thác "thôi bữa nào rảnh coi sau"** → Hạ xuống `W1`.

### Kịch bản "Cửa thoát 90 giây" (Khi gõ nhầm hộ hoa Tết nhỏ lẻ hoặc không gặp chủ)
- Hỏi 2 câu xã giao lịch sự trong 90 giây, cảm ơn rút lui ngay.
- Ghi dấu `Gate-Disqualified` vào sổ đếm ngoài lề — **TUYỆT ĐỐI KHÔNG dùng mã `INT-01..10`** cho cuộc gặp này.

### Quy tắc khóa phiếu 10 phút & Danh thiếp một chiều (`One-Way Opt-in Card`)
- Ngay khi rời vựa **≤ 10 phút**, dừng xe điền kín toàn bộ phiếu giấy và chấm `W0..W3` trước khi sang điểm tiếp theo.
- Với khách đạt `W2/W3`, trao danh thiếp của Founder có dòng viết tay: **`Mã tham chiếu nghiên cứu: INT-__`**. Founder lưu **0** thông tin liên hệ của khách.

---

## 4. TRANG GLOSSARY SA ĐÉC TRỐNG (Ghi nhanh thuật ngữ nghề thực địa)

| Thuật ngữ nhà vườn nói | Ý nghĩa / Đơn vị thực tế (chậu C7/C9/C11, giỏ tre, bầu ươm, hoành gốc, giá tại bờ kênh vs. lên xe...) |
| :--- | :--- |
| 1. | |
| 2. | |
| 3. | |
| 4. | |
| 5. | |
| 6. | |
| 7. | |
| 8. | |
