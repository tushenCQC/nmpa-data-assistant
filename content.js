(() => {
  if (window.__NMPA_HELPER_LOADED__) return;
  window.__NMPA_HELPER_LOADED__ = true;

  const STORE_DATA = 'nmpa_helper_result_v2';
  const STORE_META = 'nmpa_helper_meta_v2';
  const STORE_PREF = 'nmpa_helper_pref_v2';
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  const state = {
    running: false,
    paused: false,
    result: [],
    pageSignatures: new Set(),
    lastSignature: '',
    total: 0,
    totalPages: 0,
    pageSize: 10,
    currentTarget: 1,
    cleanupMode: 'auto'
  };

  function el(tag, attrs = {}, children = []) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k === 'html') n.innerHTML = v;
      else n.setAttribute(k, v);
    }
    for (const c of children) n.append(c);
    return n;
  }

  function button(text, fn, cls='') {
    const b = el('button', { class: 'nh-btn ' + cls, text });
    b.addEventListener('click', fn);
    return b;
  }

  function buildUI() {
    const panel = el('div', { id: 'nmpa-helper-panel' });
    const head = el('div', { id: 'nmpa-helper-head' }, [
      el('div', { id: 'nmpa-helper-title', text: '药监局数据助手' }),
      el('div', { id: 'nmpa-helper-sub', text: '无需打开开发者工具 / 无需粘贴控制台代码' })
    ]);
    const body = el('div', { id: 'nmpa-helper-body' });

    // 搜索框：右侧直接放搜索图标；回车也可搜索。
    const searchWrap = el('div', { class: 'nh-search-wrap' });
    const input = el('input', {
      id: 'nh-drug',
      class: 'nh-input',
      placeholder: '输入药品名称，例如：归脾丸',
      autocomplete: 'off'
    });
    const searchIcon = el('button', {
      id: 'nh-search-icon',
      type: 'button',
      title: '搜索',
      'aria-label': '搜索药品',
      text: '⌕'
    });
    searchIcon.addEventListener('click', searchDrug);
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        searchDrug();
      }
    });
    searchWrap.append(input, searchIcon);

    const grid = el('div', { class: 'nh-grid' });
    const btnCheck = button('检查当前页', inspectCurrentPage);
    const btnStart = button('开始 / 继续', () => startHarvest(false));
    const btnPause = button('暂停', pauseHarvest, 'warn');
    const btnExport = button('导出 CSV', exportCSV);
    const btnHelp = button('网页卡住？', showHelp, 'warn');
    const btnLoad = button('读取已保存', loadSaved);
    [btnCheck, btnStart, btnPause, btnExport, btnHelp, btnLoad].forEach(b => grid.append(b));

    // 清理方式：二选一。默认导出后自动清除；手动模式会显示“立即清除”。
    const cleanup = el('div', { class: 'nh-cleanup' });
    cleanup.append(el('div', { class: 'nh-cleanup-title', text: '任务清理' }));
    const cleanupChoices = el('div', { class: 'nh-cleanup-choices' });
    const autoLabel = el('label', { class: 'nh-cleanup-choice selected', id: 'nh-clean-auto' });
    const autoRadio = el('input', { type: 'radio', name: 'nh-clean-mode', value: 'auto', checked: 'checked' });
    autoLabel.append(autoRadio, document.createTextNode('导出后自动清除'));
    const manualLabel = el('label', { class: 'nh-cleanup-choice', id: 'nh-clean-manual' });
    const manualRadio = el('input', { type: 'radio', name: 'nh-clean-mode', value: 'manual' });
    manualLabel.append(manualRadio, document.createTextNode('保留，手动清除'));
    cleanupChoices.append(autoLabel, manualLabel);

    const manualClear = el('button', { id: 'nh-manual-clear', class: 'nh-btn danger', text: '立即清除当前任务' });
    manualClear.style.display = 'none';
    manualClear.addEventListener('click', () => clearTask({ preserveDisplay: false }));

    cleanup.append(cleanupChoices, manualClear);
    cleanup.addEventListener('change', async e => {
      const v = e.target?.value;
      if (!['auto', 'manual'].includes(v)) return;
      state.cleanupMode = v;
      updateCleanupUI();
      await chrome.storage.local.set({ [STORE_PREF]: { cleanupMode: v } });
    });

    const big = el('button', { id: 'nh-run-all', text: '▶ 一键全流程开始' });
    big.addEventListener('click', runAll);

    const status = el('div', { id: 'nh-status', text: '状态：等待操作' });
    const pwrap = el('div', { id: 'nh-progress-wrap' }, [
      el('div', { id: 'nh-progress' }, [el('div', { id: 'nh-progress-bar' })]),
      el('div', { id: 'nh-progress-text', text: '0%' })
    ]);

    // 更简洁、有序的采集记录。
    const logCard = el('div', { id: 'nh-log-card' });
    logCard.append(
      el('div', { id: 'nh-log-title' }, [
        el('span', { text: '采集记录' }),
        el('span', { id: 'nh-log-summary', text: '等待开始' })
      ]),
      el('div', { id: 'nh-log-headrow' }, [
        el('span', { text: '页码' }),
        el('span', { text: '本页' }),
        el('span', { text: '累计' }),
        el('span', { text: '状态' })
      ]),
      el('div', { id: 'nh-log' })
    );

    const note = el('div', {
      class: 'nh-note',
      text: '提示：搜索框按回车或点右侧放大镜即可搜索。采集会慢速翻页、检测重复页，并逐页保存。'
    });

    body.append(searchWrap, grid, cleanup, big, status, pwrap, logCard, note);
    panel.append(head, body);
    document.documentElement.append(panel);

    const help = el('div', { id: 'nh-help' });
    const card = el('div', { id: 'nh-help-card' });
    const close = el('button', { id: 'nh-help-close', text: '关闭' });
    close.addEventListener('click', () => help.style.display = 'none');
    card.append(close);
    card.insertAdjacentHTML('beforeend', `
      <h2>网页无法点击时</h2>
      <p>本扩展正常使用时<strong>不需要打开开发者工具</strong>。</p>
      <p>如果你已经打开开发者工具并看到“已在调试程序中暂停”：</p>
      <p>① 点击 <strong>源代码</strong> → ② 点击 <strong>停用断点</strong> → ③ 点击 <strong>▶ 恢复脚本执行</strong>（也可按 F8）→ ④ 返回网页。</p>
      <p>扩展本身不依赖“控制台（Console）”，因此也不需要输入 <strong>allow pasting</strong>。</p>
    `);
    help.append(card);
    document.documentElement.append(help);
  }

  function updateCleanupUI() {
    const auto = document.getElementById('nh-clean-auto');
    const manual = document.getElementById('nh-clean-manual');
    const manualClear = document.getElementById('nh-manual-clear');
    const autoRadio = auto?.querySelector('input');
    const manualRadio = manual?.querySelector('input');
    if (autoRadio) autoRadio.checked = state.cleanupMode === 'auto';
    if (manualRadio) manualRadio.checked = state.cleanupMode === 'manual';
    auto?.classList.toggle('selected', state.cleanupMode === 'auto');
    manual?.classList.toggle('selected', state.cleanupMode === 'manual');
    if (manualClear) manualClear.style.display = state.cleanupMode === 'manual' ? 'block' : 'none';
  }

  async function loadPreferences() {
    const all = await chrome.storage.local.get([STORE_PREF]);
    const pref = all[STORE_PREF];
    state.cleanupMode = pref?.cleanupMode === 'manual' ? 'manual' : 'auto';
    updateCleanupUI();
  }

  function status(msg) {
    const s = document.getElementById('nh-status');
    if (s) s.textContent = '状态：' + msg;
  }

  function progress(page, totalPages) {
    const pct = totalPages ? Math.min(100, Math.round(page / totalPages * 100)) : 0;
    const bar = document.getElementById('nh-progress-bar');
    const txt = document.getElementById('nh-progress-text');
    if (bar) bar.style.width = pct + '%';
    if (txt) txt.textContent = `${pct}%  (${page}/${totalPages || '?'})`;
  }

  function updateLogSummary(text) {
    const s = document.getElementById('nh-log-summary');
    if (s) s.textContent = text;
  }

  function clearLogRows() {
    const box = document.getElementById('nh-log');
    if (box) box.textContent = '';
    updateLogSummary('等待开始');
  }

  function recordRow({ page = '—', pageRows = '—', totalRows = '—', stateText = '', level = 'ok' }) {
    const box = document.getElementById('nh-log');
    if (!box) return;
    const row = el('div', { class: `nh-log-row ${level}` }, [
      el('span', { text: String(page) }),
      el('span', { text: String(pageRows) }),
      el('span', { text: String(totalRows) }),
      el('span', { text: stateText })
    ]);
    box.append(row);
    while (box.children.length > 14) box.firstElementChild?.remove();
    box.scrollTop = box.scrollHeight;
  }

  function recordInfo(text, level = 'info') {
    recordRow({ page: '—', pageRows: '—', totalRows: state.result.length || '—', stateText: text, level });
  }

  function fullText(td) {
    if (!td) return '';
    const ref = td.querySelector('.el-popover__reference')?.getAttribute('aria-describedby');
    if (ref) {
      const tip = document.querySelector('#' + CSS.escape(ref));
      const text = tip?.innerText?.trim();
      if (text) return text;
    }
    return td.innerText.trim();
  }

  function getPageData() {
    return [...document.querySelectorAll('table tbody tr')].map(tr => {
      const td = tr.querySelectorAll('td');
      return {
        批准文号: td[1]?.innerText.trim() || '',
        产品名称: fullText(td[2]),
        生产单位: fullText(td[3]),
        本位码: td[4]?.innerText.trim() || ''
      };
    }).filter(x => x.产品名称);
  }

  function getSignature() {
    return getPageData().map(x => [x.批准文号, x.产品名称, x.生产单位, x.本位码].join('|')).join('||');
  }

  function getCurrentPage() {
    return Number(document.querySelector('.el-pager li.active')?.innerText.trim() || 0);
  }

  function readPagination() {
    const totalText = document.querySelector('.el-pagination__total')?.innerText || '';
    const total = Number(totalText.match(/\d+/)?.[0] || 0);
    let pageSize = 10;
    const sizeBox = document.querySelector('.el-pagination__sizes');
    const sm = sizeBox?.innerText?.match(/\d+/);
    if (sm) pageSize = Number(sm[0]) || 10;
    const totalPages = total ? Math.ceil(total / pageSize) : 0;
    return { total, pageSize, totalPages };
  }

  async function waitUntil(check, timeout = 30000, every = 500) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      if (check()) return true;
      await sleep(every);
    }
    return false;
  }

  async function saveState(lastPage) {
    const payload = {
      result: state.result,
      signatures: [...state.pageSignatures]
    };
    const meta = {
      lastPage,
      total: state.total,
      totalPages: state.totalPages,
      pageSize: state.pageSize,
      savedAt: Date.now()
    };
    await chrome.storage.local.set({ [STORE_DATA]: payload, [STORE_META]: meta });
  }

  async function loadSaved() {
    const all = await chrome.storage.local.get([STORE_DATA, STORE_META]);
    const data = all[STORE_DATA];
    const meta = all[STORE_META];
    if (!data?.result?.length) {
      status('没有已保存的数据');
      recordInfo('没有已保存数据', 'muted');
      return;
    }
    state.result = data.result;
    state.pageSignatures = new Set(data.signatures || []);
    state.total = meta?.total || state.total;
    state.totalPages = meta?.totalPages || state.totalPages;
    state.pageSize = meta?.pageSize || state.pageSize;
    status(`已读取 ${state.result.length} 条，最后保存页：${meta?.lastPage || '?'}`);
    progress(meta?.lastPage || 0, meta?.totalPages || 0);
    updateLogSummary(`已保存 ${state.result.length} 条`);
    recordRow({ page: meta?.lastPage || '—', pageRows: '—', totalRows: state.result.length, stateText: '已读取保存', level: 'info' });
  }

  async function resetTaskData() {
    state.result = [];
    state.pageSignatures = new Set();
    state.lastSignature = '';
    state.total = 0;
    state.totalPages = 0;
    state.pageSize = 10;
    state.currentTarget = 1;
    await chrome.storage.local.remove([STORE_DATA, STORE_META]);
  }

  async function clearTask({ preserveDisplay = false, auto = false } = {}) {
    if (state.running) {
      state.paused = true;
      state.running = false;
    }
    await resetTaskData();
    if (!preserveDisplay) {
      progress(0, 0);
      clearLogRows();
      status('当前任务已清除');
      recordInfo('任务已清除', 'muted');
    } else if (auto) {
      status('CSV 已下载；当前任务已自动清除');
      updateLogSummary('已导出并自动清除');
      recordRow({ page: '✓', pageRows: '—', totalRows: '—', stateText: '任务已自动清除', level: 'done' });
    }
  }

  function inspectCurrentPage() {
    const data = getPageData();
    const p = readPagination();
    const cp = getCurrentPage();
    status(`当前第 ${cp || '?'} 页；本页 ${data.length} 条；网页共 ${p.total || '?'} 条`);
    updateLogSummary(`当前 ${cp || '?'} / ${p.totalPages || '?'} 页`);
    recordRow({ page: cp || '—', pageRows: data.length, totalRows: p.total || '—', stateText: '检查完成', level: 'info' });
  }

  function visible(elm) {
    if (!elm || elm.offsetParent === null) return false;
    const r = elm.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function closeSiteDropdowns() {
    // 先发 Escape，关闭误打开的级联/下拉筛选面板。
    for (const type of ['keydown', 'keyup']) {
      document.dispatchEvent(new KeyboardEvent(type, { key: 'Escape', code: 'Escape', bubbles: true }));
    }
    // 如果仍有下拉层，点一下搜索框附近之外的空白位置来收起。
    const openDropdown = document.querySelector('.el-cascader__dropdown:not([style*="display: none"]), .el-select-dropdown:not([style*="display: none"])');
    if (openDropdown && visible(openDropdown)) {
      document.getElementById('nmpa-helper-title')?.click();
    }
  }

  function findSiteSearchInput() {
    const candidates = [...document.querySelectorAll('input')].filter(i => {
      if (!visible(i)) return false;
      if (i.closest('#nmpa-helper-panel')) return false;
      if (i.closest('.el-pagination, .el-cascader, .el-select, .el-date-editor')) return false;
      if (i.readOnly || i.disabled) return false;
      const type = (i.type || 'text').toLowerCase();
      if (!['text', 'search', ''].includes(type)) return false;
      const r = i.getBoundingClientRect();
      return r.top >= 0 && r.top < 430 && r.width >= 150;
    });

    const score = i => {
      const r = i.getBoundingClientRect();
      let s = 0;
      if (r.width >= 250) s += 6;
      if (r.top < 250) s += 4;
      if (/药品|名称|关键词|请输入/.test(i.placeholder || '')) s += 6;
      if ((i.value || '').trim()) s += 2;
      // 搜索输入框通常右侧紧邻一个按钮。
      const nearBtn = [...document.querySelectorAll('button')].some(b => {
        if (!visible(b) || b.closest('#nmpa-helper-panel')) return false;
        const br = b.getBoundingClientRect();
        const sameRow = Math.abs((br.top + br.bottom) / 2 - (r.top + r.bottom) / 2) < 28;
        const nearRight = br.left >= r.right - 8 && br.left - r.right < 180;
        return sameRow && nearRight;
      });
      if (nearBtn) s += 8;
      return s;
    };

    candidates.sort((a, b) => score(b) - score(a));
    return candidates[0] || null;
  }

  function findNearestSearchButton(input) {
    if (!input) return null;
    const ir = input.getBoundingClientRect();
    const buttons = [...document.querySelectorAll('button')].filter(b => visible(b) && !b.closest('#nmpa-helper-panel'));
    const scored = buttons.map(b => {
      const r = b.getBoundingClientRect();
      const sameRow = Math.abs((r.top + r.bottom) / 2 - (ir.top + ir.bottom) / 2) < 32;
      const right = r.left >= ir.right - 12 && r.left - ir.right < 220;
      let score = 0;
      if (sameRow) score += 10;
      if (right) score += 10;
      if (b.querySelector('[class*="search"], svg') || /搜索|查询/.test(b.innerText || '')) score += 5;
      return { b, score, dist: Math.abs(r.left - ir.right) };
    }).filter(x => x.score >= 15);
    scored.sort((a, b) => b.score - a.score || a.dist - b.dist);
    return scored[0]?.b || null;
  }

  async function searchDrug() {
    if (state.running) {
      status('采集正在运行，请先暂停或等待完成');
      return false;
    }

    const name = document.getElementById('nh-drug')?.value.trim();
    if (!name) {
      status('请输入药品名称');
      return false;
    }

    closeSiteDropdowns();
    await sleep(120);

    const input = findSiteSearchInput();
    if (!input) {
      status('没有找到网页药品搜索框，请先手动搜索');
      recordInfo('未找到网页搜索框', 'warn');
      return false;
    }

    const oldSig = getSignature();
    const oldTotal = readPagination().total;
    const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    nativeSetter?.call(input, name);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));

    closeSiteDropdowns();
    input.focus();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true }));

    status(`正在搜索：${name}`);
    clearLogRows();
    updateLogSummary(`搜索 ${name}`);
    recordInfo(`搜索：${name}`, 'info');

    // 给“回车搜索”一点时间；若页面没反应，再点击输入框右侧最近的搜索按钮。
    let reacted = await waitUntil(() => {
      const p = readPagination();
      const sig = getSignature();
      return (p.total > 0 && (p.total !== oldTotal || (sig && sig !== oldSig))) || document.querySelector('.el-loading-mask');
    }, 1800, 180);

    if (!reacted) {
      const searchBtn = findNearestSearchButton(input);
      if (searchBtn) searchBtn.click();
    }

    const ok = await waitUntil(() => readPagination().total > 0 && getPageData().length > 0, 30000);
    if (!ok) {
      status('搜索结果等待超时，请手动确认页面');
      recordInfo('搜索等待超时', 'warn');
      return false;
    }

    await sleep(1800);
    closeSiteDropdowns();
    const p = readPagination();
    status(`搜索完成，共 ${p.total} 条`);
    updateLogSummary(`找到 ${p.total} 条`);
    recordRow({ page: getCurrentPage() || 1, pageRows: getPageData().length, totalRows: p.total, stateText: '搜索完成', level: 'done' });
    return true;
  }

  async function goFirstPage() {
    if (getCurrentPage() === 1) return true;
    const one = [...document.querySelectorAll('.el-pager li')].find(x => x.innerText.trim() === '1');
    if (!one) return false;
    const oldSig = getSignature();
    one.click();
    const ok = await waitUntil(() => getCurrentPage() === 1 && (getSignature() !== oldSig || getCurrentPage() === 1), 25000);
    if (ok) await sleep(1800);
    return ok;
  }

  async function runAll() {
    if (state.running) {
      status('任务正在运行');
      return;
    }

    const name = document.getElementById('nh-drug')?.value.trim();
    if (name) {
      const ok = await searchDrug();
      if (!ok) return;
    }

    // 一键全流程总是从全新任务开始，但不影响“导出后清理”的偏好设置。
    await resetTaskData();
    clearLogRows();
    const first = await goFirstPage();
    if (!first) {
      status('无法回到第1页，请手动点击第1页后再试');
      recordInfo('无法回到第1页', 'warn');
      return;
    }
    await startHarvest(true);
  }

  function pauseHarvest() {
    state.paused = true;
    status('已暂停；点击“开始 / 继续”恢复');
    updateLogSummary('已暂停');
    recordInfo('任务暂停', 'warn');
  }

  async function waitWhilePaused() {
    while (state.paused) await sleep(500);
  }

  async function startHarvest(fromFresh = false) {
    if (state.running) {
      if (state.paused) {
        state.paused = false;
        status('继续运行');
        updateLogSummary('继续采集');
      }
      return;
    }

    state.running = true;
    state.paused = false;

    const p = readPagination();
    state.total = p.total;
    state.pageSize = p.pageSize;
    state.totalPages = p.totalPages;

    if (!state.total || !state.totalPages) {
      state.running = false;
      status('没有检测到查询结果，请先搜索药品');
      recordInfo('未检测到查询结果', 'warn');
      return;
    }

    if (getCurrentPage() !== 1) {
      const ok = await goFirstPage();
      if (!ok) {
        state.running = false;
        status('请先手动点击第1页');
        recordInfo('无法进入第1页', 'warn');
        return;
      }
    }

    if (fromFresh || state.result.length === 0) {
      state.result = [];
      state.pageSignatures = new Set();
      const data = getPageData();
      const sig = getSignature();
      if (!data.length || !sig) {
        state.running = false;
        status('第1页没有读取到数据');
        recordInfo('第1页读取失败', 'warn');
        return;
      }
      state.pageSignatures.add(sig);
      state.lastSignature = sig;
      data.forEach(x => state.result.push({ 产品名称: x.产品名称, 生产单位: x.生产单位 }));
      await saveState(1);
      progress(1, state.totalPages);
      updateLogSummary(`1/${state.totalPages} 页 · ${state.result.length}/${state.total} 条`);
      recordRow({ page: `1/${state.totalPages}`, pageRows: data.length, totalRows: state.result.length, stateText: '✓ 成功', level: 'ok' });
    }

    status(`正在采集，共 ${state.totalPages} 页`);

    for (let page = 2; page <= state.totalPages; page++) {
      await waitWhilePaused();
      if (!state.running) return;
      state.currentTarget = page;

      let success = false;
      for (let attempt = 1; attempt <= 4; attempt++) {
        await waitWhilePaused();

        if (getCurrentPage() === page && getSignature() === state.lastSignature) {
          document.querySelector('.btn-prev')?.click();
          await sleep(6500);
        }

        if (getCurrentPage() === page - 1) {
          document.querySelector('.btn-next')?.click();
        }

        const ok = await waitUntil(() => {
          const sig = getSignature();
          return getCurrentPage() === page && sig && sig !== state.lastSignature;
        }, 30000);

        if (ok) {
          await sleep(2200);
          const data = getPageData();
          const sig = getSignature();
          if (data.length && sig !== state.lastSignature && !state.pageSignatures.has(sig)) {
            state.pageSignatures.add(sig);
            state.lastSignature = sig;
            data.forEach(x => state.result.push({ 产品名称: x.产品名称, 生产单位: x.生产单位 }));
            await saveState(page);
            progress(page, state.totalPages);
            status(`第 ${page}/${state.totalPages} 页成功，累计 ${state.result.length} 条`);
            updateLogSummary(`${page}/${state.totalPages} 页 · ${state.result.length}/${state.total} 条`);
            recordRow({ page: `${page}/${state.totalPages}`, pageRows: data.length, totalRows: state.result.length, stateText: '✓ 成功', level: 'ok' });
            success = true;
            break;
          }
        }

        const waitSec = 20 * attempt;
        status(`第 ${page} 页未更新，${waitSec} 秒后重试…`);
        updateLogSummary(`第 ${page} 页等待重试`);
        recordRow({ page: `${page}/${state.totalPages}`, pageRows: '—', totalRows: state.result.length, stateText: `! ${waitSec}s 重试`, level: 'warn' });
        await sleep(waitSec * 1000);
      }

      if (!success) {
        state.running = false;
        await saveState(page - 1);
        status(`第 ${page} 页连续失败，已停止；前面数据已保存`);
        updateLogSummary(`停止在第 ${page} 页`);
        recordRow({ page: `${page}/${state.totalPages}`, pageRows: '—', totalRows: state.result.length, stateText: '■ 已停止', level: 'error' });
        return;
      }

      const delay = 6500 + Math.floor(Math.random() * 3500);
      await sleep(delay);
    }

    state.running = false;
    status(`全部完成：${state.result.length} 条，正在导出 CSV`);
    updateLogSummary(`完成 · ${state.result.length} 条`);
    recordRow({ page: `${state.totalPages}/${state.totalPages}`, pageRows: '—', totalRows: state.result.length, stateText: '★ 全部完成', level: 'done' });
    await exportCSV({ fromAutoRun: true });
  }

  async function exportCSV({ fromAutoRun = false } = {}) {
    if (!state.result.length) {
      await loadSaved();
    }
    if (!state.result.length) {
      status('没有可导出的数据');
      recordInfo('没有可导出的数据', 'warn');
      return;
    }

    let csv = '产品名称,生产单位\n';
    for (const x of state.result) {
      const n = String(x.产品名称 || '').replace(/"/g, '""');
      const c = String(x.生产单位 || '').replace(/"/g, '""');
      csv += `"${n}","${c}"\n`;
    }

    const drug = document.getElementById('nh-drug')?.value.trim();
    const filename = (drug ? drug + '_' : '') + '药品生产单位数据.csv';
    const exportedCount = state.result.length;

    chrome.runtime.sendMessage({ type: 'DOWNLOAD_CSV', csv, filename }, async res => {
      if (res?.ok) {
        status(`CSV 已下载：${filename}`);
        updateLogSummary(`CSV 已下载 · ${exportedCount} 条`);
        recordRow({ page: '✓', pageRows: '—', totalRows: exportedCount, stateText: 'CSV 已下载', level: 'done' });

        if (state.cleanupMode === 'auto') {
          await clearTask({ preserveDisplay: true, auto: true });
        } else if (fromAutoRun) {
          status(`CSV 已下载：${filename}；任务数据已保留`);
        }
      } else {
        status('CSV 下载失败：' + (res?.error || '未知错误'));
        recordInfo('CSV 下载失败', 'error');
      }
    });
  }

  function showHelp() {
    const h = document.getElementById('nh-help');
    if (h) h.style.display = 'flex';
  }

  buildUI();
  loadPreferences().catch(() => {});
  loadSaved().catch(() => {});
})();
