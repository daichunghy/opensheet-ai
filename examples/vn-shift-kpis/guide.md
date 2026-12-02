# Ba KPI bàn giao ca bán hàng

Ví dụ dùng dữ liệu giả để tạo một tệp XLSX mới. Tên trang tính **KPI ca bán
hàng**, tên chỉ số và đơn vị tiếng Việt được giữ nguyên dưới dạng văn bản.
Không cần tài khoản dịch vụ hay kết nối với cửa hàng thật.

## Chuẩn bị số liệu

- Ghi số tiền dưới dạng **số JSON**, ví dụ `48200000`. Không nhập chuỗi
  `"48.200.000"` hoặc `"48.200.000 đ"`. Đơn vị đi vào trường `unit`.
- Ghi tỷ lệ 89% dưới dạng `0.89`, không phải `"89%"` hay `"0,89"`.
  Nếu muốn thấy `89%` trong Excel, đổi định dạng hiển thị của ô sau khi mở file.
- Mẫu dùng ngưỡng **càng cao càng tốt**. Kết quả giả lập là `watch` cho
  doanh thu, `met` cho số đơn đóng gói và `below` cho tỷ lệ đúng hẹn.
  Đây là cách cấu hình ví dụ, không phải ngưỡng ngành.

## Xem trước rồi xuất tệp

Từ thư mục gốc của repo, cài dependency bằng `npm ci` rồi chạy:

```sh
npm run build
workdir=$(mktemp -d)
node dist/cli.js compile examples/vn-shift-kpis/intent.json > "$workdir/plan.json"
node dist/cli.js validate "$workdir/plan.json"
node dist/cli.js apply-xlsx "$workdir/plan.json" --out "$workdir/kpi-ca-ban-hang.xlsx"
node dist/cli.js apply-xlsx "$workdir/plan.json" --out "$workdir/kpi-ca-ban-hang.xlsx" --apply
printf '%s\n' "$workdir/kpi-ca-ban-hang.xlsx"
```

Lệnh trước `--apply` chỉ trả về biên nhận xem trước, không tạo tệp. Các cột
`Gap` và `Status` là giá trị được tính từ đầu vào, không phải công thức tự
tính lại. Khi số liệu đổi, sửa JSON và xuất một tệp mới. Ví dụ không đồng
bộ với Google Sheets, Excel Desktop hay dữ liệu bán hàng trực tiếp.
