# User Instruction Memory

This file records user instructions, preferences, and teachings for reference in future interactions.

## Format

### User Instruction Entry
User instruction entries should follow this format:

[User Instruction Summary]
- Date: [YYYY-MM-DD]
- Context: [Mentioned scenario or time]
- Instructions:
  - [Content of user teaching or instruction, described line by line]

### Project Knowledge Entry
Entries discovered by the Agent during task execution should follow this format:

[Project Knowledge Summary]
- Date: [YYYY-MM-DD]
- Context: Discovered by Agent while performing [specific task description]
- Category: [Operations & Deployment|Build Methods|Testing Methods|Troubleshooting & Debugging|Workflow & Collaboration|Environment Configuration]
- Instructions:
  - [Specific knowledge points, described line by line]

## Deduplication Strategy
- Before adding a new entry, check for similar or identical instructions.
- If a duplicate is found, skip the new entry or merge it with the existing one.
- When merging, update the context or date information.
- This helps avoid redundant entries and keeps the memory file tidy.

## Entries

[中文沟通]
- Date: 2026-12-15
- Context: 用户要求使用中文说明修改结果。
- Instructions:
  - 默认使用中文与用户沟通，包括进度更新和最终结果。

[Project Knowledge Summary]
- Date: 2026-12-15
- Context: Discovered by Agent while running the test suite
- Category: Testing Methods
- Instructions:
  - Tests run with `node --test tests/*.test.cjs` plus `node test-novel-delete.js`; the suite needs `jsdom` and `fake-indexeddb`.
  - Dev dependencies are installed globally in this environment (`/usr/local/lib/node_modules`). Run tests with `NODE_PATH=/usr/local/lib/node_modules node --test tests/*.test.cjs` so these modules resolve.
  - jsdom 31.0.1 warns about an unsupported Node engine on v22.22.0 but works fine; ignore the EBADENGINE warning.
  - 在此 Linux 环境用全局 playwright-core 和 @sparticuz/chromium 验证移动端时，使用包自带的启动参数和字体。若提示缺少 libnspr4.so，先用包内 lambdafs.inflate 解压 bin/al2023.tar.br，运行时指定 LD_LIBRARY_PATH=/tmp/al2023/lib 和 FONTCONFIG_PATH=/tmp/fonts。
