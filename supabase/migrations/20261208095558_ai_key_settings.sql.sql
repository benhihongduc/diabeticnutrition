/*
# Cấu hình khóa AI nhận diện bữa ăn (quản lý bởi Admin trong giao diện)

1. Bảng mới
- `ai_settings`: key/value lưu khóa AI (ANTHROPIC_API_KEY) và mô hình tùy chọn (AI_MODEL).
  - `key` text PRIMARY KEY
  - `value` text NOT NULL
  - `updated_at` timestamptz default now()
2. Bảo mật
- Bảng bật RLS, KHÔNG có chính sách cho client: trình duyệt (kể cả phiên Admin)
  không thể đọc/ghi trực tiếp — khóa không bao giờ rời máy chủ qua bảng.
- Chỉ `service_role` (hàm máy chủ scan-meal) được SELECT.
- Hai hàm SECURITY DEFINER cho Admin:
  - `admin_get_ai_key()`: trả trạng thái { configured, masked, updated_at, model } —
    KHÔNG trả khóa đầy đủ, chỉ 4 ký tự cuối.
  - `admin_set_ai_key(p_key text, p_model text)`: lưu khóa (trim, kiểm tra có dạng
    sk-ant-... hoặc tối thiểu 20 ký tự) + mô hình tùy chọn, cập nhật updated_at.
  - `admin_clear_ai_key()`: xóa khóa (quay về dùng secret môi trường nếu có).
- REVOKE EXECUTE từ PUBLIC/anon, GRANT cho authenticated (kiểm tra vai trò Admin trong hàm).
3. Ghi chú
- scan-meal đọc khóa theo thứ tự: secret môi trường ANTHROPIC_API_KEY (nếu có) → bảng ai_settings.
- Khóa lưu trong cơ sở dữ liệu để Admin tự quản trong giao diện mà không cần Secrets menu.
*/

CREATE TABLE IF NOT EXISTS ai_settings (
  key text PRIMARY KEY,
  value text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE ai_settings ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON ai_settings TO service_role;

CREATE OR REPLACE FUNCTION admin_get_ai_key()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_role text;
  v_key text;
  v_model text;
  v_updated timestamptz;
BEGIN
  SELECT role INTO v_role FROM profiles WHERE id = auth.uid();
  IF v_role IS NULL OR v_role <> 'admin' THEN
    RAISE EXCEPTION 'NOT_ADMIN';
  END IF;
  SELECT value, updated_at INTO v_key, v_updated FROM ai_settings WHERE key = 'anthropic_api_key';
  SELECT value INTO v_model FROM ai_settings WHERE key = 'ai_model';
  RETURN jsonb_build_object(
    'configured', v_key IS NOT NULL,
    'masked', CASE WHEN v_key IS NULL THEN NULL
              ELSE '••••••••' || right(v_key, 4) END,
    'updated_at', v_updated,
    'model', v_model
  );
END;
$$;

CREATE OR REPLACE FUNCTION admin_set_ai_key(p_key text, p_model text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_role text;
  v_clean text;
BEGIN
  SELECT role INTO v_role FROM profiles WHERE id = auth.uid();
  IF v_role IS NULL OR v_role <> 'admin' THEN
    RAISE EXCEPTION 'NOT_ADMIN';
  END IF;
  v_clean := trim(coalesce(p_key, ''));
  IF length(v_clean) < 20 THEN
    RAISE EXCEPTION 'INVALID_KEY';
  END IF;
  INSERT INTO ai_settings (key, value, updated_at) VALUES ('anthropic_api_key', v_clean, now())
  ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now();
  IF p_model IS NOT NULL AND trim(p_model) <> '' THEN
    INSERT INTO ai_settings (key, value, updated_at) VALUES ('ai_model', trim(p_model), now())
    ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now();
  ELSE
    DELETE FROM ai_settings WHERE key = 'ai_model';
  END IF;
  RETURN jsonb_build_object('configured', true, 'masked', '••••••••' || right(v_clean, 4));
END;
$$;

CREATE OR REPLACE FUNCTION admin_clear_ai_key()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin') THEN
    RAISE EXCEPTION 'NOT_ADMIN';
  END IF;
  DELETE FROM ai_settings WHERE key IN ('anthropic_api_key', 'ai_model');
END;
$$;

REVOKE EXECUTE ON FUNCTION admin_get_ai_key FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION admin_set_ai_key(text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION admin_clear_ai_key FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_get_ai_key TO authenticated;
GRANT EXECUTE ON FUNCTION admin_set_ai_key(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION admin_clear_ai_key TO authenticated;
