# Img Parallax

一个基于 [WXT](https://wxt.dev/) 的 Chrome MV3 扩展：在网页里足够大的图片上显示一个可点击按钮，按需启用基于深度估计的视差效果。

上游效果来自 [antfu/img-auto-parallax](https://github.com/antfu/img-auto-parallax)：它把普通 `<img>` 换成能估计深度并跟随指针/陀螺仪移动的 Web Component。本扩展负责图片发现、按钮、设置页、WASM/模型诊断和运行时隔离。

## 功能

- 鼠标悬停在符合条件的图片（`<img>`，或用 CSS `background-image` 绘制的照片）上时显示“视差”按钮；点击后立即打开独立的居中弹窗并显示加载状态，生成完成后在弹窗内渲染视差；关闭按钮、点击遮罩或 Escape 都可退出。
- 不预先扫描页面：每次指针移动、页面滚动/缩放或图片加载完成时，用 `document.elementsFromPoint` 询问浏览器指针下面有什么，取最上层的合格图片。被裁剪、隐藏或滚出视口的图片不会出现在结果里；透明链接、图片内的渐变和角标不算遮挡，吸顶栏、弹窗遮罩和视频算遮挡。
- 整页只有一个按钮，显示期间逐帧跟随图片位置，所以滚动、轮播动画和虚拟列表都不需要额外处理。
- 只处理达到最小尺寸的图片，过滤图标、头像、装饰图和过小的图片。
- 单个扩展页 iframe 复用运行时；切换图片时复用已加载的模型会话。
- 设置页展示真实的 WebGPU、WASM 资源、模型加载和推理运行时状态，并可重新检测。
- 可调最小图片尺寸、视差强度、平滑时间、失焦强度和指针离开后的重新对焦。
- 模型文件可选使用自定义 CDN：默认地址为 jsDelivr 上的 `img-auto-parallax-cdn@0.3.1`，支持一键恢复默认；CDN 失败时自动回退到扩展内置模型。
- 所有业务决策（筛选、遮挡判断、按钮布局、激活状态机、消息校验、诊断状态）与 DOM/浏览器副作用分离，并有 Vitest 回归测试。

## 为什么用 iframe

内容脚本里的 WebAssembly 编译在部分页面会受到页面 CSP 影响；把上游 Web Component 放进扩展页 iframe，可以：

- 使用扩展页自己的 CSP（包含 `wasm-unsafe-eval`），不受网页 CSP 影响。
- 由扩展页直接 `fetch` 图片字节，绕过内容脚本的 CORS 限制（需要 `<all_urls>` host permission）。
- 使用独立的居中弹窗承载 iframe，避免把覆盖层绑定在原图位置上；原图不会被替换、隐藏或修改透明度，复杂页面布局也不会影响弹窗。
- 通过 runtime 消息接收命令，网页无法直接驱动这个特权 iframe；事件方向仍走 `postMessage`，内容脚本校验 `source` 和 `origin`。

## 权限

| 权限 | 用途 |
| --- | --- |
| `storage` | 保存设置和最近一次诊断结果 |
| `<all_urls>` host permission | 注入内容脚本；在扩展页 iframe 中读取任意站点的图片字节；把 iframe 页面作为 web accessible resource 注入 |

扩展不申请 `tabs`、`webRequest`、`cookies` 等额外权限。图片只在本地处理，不上传。

## 运行状态与模型

- 默认模型是 **FastDepth**（约 5 MB，随扩展打包，MIT）。
- **Depth Anything V2 Small**（约 19 MB，随扩展打包，Apache-2.0）质量更高，但需要 GPU 支持 `shader-f16`。如果 GPU 不支持，上游会回退到 Hugging Face 上的 27 MB 备用模型；设置页会明确提示这一点。若希望完全离线，请保持 FastDepth。
- ONNX Runtime Web 的 WASM 资源（约 29 MB）随扩展打包；设置页会检查资源是否存在并实际初始化 WebGPU 会话。
- 扩展包总体约 54 MB，主要是 WASM 和两个模型。

### 自定义模型 CDN

设置页的“模型 CDN”默认关闭，此时使用扩展内置模型。开启后可以填写一个自定义根地址，扩展会按 `<根地址>/models/fastdepth-320x256.onnx` 或 `<根地址>/models/depth-anything-v2-small-q4f16.onnx` 加载模型。默认根地址是：

```text
https://cdn.jsdelivr.net/npm/img-auto-parallax-cdn@0.3.1/
```

“恢复默认”会把地址重置为上面的值。自定义地址必须是 HTTPS；为了本地调试，`localhost`、`127.0.0.1` 和 `[::1]` 允许 HTTP。CDN 加载失败（离线、404、CORS 或缺少 `shader-f16`）时会自动回退到内置模型，设置页的检测结果会说明是否发生了回退。

CDN 仅承载模型数据。运行时 JavaScript 和 ONNX Runtime WASM 始终随扩展打包，这是 Chrome MV3 对远程代码的限制，也避免网页 CSP 影响推理。

## 视差与聚焦参数

默认参数对齐上游 playground 的演示效果：

| 参数 | 默认值 | 作用 |
| --- | --- | --- |
| `strength` | `0.03` | 最大位移，占图片高度的比例（0–0.3） |
| `smoothing` | `300` | 指针跟随的缓动时间，单位 ms |
| `defocus` | `0.4` | 景深强度：指针附近的深度保持清晰，其余区域按深度模糊 |
| `refocus` | `true` | 指针离开图片后恢复整张图片清晰 |
| `focus-depth` | `0.5` | 指针不在图片上时的聚焦深度，0 为背景、1 为前景 |
| `trigger` | `manual` | 由图片上的“视差”按钮开启，开启后跟随指针 |
| `idle` | `none` | 不自动漂移，避免页面无操作时持续动画 |
| `resolution` | `518` | 深度模型输入长边，越高越清晰也越慢 |

其中 `strength`、`smoothing`、`defocus` 和 `refocus` 可在设置页调整；`focus-depth`、`resolution` 等保留上游默认值。若只想保留位移、不想要景深，把“失焦强度”调到 0 即可。

上游 0.3 起把 `defocus` / `refocus` 改名为 `focus-blur` / `focus-blur-on`，并且 `focus-blur-on="hover"` 只响应真实悬停，不响应本扩展使用的 `setPointer`。因此扩展在渲染层使用 `focus-blur-on="always"`，由 iframe 运行时根据指针进入/离开切换 `focus-blur`，以保留“指针离开后整张图片恢复清晰”的行为。

## 开发

要求 Node.js 22+、pnpm 12+。

```bash
pnpm install      # postinstall 会把 img-auto-parallax-cdn 资源同步到 public/vendor
pnpm dev          # 启动 WXT 开发模式
pnpm compile      # tsc --noEmit，严格类型检查
pnpm test:run     # Vitest（happy-dom）
pnpm build        # 构建 .output/chrome-mv3
pnpm zip          # 打包 zip
```

`public/vendor/img-auto-parallax/` 是构建时从 `node_modules/img-auto-parallax-cdn` 同步的资源，已在 `.gitignore` 中忽略；不要手动编辑。`node scripts/sync-vendor.mjs` 可单独执行同步。

加载扩展：打开 `chrome://extensions`，开启开发者模式，选择“加载已解压的扩展程序”，指向 `.output/chrome-mv3`。打开任意含大图的网页，把鼠标悬停在图片上，右上角会出现“视差”按钮；点击扩展图标可打开设置页。

## 发布

版本号由 [bumpp](https://github.com/antfu-collective/bumpp) 管理，版本源是 `package.json`；WXT 构建时会把它写入扩展 manifest。

```bash
pnpm release:patch   # 0.1.0 -> 0.1.1
pnpm release:minor   # 0.1.0 -> 0.2.0
pnpm release:major   # 0.1.0 -> 1.0.0
pnpm release         # 交互式选择版本
pnpm exec bumpp --release 0.1.1  # 指定精确版本
```

bumpp 会先运行类型检查和测试，然后更新 `package.json`、提交 `chore: release v<version>`、创建 `v<version>` tag 并推送。推送 tag 后，`.github/workflows/release.yml` 会在 GitHub Actions 中重新执行检查、构建扩展 zip，并通过 `softprops/action-gh-release` 把 `.output/*.zip` 上传到对应的 GitHub Release。

## 测试

```bash
pnpm test:run
```

测试覆盖：

- 图片筛选边界、遮挡判断、按钮定位、激活状态机、设置归一化、消息/iframe 命令校验、诊断 reducer。
- 命中测试：X 式的背景图层、透明罩层、吸顶栏和遮罩、淡入淡出轮播、`pointer-events: none` 的图片、开放的 Shadow DOM。
- 内容脚本会话：悬停显隐、指针移到按钮上、页面在静止指针下滚动、按钮跟随图片、激活/取消/失败重试、设置变化、指针转发、运行时错误。
- iframe 桥接：初始化、ready/error、超时、取消 dispose、指针归一化、弹窗尺寸与关闭。
- 设置存储（fake browser）、诊断渲染、打包 vendor 资源存在性。
- 纯函数与 DOM 集成测试分离；不依赖真实 WebGPU、网络或浏览器。

## 已知限制

- 能识别 `<img>`、没有子内容的 `background-image` 元素，以及开放 Shadow DOM 里的图片；封闭 Shadow DOM、`<canvas>`、SVG `<image>` 和带内容的背景图容器不处理。
- 设置了 `pointer-events: none` 的图片靠兜底查找识别；指针下最上层元素内的 `<img>` 超过 200 张时跳过这一步。
- 需要登录、防盗链或特殊请求头的图片可能读取失败；失败时保留原图并提示。
- 同一时间只激活一张图片（复用单个 iframe 和模型会话），避免多份 GPU/WASM 实例。

### 建议的真机检查

1. 悬停一张大图，点击“视差”，确认独立弹窗出现、图片不被替换或隐藏；移动指针有位移，关闭按钮/遮罩/Escape 都能退出。
2. 在设置页点“重新检测”，确认 WASM 来自 `chrome-extension://…/vendor/…`；模型来自内置目录，或在你开启 CDN 后来自填写的地址。若 CDN 失败，确认诊断结果显示已回退内置模型。
3. 慢速网络下点击后立即关闭弹窗，确认没有残留的 `<img-auto-parallax>`、GPU 上下文或持续请求。

## 许可

本项目代码采用 MIT License，见 [LICENSE](./LICENSE)。

上游 `img-auto-parallax` 与 `img-auto-parallax-cdn` 为 MIT；内置模型和 ONNX Runtime 的许可见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) 以及 `public/vendor/img-auto-parallax/` 中的许可证文件。
