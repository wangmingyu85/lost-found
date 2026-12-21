require('dotenv').config();
const express = require('express');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

const app = express();
app.use(express.json({ limit: '100kb' }));

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;

let supabase = null;
if (SUPABASE_URL && SUPABASE_ANON_KEY) {
  supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
}

const TYPES = ['lost', 'found'];
const CATEGORIES = ['证件卡片', '电子产品', '书籍资料', '钥匙', '包袋衣物', '生活用品', '其他'];
const STATUSES = ['open', 'matched', 'returned'];

const FIELDS = 'id,type,title,category,location,happened_at,description,contact_name,contact_way,status,claim_by,claim_note,claimed_at,created_at';

function clean(v, max) {
  return String(v == null ? '' : v).trim().slice(0, max);
}

// 健康检查
app.get('/api/health', (req, res) => {
  res.json({ ok: Boolean(supabase), configured: Boolean(SUPABASE_URL && SUPABASE_ANON_KEY) });
});

// 列表：?type=&category=&status=&q=
app.get('/api/items', async (req, res) => {
  if (!supabase) return res.status(503).json({ error: 'Supabase 未配置，请检查环境变量' });
  const { type, category, status } = req.query;
  let query = supabase.from('lost_found_items').select(FIELDS).order('created_at', { ascending: false });
  if (type && TYPES.includes(type)) query = query.eq('type', type);
  if (category && CATEGORIES.includes(category)) query = query.eq('category', category);
  if (status && STATUSES.includes(status)) query = query.eq('status', status);

  const q = clean(req.query.q, 40).replace(/[,\(\)%\\]/g, ' ').trim();
  if (q) {
    query = query.or(`title.ilike.%${q}%,description.ilike.%${q}%,location.ilike.%${q}%,category.ilike.%${q}%`);
  }
  const { data, error } = await query;
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

// 统计
app.get('/api/stats', async (req, res) => {
  if (!supabase) return res.status(503).json({ error: 'Supabase 未配置，请检查环境变量' });
  const { data, error } = await supabase.from('lost_found_items').select('type,status');
  if (error) return res.status(500).json({ error: error.message });
  const stats = { total: 0, lost: 0, found: 0, open: 0, matched: 0, returned: 0 };
  (data || []).forEach((r) => {
    stats.total += 1;
    if (r.type === 'lost') stats.lost += 1;
    if (r.type === 'found') stats.found += 1;
    if (STATUSES.includes(r.status)) stats[r.status] += 1;
  });
  res.json(stats);
});

// 发布一条寻物启事 / 失物招领
app.post('/api/items', async (req, res) => {
  if (!supabase) return res.status(503).json({ error: 'Supabase 未配置，请检查环境变量' });
  const body = req.body || {};
  const type = body.type;
  if (!TYPES.includes(type)) return res.status(400).json({ error: '请选择信息类型（寻物启事 / 失物招领）' });

  const title = clean(body.title, 60);
  const location = clean(body.location, 60);
  const contact_name = clean(body.contact_name, 20);
  const contact_way = clean(body.contact_way, 40);
  if (!title) return res.status(400).json({ error: '请填写物品名称' });
  if (!location) return res.status(400).json({ error: '请填写丢失 / 拾获地点' });
  if (!contact_name) return res.status(400).json({ error: '请填写联系人称呼' });
  if (!contact_way) return res.status(400).json({ error: '请填写联系方式' });

  let category = clean(body.category, 10);
  if (!CATEGORIES.includes(category)) category = '其他';

  let happened_at = clean(body.happened_at, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(happened_at)) happened_at = null;

  const row = {
    type,
    title,
    category,
    location,
    happened_at,
    description: clean(body.description, 500),
    contact_name,
    contact_way,
    status: 'open',
  };
  const { data, error } = await supabase.from('lost_found_items').insert(row).select(FIELDS).single();
  if (error) return res.status(500).json({ error: error.message });
  res.status(201).json(data);
});

// 状态流转：claim（认领中）/ return（已归还）/ reopen（重新发布）
app.patch('/api/items/:id', async (req, res) => {
  if (!supabase) return res.status(503).json({ error: 'Supabase 未配置，请检查环境变量' });
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: '非法的信息 id' });

  const action = String((req.body || {}).action || '');
  const { data: current, error: findErr } = await supabase
    .from('lost_found_items').select(FIELDS).eq('id', id).single();
  if (findErr || !current) return res.status(404).json({ error: '这条信息不存在或已被删除' });

  let patch;
  if (action === 'claim') {
    if (current.status !== 'open') return res.status(409).json({ error: '这条信息已被认领或已归还' });
    const claim_by = clean(req.body.claim_by, 20);
    const claim_note = clean(req.body.claim_note, 200);
    if (!claim_by) return res.status(400).json({ error: '请填写你的称呼' });
    if (!claim_note) return res.status(400).json({ error: '请补充物品特征或线索，方便对方确认' });
    patch = { status: 'matched', claim_by, claim_note, claimed_at: new Date().toISOString() };
  } else if (action === 'return') {
    if (current.status === 'returned') return res.status(409).json({ error: '这条信息已经是已归还状态' });
    patch = { status: 'returned' };
  } else if (action === 'reopen') {
    patch = { status: 'open', claim_by: null, claim_note: null, claimed_at: null };
  } else {
    return res.status(400).json({ error: '未知操作' });
  }

  const { data, error } = await supabase
    .from('lost_found_items').update(patch).eq('id', id).select(FIELDS).single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// 删除
app.delete('/api/items/:id', async (req, res) => {
  if (!supabase) return res.status(503).json({ error: 'Supabase 未配置，请检查环境变量' });
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: '非法的信息 id' });
  const { error } = await supabase.from('lost_found_items').delete().eq('id', id);
  if (error) return res.status(500).json({ error: error.message });
  res.status(204).end();
});

// 本地开发时由 Express 托管静态页面；部署到 Vercel 后由 public/ 直接托管
app.use(express.static(path.join(__dirname, 'public')));
app.use('/api', (req, res) => res.status(404).json({ error: '接口不存在' }));

const PORT = process.env.PORT || 3000;
if (require.main === module) {
  app.listen(PORT, () => console.log(`拾光 · 校园失物招领平台已启动: http://localhost:${PORT}`));
}

module.exports = app;
