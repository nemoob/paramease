# ParamEase 使用说明

ParamEase 是一个本地运行的 Chrome URL GET 参数工具，可以搜索、编辑、新增和删除当前页面的参数，并自动处理编码与解码。

> 首版不包含 AB 查询、设备 ID 查询或数据中心信息查询。

## 环境要求

- Chrome 浏览器。
- 需要编辑的页面使用 `http://` 或 `https://`。
- 从源码开发或运行测试时，需要 Node.js 20 或更高版本。

## 安装扩展

### 从源码安装

1. 下载或克隆 ParamEase 仓库。
2. 在 Chrome 地址栏打开 `chrome://extensions`。
3. 打开右上角的“开发者模式”。
4. 点击“加载已解压的扩展程序”。
5. 选择仓库中的 `extension/` 目录。
6. 在 Chrome 扩展菜单中将 ParamEase 固定到工具栏。

### 从 ZIP 安装

1. 下载并解压 `paramease-v<version>.zip`。
2. 打开 `chrome://extensions` 并启用“开发者模式”。
3. 点击“加载已解压的扩展程序”。
4. 选择解压后包含 `manifest.json` 的目录。

Chrome 不能直接加载 ZIP 文件，必须先解压。

## 基本使用

先打开一个 HTTP 或 HTTPS 页面，例如：

```text
https://example.com/?title=%E4%B8%AD%E5%89%A7&tag=first&tag=last#part
```

然后点击工具栏中的 ParamEase 图标。扩展会显示：

- 自动解码后的 `title=中剧`。
- 两条独立的 `tag` 参数，不会因为参数名重复而合并。
- 当前编辑结果对应的完整 URL。

### 搜索参数

在搜索框输入参数名或参数值即可过滤列表：

- 搜索不区分大小写。
- 可以直接搜索解码后的中文。
- 搜索只影响显示结果，不改变参数顺序或 URL。

### 编辑参数

直接修改参数名或参数值。修改后：

- URL 预览会立即更新。
- 特殊字符会显示编码后的预览。
- “应用并刷新”按钮会变为可用。

### 新增参数

1. 在列表下方填写参数名和参数值。
2. 点击 `＋`。

参数名不能为空，参数值允许为空。例如新增：

```text
space = hello world
```

生成的 URL 中会编码为：

```text
space=hello+world
```

### 删除和撤销

- 点击参数行右侧的 `×` 删除当前这一条参数。
- 删除重复参数时，只会删除选中的那一条。
- 删除后可以点击“撤销”，参数会回到原来的位置。

### 复制或应用

- “复制链接”：复制当前编辑结果，不会跳转页面。
- “应用并刷新”：使用编辑后的 URL 更新当前标签页，并保留 `#fragment`。

没有修改时，“应用并刷新”保持禁用。修改后又恢复到原始参数时，也会重新禁用。

## 编码与解码

ParamEase 使用浏览器原生 `URL` 和 `URLSearchParams`：

- `%E4%B8%AD%E5%89%A7` 会显示为 `中剧`。
- 空格会在重建 URL 时编码为 `+`。
- `+`、`%`、emoji 等特殊字符会按 URL 标准重新编码。
- 重复参数、参数顺序、空值和 URL fragment 会保留。

只有在用户修改后应用 URL 时，查询字符串才可能按 Web 标准进行编码规范化。

## 切换主题

1. 点击右上角的齿轮按钮。
2. 选择一种主题：
   - Precision：默认浅色主题。
   - Aurora：深色玻璃质感主题。
   - Command：深色终端风格主题。

主题名称保存在 `chrome.storage.local`，关闭并重新打开弹窗后仍会保留。扩展不会显示动态数字角标。

## 不支持的页面

ParamEase 只编辑 HTTP 和 HTTPS 页面。以下页面不会被修改：

- `chrome://` 页面。
- `file://` 本地文件。
- Chrome Web Store 等浏览器限制页面。

在这些页面打开 ParamEase 时，会显示“当前页面不支持 URL 参数编辑”，所有编辑和应用操作保持禁用。

## 权限与隐私

扩展只申请两个权限：

- `activeTab`：用户主动打开 ParamEase 后，临时读取和更新当前标签页。
- `storage`：只保存用户选择的主题名称。

ParamEase 不会：

- 收集、保存或上传访问过的 URL 和参数。
- 发送网络请求。
- 接入账号、广告、分析或错误追踪服务。
- 使用后台进程、内容脚本或远程代码。

详细说明见 [隐私政策](../site/privacy.html)。

## 本地运行推广主页

在仓库根目录执行：

```sh
python3 -m http.server 4173 --directory site
```

然后打开：

```text
http://127.0.0.1:4173/
```

## 开发与验证

项目没有运行时或开发依赖，不需要执行 `npm install`。

```sh
node --version
npm run check
```

主要目录：

- `extension/`：可直接加载到 Chrome 的扩展代码。
- `site/`：推广主页、安装说明和隐私政策。
- `tests/`：URL 逻辑、弹窗行为、Manifest、网站和工作流测试。
- `.github/`：CI、GitHub Pages、Release 与社区模板。

修改扩展文件后，在 `chrome://extensions` 中点击 ParamEase 卡片上的刷新按钮，再重新打开插件验证。

发布前检查清单见 [release-checklist.md](release-checklist.md)。

## 常见问题

### 点击插件后提示当前页面不支持

请先切换到普通的 HTTP 或 HTTPS 页面。`chrome://extensions` 本身属于受限页面。

### 修改代码后界面没有变化

回到 `chrome://extensions`，刷新 ParamEase 扩展，然后关闭并重新打开弹窗。

### “应用并刷新”按钮不可用

只有参数内容与原始 URL 不同时按钮才会启用。仅搜索参数不会产生修改。

### 中文或空格重新编码后看起来不同

这是浏览器原生 URL 标准化结果。弹窗展示解码后的可读内容，应用时会生成合法的编码 URL。
