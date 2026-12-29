/*
 * 静态部署（GitHub Pages）数据层：把前端对 /api/* 的请求改写到 Supabase REST。
 * 只在没有后端的环境生效；Vercel 上不会加载本文件。
 * 构建时会把 __SUPABASE_URL__ / __SUPABASE_ANON_KEY__ 替换成仓库 Secrets 里的真实值。
 */
(function () {
  var SB_URL = '__SUPABASE_URL__';
  var SB_KEY = '__SUPABASE_ANON_KEY__';
  var TABLE = SB_URL + '/rest/v1/lost_found_items';
  var FIELDS = 'id,type,title,category,location,happened_at,description,contact_name,contact_way,status,claim_by,claim_note,claimed_at,created_at';
  var CATEGORIES = ['证件卡片', '电子产品', '书籍资料', '钥匙', '包袋衣物', '生活用品', '其他'];
  var STATUSES = ['open', 'matched', 'returned'];
  var realFetch = window.fetch.bind(window);

  function json(status, data) {
    return new Response(data === null ? '' : JSON.stringify(data), {
      status: status,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  function cleanText(v, max) {
    return String(v == null ? '' : v).trim().slice(0, max);
  }

  async function sbFetch(url, options) {
    options = options || {};
    var headers = {
      apikey: SB_KEY,
      Authorization: 'Bearer ' + SB_KEY,
      'Content-Type': 'application/json',
      Prefer: 'return=representation'
    };
    var res = await realFetch(url, Object.assign({}, options, { headers: headers }));
    if (res.status === 204) return null;
    var data = await res.json().catch(function () { return null; });
    if (!res.ok) {
      var msg = (data && (data.message || data.error_description || data.error)) || ('请求失败（' + res.status + '）');
      throw new Error(msg);
    }
    return data;
  }

  async function handle(path, init) {
    var method = (init.method || 'GET').toUpperCase();
    var body = init.body ? JSON.parse(init.body) : null;
    var qIndex = path.indexOf('?');
    var route = qIndex >= 0 ? path.slice(0, qIndex) : path;
    var params = new URLSearchParams(qIndex >= 0 ? path.slice(qIndex + 1) : '');

    // 列表
    if (route === '/items' && method === 'GET') {
      var query = { select: FIELDS, order: 'created_at.desc' };
      var type = params.get('type');
      var category = params.get('category');
      var status = params.get('status');
      var q = cleanText(params.get('q'), 40).replace(/[,()%\\]/g, ' ').trim();
      if (type === 'lost' || type === 'found') query.type = 'eq.' + type;
      if (category && CATEGORIES.indexOf(category) >= 0) query.category = 'eq.' + category;
      if (status && STATUSES.indexOf(status) >= 0) query.status = 'eq.' + status;
      if (q) {
        var like = '*' + q + '*';
        query.or = '(title.ilike.' + like + ',description.ilike.' + like + ',location.ilike.' + like + ',category.ilike.' + like + ')';
      }
      var qs = Object.keys(query).map(function (k) {
        return k + '=' + encodeURIComponent(query[k]);
      }).join('&');
      var rows = await sbFetch(TABLE + '?' + qs);
      return json(200, rows || []);
    }

    // 统计
    if (route === '/stats' && method === 'GET') {
      var all = await sbFetch(TABLE + '?select=type,status');
      var stats = { total: 0, lost: 0, found: 0, open: 0, matched: 0, returned: 0 };
      (all || []).forEach(function (r) {
        stats.total += 1;
        if (r.type === 'lost') stats.lost += 1;
        if (r.type === 'found') stats.found += 1;
        if (STATUSES.indexOf(r.status) >= 0) stats[r.status] += 1;
      });
      return json(200, stats);
    }

    // 新增
    if (route === '/items' && method === 'POST') {
      var row = {
        type: body && body.type,
        title: cleanText(body && body.title, 60),
        category: body && CATEGORIES.indexOf(body.category) >= 0 ? body.category : '其他',
        location: cleanText(body && body.location, 60),
        happened_at: /^\d{4}-\d{2}-\d{2}$/.test(cleanText(body && body.happened_at, 10)) ? body.happened_at : null,
        description: cleanText(body && body.description, 500),
        contact_name: cleanText(body && body.contact_name, 20),
        contact_way: cleanText(body && body.contact_way, 40),
        status: 'open'
      };
      if (row.type !== 'lost' && row.type !== 'found') return json(400, { error: '请选择信息类型（寻物启事 / 失物招领）' });
      if (!row.title) return json(400, { error: '请填写物品名称' });
      if (!row.location) return json(400, { error: '请填写丢失 / 拾获地点' });
      if (!row.contact_name) return json(400, { error: '请填写联系人称呼' });
      if (!row.contact_way) return json(400, { error: '请填写联系方式' });
      var created = await sbFetch(TABLE, { method: 'POST', body: JSON.stringify(row) });
      return json(201, Array.isArray(created) ? created[0] : created);
    }

    // 状态流转
    var m = /^\/items\/(\d+)$/.exec(route);
    if (m && method === 'PATCH') {
      var id = m[1];
      var current = (await sbFetch(TABLE + '?id=eq.' + id + '&select=' + FIELDS))[0];
      if (!current) return json(404, { error: '这条信息不存在或已被删除' });
      var action = (body && body.action) || '';
      var patch = null;
      if (action === 'claim') {
        if (current.status !== 'open') return json(409, { error: '这条信息已被认领或已归还' });
        var claimBy = cleanText(body.claim_by, 20);
        var claimNote = cleanText(body.claim_note, 200);
        if (!claimBy) return json(400, { error: '请填写你的称呼' });
        if (!claimNote) return json(400, { error: '请补充物品特征或线索，方便对方确认' });
        patch = { status: 'matched', claim_by: claimBy, claim_note: claimNote, claimed_at: new Date().toISOString() };
      } else if (action === 'return') {
        if (current.status === 'returned') return json(409, { error: '这条信息已经是已归还状态' });
        patch = { status: 'returned' };
      } else if (action === 'reopen') {
        patch = { status: 'open', claim_by: null, claim_note: null, claimed_at: null };
      } else {
        return json(400, { error: '未知操作' });
      }
      var updated = await sbFetch(TABLE + '?id=eq.' + id, { method: 'PATCH', body: JSON.stringify(patch) });
      return json(200, Array.isArray(updated) ? updated[0] : updated);
    }

    // 删除
    if (m && method === 'DELETE') {
      await sbFetch(TABLE + '?id=eq.' + m[1], { method: 'DELETE' });
      return new Response('', { status: 204 });
    }

    return json(404, { error: '接口不存在' });
  }

  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.indexOf('/api') !== 0) return realFetch(input, init);
    var path = url.slice(4) || '/';
    return handle(path, init || {}).catch(function (err) {
      return json(500, { error: err.message || '请求失败' });
    });
  };
})();
