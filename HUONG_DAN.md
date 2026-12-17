# Kho Hóa Chất

Ứng dụng web offline hỗ trợ xử lý đơn nhập, lập phương án phân khu theo các quy tắc đã khai báo và tra cứu các dòng hàng đã nhận. Mở `index.html` bằng trình duyệt; không cần cài thư viện hoặc khởi động máy chủ. Dùng thanh bên trái để mở các khu vực chức năng (trên màn hình hẹp là danh sách ở đầu trang).

## Luồng nhận hàng

1. Mở **Nhận hàng**. 5 đơn mẫu tiêu biểu (`A1-HCBQ` đến `A5-HCBQ`, phủ đủ từ đồ thị cây `|S|=0` đến toàn kho 12 chất `|S|=4`) tự xuất hiện khi mở ứng dụng lần đầu. Bấm **Tạo đơn nhập** để nhập mã đơn và nhà cung cấp. Nút **Thêm đơn mẫu** có thể bổ sung lại các đơn A3-HCBQ đến A5-HCBQ; đơn trùng mã hoặc thiếu hóa chất trong danh mục sẽ không được thêm.
2. Thêm các hóa chất, số lượng và đơn vị của dòng hàng. Hóa chất mới phải được thêm trong **Danh mục chất** trước.
3. Chọn **Thuật toán xếp khu** (`Thuật toán 7 · CSP Đồ thị ràng buộc` hoặc `Thuật toán 1 · Simulated Annealing`), chọn số khu khả dụng (và giới hạn bước nếu chọn SA) rồi bấm **Lập phương án xếp khu**. Ứng dụng chỉ chạy thuật toán bạn đã chọn, kiểm tra các mặt hàng theo quy tắc kho và hiển thị phương án cùng chi tiết kết quả để nhân viên rà soát. Nếu chưa thể xếp khu, hãy kiểm tra lại số khu, danh sách mặt hàng và quy tắc đã khai báo.
4. Khi có phương án hợp lệ, ghi **Ngày kho dự kiến** theo lịch do bộ phận kho xác nhận. Trước ngày này, đơn chưa thể chuyển vào tồn kho. Nếu cần trả đơn về xử lý, bấm **Ngưng chuyển giao**; lịch và phương án sẽ bị xóa, còn số tồn kho không đổi.
5. Đến ngày kho dự kiến, đối chiếu hàng thực nhận, nhãn, SDS và quy định kho. Đánh dấu xác nhận rồi bấm **Chuyển vào tồn kho**. Trong **Tồn kho**, số lượng được cộng theo hóa chất và đơn vị; mở chi tiết từng nhóm để xem số lượng theo lô, mã đơn, ngày nhận và khu theo phương án.
6. Dùng **Sao lưu** để tải dữ liệu JSON; **Khôi phục** để nhập lại bản sao lưu. Dữ liệu thông thường được lưu trong bộ nhớ của trình duyệt trên thiết bị hiện tại.

Đơn đang xử lý hoặc chờ chốt ngày có thể xóa. Đơn đã lên lịch cần dùng **Ngưng chuyển giao** để trả về xử lý; đơn đã vào kho được giữ lại để bảo toàn số liệu tồn kho.
Danh sách đơn, chi tiết đơn đang chọn, lịch sử thao tác, bảng dài và chi tiết lô có vùng cuộn riêng để không làm trang kéo dài theo toàn bộ dữ liệu.

## Danh mục và quy tắc

- **Danh mục chất** quản lý tên hóa chất dùng trong đơn. Không thể xóa chất đang được đơn hàng tham chiếu.
- **Quy tắc kho** chứa các cặp phải tách khu. Chỉ khai báo quy tắc được cơ sở xác minh; thay đổi quy tắc sẽ xóa phương án đang chờ nhận để tránh dùng kết quả cũ.
- **Tồn kho** không quy đổi giữa các đơn vị. Ví dụ kg và g được hiển thị thành các tổng riêng cho cùng hóa chất; chỉ các lô đã xác nhận nhận hàng mới được tính.
- Các đơn **A1-HCBQ** đến **A5-HCBQ**, số lượng có sẵn ban đầu, cùng 28 quy tắc tham khảo là dữ liệu mẫu minh họa. Hãy thay bằng thông tin thực tế đã xác minh trước khi vận hành.

## Giới hạn và an toàn

Thuật toán 7 dùng Cycle Cutset + Tree-CSP để tìm nghiệm chính xác hoặc chứng minh vô nghiệm theo số khu và các quy tắc đã nhập. Thuật toán 1 (Simulated Annealing) khởi tạo cách gán khu ngẫu nhiên rồi thử chuyển từng hóa chất để giảm xung đột theo giới hạn bước đã chọn. Trên màn hình **Nhận hàng**, người dùng chọn chạy riêng từng thuật toán để dễ dàng thử nghiệm, đối chiếu và demo độc lập: chọn Thuật toán 7 thì chỉ chạy Thuật toán 7; chọn Simulated Annealing thì chỉ chạy SA (lưu ý SA không chứng minh được bài toán vô nghiệm khi hết bước mà vẫn còn xung đột). Mọi phương án có nghiệm đều được xác minh lại 0 xung đột trước khi cho phép chốt ngày nhận hàng.

Các quy tắc mẫu là tập con đơn giản hóa và không đầy đủ; không có quy tắc không đồng nghĩa hai chất tương thích. Phương án phân khu không phải chứng nhận an toàn và không thay thế SDS, nhãn sản phẩm, nồng độ, tư vấn chuyên môn hoặc quy định của cơ sở. Luôn kiểm tra thực tế trước khi nhận và lưu hóa chất.

Đây là ứng dụng offline trên một trình duyệt, không có tài khoản, đồng bộ nhiều người dùng, máy chủ, phân quyền hay nhật ký kiểm toán. Ngày kho dự kiến và thao tác dừng chuyển giao chưa được giới hạn cho manager; nhật ký thao tác chỉ phục vụ theo dõi cục bộ.

## Nguồn tham khảo

- [Chemical Compatibility — University of Illinois](https://drs.illinois.edu/Page/SafetyLibrary/ChemicalCompatibility): tham khảo một số cặp hóa chất; không phải danh sách đầy đủ.
- Hồ sơ định danh CDC/NIOSH được gắn với từng hóa chất mẫu trong danh mục. Thông tin tên/CAS/công thức không xác định sản phẩm thương mại, nồng độ hoặc SDS của lô hàng cụ thể.
- [Luật Hóa chất 69/2025/QH15](https://vanban.chinhphu.vn/?pageid=27160&docid=214610), [Nghị định 26/2026/NĐ-CP](https://vanban.chinhphu.vn/?pageid=27160&docid=216673), và [thông báo của Bộ Công Thương ngày 17/01/2026](https://moit.gov.vn/tin-tuc/bo-cong-thuong-thong-bao-ve-phoi-hop-trien-khai-thuc-hien-thu-tuc-hanh-chinh-theo-quy-dinh-cua-luat-hoa-chat-so-69-2025-.html). Đây không phải danh mục pháp lý đầy đủ; cần xác minh hiệu lực, sửa đổi và phạm vi áp dụng.

## Kiểm tra thuật toán

Nếu có Node.js, chạy `node --test web\solver.test.js` từ thư mục dự án.
