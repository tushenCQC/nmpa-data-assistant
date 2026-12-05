chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== 'DOWNLOAD_CSV') return;

  const bom = '\uFEFF';
  const url = 'data:text/csv;charset=utf-8,' + encodeURIComponent(bom + (msg.csv || ''));
  chrome.downloads.download({
    url,
    filename: msg.filename || '药品生产单位数据.csv',
    saveAs: false
  }, downloadId => {
    const err = chrome.runtime.lastError;
    if (err) {
      sendResponse({ ok: false, error: err.message });
    } else {
      sendResponse({ ok: true, downloadId });
    }
  });
  return true;
});
