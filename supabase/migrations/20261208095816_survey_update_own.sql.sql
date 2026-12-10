/*
# Cho phép người bệnh cập nhật lại bài trả lời bảng hỏi

1. Lý do
- Bảng `survey_responses` có ràng buộc UNIQUE (user_id, instrument, study_point):
  mỗi người chỉ một bài cho mỗi thang đo tại mỗi mốc.
- Hiện chỉ có chính sách SELECT và INSERT — lần lưu thứ hai (sửa bài, hoặc
  làm lại sau khi gõ nhầm) sẽ bị chặn. Cần UPDATE trên chính hàng của mình.

2. Thay đổi bảo mật
- Thêm chính sách RLS "survey_update_own" FOR UPDATE: chỉ dòng của chính người dùng.
- GRANT UPDATE ON survey_responses TO authenticated.
- Không mở quyền nào khác; người dùng vẫn không thấy được bài của người khác.
*/

DROP POLICY IF EXISTS "survey_update_own" ON survey_responses;
CREATE POLICY "survey_update_own" ON survey_responses FOR UPDATE
TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

GRANT UPDATE ON survey_responses TO authenticated;
