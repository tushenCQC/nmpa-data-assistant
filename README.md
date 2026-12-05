# 药监局数据助手 · NMPA Data Assistant

[中文](#中文) · [English](#english)

## 中文

这是一个 Microsoft Edge 扩展，适用于国家药品监督管理局（NMPA）的药品数据查询页面。它在页面上添加一个操作面板，可以搜索药品、逐页读取结果，并将产品名称和生产单位导出为 CSV。

### 安装和使用

1. 下载并解压本仓库。在 Edge 地址栏打开 `edge://extensions`，开启「开发人员模式」。
2. 点击「加载解压缩的扩展」，选择含有 `manifest.json` 的文件夹。
3. 打开药监局数据查询的药品结果页。扩展加载前页面已经打开时，刷新一次。[国家药监局数据查询](https://datasearch.nmpa.gov.cn/)
4. 在助手的搜索框输入药品名称并回车。出现结果后，点击「一键全流程开始」。也可以用「检查当前页」「开始 / 继续」「暂停」分步操作。
5. 完成后打开下载的 UTF-8 CSV。列名为「产品名称」和「生产单位」。

扩展通过网页的搜索和翻页按钮读取结果，逐页保存进度。查询结果和清理设置保存在浏览器本地扩展存储。默认在发起 CSV 下载后清理任务缓存，也可以选择手动清理。药监局网页布局变动时，读取功能可能需要更新。

源码采用 [MIT 许可证](LICENSE)。

## English

This Microsoft Edge extension adds a panel to the National Medical Products Administration (NMPA) drug search results page. It searches for medicines, reads results page by page, and exports product names and manufacturers to CSV.

### Install and use

1. Download and unzip this repository. In Edge, open `edge://extensions` and turn on **Developer mode**.
2. Select **Load unpacked** and choose the folder containing `manifest.json`.
3. Open the NMPA drug search results page. Refresh it if it was open before you loaded the extension. [NMPA Data Search](https://datasearch.nmpa.gov.cn/)
4. Enter a medicine name in the assistant's search box and press Enter. Once results appear, click **一键全流程开始** (Run all). You can also inspect the current page, start or resume collection, and pause it from the panel.
5. Open the downloaded UTF-8 CSV. Its two columns are product name and manufacturer.

The extension uses the site's search and pagination controls and saves progress after each page. It stores results and cleanup preferences in local browser extension storage. By default, it clears the task cache after initiating a CSV download. Manual cleanup is also available. Changes to the NMPA page layout may require an extension update.

The source code is available under the [MIT License](LICENSE).
