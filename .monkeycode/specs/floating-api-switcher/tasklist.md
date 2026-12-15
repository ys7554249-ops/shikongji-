# 全局 API 悬浮球实施清单

- [x] 抽离配置应用并支持可取消、隔离的生图请求。
- [x] 实现常驻入口、拖动、安全区、焦点控制及快捷配置面板。
- [x] 实现模型列表、手工应用、短推理和费用确认后的生图测试。
- [x] 添加 fixture 自动测试并执行全量回归。
- [x] 使用真实 Chromium 验证桌面和手机交互，更新验证记录。

## 验证记录

- 全量 `NODE_PATH=/usr/local/lib/node_modules node --test tests/*.test.cjs`：84 项通过，0 失败，其中本功能新增 18 项。
- `NODE_PATH=/usr/local/lib/node_modules node test-novel-delete.js`：7 个场景、21 条断言全部通过。
- Chromium：1280x900 桌面及 390x844 手机，鼠标/真实触摸拖动、防误触、开关、键盘 Enter/Escape、跨页常驻、草稿及滚动保持、刷新位置保存、320x480 缩屏边界通过。
- 浏览器测试脚本：`/tmp/opencode/floating-browser.cjs`。对外请求全部拦截，短推理使用 mock；未调用真实供应商。
- `git diff --check` 通过。复用现有 8000 服务，预览连接正常。
- 首轮专项命令缺少 NODE_PATH，补齐后通过；浏览器夹具增加开机遮罩等待、固定滚动内容 flex 高度后通过。

## 限制

- 取消会发送 AbortSignal 并隔离迟到结果；供应商侧生成任务和计费是否停止取决于供应商。
- 模型列表使用 OpenAI 兼容格式，供应商不支持时保留手工模型名入口。
- 真实供应商连通性、出图质量及计费未自动验证。
- 未提交或推送。
