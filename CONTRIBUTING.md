# 开发与发布

修改限于增量扩展，优先复用官方运行时、工具说明、参数校验、授权、持久化和生命周期。不要重新引入独立 Team 名册、Subagent Manager、任务板投影或自定义成员面板。

官方工具的局部上下文适配在 src/native-tools.ts，偏好服务与装配钩子在 src/index.ts。模型策略只存在于单次调用作用域，不写会话授权记录。通信门禁仅针对适配的模型工具，不承诺覆盖第三方直接服务调用。内部原生装配门保证主入口禁用后预设可正常启动。

修改源码后重新生成 dist/native，并按 TESTING.md 验证。提示词以官方为基础，只添加增量功能所需说明；不要保留旧工具名、旧等待语义或重复要求主动发送最终结果。设置由宿主表单负责，字段及说明维护中英文一致。

`0.5.5` 支持 DSH `0.3.0-rc.1` 至 `0.3.0-rc.5`、`0.4.0-alpha.1` 至 `0.4.0-alpha.3`、`0.4.0-rc.1` 至 `0.4.0-rc.2` 以及 `0.4.1-alpha.1` 至 `0.4.1-alpha.2`，Node.js 需满足 `^24.22.3 || >=26.13.1`；扩大版本范围前重新验证 Loader、Host 与原生客户端。发布前统一版本、锁文件、CHANGELOG、README 和安装文档。源码清单故意标记为 private，避免误从工作目录直接发布基础包。请使用 `.github/sdk/rc1`，并运行 `npm run pack:release -- <全新输出目录>` 构建单一 TGZ；发布包不复制或改编 Host 或 Client 包。

发布仍使用 GitHub Release 中经过哈希校验的唯一 TGZ：

```sh
node scripts/publish-release.mjs vX.Y.Z
```

只附带 Node 的环境可显式传入已安装 pnpm 11+ 的 JavaScript 入口：--pnpm-cli <已有 pnpm 的 bin/pnpm.mjs>。不安装或发现新的发布工具，不使用本地源码替代经过验证的 Release 包。发布步骤和账号验证沿用已有脚本。
