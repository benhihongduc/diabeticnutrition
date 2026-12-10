/*
# Seed starter dish bank for the personalized meal planner

1. Purpose
- The dish bank is empty, so the patient meal planner has no dishes to propose.
- This migration inserts a starter set of common Vietnamese dishes so the
  planner, swap and day-plan flows can be exercised end to end.

2. New data
- ~22 rows in `dishes` covering breakfast, rice/starch, meat, fish, egg, tofu,
  vegetables, soup, vegetarian, fruit, dairy and snack categories, with
  approximate calories/carbs/protein/fat per portion.

3. Safety / hard rules
- Values are ILLUSTRATIVE approximations. Every row has
  source = 'Minh họa — chờ thay bằng số liệu Viện Dinh dưỡng' so nothing is
  presented as verified data.
- GI, fiber and price are left NULL (missing = empty, never guessed).
- Rows are inserted as approved = true so the planner can use them, but the
  handover doc states an expert must review/replace values before the real
  study starts.
- Idempotent: each insert is skipped if a dish with the same name already
  exists, so re-running does not duplicate rows.

4. Security
- No RLS or grants change; `dishes` already has RLS and grants configured.
*/

INSERT INTO public.dishes (name, aliases, category, meal_types, description, serving_unit, calories, carbs, protein, fat, source, approved, retired)
SELECT v.name, v.aliases, v.category, v.meal_types::text[], v.description, 'khẩu phần', v.calories, v.carbs, v.protein, v.fat,
       'Minh họa — chờ thay bằng số liệu Viện Dinh dưỡng', true, false
FROM (VALUES
  ('Phở gà', 'pho ga', 'mon-an-sang', '{breakfast}', 'Phở với thịt gà, ít gлого béo', 350, 45, 22, 8),
  ('Cháo gà', 'chao ga', 'mon-an-sang', '{breakfast}', 'Cháo gạo với thịt gà xé', 280, 40, 16, 5),
  ('Bánh mì trứng', 'banh mi trung', 'mon-an-sang', '{breakfast}', 'Bánh mì với trứng, ít nước sốt', 330, 38, 14, 12),
  ('Bún gạo xào rau', 'bun xao rau', 'mon-an-sang', '{breakfast}', 'Bún gạo xào với nhiều rau', 300, 42, 10, 9),
  ('Cơm gạo lứt', 'com gao lut', 'com-tinh-bot', '{lunch,dinner}', 'Cơm từ gạo lứt, nguyên cám', 200, 42, 4, 2),
  ('Cơm trắng', 'com trang', 'com-tinh-bot', '{lunch,dinner}', 'Cơm gạo trắng thông thường', 230, 50, 4, 1),
  ('Bánh đa càng dạng nguyên cám', 'banh da luc', 'com-tinh-bot', '{snack}', 'Món nhắm giàu chất xơ', 120, 20, 4, 3),
  ('Ức gà kho', 'uc ga kho, thi ga kho', 'mon-thit', '{lunch,dinner}', 'Thịt gà kho ít đường', 280, 8, 30, 14),
  ('Bò xào rau muống', 'bo xao rau muong', 'mon-thit', '{lunch,dinner}', 'Thịt bò xào với rau muống', 300, 10, 26, 18),
  ('Thịt heo luộc', 'thit heo luoc', 'mon-thit', '{lunch,dinner}', 'Thịt nạc luộc, không da', 260, 2, 28, 15),
  ('Cá kho tộ (ít đường)', 'ca kho to', 'mon-ca', '{lunch,dinner}', 'Cá kho nồi đất, giảm đường', 290, 9, 28, 16),
  ('Cá hấp gừng', 'ca hap gung', 'mon-ca', '{lunch,dinner}', 'Cá hấp với gừng hành', 230, 4, 28, 11),
  ('Tôm rang', 'tom rang', 'mon-ca', '{lunch,dinner}', 'Tôm rang sả', 200, 5, 26, 8),
  ('Trứng chiên (ít dầu)', 'trung chien', 'mon-trung', '{breakfast,lunch,dinner}', 'Trứng gà chiên ít dầu', 200, 2, 13, 15),
  ('Trứng luộc', 'trung luoc', 'mon-trung', '{breakfast,lunch,dinner}', 'Trứng gà luộc', 155, 1, 13, 11),
  ('Đậu phụ sốt cà chua', 'dau phu sot ca chua', 'dau-dau-phu', '{lunch,dinner}', 'Đậu phụ với sốt cà chua', 180, 10, 14, 10),
  ('Đậu phụ luộc', 'dau phu luoc', 'dau-dau-phu', '{lunch,dinner}', 'Đậu phụ luộc chấm hành', 140, 4, 14, 8),
  ('Rau muống xào tỏi', 'rau muong xao toi', 'mon-rau-cu', '{lunch,dinner}', 'Rau muống xào với tỏi', 90, 8, 3, 5),
  ('Rau cải luộc', 'rau cai luoc', 'mon-rau-cu', '{lunch,dinner}', 'Rau cải luộc chấm', 50, 7, 3, 1),
  ('Canh rau ngót thịt bằm', 'canh rau ngot thit bam', 'mon-canh', '{lunch,dinner}', 'Canh rau ngót với thịt nạc bằm', 150, 8, 12, 7),
  ('Canh bí đỏ', 'canh bi do', 'mon-canh', '{lunch,dinner}', 'Canh bí đỏ nấu tôm nhỏ', 110, 12, 6, 4),
  ('Canh nấm chay', 'canh nam chay', 'mon-chay', '{lunch,dinner}', 'Canh nấm các loại', 120, 10, 6, 5),
  ('Đậu hũ sốt nấm', 'dau hu sot nam', 'mon-chay', '{lunch,dinner}', 'Đậu phụ với nấm xào', 190, 9, 14, 11),
  ('Táo', 'tao', 'trai-cay', '{snack}', 'Trái cây tươi', 80, 20, 0, 0),
  ('Cam', 'cam', 'trai-cay', '{snack}', 'Trái cây tươi giàu vitamin C', 70, 17, 1, 0),
  ('Sữa chua không đường', 'sua chua khong duong', 'sua', '{breakfast,snack}', 'Sữa chua nguyên chất không đường', 100, 7, 6, 5),
  ('Sữa đậu nành không đường', 'sua dau nanh khong duong', 'sua', '{breakfast,snack}', 'Sữa thực vật từ đậu nành', 110, 8, 7, 5),
  ('Đậu phộng rang (ít muối)', 'dau phong rang', 'an-phu', '{snack}', 'Món nhắm giàu đạm thực vật', 160, 6, 7, 13)
) AS v(name, aliases, category, meal_types, description, calories, carbs, protein, fat)
WHERE NOT EXISTS (SELECT 1 FROM public.dishes d WHERE d.name = v.name);
