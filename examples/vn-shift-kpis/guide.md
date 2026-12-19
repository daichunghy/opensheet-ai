# Ba KPI bàn giao ca bán hàng

Ví dụ dùng dữ liệu giả, không cần API key, tài khoản dịch vụ hay cửa hàng thật.
Chạy bằng Node.js 20 hoặc 22 trong một thư mục trống.

## Chạy từ gói cài đặt

Gói npm `0.1.0-alpha.5` không chứa thư mục `examples/vn-shift-kpis`.
Nếu chỉ muốn thử bản đã phát hành, dùng
[ví dụ tồn kho và doanh thu](https://github.com/daichunghy/opensheet-ai/blob/main/docs/first-use.md#start-with-the-published-package)
thay vì chạy các lệnh bên dưới.

Để thử KPI tiếng Việt trước khi phát hành, chạy từ bản checkout của nhánh
ứng viên:

```sh
npm ci
npm pack
```

`npm pack` tạo file `opensheet-ai-0.1.0-alpha.6.tgz` trong thư mục repo;
lệnh này không đăng gói lên npm. Dùng đường dẫn tuyệt đối đến file vừa tạo
để cài vào một thư mục thử riêng:

```sh
mkdir kpi-quickstart
cd kpi-quickstart
npm init -y
npm install --save-exact /absolute/path/to/opensheet-ai-0.1.0-alpha.6.tgz
```

Chỉ thay đường dẫn tarball bằng phiên bản npm mới sau khi phiên bản đó
đã phát hành và gói npm có ví dụ này.

```sh
cp node_modules/opensheet-ai/examples/vn-shift-kpis/intent.json kpi-intent.json
npm exec --offline --yes=false -- opensheet-ai preview kpi-intent.json --format text
npm exec --offline --yes=false -- opensheet-ai compile kpi-intent.json > kpi-plan.json
npm exec --offline --yes=false -- opensheet-ai validate kpi-plan.json
npm exec --offline --yes=false -- opensheet-ai apply-xlsx kpi-plan.json --out kpi-ca-ban-hang.xlsx
npm exec --offline --yes=false -- opensheet-ai apply-xlsx kpi-plan.json --out kpi-ca-ban-hang.xlsx --apply
```

Lệnh `preview` trả về `Receipt status: dry-run` và `Workbook state: unchanged`.
Đọc `kpi-plan.json` (thao tác `kpi.write`) để xem chính xác các ô và giá trị
sẽ được ghi. Lệnh `apply-xlsx` trước `--apply` trả biên nhận JSON
`status: dry-run` mà không tạo XLSX; chỉ lệnh cuối tạo file mới và trả
`status: applied`. Nếu file đích đã tồn tại, lệnh ghi mặc định bị chặn
(`overwrite_refused`); chọn tên file khác, không thêm `--overwrite`.

## Kết quả cần thấy

Mở trang tính **KPI ca bán hàng**. Đối chiếu vùng A1:G4 với
[`expected.json`](expected.json) trong gói.

| Chỉ số | Actual | Target | Gap | Status |
| --- | ---: | ---: | ---: | --- |
| Doanh thu trong ngày (đ/ngày) | 48.200.000 | 50.000.000 | -1.800.000 | watch |
| Đơn đã đóng gói | 42 | 40 | +2 | met |
| Tỷ lệ giao đúng hẹn | 0.89 | 0.95 | -0.06 | below |

`Gap = Actual - Target`. `met`: đạt/vượt mục tiêu; `watch`: dưới
mục tiêu nhưng chưa dưới ngưỡng cảnh báo; `below`: dưới ngưỡng.
Các ngưỡng này chỉ là dữ liệu mẫu.

## Thay số liệu

- Sửa bản sao `kpi-intent.json`, không sửa file trong `node_modules`.
- Ghi VND dưới dạng số JSON, ví dụ `48200000`, không phải
  `"48.200.000 đ"`. Đơn vị nằm trong `unit`.
- Tỷ lệ 89% được nhập là `0.89`. Có thể đổi định dạng hiển thị trong
  trình xem bảng tính; giá trị trong file vẫn là số.
- Chạy lại compile, validate, preview XLSX và xuất sang tên mới.
  `Gap` và `Status` là giá trị tính từ JSON, không phải công thức tự
  tính lại. Ví dụ không đồng bộ với Google Sheets, Excel Desktop hay dữ
  liệu bán hàng trực tiếp.

## Chạy từ source

```sh
npm ci
npm run build
workdir=$(mktemp -d)
node dist/cli.js compile examples/vn-shift-kpis/intent.json > "$workdir/plan.json"
node dist/cli.js validate "$workdir/plan.json"
node dist/cli.js apply-xlsx "$workdir/plan.json" --out "$workdir/kpi-ca-ban-hang.xlsx"
node dist/cli.js apply-xlsx "$workdir/plan.json" --out "$workdir/kpi-ca-ban-hang.xlsx" --apply
printf '%s\n' "$workdir/kpi-ca-ban-hang.xlsx"
```
