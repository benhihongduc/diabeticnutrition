import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }
  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const userClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: userData } = await userClient.auth.getUser();
    if (!userData.user) {
      return new Response(JSON.stringify({ error: 'Chưa đăng nhập' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    const admin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    );
    const { data: prof } = await admin.from('profiles').select('role').eq('id', userData.user.id).maybeSingle();
    if (!prof || prof.role !== 'admin') {
      return new Response(JSON.stringify({ error: 'Không có quyền' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const body = await req.json().catch(() => ({}));

    if (body.action === 'create_invites') {
      const count = Math.min(200, Math.max(1, Number(body.count) || 1));
      const group = body.group === 'control' ? 'control' : 'intervention';
      const rows = Array.from({ length: count }, () => ({
        code: crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase(),
        study_group: group,
      }));
      const { error } = await admin.from('study_invites').insert(rows);
      if (error) {
        return new Response(JSON.stringify({ error: 'Không tạo được mã mời' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({ ok: true, codes: rows.map((r) => r.code) }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (body.action === 'temp_password') {
      const target = String(body.user_id ?? '');
      if (!/^[0-9a-f-]{36}$/i.test(target)) {
        return new Response(JSON.stringify({ error: 'Dữ liệu không hợp lệ' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      const tmp = 'BL-' + crypto.randomUUID().replace(/-/g, '').slice(0, 10) + 'aA1';
      const { error } = await admin.auth.updateUserById(target, { password: tmp });
      if (error) {
        return new Response(JSON.stringify({ error: 'Không đặt được mật khẩu tạm' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      await admin.from('profiles').update({ must_change_password: true }).eq('id', target);
      return new Response(JSON.stringify({ ok: true, temp: tmp, note: 'Chỉ hiện một lần — gửi người bệnh qua kênh riêng và yêu cầu đổi ngay khi đăng nhập.' }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (body.action === 'ban_user') {
      const target = String(body.user_id ?? '');
      const ban = body.ban !== false;
      if (!/^[0-9a-f-]{36}$/i.test(target)) {
        return new Response(JSON.stringify({ error: 'Dữ liệu không hợp lệ' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      if (target === userData.user.id) {
        return new Response(JSON.stringify({ error: 'Không thể khóa chính tài khoản của bạn' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      const { error } = ban
        ? await admin.auth.admin.updateUserById(target, { ban_duration: '876000h' })
        : await admin.auth.admin.updateUserById(target, { ban_duration: '0h' });
      if (error) {
        return new Response(JSON.stringify({ error: 'Không khóa/mở khóa được tài khoản' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({ ok: true, banned: ban }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (body.action === 'create_account') {
      const email = String(body.email ?? '').trim().toLowerCase();
      const password = String(body.password ?? '');
      const role = body.role === 'admin' ? 'admin' : 'patient';
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || password.length < 8) {
        return new Response(JSON.stringify({ error: 'Email hoặc mật khẩu không hợp lệ (mật khẩu tối thiểu 8 ký tự)' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      const { data: created, error: createErr } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (createErr) {
        const msg = createErr.message.includes('already') ? 'Email này đã có tài khoản' : 'Không tạo được tài khoản';
        return new Response(JSON.stringify({ error: msg }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      const userId = created.user?.id;
      if (!userId) {
        return new Response(JSON.stringify({ error: 'Không tạo được tài khoản' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      if (role === 'admin') {
        await admin.from('profiles').update({ role: 'admin', study_group: 'pending' }).eq('id', userId);
        return new Response(JSON.stringify({ ok: true, email }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      // Patient: claim an unused invite so group + research code stay consistent
      const { data: invite } = await admin
        .from('study_invites')
        .select('id, code, study_group')
        .is('used_at', null)
        .eq('study_group', body.group === 'control' ? 'control' : 'intervention')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (!invite) {
        await admin.auth.admin.deleteUser(userId);
        return new Response(JSON.stringify({ error: 'Hết mã mời còn trống cho nhóm này. Hãy tạo thêm mã mời trước.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      await admin.from('study_invites').update({ used_at: new Date().toISOString(), used_by: userId }).eq('id', invite.id);
      await admin.from('profiles').update({
        role: 'patient',
        study_group: invite.study_group,
        research_code: `BL-${invite.code}`,
      }).eq('id', userId);
      return new Response(JSON.stringify({ ok: true, email, group: invite.study_group, research_code: `BL-${invite.code}` }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (body.action === 'delete_participant') {
      const code = String(body.code ?? '').trim().toUpperCase();
      const normalized = code.startsWith('BL-') ? code : `BL-${code}`;
      if (!/^BL-[A-Z0-9]{4,20}$/.test(normalized)) {
        return new Response(JSON.stringify({ error: 'Mã không đúng dạng BL-XXXXXXXX' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      const { data: target } = await admin.from('profiles').select('id, display_name, role').eq('research_code', normalized).maybeSingle();
      if (!target) {
        return new Response(JSON.stringify({ error: 'Không tìm thấy người tham gia với mã này' }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      if (target.role === 'admin') {
        return new Response(JSON.stringify({ error: 'Không thể xóa tài khoản quản trị viên qua chức năng này' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      const userId = target.id as string;
      const { data: diaries } = await admin.from('food_diary').select('id').eq('user_id', userId);
      const diaryIds = (diaries ?? []).map((d: { id: string }) => d.id);
      if (diaryIds.length > 0) await admin.from('food_diary_items').delete().in('diary_id', diaryIds);
      await admin.from('food_diary').delete().eq('user_id', userId);
      await admin.from('meal_plan_entries').delete().eq('user_id', userId);
      await admin.from('reminders').delete().eq('user_id', userId);
      await admin.from('survey_responses').delete().eq('user_id', userId);
      await admin.from('study_invites').update({ used_at: null, used_by: null }).eq('used_by', userId);
      const { error: delErr } = await admin.auth.admin.deleteUser(userId);
      if (delErr) {
        return new Response(JSON.stringify({ error: 'Không xóa được tài khoản' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({ ok: true, research_code: normalized, display_name: target.display_name || '' }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    return new Response(JSON.stringify({ error: 'Không tìm thấy' }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (_err) {
    return new Response(JSON.stringify({ error: 'Lỗi máy chủ' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
