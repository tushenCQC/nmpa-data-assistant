# 药监局数据助手 · NMPA Data Assistant

[中文](#中文) · [English](#english)

## 下载 / Download

**Microsoft Edge · ZIP**

[下载 v1.1.1 扩展 ZIP / Download the v1.1.1 extension ZIP](https://github.com/tushenCQC/nmpa-data-assistant/releases/download/v1.1.1/nmpa-data-assistant-v1.1.1-edge.zip) · [发布说明 / Release notes](https://github.com/tushenCQC/nmpa-data-assistant/releases/tag/v1.1.1)

解压后，在 Edge 的扩展管理页选择「加载解压缩的扩展」。 Unzip the file and choose **Load unpacked** on the Edge extensions page.

## 运行截图 / Screenshots

![采集完成并导出 CSV / Collection complete and CSV exported](https://github.com/tushenCQC/nmpa-data-assistant/releases/download/v1.1.1/nmpa-03-exported.png)

| 待采集 / Ready to collect | 采集中 / Collecting |
| --- | --- |
| ![药品结果页和助手面板 / Drug results and assistant panel](https://github.com/tushenCQC/nmpa-data-assistant/releases/download/v1.1.1/nmpa-01-ready.png) | ![正在逐页采集 / Collecting results page by page](https://github.com/tushenCQC/nmpa-data-assistant/releases/download/v1.1.1/nmpa-02-collecting.png) |

截图使用演示数据。 Screenshots use demonstration data.

## 中文

这是一个 Microsoft Edge 扩展，适用于国家药品监督管理局（NMPA）的药品数据查询页面。它在页面上添加一个操作面板，可以搜索药品、逐页读取结果，并将产品名称和生产单位导出为 CSV。

### 安装和使用

1. 下载并解压上面的扩展 ZIP。在 Edge 地址栏打开 `edge://extensions`，开启「开发人员模式」。
2. 点击「加载解压缩的扩展」，选择含有 `manifest.json` 的文件夹。
3. 打开药监局数据查询的药品结果页。扩展加载前页面已经打开时，刷新一次。[国家药监局数据查询](https://datasearch.nmpa.gov.cn/)
4. 在助手的搜索框输入药品名称并回车。出现结果后，点击「一键全流程开始」。也可以用「检查当前页」「开始 / 继续」「暂停」分步操作。
5. 完成后打开下载的 UTF-8 CSV。列名为「产品名称」和「生产单位」。

如果搜索后表格没有变化，助手会暂停，避免把旧结果当作新结果。请在官网核对查询词和表格，确认无误后点击「检查当前页」，再点击「开始 / 继续」。

### 中断后继续

重新打开同一查询，点击「读取已保存」和「开始 / 继续」。扩展会逐页核对先前采集的内容，再继续采集。「一键全流程开始」会开启新任务。如果查询结果发生变化，请先导出已保存的数据。

扩展会等表格加载完成、行数和内容稳定后再保存。如果发现重复的批准文号，会停止采集并保留上次保存的进度。请核对网页后再继续。产品名称或生产单位相同的记录不会因此合并。

扩展把进度保存在浏览器本地。暂停时导出部分数据会保留进度。默认在采集全部完成且 Edge 确认 CSV 下载成功后清理缓存。取消下载、下载失败或长时间未收到确认时，可以点击「导出 CSV」重试。选择「保留，手动清除」可在导出后继续保留数据。

更新已经加载的扩展时，把新版文件放回原目录，在 `edge://extensions` 点击「重新加载」，再刷新药品结果页。

源码采用 [MIT 许可证](LICENSE)。

## English

This Microsoft Edge extension adds a panel to the National Medical Products Administration (NMPA) drug search results page. It searches for medicines, reads results page by page, and exports product names and manufacturers to CSV.

### Install and use

1. Download the extension ZIP above and unzip it. In Edge, open `edge://extensions` and turn on **Developer mode**.
2. Select **Load unpacked** and choose the folder containing `manifest.json`.
3. Open the NMPA drug search results page. Refresh it if it was open before you loaded the extension. [NMPA Data Search](https://datasearch.nmpa.gov.cn/)
4. Enter a medicine name in the assistant's search box and press Enter. Once results appear, click **一键全流程开始** (Run all). You can also inspect the current page, start or resume collection, and pause it from the panel.
5. Open the downloaded UTF-8 CSV. Its two columns are product name and manufacturer.

If a search leaves the table unchanged, the assistant stops to avoid collecting stale rows. Verify the query and results on the website, then click **检查当前页** (Check current page) followed by **开始 / 继续** (Start or resume).

### Resume an interrupted task

Open the same query, click **读取已保存** (Load saved results), then **开始 / 继续** (Start or resume). The extension checks the pages already collected before moving on. **一键全流程开始** (Run all) starts a new task. If the results have changed, export the saved rows first.

The extension waits for the table to finish loading and the rows to stabilize. If it detects a repeated approval number, collection stops and the previous checkpoint remains available. Check the website before resuming. Rows that share a product name or manufacturer are kept separately.

Progress is stored locally in the browser. Exporting partial results while paused keeps the checkpoint. By default, the extension clears the cache once all pages have been collected and Edge confirms the CSV download finished. If the download is canceled, fails, or times out, use **导出 CSV** (Export CSV) to try again. Choose manual cleanup to keep the data after export.

To update an unpacked installation, replace the files in the original folder, click **Reload** in `edge://extensions`, and refresh the results page.

The source code is available under the [MIT License](LICENSE).

## 源码导读 / Source guide

- 扩展入口、匹配页面和权限。 Extension entry point, page matching, and permissions. [manifest.json](manifest.json)
- 搜索面板、翻页采集和本地任务缓存。 Search panel, pagination, and task storage. [content.js](content.js)
- 将 CSV 交给 Edge 下载。 Hands the CSV to Edge for download. [background.js](background.js)

工具可直接读取纯文本索引，查找说明、安装包和源码入口。 Tools can read the plain-text index for documentation, downloads, and source files. [llms.txt](https://raw.githubusercontent.com/tushenCQC/nmpa-data-assistant/main/llms.txt)
