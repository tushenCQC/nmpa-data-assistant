const STORE_DATA = 'nmpa_helper_result_v2';
const STORE_META = 'nmpa_helper_meta_v2';

// All tabs share one checkpoint. Serialize the version check and write together.
let pendingWrite = Promise.resolve();
async function updateTask(msg) {
  const meta = (await chrome.storage.local.get([STORE_META]))[STORE_META];
  if ((meta?.revision ?? meta?.savedAt ?? null) !== msg.expected) {
    throw new Error('其他页面已更新任务，请先读取已保存的数据');
  }
  if (msg.type === 'CLEAR_TASK') {
    await chrome.storage.local.remove([STORE_DATA, STORE_META]);
  } else {
    await chrome.storage.local.set({ [STORE_DATA]: msg.data, [STORE_META]: msg.meta });
  }
  return { ok: true };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'SAVE_TASK' || msg?.type === 'CLEAR_TASK') {
    pendingWrite = pendingWrite.then(() => updateTask(msg))
      .then(sendResponse, err => sendResponse({ ok: false, error: err.message }));
    return true;
  }
  if (msg?.type !== 'DOWNLOAD_CSV') return;

  const bom = '\uFEFF';
  const url = 'data:text/csv;charset=utf-8,' + encodeURIComponent(bom + (msg.csv || ''));
  let finished = false;
  const timeout = setTimeout(() => finish({ ok: false, error: '等待下载确认超时，请检查下载记录' }), 60000);
  function finish(response) {
    if (finished) return;
    finished = true;
    clearTimeout(timeout);
    sendResponse(response);
  }
  // The file may already be complete before download() returns its ID.
  async function checkDownload(id) {
    if (finished) return;
    try {
      const [item] = await chrome.downloads.search({ id });
      if (item?.state === 'complete') return finish({ ok: true, downloadId: id });
      if (item?.state !== 'in_progress') return finish({ ok: false, error: '下载已中断或取消' });
      if (!finished) setTimeout(() => checkDownload(id), 500);
    } catch (err) {
      finish({ ok: false, error: err.message });
    }
  }
  chrome.downloads.download({
    url,
    filename: msg.filename || '药品生产单位数据.csv',
    saveAs: false
  }, downloadId => {
    const err = chrome.runtime.lastError;
    if (err || !Number.isInteger(downloadId)) {
      finish({ ok: false, error: err?.message || '无法启动下载' });
    } else {
      checkDownload(downloadId);
    }
  });
  return true;
});
