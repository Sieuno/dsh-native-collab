# 测试与证据范围

使用 Node.js ≥24.9.0。根目录开发依赖通过 npm ci --ignore-scripts --legacy-peer-deps --no-audit --no-fund 安装。SDK 是独立、精确锁定的开发环境，不进入发布包：

```sh
pnpm --dir .github/sdk/native-rc5 install --frozen-lockfile --ignore-scripts --config.auto-install-peers=true
```

`0.4.3` 的正式检查只使用精确锁定的 `native-rc5`。其他锁定目录保留作历史回归参考，不代表支持这些 Host。可以用 `DSH_NATIVE_SDK` 指定 rc.5 SDK 的其他安装位置。

```sh
npm run build
node scripts/native-build.mjs --check
npm run validate:package
npm test
npm run check:types
npm run test:sdk
# Set DSH_MODEL_PREVIEW_TEST_NPM=1, or DSH_MODEL_PREVIEW_CLIENT_ORIGINAL to the exact published client.js.
node --import ./scripts/native-sdk-hook.mjs --test tests/subagent-model-preview-client.test.mjs tests/subagent-model-preview-host.test.mjs
node scripts/pack-rc5-release.mjs release-assets
node --test tests/rc5-release.test.mjs
```

- 构建与 --check：转译、语法检查及提交产物一致性，不证明类型或宿主行为。
- npm test：计数预留、配置与发布边界，不需要宿主 SDK。
- 提交署名检查：`node --test tests/commit-attribution.test.mjs` 验证真实 Git 历史、联合作者、邮箱变体及浅克隆拒绝；`npm run check:authors` 检查当前提交及所有祖先的原始作者、提交者与署名尾注。CI 独立作业使用 `fetch-depth: 0`，失败会阻止检查和后续 Release。该检查识别提交署名，不判断源码是否由 AI 辅助编写，也不禁止正常提及工具。
- check:types：针对所选官方已发布 SDK 声明进行 strict 类型检查，skipLibCheck 不检查依赖内部实现。缺少 SDK 直接失败。
- test:sdk：native-tools 使用真实官方工具、配置 Loader 和执行器，在服务边界替换外部依赖；native-startup 读取实际插件 patch，验证装配、不加载插件补丁时的原生启动及工具重载；native-host 使用真实 AgentLoop、Subagent、预设、Team、JSONL 持久化和查询服务，以及脚本模型和目录协作者，验证自动完成、冷恢复、唤醒额度和任务归属。它不是完整已安装 Profile 的启停、卸载验收。
- settings-client 使用所选官方 SDK 发布的表单模型与 React 控件，验证双语静态渲染、经原生 Loader 自动保存设置后对工具调用的影响，以及旧模型设置映射、恢复默认、校验、只读和保存失败。槽位与传输由夹具提供，CSS 未在 Node 中渲染；这不等同于真实浏览器或已安装 Profile 的验收。测试所需 React、表单与状态库仅装在开发 SDK 中，不随插件发货。

- 子会话选模回归执行真实发布的选择器工厂和固定 Host SDK。覆盖作用域注入、子会话 `/model`、冷写、同步与下一步骤模型切换；客户端夹具不渲染 DOM。
- 联合 TGZ 使用固定 npm 归档完整性、入口指纹、文件白名单和归一化归档元数据；包检查对比实际 TGZ 与当前运行文件、内嵌的两个组件及许可证，并确认同一打包环境可重复生成相同字节。

CI 在 `rc.5` SDK 的 Linux 和 Windows 上运行。SDK、独立安装、实际 Gateway 和浏览器点击是不同的验收层级；不将其中任一层表述为覆盖商业模型真实 API、所有 GUI 路径或旧身份互转会话迁移。
