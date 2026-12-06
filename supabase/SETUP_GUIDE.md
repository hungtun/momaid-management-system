# Hướng dẫn thiết lập Supabase Cloud cho Momaid (Miễn phí · 3 phút)

Momaid hỗ trợ đồng bộ dữ liệu thời gian thực (Đặt hàng, Nhập hàng, Chi phí chi nhánh & Ảnh hóa đơn) cho nhóm 3 người qua **Supabase Free Tier** (500 MB Database + 1 GB Storage miễn phí).

---

## Bước 1: Tạo Project Supabase miễn phí
1. Truy cập https://supabase.com → đăng nhập bằng GitHub hoặc Email.
2. Bấm **New Project**:
   - **Name:** `momaid-shop`
   - **Database Password:** Đặt mật khẩu mạnh (lưu lại ở chỗ an toàn).
   - **Region:** Chọn **Southeast Asia (Singapore)** (`ap-southeast-1`) để tốc độ tại Việt Nam nhanh nhất.
3. Chờ khoảng 1 phút để Supabase khởi tạo project.

---

## Bước 2: Chạy file tạo bảng & phân quyền bảo mật (RLS)
1. Trong giao diện Project, mở mục **SQL Editor** (menu trái) → bấm **New query**.
2. Copy **toàn bộ nội dung** file `supabase/schema.sql` trong thư mục dự án này, dán vào ô SQL Editor.
3. Bấm **Run** (hoặc `⌘ + Enter`) → thấy `Success. No rows returned` là xong (đã tạo đủ 11 bảng, seed sẵn chi nhánh *Nha Trang* & *Phú Quý*, bật RLS và tạo bucket `receipts` riêng tư).

---

## Bước 3: Tắt đăng ký công khai & Tạo 3 tài khoản nội bộ
1. Vào **Authentication → Sign In / Providers → Email**:
   - Tắt mục **Allow new users to sign up** (hoặc tắt **Enable Signups** trong *Authentication → Settings*) → bấm **Save**.
   - *(Đảm bảo không ai ngoài 3 thành viên có thể tự tạo tài khoản vào xem dữ liệu shop.)*
2. Vào **Authentication → Users** → bấm **Add user → Create new user**:
   - Tạo lần lượt 3 tài khoản Email + Mật khẩu cho 3 thành viên.
   - Nhớ tích chọn **Auto Confirm User** để đăng nhập dùng ngay không cần xác nhận email.

---

## Bước 4: Kết nối vào ứng dụng Momaid
1. Lấy **Project URL** và **Key** trong Supabase (giao diện mới chia thành 2 mục riêng):
   - **Cách nhanh nhất:** Bấm nút **Connect** (nằm trên thanh trên cùng của trang Project) → chọn tab **App Frameworks** → bạn sẽ thấy ngay cả 2 dòng:
     - `NEXT_PUBLIC_SUPABASE_URL` → chính là **Project URL** (dạng `https://xxxxxxxx.supabase.co`).
     - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY` (hoặc `ANON_KEY`) → chính là **Key**.
   - **Hoặc lấy trong menu Settings (biểu tượng bánh răng góc trái dưới):**
     - **Project URL:** vào **Project Settings → Data API** → dòng **URL** ngay đầu trang (hoặc ghép `https://<Project ID>.supabase.co` với Project ID trong *Settings → General*).
     - **Key:** vào **Project Settings → API Keys** → copy **Publishable key** (`sb_publishable_...`), hoặc mở tab **Legacy anon, service_role API keys** để copy key `anon public`.
2. Mở app **Momaid**, bấm nút **`Offline · Kết nối Cloud`** ở góc dưới bên trái sidebar:
   - Dán **Project URL** và **Publishable / Anon Key** → bấm **Lưu kết nối**.
   - Đăng nhập bằng Email + Mật khẩu vừa tạo ở Bước 3.
3. **(Nếu máy bạn đã nhập dữ liệu trước đó):** Bấm **`Đẩy dữ liệu Offline lên Supabase`** 1 lần để chuyển toàn bộ đơn đặt, phiếu nhập, chi phí và ảnh hóa đơn từ máy lên Supabase.
4. **Chia sẻ nhanh cho 2 máy còn lại:**
   - Trong hộp thoại *Đồng bộ Cloud*, bấm **`Chép mã nhóm`** (`MOMAID-SYNC:...`) gửi cho 2 thành viên.
   - Trên máy của họ: mở Momaid → `Kết nối Cloud` → tab **Dán mã nhóm** → đăng nhập bằng tài khoản riêng của họ là cả 3 máy tự đồng bộ thời gian thực!
