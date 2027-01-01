# 测试与证据范围

使用 Node.js `^24.22.3 || >=26.13.1`。根目录开发依赖通过 npm ci --ignore-scripts --legacy-peer-deps --no-audit --no-fund 安装。SDK 是独立、精确锁定的开发环境，不进入发布包：

```sh
pnpm --dir .github/sdk/rc1 install --frozen-lockfile --ignore-scripts --config.auto-install-peers=true
```

`0.5.5` 的 CI 使用精确锁定的 `rc1`、`rc5`、`alpha1`、`rc1-04`、`rc2-04`、`alpha1-041` 和 `alpha2-041` SDK。将上述命令中的 `rc1` 换成对应目录名即可安装。可以用 `DSH_NATIVE_SDK` 指定 0.3.0-rc.1 至 rc.5、0.4.0-alpha.1 至 alpha.3、0.4.0-rc.1 至 rc.2 或 0.4.1-alpha.1 至 alpha.2 SDK 的安装位置。

```sh
npm run build
node scripts/native-build.mjs --check
npm run validate:package
npm test
npm run check:types
npm run test:sdk
export DSH_RELEASE_DIR="$(mktemp -d)/release"
npm run pack:release -- "$DSH_RELEASE_DIR"
node --test tests/release.test.mjs
```

- 构建与 --check：转译、语法检查及提交产物一致性，不证明类型或宿主行为。
- npm test：计数预留、配置与发布边界，不需要宿主 SDK。
- 提交署名检查：`node --test tests/commit-attribution.test.mjs` 验证真实 Git 历史、联合作者、邮箱变体及浅克隆拒绝；`npm run check:authors` 检查当前提交及所有祖先的原始作者、提交者与署名尾注。CI 独立作业使用 `fetch-depth: 0`，失败会阻止检查和后续 Release。该检查识别提交署名，不判断源码是否由 AI 辅助编写，也不禁止正常提及工具。
- check:types：针对所选官方已发布 SDK 声明进行 strict 类型检查，skipLibCheck 不检查依赖内部实现。缺少 SDK 直接失败。
- test:sdk：native-tools 使用真实官方工具、配置 Loader 和执行器，在服务边界替换外部依赖；native-startup 读取实际插件 patch，验证装配、不加载插件补丁时的原生启动及工具重载；native-host 使用真实 AgentLoop、Subagent、预设、Team、JSONL 持久化和查询服务，以及脚本模型和目录协作者，验证自动完成、冷恢复、创建中途禁用时的本地拒绝与外部回滚、唤醒额度和任务归属。Fork 测试对比已完成轮次与本轮已完成步骤的继承边界；从 0.4.0-alpha.2 起还覆盖会话停止时本地和外部创建的取消、名额释放与重新创建。它不是完整已安装 Profile 的启停、卸载验收。
- settings-client 使用所选 SDK 发布的表单模型与 React 控件，验证双语静态渲染、native/all 设置与自动保存对工具调用的影响、恢复默认、校验、只读、保存失败，以及等待工具可见性的实时切换。槽位与传输由夹具提供，CSS 未在 Node 中渲染；这不等同于真实浏览器或已安装 Profile 的验收。测试所需 React、表单与状态库仅装在开发 SDK 中，不随插件发货。

- 子会话手动选模由 rc1 官方宿主接管；发布包不含改编 Host 或 Client 包，测试不声称验证真实 GUI 的模型选择器交互。
- 单一 TGZ 使用文件白名单和归一化归档元数据；包检查比对实际 TGZ 与当前插件运行文件，并确认同一打包环境可重复生成相同字节。包不复制或改编 Host/Client。

CI 在 Linux 和 Windows 上分别运行上述七组 SDK。SDK、独立安装、实际 Gateway 和浏览器点击是不同的验收层级；不将其中任一层表述为覆盖商业模型真实 API、所有 GUI 路径或旧身份互转会话迁移。
