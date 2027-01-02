# 更新日志

## 0.5.5

### 简体中文

- 新增对 DeepSeek Harness `0.4.0-rc.2`、`0.4.1-alpha.1` 和 `0.4.1-alpha.2` 的支持，保留此前支持的版本。
- 使用 `native` 时，默认模型和父模型的授权跟随宿主设置。`all` 模式不变，无需重新配置。

### English

- Added DeepSeek Harness `0.4.0-rc.2`, `0.4.1-alpha.1`, and `0.4.1-alpha.2` to the supported versions.
- In `native` mode, DSH controls access to the default and parent models. `all` mode is unchanged. No settings migration is required.

## 0.5.4

### 简体中文

- 新增对 DeepSeek Harness `0.4.0-alpha.2`、`0.4.0-alpha.3` 和 `0.4.0-rc.1` 的支持。
- 继续支持此前的版本，原有设置无需更改。

### English

- Added support for DeepSeek Harness `0.4.0-alpha.2`, `0.4.0-alpha.3`, and `0.4.0-rc.1`.
- All previously supported versions and existing settings continue to work.

## 0.5.3

### 简体中文

- 新增对 DeepSeek Harness `0.3.0-rc.5` 和 `0.4.0-alpha.1` 的支持，继续支持 `0.3.0-rc.1` 至 `0.3.0-rc.4`。
- 原有设置继续生效，无需重新配置。

### English

- Added support for DeepSeek Harness `0.3.0-rc.5` and `0.4.0-alpha.1` while retaining `0.3.0-rc.1` through `0.3.0-rc.4`.
- Your existing settings continue to work without changes.

## 0.5.2

### 简体中文

- 新增对 DeepSeek Harness `0.3.0-rc.4` 的支持，继续兼容 `0.3.0-rc.1` 至 `0.3.0-rc.3`。
- 现有功能和设置保持不变，无需重新配置。

### English

- Added support for DeepSeek Harness `0.3.0-rc.4` while retaining support for `0.3.0-rc.1` through `0.3.0-rc.3`.
- All features and settings remain unchanged. No configuration changes are needed.

## 0.5.1

### 简体中文

- 新增对 DeepSeek Harness `0.3.0-rc.2` 和 `0.3.0-rc.3` 的支持，继续兼容 `0.3.0-rc.1`。
- 从 `0.5.0` 升级时，现有功能和设置保持不变，无需重新配置。

### English

- Added support for DeepSeek Harness `0.3.0-rc.2` and `0.3.0-rc.3` while retaining support for `0.3.0-rc.1`.
- Upgrading from `0.5.0` keeps all features and settings unchanged. No configuration changes are needed.

## 0.5.0

### 简体中文

**适用于 DeepSeek Harness `0.3.0-rc.1`。** 仍在使用 `0.2.2-rc.5` 的用户请继续使用 [v0.4.3](https://github.com/Sieuno/dsh-native-collab/releases/tag/v0.4.3)。

- **会话记住「禁止新建子代理」的选择。** 在会话顶栏或空白会话页点击「子代理」即可设置。重启 DSH 后限制仍然有效，已有子代理可以继续工作。
- **子代理模型来源简化为两种。** 默认跟随 DSH 的最新设置（`native`），也可以开放所有已注册的提供方（`all`）。修改授权后，下一次委派即可使用新设置。
- **子会话选模改用 DSH 自带功能。** 在可继续的本地子会话中，用输入区的模型选择器或 `/model` 切换模型，不影响父会话。默认子模型、并发数和递归深度统一在 DSH 的子代理设置中调整。

升级提示：如果曾手动配置 `modelSource` 为 `conversation` 或 `settings`，请改为 `native`。安装后请重启同一 Profile。

### English

**Requires DeepSeek Harness `0.3.0-rc.1`.** On `0.2.2-rc.5`, stay on [v0.4.3](https://github.com/Sieuno/dsh-native-collab/releases/tag/v0.4.3).

- **Sessions remember whether new subagents are blocked.** Use **Subagents** in the conversation header or on a blank chat. The setting survives restarts and existing subagents can keep working.
- **Two model sources.** Follow the latest DSH settings (`native`, the default) or allow all registered providers (`all`). Changes apply to the next delegation.
- **Use the built-in model picker.** In a local child session you can resume, choose a model in the composer or use `/model` without changing the parent session. Set the default child model, concurrency and depth in DSH’s subagent settings.

Upgrading: replace any manual `conversation` or `settings` value for `modelSource` with `native`. Restart the same Profile after installation.

## 0.4.3

**仅支持 DeepSeek Harness `0.2.2-rc.5`。** 使用 rc.2–rc.4 的用户请继续使用 GitHub 上的 `0.4.2`。

- **#27 会话内禁止新建子代理**：保留会话与派生子代理范围的临时开关；联合安装包也覆盖通过原生管理器发起的新建操作（例如 Workflow）。继续使用已有子代理不受影响。
- **#28 子会话内手动选模型**：本地可续跑子会话可在原生输入区用原来的模型选择器或 `/model` 切换模型。不改父会话或全局默认值；已经开始准备的步骤保持原模型，下一次准备采用新选择。一次性及外部子会话不增加入口。
- **一个安装包**：两项功能随同一 TGZ 提供，无需另行安装预览包。停用整包并重启 Profile 后恢复 DSH 原生加载项。

**English:** DSH `0.2.2-rc.5` only. One installable archive includes both the per-session subagent creation switch (#27) and manual model selection for local continuable child sessions in the native composer (#28). rc.2–rc.4 users can stay on `0.4.2`.

## 0.4.2（2026-11-28）

本次为功能增强与交互优化版本，新增会话级「禁止新建子代理」临时开关，保留插件设置自动保存，并统一插件中文文案与文档表述。

### ✨ 新增功能
- **会话内「禁止新建子代理」开关**：
  - 在会话顶栏与空白会话页新增「子代理」按钮，点击即可随时开启或关闭「禁止新建子代理」，适合希望当前 Agent 直接完成任务、不再继续拆分新子代理的场景，无需改动全局设置。
  - 限制仅作用于当前会话及其派生的子代理，不影响继续使用已有的子代理，也不影响普通会话分叉（fork）。
  - 开关为临时生效（不写入会话历史），关闭开关或重启 DSH 后恢复；若上级会话已开启限制，下级会话中将无法自行关闭。

### 🔧 体验与交互优化
- **插件设置继续自动保存**：在「插件 → 已安装」详情页修改设置时，无需手动点击保存。下拉菜单与开关更改后立即保存，消息上限在停止输入有效数字后自动保存并生效；输入无效数值不会误保存，保存失败时自动回退至当前生效配置并提示。
- **中文术语与文档统一**：插件中文界面及帮助文档统一使用「子代理」称呼，精简状态提示与报错说明，并补充会话内新建限制的使用说明与常见问题解答。

## 0.4.1（2026-11-19）

本次为功能与体验优化版本，主要扩展对 DeepSeek Harness 0.2.2-rc.4 与 rc.5 的适配，新增「禁用 Agent 等待工具」选项，并全面优化设置界面与文档文案。

### ✨ 新增特性与适配
- **支持 DSH 0.2.2-rc.4 与 rc.5**：全面适配 DSH 0.2.2-rc.2、rc.3、rc.4 与 rc.5 版本，针对四套独立锁定 SDK 完成 strict 严格类型检查与完整回归测试。
- **禁用 Agent 等待工具 (`wait_agent`)**：
  - 在插件设置中新增「禁用 Agent 等待工具」开关（默认关闭）。
  - 开启后，插件对 Agent 隐藏 `wait_agent` 工具，并在提示词中引导 Agent 派发子任务后主动结束当前回复，静待 DSH 官方的原生完成通知自动唤醒继续执行。
  - 解决 Agent 频繁调用 `wait_agent` 盲等子任务、占用对话轮次与空耗上下文 Token 的问题。

### 🔧 界面与文案优化
- **说人话的自然文案**：重新梳理设置页全部文案与说明，去除晦涩生硬的内部描述，用通俗易懂的语言讲清每个配置项的实际用途与影响。
- **文档与 FAQ 完善**：在 README、安装指南与常见问题 (FAQ) 中新增关于等待工具控制的原理与建议，清理过时的预发布说明与无用的内部实现细节。

## 0.4.0（2026-11-15）

本次为重大重构版本，全面适配 DeepSeek Harness 0.2.2-rc.2 与 rc.3。官方已在底层统一了 Team 与 Subagent 的协作架构，因此本项目从原先的「全局替换协作运行时」重构为**「在官方协作插件上做轻量增量扩展」**，完全复用官方工具主体、参数校验、权限认证、成员发现、任务板及冷恢复等核心能力。

### 🚀 架构重构与官方核心复用
- **增量式扩展**：不再接管或替换全局后台协作服务，仅在官方工具调用的局部上下文中注入增强逻辑，不写回或篡改用户的 Agent 预设文件。
- **完全复用官方底层**：子 Agent 的会话创建、参数校验、模型适配器检查、权限认证、成员发现、任务板管理、冷启动恢复及完成通知回传均直接沿用官方原生实现。
- **依赖与激活精简**：移除 `fallback` 占位组件，完全利用 DSH 原生插件包总开关进行激活与整包补丁撤下。

### ✨ 增强特性
- **动态模型来源**：为新建子 Agent 提供三种模型来源策略：`conversation`（默认「官方默认策略」，沿用当前会话授权）、`settings`（「当前子模型设置」，动态读取当前设置中的子模型列表）、`all`（「所有已注册模型提供方」，允许调用所有已注册提供方的可用模型）。所有模型均须通过官方适配器校验；分叉（fork）会话保持官方继承规则。
- **树级共享自动消息额度**：默认 32 次，整棵协作树所有 Agent 共享，防止多 Agent 陷入无休止的自主通信死循环。仅对成功接收的普通模型消息计数（发送失败退还，原生任务完成通知不计入），用户输入或回复提问时立即重置；子 Agent 可通过 `task_result: true` 向直属父级汇报完成结果并豁免额度。
- **精简委派指导**：保留官方系统提示词基底，增量注入轻量建议（小任务优先直接处理、避免冗余上下文复制、适时同步关键进度），充分配合官方原生的自动结果交付与唤醒机制。

### 🔧 界面与交互改进
- **插件详情页设置表单**：在「插件 → 已安装」本插件详情页中直接挂载设置表单，精简为「Subagent 模型来源」和「自动唤醒消息上限」两项核心设置，移除了冗余的模型增强总开关和通信限制开关。
- **平滑兼容旧版设置**：自动兼容旧版配置；重新选择模式或恢复默认后，旧开关不会干扰新选择。
- **原生运行限制管理**：最大递归深度与并发数量上限直接在官方子智能体设置中配置，本插件不再提供重复入口或单独维护配置副本。

### ⚠️ 兼容性与移除项（重要）
- **支持版本变更**：本架构**仅支持 DSH 0.2.2-rc.2 与 0.2.2-rc.3**，运行环境要求提升至 **Node.js ≥24.9.0**。旧版宿主（0.2.1 及旧 0.2.2-alpha/rc.1）请继续使用已发布的插件 **0.3.5**。
- **下线独立名册与身份互转**：因官方已支持同构的子 Agent 树通信与成员命名，新版移除了旧版独立的 Team 名册、自定义协作面板以及「Team / Subagent 身份互转」机制。
- **旧会话历史迁移说明**：旧版插件身份互转曾在会话中写入 `team/member` v3 扩展记录，新版未包含自动迁移逻辑，亦未承诺原生无损接管。升级前请**务必先备份 Profile 与历史会话**，建议在独立 Profile 的新会话中验证使用。
- **移除模型侧投递选择**：本插件不再提供把消息排队到后续轮次的 `queue` 选项，统一复用官方 `send_message` 的 `steer` 投递；传入旧版 `delivery` 参数将提示错误。此调整不影响官方用户侧的排队投递。

## 0.3.5（2026-11-08）

本次为稳定性修复版本，主要解决完成身份转换后重启 DSH 时常驻显示未确认重试按钮的问题。

- 修复重启后已结算的历史身份转换凭据被误当成「未确认」并常驻提示的问题：只有当底层 Manager 确实要求恢复时才从历史记录暴露重试入口；正常结算的转换在重启后不再展示「重试未确认的身份操作」按钮。
- 保留正在恢复中或通知投递失败时的显式重试机制，保证异常状态下的可恢复性；补充了协调器重建及结算后重启场景的自动化回归测试。
- **验证范围**：`tests/team-membership.test.mjs` 与 `tests/client.test.mjs` 回归用例通过，`emit-dist --check` 逐字节一致，`check-release.mjs` 与 CI 严格检查全绿。

## 0.3.4（2026-11-05）

本次为 DSH 2.0.22 启动崩溃的修复版本，功能面与 0.3.3 一致，不新增用户可见功能；升级后首次启动不再因内部配置解析失败而中断插件激活。

- 修复 `internal/config` 瀑布钩子只从 `this` 读取 fiber 导致的启动崩溃：Cordis 自身解析配置候选时以 `waterfall('internal/config', fiber, next)` 派发，监听器 `this` 为 `null`，`this.uid` 抛出 `TypeError: Cannot read properties of null (reading 'uid')`，异常穿过钩子链打断激活流程，14 个插件连带失败（含 required 的 `web-runtime`、`connection`），宿主报 `2 required plugins did not activate`。
- `collab-ui` 与 `preset-adapter` 两处钩子改为同时接受两种派发形状：`this` 优先、首个实参兜底，并对 `ctx.fiber?.uid`、`fiber?.entry` 补空值保护；配置编辑路径（`waterfall(fiber, 'internal/config', …)`）原有的候选校验行为保持不变，不静默跳过。
- 新增回归用例覆盖 `this === null` 的派发，以及 null / undefined / {} / 无 entry / 非托管预设五种首参的原样透传，避免后续改动重新引入该崩溃。
- **验证范围**：`tests/preset-adapter.test.mjs` 6/6 通过，`emit-dist --check` 与提交的 dist 逐字节一致，`validate:package` 与 CI 的 unit / SDK / source-contracts / client 全绿；崩溃现场取自 DSH 2.0.22 真实启动失败日志，升级后首次启动的实际恢复情况仍建议在真实 Profile 上确认。

## 0.3.3（2026-11-02）

本次从 main 发布正式版，包含 0.3.2 的全部设置修复，并带来 Team / Subagent 身份互转及操作恢复保护。正式发布不代表原生回放与停用回退限制已解除；使用身份互转前请阅读下列注意事项。

- 在会话的 Team 成员和子 Agent 入口提供用户显式触发的身份互转，限于当前 Lead 下直接、空闲、可继续的子会话；保留会话 ID、父子关系、模型配置、工作目录与已有消息历史。运行中、任务未交接或身份不一致时拒绝转换，不自动取消 Agent。
- 新转换使用新操作 ID；响应丢失后可核对目标状态与服务端最近回执，再显式按原 ID 重试。旧请求不会撤销后续转换，打开页面或读取候选列表不会自动变更身份；最近回执不保证就是丢失响应的那次请求。
- 修复操作回执保存与恢复的竞态；服务重建后仅恢复核验通过的精确操作，工具恢复完整成功前保持阻断，单个忙碌目标不阻止其他独立目标恢复。
- 更新 Team / 子 Agent 会话入口的成员信息与操作确认界面，修复重新加入 Team 时确认按钮误显示旧操作重试文案的问题。
- 保留 0.3.2 的原生子 Agent 运行限制设置、安全防抖自动保存、失败草稿保留、过期响应保护与共享 YAML 锚点 / 别名只读保护。
- **使用限制**：身份转换写入的 `team/member` v3 扩展记录不保证可由 DSH 原生 Team 投影回放；禁用插件后的原生身份恢复与无损历史迁移尚未验证或承诺。本版本不修改原生插件，不自动迁移或删除历史；请先在有备份的独立 Profile 中验证，不要用于依赖原生回放的生产会话。
- **验证范围**：已有 rc2 / alpha2 隔离 Host 的身份转换与进程重启恢复验证、rc.2 页面退出 / 重新加入验证；alpha.2 完整浏览器交互及全部停用 / 卸载生命周期未完成验收，正式版不新增完整 E2E 保证。

## 0.3.3-beta.1（2026-11-01，预发布测试版）

此版本仅从 Develop 发布为 GitHub pre-release，不替代 main 的 0.3.2 正式版，不发布到 npm latest。包含 0.3.2 的设置稳定性修复，并试用以下身份转换功能。

- 在会话的 Team 成员和子 Agent 入口提供用户显式触发的身份转换，限制在当前 Lead 的直接、空闲、可继续子会话；保留会话 ID、父子关系、模型配置、cwd 与已有消息历史。运行中、未交接任务或身份不一致时拒绝，不自动取消 Agent。
- 新转换使用新操作 ID；丢失响应时可显式核验/重放服务端最近回执，使用相同 ID 重试且不会撤销后续转换。最近回执不保证就是唯一丢失响应的请求，读取或打开页面不会自动执行变更。
- 修复回执 flush 与恢复竞态、Team 服务重建后的精确操作恢复，以及工具重装尚未完整成功时过早解除阻断的问题；忙碌目标不阻止其他独立目标恢复。
- 修复重新加入 Team 的确认按钮误显示旧操作重试文案，补齐浏览器元素回归、双版本独立客户端 strict 类型门禁与 SDK 测试分层。
- 验证边界：rc2 / alpha2 的真实隔离 Host 转换与进程重启恢复已验证，rc.2 有实际页面退出/重新加入验证；alpha.2 完整浏览器交互、全部停用/卸载生命周期未完成验收，不将 CI 绿灯上推为完整 E2E。
- **测试限制**：身份转换写入的 `team/member` v3 扩展记录不保证可被原生 Team 投影回放；禁用插件后的原生身份恢复、无损历史迁移并未验证或承诺。本版本不修改原生插件、不自动迁移或删除历史。请先在有备份的独立测试 Profile 试用，不用于依赖原生回放的生产会话。

## 0.3.2（2026-11-01）

本次正式版以子 Agent 设置的稳定性与安全保存修复为主，不包含 Develop 中的 Team/Subagent 身份转换测试功能。

- 修复增强入口接管后原生子 Agent 运行限制缺少可用设置入口的问题：在插件设置页统一读取最大递归深度与并行数量上限，继承并写回原生 `subagent` 配置，不维护插件副本；托管运行时在后续委派和容量准入时读取同一来源。
- 合法修改防抖自动保存，校验配置目标、并发版本与高优先级覆盖并保留无关配置；失败保留草稿，过期读取响应不覆盖新快照或未保存输入。
- 共享 YAML 锚点 / 别名可能造成连带改写时保持只读，避免误改其他配置。原生设置页本身仍由宿主控制。
- 同步中英文设置、安装与 FAQ 说明及回归测试；继续以锁定的 rc2 / alpha2 SDK 与官方源码契约作为兼容回归样本，不将 CI 通过表述为全部宿主环境验收。

## 0.3.1（2026-10-29）

- Subagent 附加通信说明分别按运行中指导与已完成继续开关输出，避免只开启后者时仍显示运行中指导文案；新版委派主提示词仍仅由通信增强与已完成继续开关决定。CI 最新声明探测明确为 Cordis / Schemastery 范围，并说明定时工作流需部署到默认分支后生效。

- SDK 与官方源码 CI 共用可扩展的已审查版本清单，补齐 alpha2 设置 / 发现契约；源码提交、roster 哈希与 SDK 身份不匹配时直接失败，保留独立锁文件及最新声明的非阻断探测。

- 连续自动唤醒上限说明改为“由会话所有 Agent 共享”，同步中英设置提示与文档，避免误读为仅适用于 Team；计数逻辑不变。

- 版本提升为 0.3.1；补齐打包内校验器所需的 CONTRIBUTING 文档，并将其纳入发布契约。

- 单包支持 DSH 0.2.1（自 rc.1 起）及 0.2.2 系列，含预发布版；宿主版本声明与 DSH 可选 peer 同步，CI 继续使用锁定版本作回归样本，不复制宿主单例。Cordis / Schemastery 可选 peer 保留独立声明。
- 投影兼容边界统一处理原有 disposer 与 handle promise 的释放，保留 callable-thenable 的旧生命周期；未知类型的 key 读取通过原投影 schema 校验，显式补全两代 SDK 共用的投影类型参数。
- SDK 测试将旧单调用和新 NativeToolExecutor batch 差异收敛到共享适配器；CI 分别使用锁定的 rc2 / alpha2 SDK 与明确的 SDK-only 环境，保留 Host 包隔离负契约。

- 安装文档改为在当前使用的 Profile 下按包名安装，删除「先停止 Profile」的过时前置条件与不存在的本地产物路径，不再固定版本号或下载链接。
- `scripts/publish-release.mjs` 在 Windows 上改为调用当前 Node 自带的 npm CLI（Node 已禁止无 shell 生成 `.cmd` 垫片），并支持通过 `NPM_OTP` 传入一次性验证码。
- 中英文 README 同步系列兼容策略、两代宿主的 Node.js 要求，以及按协作复杂度选型、Lead + 多角色 Subagent 的使用建议；明确服务接管由 Profile patch 完成，不由插件追加启动参数。保留 npm 包页可用的绝对链接、前置安装步骤与 Profile 占位符。npm 包页仍显示已发布版本的 README，待下次发版时一并更新。

## 0.3.0

> 已发布至 npm（`latest`），GitHub Release 资产与 npm 包为同一文件。

- 移除离线迁移 CLI（`dsh-native-collab-offline` 的 `bin`、离线内核与相关测试）；误卸载后的处理改为 FAQ 中的手工步骤，并在 `cordis.patch.yml` 顶部与 FAQ 说明「启动失败且 Profile 内存在外部启动覆盖文件」时的排查顺序。
- 移除启动计划/应用端点（bootPlan/bootApply）、对应客户端弹窗与词条；管理页只保留只读状态、六项偏好保存与操作指南。
- 删除旧 Team 请求账本与 rc 时期遗留模块及测试，测试统一登记到 `scripts/test.mjs` 的 unit/sdk/client/discovery 层。
- `runningChildGuidance` 与 `completedChildContinuation` 改为保存后即时生效，无需重启；其余开关仍在重启后生效。
- 重写面向 Agent 的 Team 与 Subagent 委派指引：明确 `subagent` 与 `spawn_teammate` 的取舍、`send_message` 的 steer/queue 与 Team 名册优先匹配、`list_agents`/`wait_agent` 的范围与「不活跃不等于完成」语义；去掉面向宿主的 native 措辞并拆分长段落。
- 新增英文文档（README、INSTALL、FAQ）与文档一致性测试；清理过程文档、截图等非源码文件。
- 构建校验：缺少宿主 SDK 声明时打印跳过提示，`DSH_HOST_CONTRACT=require` 可强制失败；CI 用固定与最新上游声明分别检查，并每日定时探测上游变化。

## 0.2.2-ux.6（本地修复试用包，未发布到 npm）

- 移除按模型请求累计、耗尽后停止 Lead 与后代的旧 Team 请求账本，恢复同会话思考与用户输入不受该账本阻挡。
- 以共享内存计数限制无人类介入的自动跨会话普通消息；任何相关会话的用户输入或提问回答清零，未知来源不限制，失败投递退款。
- 达到上限只向发送会话返回明确发送失败，不取消或中断任何 Agent；生命周期完成/停止/错误回报与明确向直属父/Lead提交的任务结果豁免。
- 工具提示明确有界独立任务优先使用 subagent，持久命名成员、反复协作与共享任务才使用 spawn_teammate；保留已工作的插话和停止传输。
- 修复启用 Team 后 `interrupt_agent` 无法打断独立子 Agent 的路由问题；发送与打断均优先匹配当前 Team 名册，无匹配时才进入子 Agent 权限校验，Team 操作失败不会绕路重试。
- Team 会话中的 `list_agents` 默认同时列出 Team 与直属独立子 Agent，以 `kind` 区分名称与会话 ID，并排除 Team 后台子会话重复项；支持 `team`、`children`、`descendants` 范围查询。
- `wait_agent` 默认同时观察 Team 与独立子 Agent 活动，覆盖准备中及外部执行，支持 `team`、`subagents` 范围选择；超时、取消或任一来源先返回时释放其余观察，不唤醒或停止 Agent。
- 明确列表可用状态和等待结果的含义：`inactive`、`unknown`、`noProgress` 均不代表任务完成，打断请求被接受也不代表目标已经停止。
- 模型来源拆为原生对话快照、DSH 当前子模型设置、DSH 当前所有可用模型三项；子 Agent 与 teammate 统一按所选来源查询并校验创建请求，旧兼容开关继续保留其原有含义。
- 设置改为逐项自动保存，核验回读后才确认成功；失败在对应修改项旁用红字显示，保留未成功的修改，不再要求手动分组保存。


## 0.2.2-ux.5（本地修复试用包，未发布到 npm）

- 修复勾选保存被离线指南截断：分组直接持久化偏好，不调用迁移或下载接口，重开页面保持已保存值。
- 管理入口自动托管三个后台角色；安装补丁按入口启用状态决定原生提供者互斥，禁用入口后完整重启恢复原生。
- 四个发行预设仅增加服务依赖，激活时按精确工具身份和增强开关在内存映射；不固定整份预设，不修改用户 YAML 或现有 Agent 代际。
- 废弃隐藏 runtimeMode 激活条件，旧版保存的 native 不再使增强始终失效；未知覆盖仍拒绝双提供者。
- 增加保存、重开、工具映射与启动装配的通用针对性回归；仍不等同真实 Profile、真实模型任务或全套功能验收。

## 0.2.2-ux.4（本地修复试用包，未发布到 npm）

- 区分 Zod 与宿主 Schemastery：修复 `z.enum is not a function`、不存在的 `passthrough`、无效控件类型与嵌套 `enum` 选项，核对真实默认值及输入校验。
- 修复 Typert 基类构造期间先读取子类初始化字段，以及错误的 Cordis `dispose` 事件用法。
- 校正全部源码的宿主事件、投影、工具参数、额度状态和 YAML API 类型契约；不靠忽略类型或修改宿主来掩盖错误。
- 增加通用严格类型检查和只读、无网络隔离加载入口，验收全部发货 JS、真实配置 schema 及内存原生管理入口。
- 测试直接维护当前功能源码与通用样例，移除版本编号样例和硬编码插件试用版本，不生成源码/测试历史备份。
- 不代替完整功能测试、真实 Profile 启用、浏览器交互或安装—迁移—恢复闭环验收。

## 0.2.2-ux.3（本地修复试用包，未发布到 npm）

- 修复导入阶段失败：Cordis 的 `FiberState` 为编译期 const enum，不存在同名运行时导出；改用仅类型导入及构建时核对的本地状态表。
- 按 Cordis 4.0.5 声明校正 DISPOSED=4、UNLOADING=5，移除测试夹具伪造的宿主导出。
- 构建增加静态 const-enum 导入检查及状态表契约核对；不通过修改宿主或依赖文件解决。
- 纳入上一轮审核后的中英文页面与离线 CLI 提示；原 ux.2 包不含这些后续修改。
- 仅构建、静态检查和打包；没有执行功能测试或真实宿主启用验收。

## 0.2.2-ux.1（本地试用包，未发布到 npm）

- 修复增强启用确认误显示原生恢复警告、设置刷新失败却提示成功。
- 服务准备后偏好保存失败保留具体原因；重启要求与重试保存分别说明。
- 准备确认适用于重新启用及配置修复，不再一律称为首次启用。
- 表单读取完成前禁止编辑，只允许保存实际改动，诊断明确标注默认值。
- 细化中英错误处理指引，修正子 Agent 列表等子包的用途说明。
- 按功能组织设置、测试与文档；同步新增契约断言，但未执行测试或真实宿主验证。
- 使用本地构建生成的 npm `.tgz` 安装包供人工试用，不修改 DSH 安装文件。

## 0.2.1

首个 npm 公开发行版本。

- 支持通过包名 `@sieuno/dsh-native-collab` 安装。
- 提供灵活的 Team、模型选择及父子对话通信增强。
- 兼容替换原版协作工具，不另增一套并行工具。
- 提供中英文说明及通过自身总开关切回原生组件的功能。
