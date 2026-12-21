/* 拾光 · 校园失物招领平台 —— 前端交互 */
(function () {
  const API = '/api';

  const CAT_ICON = {
    '证件卡片': '🪪', '电子产品': '🎧', '书籍资料': '📚', '钥匙': '🔑',
    '包袋衣物': '🎒', '生活用品': '🥤', '其他': '📦',
  };

  const state = { type: '', category: '', q: '', items: [], stats: null };
  let publishType = 'lost';
  let publishCategory = '其他';
  let detailItem = null;
  let searchTimer = null;
  let toastTimer = null;

  const $ = (id) => document.getElementById(id);
  const gridEl = $('item-grid');
  const emptyEl = $('empty-tip');
  const countEl = $('list-count');

  /* ---------- 工具函数 ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  // 'YYYY-MM-DD' → '2026年12月18日'
  function fmtDay(str) {
    if (!str) return '';
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
    if (!m) return str;
    return `${Number(m[1])}年${Number(m[2])}月${Number(m[3])}日`;
  }

  function fmtDayShort(str) {
    if (!str) return '';
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
    if (!m) return str;
    return `${Number(m[2])}月${Number(m[3])}日`;
  }

  function timeAgo(iso) {
    if (!iso) return '';
    const t = new Date(iso).getTime();
    if (Number.isNaN(t)) return '';
    const diff = Date.now() - t;
    const min = Math.floor(diff / 60000);
    if (min < 1) return '刚刚';
    if (min < 60) return `${min} 分钟前`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr} 小时前`;
    const day = Math.floor(hr / 24);
    if (day === 1) return '昨天';
    if (day < 7) return `${day} 天前`;
    const d = new Date(t);
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  }

  function fmtDateTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function typeLabel(type) { return type === 'lost' ? '寻物启事' : '失物招领'; }
  function statusLabel(item) {
    if (item.status === 'returned') return '已归还';
    if (item.status === 'matched') return '认领中';
    return item.type === 'lost' ? '寻找中' : '待认领';
  }

  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2400);
  }

  async function api(path, options) {
    const res = await fetch(API + path, options);
    if (res.status === 204) return null;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `请求失败（${res.status}）`);
    return data;
  }

  /* ---------- 数据加载 ---------- */
  function buildQuery() {
    const qs = new URLSearchParams();
    if (state.type === 'lost' || state.type === 'found') qs.set('type', state.type);
    if (state.type === 'returned') qs.set('status', 'returned');
    if (state.category) qs.set('category', state.category);
    if (state.q) qs.set('q', state.q);
    const s = qs.toString();
    return s ? `?${s}` : '';
  }

  async function loadItems() {
    countEl.textContent = '正在加载…';
    try {
      state.items = await api('/items' + buildQuery());
      renderList();
    } catch (err) {
      countEl.textContent = '加载失败';
      gridEl.innerHTML = '';
      emptyEl.hidden = false;
      $('empty-title').textContent = '加载失败了';
      $('empty-desc').textContent = err.message || '网络开小差了，稍后再试试。';
      $('empty-publish').hidden = true;
    }
  }

  async function loadStats() {
    try {
      const s = await api('/stats');
      state.stats = s;
      $('stat-total').textContent = s.total;
      $('stat-lost').textContent = s.lost;
      $('stat-found').textContent = s.found;
      $('stat-returned').textContent = s.returned;
    } catch (err) { /* 统计失败不打断主流程 */ }
  }

  function loadAll() { return Promise.all([loadItems(), loadStats()]); }

  /* ---------- 渲染列表 ---------- */
  function renderList() {
    const items = state.items || [];
    gridEl.innerHTML = '';

    if (!items.length) {
      emptyEl.hidden = false;
      $('empty-publish').hidden = false;
      const filtered = state.type || state.category || state.q;
      $('empty-title').textContent = filtered ? '没有找到相符的信息' : '这里还空着';
      $('empty-desc').textContent = filtered
        ? '换一个筛选条件或关键词试试，也可以发布一条新的信息。'
        : '还没有人发布信息，来发布第一条吧。';
      countEl.innerHTML = '共 <b>0</b> 条信息';
      return;
    }
    emptyEl.hidden = true;

    const frag = document.createDocumentFragment();
    items.forEach((it, idx) => {
      const ico = CAT_ICON[it.category] || '📦';
      const desc = it.description && it.description.trim();
      const card = document.createElement('article');
      card.className = `card${it.status === 'returned' ? ' is-returned' : ''}`;
      card.style.animationDelay = `${Math.min(idx, 8) * 30}ms`;
      card.dataset.id = it.id;
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      card.innerHTML = `
        <div class="card-top">
          <span class="tag tag-${it.type === 'lost' ? 'lost' : 'found'}">${typeLabel(it.type)}</span>
          <span class="status status-${esc(it.status)}">${statusLabel(it)}</span>
        </div>
        <div class="card-head">
          <span class="card-ico ${it.type === 'found' ? 'found' : ''}">${ico}</span>
          <div>
            <h3 class="card-title">${esc(it.title)}</h3>
            <p class="card-cat">${esc(it.category)}</p>
          </div>
        </div>
        <p class="card-desc${desc ? '' : ' placeholder'}">${desc ? esc(desc) : '发布者没有填写更多描述。'}</p>
        <ul class="card-meta">
          <li><span class="ico">📍</span><span>${esc(it.location)}</span></li>
          <li><span class="ico">🗓</span><span>${it.happened_at ? fmtDay(it.happened_at) : '日期未填写'}</span></li>
        </ul>
        <div class="card-foot">
          <span class="who"><span class="avatar">${esc((it.contact_name || '同').slice(0, 1))}</span>${esc(it.contact_name)} · ${timeAgo(it.created_at)}</span>
          <span class="more">查看详情 →</span>
        </div>
      `;
      frag.appendChild(card);
    });
    gridEl.appendChild(frag);

    const shown = state.type === 'returned' ? '已归还' : (state.type === 'lost' ? '寻物启事' : (state.type === 'found' ? '失物招领' : '全部'));
    countEl.innerHTML = `共 <b>${items.length}</b> 条信息 · 当前：${shown}${state.category ? ' / ' + esc(state.category) : ''}${state.q ? ' / 搜索“' + esc(state.q) + '”' : ''}`;
  }

  /* ---------- 弹窗开关 ---------- */
  function openModal(id) { $(id).hidden = false; document.body.style.overflow = 'hidden'; }
  function closeModal(id) {
    $(id).hidden = true;
    if ($('publish-modal').hidden && $('detail-modal').hidden) document.body.style.overflow = '';
  }

  /* ---------- 发布表单 ---------- */
  function resetPublishForm() {
    $('publish-form').reset();
    $('form-error').hidden = true;
    publishType = 'lost';
    publishCategory = '其他';
    syncPublishTypeUI();
    document.querySelectorAll('#f-category .pick-chip').forEach((c) => {
      c.classList.toggle('active', c.dataset.value === publishCategory);
    });
    // 日期默认今天
    const d = new Date();
    $('f-date').value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function syncPublishTypeUI() {
    document.querySelectorAll('#type-switch .type-option').forEach((b) => {
      b.classList.toggle('active', b.dataset.type === publishType);
    });
    $('f-location-label').textContent = publishType === 'lost' ? '丢失地点' : '拾获地点';
    $('f-date-label').textContent = publishType === 'lost' ? '丢失日期' : '拾获日期';
    $('f-location').placeholder = publishType === 'lost' ? '例：图书馆三楼自习区' : '例：第二教学楼 201 教室';
    $('f-desc').placeholder = publishType === 'lost'
      ? '颜色、品牌、磨损痕迹、里面有什么…… 写得越具体，越容易确认'
      : '物品外观特征、里面有什么、目前存放在哪里…… 失主核对得上才归还';
  }

  function openPublish() {
    resetPublishForm();
    openModal('publish-modal');
  }

  $('publish-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('form-error');
    errEl.hidden = true;

    const body = {
      type: publishType,
      title: $('f-title').value.trim(),
      category: publishCategory,
      location: $('f-location').value.trim(),
      happened_at: $('f-date').value || null,
      description: $('f-desc').value.trim(),
      contact_name: $('f-name').value.trim(),
      contact_way: $('f-way').value.trim(),
    };

    const miss = !body.title ? '请填写物品名称' : (!body.location ? '请填写地点' : (!body.contact_name ? '请填写联系人称呼' : (!body.contact_way ? '请填写联系方式' : '')));
    if (miss) { errEl.textContent = miss; errEl.hidden = false; return; }

    const btn = $('publish-submit');
    btn.disabled = true; btn.textContent = '发布中…';
    try {
      await api('/items', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      closeModal('publish-modal');
      toast('发布成功，希望它早日回家 🍀');
      await loadAll();
    } catch (err) {
      errEl.textContent = err.message || '发布失败，请稍后再试';
      errEl.hidden = false;
    } finally {
      btn.disabled = false; btn.textContent = '发布信息';
    }
  });

  $('type-switch').addEventListener('click', (e) => {
    const b = e.target.closest('.type-option');
    if (!b) return;
    publishType = b.dataset.type;
    syncPublishTypeUI();
  });

  $('f-category').addEventListener('click', (e) => {
    const c = e.target.closest('.pick-chip');
    if (!c) return;
    publishCategory = c.dataset.value;
    document.querySelectorAll('#f-category .pick-chip').forEach((x) => x.classList.toggle('active', x === c));
  });

  /* ---------- 详情弹窗 ---------- */
  function findCached(id) { return (state.items || []).find((x) => x.id === id) || detailItem; }

  function renderDetail(it, claimFormOpen) {
    detailItem = it;
    const tags = $('detail-tags');
    tags.innerHTML = `
      <span class="tag tag-${it.type === 'lost' ? 'lost' : 'found'}">${typeLabel(it.type)}</span>
      <span class="status status-${esc(it.status)}">${statusLabel(it)}</span>
    `;

    const isLost = it.type === 'lost';
    const desc = (it.description || '').trim();
    const ico = CAT_ICON[it.category] || '📦';

    let html = `
      <h2 class="detail-title" id="detail-title">${ico} ${esc(it.title)}</h2>
      <ul class="detail-grid">
        <li><span class="k">物品类别</span><span class="v">${esc(it.category)}</span></li>
        <li><span class="k">${isLost ? '丢失日期' : '拾获日期'}</span><span class="v">${it.happened_at ? fmtDay(it.happened_at) : '未填写'}</span></li>
        <li><span class="k">${isLost ? '丢失地点' : '拾获地点'}</span><span class="v">${esc(it.location)}</span></li>
        <li><span class="k">发布时间</span><span class="v">${fmtDateTime(it.created_at)}</span></li>
      </ul>
      <p class="detail-desc${desc ? '' : ' empty-desc'}">${desc ? esc(desc) : '发布者没有填写更多描述。'}</p>
    `;

    if (it.status === 'matched') {
      html += `
        <div class="claim-box">
          <p class="claim-title">🙋 认领信息 · ${esc(it.claim_by || '')}</p>
          <p>${esc(it.claim_note || '')}</p>
          <p class="claim-time">提交于 ${fmtDateTime(it.claimed_at)}</p>
        </div>
      `;
    }
    if (it.status === 'returned') {
      html += `
        <div class="returned-banner">
          <strong>🎉 物归原主</strong>
          <span>这条信息已经完成交接，愿每一次丢失都被温柔以待。</span>
        </div>
      `;
    }

    if (it.status !== 'returned') {
      html += `
        <div class="contact-box">
          <div>
            <span class="who">${isLost ? '失主' : '拾获人'}：${esc(it.contact_name)}</span>
            <div class="way">${esc(it.contact_way)}</div>
            <small>请先核对物品特征，确认真实后再约见面交接</small>
          </div>
          <button class="copy-btn" type="button" id="copy-contact">复制</button>
        </div>
      `;
    }

    if (it.status === 'open') {
      html += `
        <div class="detail-actions">
          <button class="btn ${isLost ? 'btn-primary' : 'btn-amber'}" type="button" id="btn-open-claim">${isLost ? '我捡到了 • 提供线索' : '这是我的 • 申请认领'}</button>
          <span class="spacer"></span>
          <button class="link-danger" type="button" id="btn-delete">删除这条信息</button>
        </div>
        <div class="claim-form" id="claim-form" ${claimFormOpen ? '' : 'hidden'}>
          <h4>${isLost ? '留下一句线索，让失主联系你' : '说说物品特征，核对无误就能认领'}</h4>
          <p class="hint">${isLost ? '描述你在哪里捡到、准备怎么归还。' : '描述只有真正的失主才知道的细节，比如颜色、里面的东西。'}</p>
          <label class="field">
            <span class="field-label">你的称呼 <em>*</em></span>
            <input id="c-name" type="text" maxlength="20" placeholder="例：小李同学" />
          </label>
          <label class="field">
            <span class="field-label">${isLost ? '线索说明' : '物品特征'} <em>*</em></span>
            <textarea id="c-note" rows="2" maxlength="200" placeholder="${isLost ? '例：我在图书馆一楼门口捡到了它，可以当面归还' : '例：黑色伞面，伞柄上有一个白色小熊挂件'}"></textarea>
          </label>
          <p class="form-error" id="claim-error" hidden></p>
          <div class="form-actions">
            <button class="btn btn-ghost" type="button" id="btn-cancel-claim">取消</button>
            <button class="btn btn-primary" type="button" id="btn-submit-claim">提交</button>
          </div>
        </div>
      `;
    } else if (it.status === 'matched') {
      html += `
        <div class="detail-actions">
          <button class="btn btn-primary" type="button" id="btn-return">确认已归还 ✓</button>
          <button class="btn btn-ghost" type="button" id="btn-reopen">还没归还，重新开放</button>
          <span class="spacer"></span>
          <button class="link-danger" type="button" id="btn-delete">删除这条信息</button>
        </div>
      `;
    } else {
      html += `
        <div class="detail-actions">
          <button class="btn btn-ghost" type="button" id="btn-reopen">重新发布这条信息</button>
          <span class="spacer"></span>
          <button class="link-danger" type="button" id="btn-delete">删除这条信息</button>
        </div>
      `;
    }

    $('detail-body').innerHTML = html;
    bindDetailEvents(it);
  }

  function bindDetailEvents(it) {
    const copyBtn = $('copy-contact');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        const text = it.contact_way || '';
        try {
          await navigator.clipboard.writeText(text);
          toast('联系方式已复制');
        } catch (e) {
          const ta = document.createElement('textarea');
          ta.value = text; document.body.appendChild(ta); ta.select();
          try { document.execCommand('copy'); toast('联系方式已复制'); } catch (e2) { toast('复制失败，请长按文字手动复制'); }
          ta.remove();
        }
      });
    }

    const openClaim = $('btn-open-claim');
    if (openClaim) {
      openClaim.addEventListener('click', () => {
        const f = $('claim-form');
        f.hidden = !f.hidden;
        if (!f.hidden) { $('c-name').focus(); }
      });
    }
    const cancelClaim = $('btn-cancel-claim');
    if (cancelClaim) cancelClaim.addEventListener('click', () => { $('claim-form').hidden = true; });

    const submitClaim = $('btn-submit-claim');
    if (submitClaim) {
      submitClaim.addEventListener('click', async () => {
        const errEl = $('claim-error');
        errEl.hidden = true;
        const claim_by = $('c-name').value.trim();
        const claim_note = $('c-note').value.trim();
        if (!claim_by) { errEl.textContent = '请填写你的称呼'; errEl.hidden = false; return; }
        if (!claim_note) { errEl.textContent = it.type === 'lost' ? '请填写线索说明' : '请填写物品特征'; errEl.hidden = false; return; }

        submitClaim.disabled = true; submitClaim.textContent = '提交中…';
        try {
          const updated = await api(`/items/${it.id}`, {
            method: 'PATCH', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'claim', claim_by, claim_note }),
          });
          renderDetail(updated, false);
          toast('已提交，等待对方确认交接 ✅');
          loadAll();
        } catch (err) {
          errEl.textContent = err.message || '提交失败，请稍后再试';
          errEl.hidden = false;
          submitClaim.disabled = false; submitClaim.textContent = '提交';
        }
      });
    }

    const returnBtn = $('btn-return');
    if (returnBtn) {
      returnBtn.addEventListener('click', async () => {
        returnBtn.disabled = true; returnBtn.textContent = '处理中…';
        try {
          const updated = await api(`/items/${it.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'return' }) });
          renderDetail(updated, false);
          toast('🎉 又一件物品物归原主');
          loadAll();
        } catch (err) {
          toast(err.message || '操作失败'); returnBtn.disabled = false; returnBtn.textContent = '确认已归还 ✓';
        }
      });
    }

    const reopenBtn = $('btn-reopen');
    if (reopenBtn) {
      reopenBtn.addEventListener('click', async () => {
        reopenBtn.disabled = true;
        try {
          const updated = await api(`/items/${it.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'reopen' }) });
          renderDetail(updated, false);
          toast('已重新开放，等待新的认领');
          loadAll();
        } catch (err) { toast(err.message || '操作失败'); reopenBtn.disabled = false; }
      });
    }

    const delBtn = $('btn-delete');
    if (delBtn) {
      delBtn.addEventListener('click', async () => {
        if (!window.confirm('确定要删除这条信息吗？删除后无法恢复。')) return;
        delBtn.disabled = true; delBtn.textContent = '删除中…';
        try {
          await api(`/items/${it.id}`, { method: 'DELETE' });
          closeModal('detail-modal');
          detailItem = null;
          toast('已删除');
          loadAll();
        } catch (err) { toast(err.message || '删除失败'); delBtn.disabled = false; delBtn.textContent = '删除这条信息'; }
      });
    }
  }

  function openDetail(id) {
    const item = findCached(id);
    if (!item) return;
    renderDetail(item, false);
    openModal('detail-modal');
    const modal = document.querySelector('#detail-modal .modal');
    if (modal) modal.scrollTop = 0;
  }

  /* ---------- 事件绑定 ---------- */
  $('open-publish').addEventListener('click', openPublish);
  $('empty-publish').addEventListener('click', openPublish);

  document.addEventListener('click', (e) => {
    const closer = e.target.closest('[data-close]');
    if (closer) closeModal(closer.dataset.close);
    if (e.target.classList && e.target.classList.contains('overlay')) closeModal(e.target.id);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!$('publish-modal').hidden) closeModal('publish-modal');
      else if (!$('detail-modal').hidden) closeModal('detail-modal');
    }
  });

  // 类型 tab
  const tabsEl = $('type-tabs');
  tabsEl.addEventListener('click', (e) => {
    const tab = e.target.closest('.tab');
    if (!tab) return;
    tabsEl.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t === tab));
    state.type = tab.dataset.type;
    loadItems();
  });

  // 类别 chips
  const chipsEl = $('category-chips');
  chipsEl.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    chipsEl.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c === chip));
    state.category = chip.dataset.category;
    loadItems();
  });

  // 搜索（防抖）
  $('search-input').addEventListener('input', (e) => {
    const v = e.target.value.trim();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { state.q = v; loadItems(); }, 260);
  });

  // 卡片点击 / 键盘
  gridEl.addEventListener('click', (e) => {
    const card = e.target.closest('.card');
    if (card) openDetail(Number(card.dataset.id));
  });
  gridEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      const card = e.target.closest('.card');
      if (card) { e.preventDefault(); openDetail(Number(card.dataset.id)); }
    }
  });

  /* ---------- 启动 ---------- */
  loadAll();
})();
