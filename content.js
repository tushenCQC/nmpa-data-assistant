(() => {
  if (window.__NMPA_HELPER_LOADED__) return;
  window.__NMPA_HELPER_LOADED__ = true;

  const STORE_DATA = 'nmpa_helper_result_v2';
  const STORE_META = 'nmpa_helper_meta_v2';
  const STORE_PREF = 'nmpa_helper_pref_v2';
  const state = {
    busy: false,
    running: false,
    paused: false,
    stop: null,
    wake: null,
    meta: null,
    unconfirmedSignature: null,
    confirmedSearch: null,
    result: [],
    pageSignatures: new Set(),
    cleanupMode: 'auto'
  };

  async function sleep(ms) {
    do {
      if (state.stop) throw new Error('任务已停止');
      await new Promise(resolve => {
        const timer = setTimeout(resolve, ms);
        state.wake = () => { clearTimeout(timer); resolve(); };
      });
      state.wake = null;
      ms = 500;
    } while (state.paused);
    if (state.stop) throw new Error('任务已停止');
  }

  // Never let a cleared or paused loop race the next command.
  async function runAction(action) {
    if (state.busy) {
      if (state.running && !state.stop) {
        if (action === startHarvest && state.paused) {
          state.paused = false;
          status('继续采集');
        } else if (action === clearTask || (action === exportCSV && state.paused)) {
          state.stop = action;
          state.wake?.();
        }
      }
      return;
    }
    state.busy = true;
    try {
      await action();
    } catch (err) {
      if (!state.stop) {
        status('操作停止：' + err.message);
        recordInfo('操作停止，请检查任务', 'error');
      }
    } finally {
      const next = state.stop;
      state.stop = null;
      state.running = state.paused = state.busy = false;
      if (next) await runAction(next);
    }
  }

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
    searchIcon.addEventListener('click', () => runAction(searchDrug));
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        runAction(searchDrug);
      }
    });
    searchWrap.append(input, searchIcon);

    const grid = el('div', { class: 'nh-grid' });
    const btnCheck = button('检查当前页', inspectCurrentPage);
    const btnStart = button('开始 / 继续', () => runAction(startHarvest));
    const btnPause = button('暂停', pauseHarvest, 'warn');
    const btnExport = button('导出 CSV', () => runAction(exportCSV));
    const btnHelp = button('网页卡住？', showHelp, 'warn');
    const btnLoad = button('读取已保存', () => runAction(loadSaved));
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
    manualClear.addEventListener('click', () => runAction(clearTask));

    cleanup.append(cleanupChoices, manualClear);
    cleanup.addEventListener('change', async e => {
      const v = e.target?.value;
      if (!['auto', 'manual'].includes(v)) return;
      state.cleanupMode = v;
      updateCleanupUI();
      try {
        await chrome.storage.local.set({ [STORE_PREF]: { cleanupMode: v } });
      } catch {
        document.getElementById('nh-status').textContent = '状态：清理设置仅本页生效，未能保存';
      }
    });

    const big = el('button', { id: 'nh-run-all', text: '▶ 一键全流程开始' });
    big.addEventListener('click', () => runAction(runAll));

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

  function getSignature(rows = getPageData()) {
    return rows.map(x => [x.批准文号, x.产品名称, x.生产单位, x.本位码].join('|')).join('||');
  }

  function resultsLoading() {
    // A fixed, full-screen Element UI mask can have a null offsetParent.
    return [...document.querySelectorAll('.el-loading-mask')].some(mask =>
      mask.getClientRects().length && getComputedStyle(mask).visibility !== 'hidden');
  }

  async function waitForStablePage(page, previous, expectedRows) {
    let signature = '';
    let since = 0;
    let rows;
    const stable = await waitUntil(() => {
      rows = !resultsLoading() && getCurrentPage() === page ? getPageData() : [];
      // During a search, the new result count is not known in advance.
      const count = expectedRows ?? firstPageCount();
      const next = rows.length === count ? getSignature(rows) : '';
      if (next !== signature) {
        signature = next;
        since = Date.now();
      }
      return signature && signature !== previous && Date.now() - since >= 2200;
    }, 30000, 400);
    if (resultsLoading()) throw new Error(`第 ${page} 页仍在加载，请等待网页完成后继续`);
    return stable ? { rows, signature } : null;
  }

  function getCurrentPage() {
    return Number(document.querySelector('.el-pager li.active')?.innerText.trim() || 0);
  }

  function readPagination() {
    const totalText = document.querySelector('.el-pagination__total')?.innerText || '';
    const total = Number(totalText.match(/\d+/)?.[0] || 0);
    let pageSize = 10;
    const sizeBox = document.querySelector('.el-pagination__sizes');
    const sm = (sizeBox?.querySelector('input')?.value || sizeBox?.innerText)?.match(/\d+/);
    if (sm) pageSize = Number(sm[0]) || 10;
    const totalPages = total ? Math.ceil(total / pageSize) : 0;
    return { total, pageSize, totalPages };
  }

  function firstPageCount() {
    const { total, pageSize } = readPagination();
    return Math.min(total, pageSize);
  }

  async function waitUntil(check, timeout = 30000, every = 500) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      if (check()) return true;
      await sleep(every);
    }
    return false;
  }

  function request(message) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(message, response => {
        const error = chrome.runtime.lastError?.message || response?.error;
        if (!response?.ok || error) reject(new Error(error || '无法确认操作结果'));
        else resolve();
      });
    });
  }

  function revision() {
    return state.meta?.revision ?? state.meta?.savedAt ?? null;
  }

  async function savePage(page, rows, signature, pagination, query, fresh) {
    const result = fresh ? [] : state.result.slice();
    const signatures = fresh ? [] : [...state.pageSignatures];
    signatures.push(signature);
    for (const { 产品名称, 生产单位 } of rows) result.push({ 产品名称, 生产单位 });
    const meta = {
      ...pagination, query, lastPage: page, savedAt: Date.now(),
      revision: crypto.getRandomValues(new Uint32Array(4)).join('-')
    };
    // Commit in memory only after the two storage keys are saved together.
    try {
      await request({ type: 'SAVE_TASK', expected: revision(), data: { result, signatures }, meta });
    } catch (err) {
      throw new Error(`第 ${page} 页保存失败，已停止采集。${err.message}`);
    }
    state.result = result;
    state.pageSignatures = new Set(signatures);
    state.meta = meta;
  }

  async function loadSaved() {
    const all = await chrome.storage.local.get([STORE_DATA, STORE_META]);
    const data = all[STORE_DATA];
    const meta = all[STORE_META];
    state.meta = meta || null;
    state.result = data?.result || [];
    state.pageSignatures = new Set(data?.signatures || []);
    if (!state.result.length) {
      status('没有已保存的数据');
      recordInfo('没有已保存数据', 'muted');
      return;
    }
    status(`已读取 ${state.result.length} 条，最后保存页：${meta?.lastPage || '?'}`);
    progress(meta?.lastPage || 0, meta?.totalPages || 0);
    updateLogSummary(`已保存 ${state.result.length} 条`);
    recordRow({ page: meta?.lastPage || '—', pageRows: '—', totalRows: state.result.length, stateText: '已读取保存', level: 'info' });
  }

  async function clearTask(auto = false) {
    await request({ type: 'CLEAR_TASK', expected: revision() });
    state.result = [];
    state.pageSignatures.clear();
    state.meta = null;
    if (!auto) {
      progress(0, 0);
      clearLogRows();
      status('当前任务已清除');
      recordInfo('任务已清除', 'muted');
    } else {
      status('CSV 已下载；当前任务已自动清除');
      updateLogSummary('已导出并自动清除');
      recordRow({ page: '✓', pageRows: '—', totalRows: '—', stateText: '任务已自动清除', level: 'done' });
    }
  }

  function inspectCurrentPage() {
    const data = getPageData();
    const p = readPagination();
    const cp = getCurrentPage();
    if (!state.busy && !resultsLoading() && cp === 1 && data.length && data.length === firstPageCount() &&
        state.unconfirmedSignature === getSignature(data)) {
      state.unconfirmedSignature = null;
      status('请核对官网结果，确认无误后点击“开始 / 继续”');
    } else {
      status(`当前第 ${cp || '?'} 页；本页 ${data.length} 条；网页共 ${p.total || '?'} 条`);
    }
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
      const top = r.top + window.scrollY;
      return r.width >= 150 && ((r.top >= 0 && r.top < 430) || (top >= 0 && top < 430));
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

  async function searchDrug(reuseConfirmed = false) {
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

    if (resultsLoading()) {
      status('当前结果仍在加载，请稍后再搜索');
      return false;
    }
    const oldSig = getSignature();
    const { total: oldTotal, pageSize } = readPagination();
    const confirmed = state.confirmedSearch;
    if (reuseConfirmed && confirmed?.query === name && input.value.trim() === name &&
        getCurrentPage() === 1 && confirmed.signature === oldSig &&
        confirmed.total === oldTotal && confirmed.pageSize === pageSize) return true;

    // The site's input may already contain the new query while rows are still stale.
    state.confirmedSearch = null;
    state.unconfirmedSignature = oldSig;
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

    // A loader or count change suppresses the fallback click, never proves success.
    const reacted = () => resultsLoading() || readPagination().total !== oldTotal || getSignature() !== oldSig;
    if (!(await waitUntil(reacted, 1800, 180))) {
      const searchBtn = findNearestSearchButton(input);
      if (searchBtn) searchBtn.click();
    }

    const stable = await waitForStablePage(1, oldSig);
    const current = input.isConnected ? input : findSiteSearchInput();
    if (!stable || current?.value.trim() !== name) {
      status('搜索结果等待超时，请在官网手动核对，再点“检查当前页”和“开始 / 继续”');
      recordInfo('未确认新结果，已停止', 'warn');
      return false;
    }

    state.unconfirmedSignature = null;
    closeSiteDropdowns();
    const p = readPagination();
    state.confirmedSearch = { query: name, signature: stable.signature, total: p.total, pageSize: p.pageSize };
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
    const ok = await waitUntil(() => !resultsLoading() && getCurrentPage() === 1 && getSignature() && getSignature() !== oldSig, 25000);
    if (ok) await sleep(1800);
    return ok;
  }

  async function runAll() {
    state.running = true;
    const name = document.getElementById('nh-drug')?.value.trim();
    if (name && !(await searchDrug(true))) return;
    clearLogRows();
    // Replace the previous checkpoint only when page one is ready to save.
    await startHarvest(true, name ? state.confirmedSearch : null);
  }

  function pauseHarvest() {
    if (!state.running || state.stop) return;
    state.paused = true;
    status('已暂停；点击“开始 / 继续”恢复');
    updateLogSummary('已暂停');
    recordInfo('任务暂停', 'warn');
  }

  async function startHarvest(fromFresh = false, search = null) {
    state.running = true;
    if (!(await waitUntil(() => !resultsLoading()))) throw new Error('结果仍在加载，请等待网页完成后继续');
    if (state.unconfirmedSignature === getSignature()) {
      throw new Error('搜索结果尚未更新，请在官网手动核对，再点“检查当前页”和“开始 / 继续”');
    }
    if (!readPagination().total) throw new Error('没有检测到查询结果，请先搜索药品');
    if (!(await goFirstPage())) throw new Error('无法进入第1页，请手动确认');
    const p = readPagination();
    const { total, totalPages, pageSize } = p;
    let queryInput = findSiteSearchInput() || document.getElementById('nh-drug');
    const query = queryInput.value.trim();
    const saved = fromFresh || !state.result.length ? [] : [...state.pageSignatures];
    const mismatch = '当前结果与已保存任务不符，请恢复原查询或用一键全流程重新开始';
    if (search && (search.query !== query || search.total !== total || search.pageSize !== pageSize)) {
      throw new Error('搜索结果已变化，请核对网页');
    }
    if (!total || !totalPages) throw new Error('没有检测到查询结果，请先搜索药品');
    if (!fromFresh && state.result.length) {
      const meta = state.meta;
      if (!saved.length || meta?.lastPage !== saved.length || saved.length > totalPages ||
          meta.total !== total || meta.pageSize !== pageSize || meta.totalPages !== totalPages ||
          (meta.query != null && meta.query !== query) ||
          state.result.length !== Math.min(saved.length * pageSize, total)) {
        throw new Error(mismatch);
      }
    }

    function checkQuery() {
      const current = readPagination();
      if (!queryInput.isConnected) queryInput = findSiteSearchInput();
      if (current.total !== total || current.pageSize !== pageSize || queryInput?.value.trim() !== query) {
        throw new Error(mismatch);
      }
    }

    // Recheck each saved page in order, including for older checkpoints without a query.
    const approvals = new Set();
    let previous = '';
    for (let page = 1; page <= totalPages; page++) {
      if (state.paused || state.stop) await sleep(0);
      checkQuery();
      if (page > 1 && (resultsLoading() || getCurrentPage() !== page - 1 || getSignature() !== previous)) {
        throw new Error('网页结果已切换，请确认查询后继续');
      }
      const expectedRows = Math.min(pageSize, total - (page - 1) * pageSize);
      let rows, signature;
      for (let attempt = 1; attempt <= 4; attempt++) {
        checkQuery();
        if (page > 1) {
          if (getCurrentPage() === page && getSignature() === previous) {
            document.querySelector('.btn-prev')?.click();
            await sleep(6500);
            checkQuery();
          }
          if (getCurrentPage() === page - 1 && getSignature() === previous) {
            document.querySelector('.btn-next')?.click();
          }
        }
        const stable = await waitForStablePage(page, previous, expectedRows);
        checkQuery();
        if (stable && (page <= saved.length || page === 1 || !state.pageSignatures.has(stable.signature))) {
          ({ rows, signature } = stable);
          break;
        }
        if (page === 1 || attempt === 4) {
          throw new Error(`第 ${page} 页未更新或条数不符，请检查网页后继续`);
        }
        const waitSec = 20 * attempt;
        status(`第 ${page} 页未更新，${waitSec} 秒后重试…`);
        updateLogSummary(`第 ${page} 页等待重试`);
        recordRow({ page: `${page}/${totalPages}`, pageRows: '—', totalRows: state.result.length, stateText: `! ${waitSec}s 重试`, level: 'warn' });
        await sleep(waitSec * 1000);
      }

      if (page === 1 && search && search.signature !== signature) throw new Error('搜索结果已变化，请核对网页');
      for (const row of rows) {
        // Names and manufacturers may repeat. Missing numbers cannot establish identity.
        const approval = row.批准文号.normalize('NFKC').replace(/\s/g, '').toUpperCase();
        if (!/\d/.test(approval) || /^0+$/.test(approval)) continue;
        if (approvals.has(approval)) throw new Error(`第 ${page} 页批准文号重复，请核对网页后继续`);
        approvals.add(approval);
      }
      if (page <= saved.length) {
        if (signature !== saved[page - 1] || rows.some((row, i) => {
          const old = state.result[(page - 1) * pageSize + i];
          return old?.产品名称 !== row.产品名称 || old?.生产单位 !== row.生产单位;
        })) throw new Error(mismatch);
        status(`已核对第 ${page}/${saved.length} 页，正在继续采集`);
      } else {
        await savePage(page, rows, signature, p, query, page === 1);
        if (state.paused || state.stop) await sleep(0);
        progress(page, totalPages);
        status(page === 1 ? `正在采集，共 ${totalPages} 页` : `第 ${page}/${totalPages} 页成功，累计 ${state.result.length} 条`);
        updateLogSummary(`${page}/${totalPages} 页 · ${state.result.length}/${total} 条`);
        recordRow({ page: `${page}/${totalPages}`, pageRows: rows.length, totalRows: state.result.length, stateText: '✓ 成功', level: 'ok' });
      }
      previous = signature;
      if (page > 1) await sleep(6500 + Math.floor(Math.random() * 3500));
    }

    checkQuery();
    if (resultsLoading() || getCurrentPage() !== totalPages || getSignature() !== previous || state.result.length !== total) {
      throw new Error('结果已变化，未自动导出，请检查已保存的数据');
    }
    state.running = false;
    status(`全部完成：${state.result.length} 条，正在导出 CSV`);
    updateLogSummary(`完成 · ${state.result.length} 条`);
    recordRow({ page: `${totalPages}/${totalPages}`, pageRows: '—', totalRows: state.result.length, stateText: '★ 全部完成', level: 'done' });
    await exportCSV();
  }

  async function exportCSV() {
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

    const drug = state.meta?.query?.trim();
    const filename = (drug ? drug + '_' : '') + '药品生产单位数据.csv';
    const exportedCount = state.result.length;

    status(`正在等待 CSV 下载确认：${exportedCount} 条`);
    try {
      await request({ type: 'DOWNLOAD_CSV', csv, filename });
    } catch (err) {
      status(`CSV 下载未确认：${err.message}；已保留数据，可重新导出`);
      recordInfo('CSV 下载未确认', 'error');
      return;
    }
    updateLogSummary(`CSV 已下载 · ${exportedCount} 条`);
    recordRow({ page: '✓', pageRows: '—', totalRows: exportedCount, stateText: 'CSV 已下载', level: 'done' });
    if (state.cleanupMode === 'auto' && state.meta?.lastPage === state.meta?.totalPages &&
        state.meta?.total === exportedCount) {
      try {
        await clearTask(true);
      } catch (err) {
        status(`CSV 已下载；未自动清除：${err.message}`);
        recordInfo('未自动清除', 'warn');
      }
    } else {
      status(`CSV 已下载：${filename}；任务数据已保留`);
    }
  }

  function showHelp() {
    const h = document.getElementById('nh-help');
    if (h) h.style.display = 'flex';
  }

  buildUI();
  runAction(async () => {
    try {
      await loadPreferences();
    } catch {
      state.cleanupMode = 'manual';
      updateCleanupUI();
      recordInfo('无法读取清理设置，改为手动清除', 'warn');
    }
    await loadSaved();
  });
})();
