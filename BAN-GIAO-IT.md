# BÀN GIAO TASK – WEBSITE BỮA LÀNH

Tài liệu này để bàn giao cho đội lập trình / IT triển khai website hoàn chỉnh dùng được.
Cập nhật: 07/12/2026.

---

## 1. Trạng thái hiện tại (đã chạy được)

### 1.1. Những gì đang hoạt động

**Cổng người bệnh** (trang chủ `/`):

- Đăng nhập / đăng ký bằng **email + mật khẩu + mã mời nghiên cứu**. Có nội dung đồng thuận trước khi thu dữ liệu. **Quên mật khẩu:** người dùng gửi yêu cầu (lưu vào bảng `password_reset_requests`), Admin thấy trong tab Nghiên cứu, cấp mật khẩu tạm một lần rồi gửi người dùng qua email/SMS; người dùng bị bắt đổi mật khẩu ngay lần đăng nhập đầu.
- Sau đăng ký, hệ thống tự cấp **mã nghiên cứu giả danh** dạng `BL-XXXXXXXX` (không chứa họ tên, ngày sinh, số điện thoại).
- Trang tổng quan: bữa hôm nay, năng lượng kế hoạch, số bữa đã ghi nhật ký.
- **Thực đơn cá thể hóa (chỉ nhóm can thiệp):** gợi ý 7 ngày từ món đã duyệt, tính mục tiêu kcal/carb/đạm/béo/xơ từ hồ sơ (công thức tham khảo **chưa thẩm định** — ghi rõ trên giao diện), đổi món tự do (bảng chọn món đã duyệt, món cùng nhóm xếp trước), áp dụng ngày đầu vào hôm nay, **gửi thực đơn cho chuyên gia duyệt**, **theo dõi kết quả duyệt + ghi chú chuyên gia trong tab Thực đơn** (bộ lọc theo trạng thái/ngày, thông báo phản hồi mới, **khung chat hỏi chuyên gia trực tiếp dưới từng kết quả duyệt**, **biểu đồ tiến độ 7 ngày** so sánh số bữa trong kế hoạch với số bữa đã ghi nhật ký). Nhóm đối chứng bị chặn **phía máy chủ** (không chỉ ẩn nút).
- **Ngân hàng món ăn:** tìm kiếm (có dấu/không dấu), lọc theo nhóm, xem chi tiết dinh dưỡng, thêm món cá nhân (trạng thái nháp), nhân bản.
- **Quét nhanh bữa ăn:** chụp từ trên xuống kèm hướng dẫn xòe bàn tay cạnh đĩa; nhập số đo 4 ngón (4–14 cm) ở trang Cá nhân; kết quả hiển thị kcal lớn + khoảng "lệch nửa phần" + độ chắc từng món (chắc / tạm / chưa chắc); cảnh báo khi AI không thấy bàn tay. Khi khóa AI chưa cấu hình, hệ thống chạy **AI mô phỏng** và hiển thị rõ nhãn "mô phỏng".
- **Quét mã vạch sản phẩm đóng gói:** **mở camera để quét mã vạch trực tiếp** (nhận EAN-13/EAN-8/UPC tự động nếu trình duyệt hỗ trợ, có khung ngắm; trình duyệt chưa hỗ trợ thì hướng dẫn nhập tay) hoặc nhập dãy số dưới mã vạch (8–13 số) + lượng định ăn (gram/ml); hệ thống tra **kho dữ liệu mở Open Food Facts** qua hàm máy chủ `lookup-barcode` (chỉ gọi đúng tên miền world.openfoodfacts.org) và hiển thị kcal, carb, **đường**, đạm, béo quy theo phần người dùng chọn; lưu sản phẩm vào danh sách cá nhân. Số liệu ghi rõ là **tham khảo, không thay nhãn thật trên bao bì**; thiếu dữ liệu để ô trống.
- **Lịch nhắc:** thêm nhắc uống thuốc / bữa ăn / vận động / tái khám, đánh dấu hoàn thành, xóa.
- **Nhật ký:** lưu bữa ăn kèm thông tin quét (có đặt bàn tay không, AI có thấy không, số đo bàn tay).
- **Cá nhân (hồ sơ sức khỏe):** tuổi, giới tính, chiều cao, cân nặng, mục tiêu cân nặng, mức vận động, **BMI tự tính**, thời gian mắc ĐTĐ, HbA1c ban đầu, bệnh kèm theo, tăng huyết áp, tiền sử hạ đường huyết, **danh sách thuốc đang dùng** (tên, nhóm, liều, thời điểm), số đo bàn tay, dị ứng, hạn chế dinh dưỡng do nhân viên y tế chỉ định, ngân sách/ngày.
- **Cảnh báo thuốc – bữa ăn:** dựa trên danh sách thuốc người bệnh khai và bảng quy tắc máy chủ (chỉ quy tắc **đã duyệt**); hiển thị kèm nguồn và ghi chú "không tự đổi liều — hỏi bác sĩ/dược sĩ".
- **Tổng quan còn hiển thị:** mục tiêu vận động hôm nay (phút, tham khảo theo mức vận động khai ở hồ sơ) và lượng nước ước tính theo cân nặng (~32 ml/kg, trần 3 lít; ghi rõ người bị hạn chế nước phải theo hướng dẫn bác sĩ).

**Cổng Admin** (tài khoản có vai trò `admin` trong bảng hồ sơ):

- Tổng quan số liệu thật (số người tham gia, số món đã duyệt/nháp, phiên bản ngân hàng món).
- **Ngân hàng món ăn:** thêm / sửa / duyệt / ngừng dùng, **nhân bản**, **nhập CSV** (báo lỗi theo dòng, không nhập nửa chừng), **lịch sử phiên bản** mọi thay đổi.
- **Ảnh món ăn:** tải **tệp zip** (tự ghép theo tên tệp = mã món), bắt đầu xác nhận "có quyền sử dụng ảnh" trước khi tải hàng loạt, **thanh tiến độ** món còn thiếu ảnh.
- **Nghiên cứu & xuất dữ liệu:** **tạo mã mời** trực tiếp trong giao diện (chọn nhóm can thiệp/đối chứng, số lượng), **thống kê mã mời** (tổng / còn trống / đã dùng / theo nhóm), danh sách mã mời có lọc, **chép tất cả mã còn trống**, **xuất danh sách mã .xlsx**, **xuất .xlsx nghiên cứu** kèm sheet "Chú giải" ghi phiên bản ngân hàng món, **tạo tài khoản trực tiếp để thử nghiệm**, **xem/tải tài liệu bàn giao IT** ngay trong trang.
- **Quy tắc thuốc – thực phẩm:** Admin thêm / duyệt / hạ về nháp / xóa quy tắc theo nhóm thuốc, có mức độ (thông tin / cảnh báo / cảnh báo mạnh) và nguồn tham khảo.
- **Thực đơn gửi duyệt:** Admin xem danh sách thực đơn người bệnh gửi (ngày, số ngày/món, mục tiêu kcal, món ngày đầu), ghi chú và **duyệt** hoặc **yêu cầu chỉnh sửa**; người bệnh nhận được ghi chú. Cả hai bên có thể **trao đổi qua chat** gắn với từng lần gửi (tin nhắn chỉ thêm được, không xóa/sửa; người bệnh không thể giả mạo tin nhắn chuyên gia nhờ chính sách bảo mật).
- **Theo dõi xu hướng theo nhóm (12 tuần):** bảng so sánh nhóm can thiệp / đối chứng theo tuần — số người ghi nhật ký, số bữa đã ghi, bữa/người (tuân thủ), kcal + carb + béo + xơ trung bình mỗi bữa đã ghi, tỷ lệ bữa nhiều carb (>60 g), cân nặng TB tự khai và HbA1c nền TB của nhóm. Ghi rõ **chưa phải kết quả nghiên cứu** (chưa phân tích thống kê, chưa chuyên gia thẩm định); thiếu dữ liệu để "—", không ghi 0. Chỉ Admin xem được qua hàm máy chủ kiểm tra vai trò. Kèm **2 biểu đồ cột ghép** (tỷ lệ tuân thủ %, tỷ lệ bữa >60 g carb — chỉ báo đường huyết thay thế, vì nghiên cứu chưa đo đường huyết trực tiếp) và **nút xuất báo cáo xu hướng .xlsx** kèm sheet chú giải (nguồn, cách hiểu các cột, lưu ý chưa phải kết quả).
- **Lịch sử quét bữa ăn (tab người bệnh):** nằm ngay sau "Quét nhanh bữa ăn" — biểu đồ cột 7 ngày gần nhất (tổng kcal ước tính/ngày, hôm nay tô đậm, dòng trung bình những ngày có quét, ngày chưa quét hiện "—"), danh sách từng lần quét (thời điểm, kcal, AI có thấy bàn tay, trạng thái, ghi chú). Tái dùng dữ liệu nhật ký đã lưu (không tạo bảng mới), hiện tối đa 60 bản ghi gần nhất; khi trống hiện lời mời chụp bữa đầu tiên.
- **Bảng hỏi (tab người bệnh):** trả lời hai thang đo **DICS** (tâm lý ăn uống) và **SDSCA** (tự chăm sóc 7 ngày qua) tại mốc T0 — nút lựa chọn to, trả lời đủ mới lưu, sửa lại được (ghi đè bài cũ). **Biểu đồ điểm DICS/SDSCA (thang 0–100) hiển thị ngay trong Tổng quan** người bệnh: chưa làm bài hiện lời mời vào tab Bảng hỏi, làm 1/2 bài thì cột còn lại hiện "—". **Câu hỏi hiện là bản nháp mô tả hình thức trả lời, điểm tự động chờ chuyên gia chốt — ghi rõ ngay trên giao diện.**
- **Quản lý tài khoản (tab riêng):** danh sách mọi tài khoản (người bệnh + quản trị) với tìm kiếm theo email/tên/mã nghiên cứu, lọc theo vai trò/trạng thái, **lọc theo nhóm nghiên cứu** (mọi nhóm / can thiệp / đối chứng / chưa gán nhóm, kèm số lượng), **lọc theo ngày đăng ký** (khoảng "Từ ngày" – "Đến ngày" theo ngày tạo tài khoản, kết hợp được với mọi bộ lọc khác, nút bỏ lọc hiện số kết quả), và **khóa / mở khóa** đăng nhập (khóa chỉ chặn đăng nhập, không xóa dữ liệu; không thể khóa chính mình; khóa/mở khóa chạy qua hàm máy chủ với khóa dịch vụ, chỉ Admin gọi được).

**Máy chủ (Supabase):**

- Bảng dữ liệu: `profiles`, `study_invites`, `dishes`, `dish_versions`, `dish_photos`, `meal_plan_entries`, `food_diary`, `food_diary_items`, `reminders`, `survey_responses`, `app_settings`, `medication_rules`, `packaged_products`, `plan_reviews`, `plan_review_messages`, `password_reset_requests` (yêu cầu quên mật khẩu; chỉ Admin đọc/xử lý, người gửi không được đọc lại), `ai_settings` (khóa AI quét bữa ăn; không có chính sách client — chỉ hàm máy chủ `scan-meal` đọc qua khóa dịch vụ).
- Hàm máy chủ `admin_group_trends()` (SECURITY DEFINER, chỉ vai trò Admin gọi được): tổng hợp xu hướng theo nhóm và theo tuần phục vụ màn hình giám sát.
- Mọi bảng đều bật **RLS** (bảo mật theo hàng): người dùng chỉ thấy dữ liệu của chính mình; nhóm nghiên cứu, vai trò, mã nghiên cứu không thể tự sửa từ trình duyệt.
- Ảnh lưu trong **bucket riêng tư** (dish-photos, meal-photos) — chỉ xem qua đường dẫn tạm có hạn thời gian.
- Ba hàm máy chủ: `scan-meal` (AI nhận diện ảnh, cần khóa AI), `admin-ops` (tạo mã mời, cấp mật khẩu tạm, **tạo tài khoản trực tiếp**, **xóa người tham gia theo mã nghiên cứu**) và `lookup-barcode` (tra sản phẩm đóng gói theo mã vạch từ Open Food Facts).
- **Bảng chat `plan_review_messages`** (gắn với từng lần gửi thực đơn): chỉ **thêm** (INSERT), không ai sửa/xóa; người bệnh chỉ gửi được tin nhắn vai trò "người bệnh", Admin chỉ gửi vai trò "chuyên gia" — cả hai được kiểm tra tại cơ sở dữ liệu.
- **Mã đăng ký quản trị đặc biệt `admin248`**: nhập ở tab "Đăng ký bằng mã mời" sẽ nâng tài khoản thành vai trò quản trị; không thuộc danh sách mã mời, không tiêu hao, dùng được cho nhiều tài khoản. **Cần đổi/gỡ trước khi nghiên cứu thật** vì mã ngắn, dễ đoán.

### 1.2. Cách tạo tài khoản Admin

Admin **không thể tự đăng ký**. Cần một trong hai cách sau (bước bắt buộc trước khi dùng):

1. Đăng ký bằng mã đặc biệt **admin248** tại tab "Đăng ký bằng mã mời" (cách nhanh nhất).
2. Hoặc trong cơ sở dữ liệu chạy:
   `UPDATE profiles SET role = 'admin' WHERE id = (SELECT id FROM auth.users WHERE email = 'ten@email.com');`
3. Hoặc dùng chức năng "Tạo tài khoản trực tiếp" trong trang Admin (vai trò Quản trị viên).

### 1.3. Về câu hỏi "mã mời tôi sẽ tự thêm hay sao?"

**Không cần tự thêm nữa.** Từ bản này, Admin vào trang **Nghiên cứu & xuất dữ liệu → Tạo mã mời**, chọn nhóm (can thiệp / đối chứng) và số lượng, bấm nút là có mã. Mã hiển thị một lần để sao chép gửi người bệnh qua kênh riêng.

Lưu ý quan trọng theo đề cương RCT: giao diện hiện cho phép chọn nhóm khi tạo mã. Để đúng quy trình **ngẫu nhiên hóa 2:1** (114 can thiệp : 57 đối chứng, theo trình tự đã thiết lập độc lập), cần bổ sung cơ chế chặn khi số mã mỗi nhóm vượt giới hạn — xem mục "Việc còn lại" số 2.

---

## 2. Việc còn lại cần làm (ưu tiên theo thứ tự)

1. **Ngẫu nhiên hóa nghiêm ngặt:** thêm giới hạn số mã mời theo nhóm (tối đa 114 can thiệp, 57 đối chứng) hoặc gán nhóm tự động theo trình tự khi người bệnh kích hoạt mã. Hiện tại mã mời gán nhóm lúc tạo — chưa khớp đề cương (đề cương ghi random hóa sau đánh giá T0).
2. **Bảng hỏi DICS & SDSCA:** đã có **tab "Bảng hỏi" cho người bệnh** (DICS — tâm lý ăn uống, SDSCA — tự chăm sóc, mốc T0). Lưu ý: **câu hỏi hiện là bản nháp mô tả hình thức trả lời**, chưa phải thang đo chính thức — chờ nhóm nghiên cứu cung cấp nội dung/giấy phép, thay câu trong tệp thành phần là xong. Bài trả lời lưu vào bảng `survey_responses` (mỗi người 1 bài/thang/mốc, sửa lại được), điểm tự động ghi cột `score` — **cách tính điểm chờ chuyên gia chốt**.
3. **Quên mật khẩu:** hiện Admin cấp **mật khẩu tạm** qua chức năng máy chủ (`admin-ops`, action `temp_password`), người dùng bị bắt đổi ở lần đăng nhập đầu. Cần giao diện Admin để nhập mã người dùng và hiện mật khẩu tạm một lần (chức năng máy chủ đã sẵn sàng, chỉ thiếu màn hình).
4. **AI nhận diện thật:** đã có **tab "Cấu hình AI" trong trang Admin** — dán khóa API Anthropic (bắt đầu bằng sk-ant-) là bật ngay, không cần Secrets menu hay deploy lại. Khóa lưu trong bảng `ai_settings` (RLS không có chính sách client, chỉ hàm máy chủ đọc được); trang chỉ hiện 4 ký tự cuối. Ưu tiên: secret môi trường `ANTHROPIC_API_KEY` (nếu có) → khóa lưu trong tab Cấu hình AI. Tùy chọn `AI_MODEL` để đổi mô hình, mặc định `claude-sonnet-4-5`. Khi chưa có khóa, quét tự rơi về bản mô phỏng và ghi rõ; khi có khóa, lỗi dịch vụ sẽ báo cho người dùng thay vì im lặng dùng mô phỏng. Sau khi bật thật, kiểm tra lời nhắc gửi AI có mang số đo bàn tay, và đo độ chính xác bằng **nhóm ảnh bữa ăn có cân thực tế** — trước đó không tuyên bố độ chính xác.
5. **Sao lưu / khôi phục / HTTPS / giám sát:** bật sao lưu định kỳ của cơ sở dữ liệu, kiểm tra phục hồi, cấu hình HTTPS, thêm trang kiểm tra tình trạng máy chủ (health check).
6. **Kết nối lịch & sức khỏe:** xuất tệp .ics, liên kết Google Calendar, đồng bộ Apple Health / Health Connect (cần ứng dụng di động trung gian — ghi rõ giới hạn cho người dùng).
7. **Tối ưu dung lượng tải trang:** gói cài hiện ~700 KB (chủ yếu do thư viện đọc Excel và zip). Nên tách thư viện chỉ dùng ở Admin để trang người bệnh nhẹ hơn.
8. **Thông báo đẩy / nhắc qua email:** hiện lịch nhắc chỉ hiển thị trong website, chưa có thông báo ngoài trình duyệt.
9. **Kiểm thử chuyên gia:** toàn bộ gram khẩu phần, giá trị dinh dưỡng, quy tắc thuốc phải được chuyên gia dinh dưỡng lâm sàng + bác sĩ thẩm định trước khi nghiên cứu chính thức.
10. **Thẩm định công thức thực đơn:** mục tiêu kcal hiện dùng Mifflin-St Jeor + hệ số vận động, tỷ lệ phân bổ macro là tham khảo — cần chuyên gia chốt công thức và tỷ lệ trước khi nghiên cứu thật.
11. **Đổi/gỡ mã admin248** khi nghiên cứu bắt đầu (xem mục 1.2).

---

## 3. Quy tắc cứng khi phát triển tiếp (không được vi phạm)

1. **Không bịa số liệu dinh dưỡng.** Thiếu dữ liệu = ô trống / `null`, không điền 0, không đoán. Nguồn duy nhất được phép: Bảng thành phần thực phẩm Việt Nam (Viện Dinh dưỡng), GI từ bảng quốc tế có nguồn rõ.
2. **Không tự đổi liều thuốc**, không khuyên bỏ thuốc. Cảnh báo thuốc chỉ hiển thị, không xếp hạng món thay người bệnh quyết định.
3. **Dữ liệu nghiên cứu xuất ra** phải khử định danh: chỉ mã nghiên cứu, ngày tương đối, thiếu = ô trống. Đã ghi kèm phiên bản ngân hàng món để tái lập kết quả.
4. **Nhóm đối chứng bị chặn phía máy chủ**, không chỉ ẩn nút trên giao diện (hiện đang chặn qua chính sách bảo mật + thông báo).
5. **Ảnh người dùng:** phải có xác nhận quyền sử dụng khi tải hàng loạt; lưu trong bucket riêng tư, không đường dẫn công khai.
6. **Kết quả quét AI luôn ghi "ước đoán"** — khoảng ± nửa phần là bước làm tròn, KHÔNG phải sai số đã kiểm chứng.
7. Website **hỗ trợ** dinh dưỡng, không thay chẩn đoán / kê đơn / điều trị của bác sĩ.

---

## 4. Cách vận hành hàng ngày

- **Tạo mã mời:** Admin → Nghiên cứu & xuất dữ liệu → Tạo mã mời → chọn nhóm + số lượng → sao chép mã gửi người bệnh qua Zalo/email/in giấy.
- **Người bệnh đăng ký:** nhập email + mật khẩu + mã mời → đồng thuận → được cấp mã nghiên cứu → bắt đầu dùng.
- **Người bệnh quên mật khẩu:** liên hệ nhóm nghiên cứu → Admin cấp mật khẩu tạm (chức năng đã có ở máy chủ) → người bệnh đăng nhập và bị bắt đổi mật khẩu mới ngay.
- **Thêm món:** Admin → Ngân hàng món ăn → Thêm món (trạng thái nháp) → chuyên gia bấm "Duyệt" → món mới hiện cho người bệnh.
- **Thêm ảnh món:** Admin → Ảnh món ăn → xác nhận quyền dùng ảnh → tải zip (tên tệp = mã món, ví dụ `M001a2.jpg`) → hệ thống tự ghép và báo "gắn X ảnh, bỏ qua Y tệp".
- **Thêm quy tắc thuốc:** Admin → Quy tắc thuốc – thực phẩm → thêm (trạng thái nháp) → bấm "Duyệt" → quy tắc tự hiện cho người bệnh đang dùng đúng nhóm thuốc đó.
- **Xuất dữ liệu nghiên cứu:** Admin → Nghiên cứu & xuất dữ liệu → Xuất .xlsx. File tự ghi phiên bản ngân hàng món trong sheet "Chú giải".
- **Xóa người tham gia:** Admin → Nghiên cứu & xuất dữ liệu → Xóa người tham gia → nhập mã nghiên cứu (BL-XXXXXXXX) → xác nhận. Hệ thống xóa tài khoản + toàn bộ dữ liệu (hồ sơ, nhật ký, thực đơn, lịch nhắc, bảng hỏi) và trả mã mời về trạng thái còn trống. Không thể hoàn tác — nên xuất .xlsx trước khi xóa.

---

## 5. Hạn chế đã biết (không hứa quá)

- AI nhận diện đang ở bản **mô phỏng** cho đến khi cấu hình khóa và kiểm chứng độ chính xác với ảnh thật.
- Chưa có Apple Health / Health Connect / Google Calendar (cần tích hợp riêng).
- Mã mời gán nhóm lúc tạo, chưa phải random hóa sau T0 theo đề cương.
- Bảng hỏi DICS/SDSCA đã có khung trả lời và biểu đồ điểm (bản nháp) — đang chờ **nội dung thang đo chính thức và cách tính điểm do chuyên gia duyệt**.
- Ảnh bữa ăn người bệnh và ảnh món được lưu riêng tư, nhưng người giữ máy chủ vẫn kỹ thuật có thể truy cập — đây là giả danh, không phải ẩn danh hoàn toàn.
