# Danh bạ Location Scout

LC quản lý liên hệ và địa điểm. Một người hoặc cơ sở có thể gắn nhiều địa điểm. Bản ghi dùng mã UUID cố định. Khi lưu trữ và khôi phục, mã này giữ nguyên. Xóa địa điểm chỉ gỡ liên kết. Ghi chú khảo sát cũ không được tự động chuyển thành hồ sơ.

## Triển khai

Trên SQLite cục bộ, `npm start` mở cả hai tệp schema. Trên Cloudflare, áp dụng `database/contacts.sql` cho D1 của LC trước khi cập nhật Pages. Có thể chạy lại migration. Không tạo dữ liệu mẫu.

```sh
npx wrangler d1 execute location-scout-db --remote --file database/contacts.sql
```

Máy chủ cục bộ chỉ nghe trên loopback. Bản Pages kiểm tra chữ ký Cloudflare Access, issuer, audience của LC và tên miền trong `shared/access.ts`. Khi đổi ứng dụng Access cần cập nhật audience và kiểm thử đăng nhập. Dùng `npm test` và `npm run build` trước khi phát hành.

## Đường dẫn

- `/contacts` mở danh bạ. Thêm `?location=<id>` để lọc theo địa điểm.
- `/contacts/new` mở biểu mẫu tạo. Thêm `?location=<id>` để chọn sẵn địa điểm.
- `/contacts/<id>` mở hồ sơ. Thêm `/edit` để sửa.
- `/api/directory` dùng nội bộ LC. Các thao tác ghi yêu cầu cùng origin. Nếu revision đã cũ, máy chủ trả 409 và giữ nguyên dữ liệu mới hơn.

## Tích hợp chỉ đọc

QNCC chỉ lưu mã liên hệ và mã địa điểm trong hoạt động. Trình duyệt dùng GET với `credentials: 'include'` và phiên Access của LC. Khi chưa có phiên, mở LC để người dùng đăng nhập và thử lại. Không chuyển mã đăng nhập giữa hai ứng dụng. Không dùng `/api/workspace` để lấy danh bạ.

| Đường dẫn trên LC | Kết quả |
|---|---|
| GET /api/contacts | `{contacts: [...]}` gồm các liên hệ đang hoạt động |
| GET /api/contacts/<id> | Hồ sơ tóm tắt, hoặc chỉ id và status khi đã lưu trữ. Trả 404 nếu không có |
| GET /api/locations | `{locations: [...]}` gồm id, code, name, region và status của địa điểm đang hoạt động |

Mỗi liên hệ có id, name, category (host, boat, workshop, other), phone, zalo, email, status, updated_at và location_ids. API đọc loại ghi chú và revision. Các đường dẫn này không cấp quyền ghi cho QNCC. Không ghi đè lịch khi LC mất kết nối hoặc khi địa điểm không còn trong danh sách.
