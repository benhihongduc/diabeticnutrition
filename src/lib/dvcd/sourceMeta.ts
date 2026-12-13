// Metadata truy xuất nguồn gốc cho mọi thông số chuyên môn.
// KHÔNG có thông số nào được đánh dấu 'expert_confirmed' trong mã nguồn:
// việc xác nhận chuyên môn phải do chuyên gia thực hiện (xem docs/DVCD-RA-SOAT.md).
export const SOURCE_DOC = 'Tài liệu không có tiêu đề (2).pdf';

export type ValidationStatus =
  | 'expert_confirmed' // chuyên gia đã xác nhận (chưa có mục nào)
  | 'pending_expert' // theo tài liệu, chờ chuyên gia xác nhận
  | 'software_default' // thông số mặc định của phần mềm (mã mẫu trong tài liệu)
  | 'illustrative'; // ví dụ minh họa, không phải khuyến nghị

export type SourceRef = {
  doc: string;
  pages: string;
  item: string; // tên bảng / công thức / hàm
  recommendationVersion: string | null; // ví dụ "Viện Dinh dưỡng 2026", "ADA 2025"
  status: ValidationStatus;
};

export const ref = (
  pages: string,
  item: string,
  status: ValidationStatus = 'pending_expert',
  recommendationVersion: string | null = null,
): SourceRef => ({ doc: SOURCE_DOC, pages, item, recommendationVersion, status });
