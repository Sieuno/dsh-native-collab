# 上游来源

本项目是 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 官方协作插件的非官方扩展，`0.5.5` 支持 DSH `0.3.0-rc.1` 至 `0.3.0-rc.5`、`0.4.0-alpha.1` 至 `0.4.0-alpha.3`、`0.4.0-rc.1` 至 `0.4.0-rc.2` 以及 `0.4.1-alpha.1` 至 `0.4.1-alpha.2`。

插件通过宿主扩展点调用官方原生工具；发布包不复制或改编 Host 或 Client 包。子会话模型选择、最大并发和深度配置由官方宿主实现。会话创建限制在官方实例上包装 startActivation，并依赖这些版本中管理器的内部调用顺序；加载时检查官方 subagent 入口的 SHA-256，不匹配则拒绝启动插件。插件不替换或停用官方 Host，因此仍保留原生设置。其他 DSH/Cordis 核心均由宿主提供。详见 [第三方声明](THIRD_PARTY_NOTICES.md)。
