# ParamEase 设计规格

## 1. 产品定义

ParamEase 是一个开源的 Chrome 浏览器扩展，用于读取和管理当前页面 URL 中的 GET 参数。用户可以搜索、编辑、新增、删除参数，查看自动解码后的内容，并复制新 URL 或应用到当前标签页。

同一仓库还提供一个静态推广主页，用于展示功能、安装方法、隐私承诺、主题和开源信息。

产品标语：`Tune URL parameters without the mess.`

### 首版范围

- 读取当前 HTTP 或 HTTPS 标签页的 URL。
- 解析并按原始顺序展示 GET 参数。
- 搜索参数名和已解码的参数值。
- 编辑、新增、删除单条参数。
- 自动解码编辑内容，并在需要时展示规范化后的编码预览。
- 复制完整 URL。
- 将新 URL 应用到当前标签页并刷新。
- 提供 Precision、Aurora、Command 三套主题，默认 Precision。
- 提供静态推广主页、隐私页面和安装说明。
- 提供 16、32、48、128 像素扩展图标和主页使用的 SVG 标志。

### 明确不做

- 不提供设备 ID、AB 实验或数据中心查询。
- 不提供服务端、账号、同步或遥测。
- 不提供 content script、service worker 或 options 页面。
- 不申请全站访问权限或 `tabs` 权限。
- 不显示动态数字角标。
- 首版不支持 Firefox、Safari 和 Edge 商店发布。

## 2. 产品名称与视觉

- 产品名：`ParamEase`
- 仓库名：`paramease`
- 默认界面：Precision 高密度浅色表格。
- 可选主题：Aurora 深色玻璃质感、Command 深色终端风格。
- 三套主题共用同一 DOM、交互和布局，只通过 CSS 变量切换颜色、阴影与字体气质。
- 图标采用三个参数滑杆组成的圆角方形标志。图形必须在 16 像素工具栏尺寸下仍能辨认。
- 首版不显示动态角标，避免后台监听和额外权限。

## 3. 技术方案

项目使用原生 HTML、CSS 和 JavaScript，不引入运行时依赖、构建工具或 UI 框架。

选择原生方案的原因：

- Manifest V3 弹窗功能简单，不需要组件框架。
- 插件目录可以直接通过 Chrome 的“加载已解压的扩展程序”运行。
- 推广主页可以直接由 GitHub Pages 发布。
- 零依赖降低安全审计、维护和发布成本。

Chrome 扩展只包含弹窗页面，不包含后台进程。Manifest 只声明：

```json
{
  "permissions": ["activeTab", "storage"]
}
```

`activeTab` 只在用户主动点击扩展时临时读取当前标签页；`storage` 只保存主题选择。扩展不请求 `tabs`、`host_permissions`、`<all_urls>`、`scripting` 或网络访问权限。

## 4. 仓库结构

```text
paramease/
├── extension/
│   ├── manifest.json
│   ├── popup.html
│   ├── popup.css
│   ├── popup.js
│   ├── url-params.js
│   └── icons/
│       ├── icon-source.svg
│       ├── icon-16.png
│       ├── icon-32.png
│       ├── icon-48.png
│       └── icon-128.png
├── site/
│   ├── index.html
│   ├── install.html
│   ├── privacy.html
│   ├── styles.css
│   ├── app.js
│   └── assets/
│       ├── logo.svg
│       └── og-image.png
├── tests/
│   ├── url-params.test.js
│   ├── manifest.test.js
│   └── site.test.js
├── .github/
│   ├── ISSUE_TEMPLATE/
│   │   ├── bug.yml
│   │   └── feature.yml
│   ├── workflows/
│   │   ├── ci.yml
│   │   ├── pages.yml
│   │   └── release.yml
│   └── pull_request_template.md
├── docs/superpowers/
│   ├── specs/
│   └── plans/
├── .gitignore
├── AGENTS.md
├── CODE_OF_CONDUCT.md
├── CONTRIBUTING.md
├── LICENSE
├── README.md
├── SECURITY.md
└── package.json
```

职责边界：

- `url-params.js` 只处理 URL 与参数数据，不访问 DOM 或 Chrome API。
- `popup.js` 只负责 Chrome API、界面状态和事件绑定。
- `popup.css` 负责统一布局、主题变量和响应状态。
- `site/` 是独立静态站点，不导入扩展运行代码。
- `tests/` 使用 Node 内置测试运行器验证纯逻辑、Manifest 和静态站点关键结构。

## 5. 数据模型与 URL 处理

弹窗内部使用有序数组表示参数，避免对象覆盖重复参数：

```js
{
  id: "row-0",
  key: "tag",
  value: "中剧"
}
```

### 读取流程

1. 用户点击扩展图标。
2. `popup.js` 使用 `chrome.tabs.query({ active: true, currentWindow: true })` 获取当前标签页。
3. 仅接受 `http:` 和 `https:` URL。
4. `url-params.js` 使用 `new URL()` 与 `URLSearchParams.entries()` 生成有序参数行。
5. `URLSearchParams` 返回已解码的参数名和值，界面直接展示可编辑内容。
6. 搜索只过滤当前视图，不改变参数数组和顺序。

### 修改与重建

- 编辑只修改目标行。
- 删除只删除目标行，即使存在同名参数也不会影响其他行。
- 新增参数要求参数名去除首尾空白后非空；参数值允许为空。
- 读取到的空参数名保留并允许编辑或删除，避免无意损坏原 URL。
- 重建时复制原 URL，清空查询串，并按当前行顺序逐条调用 `append()`。
- 路径、协议、域名、端口和 `#fragment` 必须保持不变。
- 空格、中文、emoji、百分号和加号由 `URLSearchParams` 统一编码。
- 只要用户没有修改参数，“应用并刷新”保持禁用，避免无意义的编码规范化。
- 用户修改后应用 URL，查询串允许按 Web 标准规范化编码。

### 搜索

- 同时匹配参数名和值。
- 不区分大小写。
- 匹配已解码文本，因此搜索中文可以命中编码后的原始 URL。
- 清空搜索恢复所有行，顺序不变。

## 6. 弹窗交互

弹窗目标尺寸约为 440 × 600 像素，并允许参数列表区域纵向滚动。

### 页面结构

1. 顶栏：ParamEase 图标、产品名、重新读取按钮、主题设置按钮。
2. 当前 URL：只读、单行省略，支持点击后完整选中。
3. 搜索框：搜索参数名或值，并显示当前匹配数。
4. 参数表格：参数名、参数值、行操作。
5. 新增行：参数名、参数值、添加按钮。
6. 底部状态栏：参数数量、修改状态、复制 URL、应用并刷新。

### 编辑方式

- 参数名和值使用行内输入框，不打开弹窗或二级页面。
- 删除按钮必须有文字辅助标签和二次可撤销提示；删除后在本次弹窗会话中提供一次“撤销”。
- “复制 URL”复制当前编辑结果，不要求先应用。
- “应用并刷新”调用 `chrome.tabs.update(tab.id, { url })`。
- 应用失败时保留所有编辑内容，不能自动丢弃。
- 重新读取会覆盖未应用修改；存在修改时先显示明确确认提示。

### 主题

- 根元素使用 `data-theme="precision|aurora|command"`。
- 默认主题为 `precision`。
- 用户选择写入 `chrome.storage.local` 的 `theme` 字段。
- 读取存储失败时继续使用 Precision，不阻塞参数编辑。

## 7. 状态与错误处理

| 场景 | 行为 |
| --- | --- |
| 没有活动标签页 | 显示“无法读取当前标签页”，禁用编辑操作 |
| `chrome://`、`file://` 等不支持协议 | 显示“当前页面不支持 URL 参数编辑” |
| URL 无法解析 | 显示“链接格式无效”，不渲染参数行 |
| 当前 URL 没有参数 | 显示空状态，仍允许新增参数 |
| 新增参数名为空 | 输入框显示错误，不新增行 |
| 复制失败 | 显示“复制失败，请手动复制”，并选中完整 URL |
| 应用失败 | 显示“应用失败，修改内容已保留” |
| 主题存储失败 | 主题当前会话继续生效，并显示轻量提示 |

错误信息使用 `aria-live="polite"`，普通错误不使用阻塞式浏览器弹窗。

## 8. 隐私与安全

- 所有 URL 处理均在本地完成。
- 不发送网络请求，不接入统计、广告或错误采集服务。
- 不保存访问过的 URL、参数名或参数值。
- 本地存储只保存主题名。
- 扩展内不使用 CDN、远程 JavaScript、远程字体、`eval()` 或动态执行字符串。
- 推广主页与扩展代码隔离，主页脚本不能被扩展加载。
- `privacy.html` 明确说明扩展不收集、不传输、不出售用户数据。

## 9. 可访问性

- 所有输入框都有可见标签或 `aria-label`。
- 所有图标按钮都有辅助文本。
- 支持 Tab、Shift+Tab、Enter、Escape 键操作。
- 焦点样式清晰，不只依赖颜色表达状态。
- 交互目标不小于 40 × 40 像素。
- 文本与背景满足 WCAG AA 对比度目标。
- 尊重 `prefers-reduced-motion`，关闭非必要动画。

## 10. 推广主页

推广主页沿用已确认的深色渐变视觉，包含：

- 顶部导航与 ParamEase 品牌。
- Hero：产品定位、插件界面演示、主题预览。
- 核心功能：自动解码、即时搜索、增删改、一键应用。
- 权限与隐私：零账号、零遥测、最小权限、本地运行。
- 图标与三套主题展示。
- 安装说明：Chrome 开发者模式加载、GitHub Release 安装。
- 隐私政策。
- GitHub 源码入口和版本下载入口。

仓库尚未配置远程地址时，主页只展示“安装说明”按钮，不渲染 GitHub 与 Release 外链。配置远程地址后再写入真实链接，不提交无效占位 URL。

站点提供基础 SEO、Open Graph 元信息、移动端布局和键盘可访问导航。

## 11. 图标与角标

- `icon-source.svg` 是唯一图标源文件。
- PNG 图标由同一源文件导出，避免不同尺寸造型漂移。
- 16 像素版本减少细节，保留高对比度滑杆轮廓。
- Manifest 声明 16、32、48、128 像素图标。
- 推广主页使用 SVG 标志和 128 像素图标展示。
- 首版不调用 `chrome.action.setBadgeText()`，不显示数字角标。

## 12. 测试策略

项目要求 Node.js 20 或更高版本，使用稳定的 `node:test`，不引入测试依赖。

### 自动测试

`url-params.test.js` 覆盖：

- 无参数 URL。
- 中文、emoji、空格、百分号和加号。
- 重复参数名与原始顺序。
- 空参数值和读取到的空参数名。
- `#fragment` 保留。
- 非法 URL。
- 参数名和值搜索。
- 编辑单条重复参数。
- 删除单条重复参数。
- 新增参数名校验。

`manifest.test.js` 覆盖：

- `manifest_version` 必须为 3。
- 权限只能是 `activeTab` 和 `storage`。
- 不得出现 host permissions、content scripts 或 background service worker。
- popup、CSS、JavaScript 和全部图标路径必须存在。
- 扩展 HTML 不得引用远程脚本或样式。

`site.test.js` 覆盖：

- 首页、安装页、隐私页和静态资源存在。
- 首页包含产品名、核心功能、隐私承诺和安装入口。
- 外部链接只有在配置真实 HTTPS 地址时才渲染。

### 人工冒烟

- Chrome 加载 `extension/` 无错误。
- 在无参数、单参数、重复参数、中文参数和带 fragment 的页面验证读取。
- 验证搜索、编辑、新增、删除、撤销、复制、应用刷新。
- 验证三套主题和重新打开后的主题持久化。
- 验证受限页面错误状态。
- 验证键盘操作、焦点顺序和缩放至 200%。
- 在桌面和移动宽度验证推广主页。

## 13. GitHub 工程规范

- 使用 MIT License，版权行写为 `Copyright (c) 2026 ParamEase contributors`。
- README 包含产品截图、功能、安装、权限解释、隐私、开发、测试、发布、贡献和许可证。
- `CONTRIBUTING.md` 说明分支、提交、测试和 PR 要求。
- `SECURITY.md` 说明通过 GitHub 私密漏洞报告或维护者 GitHub 主页报告安全问题。
- `CODE_OF_CONDUCT.md` 使用 Contributor Covenant 2.1，并通过仓库维护者处理执行问题。
- 提供 Bug、功能建议 Issue 表单和 PR 模板。
- 不添加 CHANGELOG，版本变化使用 GitHub Releases。
- 零依赖阶段不配置 Dependabot、dependency review 或 CodeQL。

### CI

`ci.yml` 在 PR 和 `main` 分支 push 时运行：

- `permissions: contents: read`
- Node.js 24
- `npm run check`
- 不运行 `npm install` 或 `npm ci`

`package.json` 不声明 dependencies，只提供：

```json
{
  "type": "module",
  "scripts": {
    "test": "node --test",
    "check": "node --check extension/popup.js && node --check extension/url-params.js && node --check site/app.js && node --test"
  }
}
```

### Pages

`pages.yml` 在 `main` 分支 push 和手动触发时直接发布 `site/`，使用 GitHub 官方 Pages Actions，并只开放 `contents: read`、`pages: write`、`id-token: write` 权限。

### Release

`release.yml` 在 `v*` 标签推送时：

1. 运行完整检查。
2. 只压缩 `extension/` 内容，保证 `manifest.json` 位于 ZIP 根目录。
3. 创建 GitHub Release 并上传 `paramease-<version>.zip`。

Chrome Web Store 首次发布保持手动，不在首版保存 OAuth 密钥或自动上传。

## 14. 验收标准

- 扩展可以从当前 HTTP/HTTPS 标签页读取全部 GET 参数。
- 重复参数不会被覆盖，顺序保持稳定。
- 用户可以搜索、编辑、新增、删除和撤销删除。
- 中文、emoji、空格、百分号和加号可以正确解码并重新编码。
- 用户可以复制编辑后的完整 URL，或应用到当前标签页。
- 未修改时不会无意义地重写 URL。
- 三套主题可切换，默认 Precision，选择能持久化。
- 扩展只声明 `activeTab` 和 `storage` 权限。
- 插件不发送网络请求，不记录访问 URL。
- 图标在 16、32、48、128 像素下可用，不显示动态角标。
- 推广主页在桌面和移动端完整展示产品、安装和隐私信息。
- 自动测试、语法检查和 GitHub Actions 全部通过。
- GitHub Release 中的 ZIP 可以直接作为已解压扩展加载。

## 15. 规范依据

- Chrome activeTab：https://developer.chrome.com/docs/extensions/develop/concepts/activeTab
- Chrome Tabs API：https://developer.chrome.com/docs/extensions/reference/api/tabs
- Chrome Storage API：https://developer.chrome.com/docs/extensions/reference/api/storage
- Chrome Manifest V3：https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3
- GitHub Community Profile：https://docs.github.com/en/communities/setting-up-your-project-for-healthy-contributions/about-community-profiles-for-public-repositories
- GitHub Pages Actions：https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages
- Node Test Runner：https://nodejs.org/api/test.html
