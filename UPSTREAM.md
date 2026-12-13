# 上游来源

本项目是 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 官方协作插件的非官方扩展，`0.5.0` 仅适配 [dsh-v0.3.0-rc.1](https://github.com/deepseek-ai/deepseek-harness/tree/dsh-v0.3.0-rc.1)。

插件通过宿主扩展点调用官方原生工具；发布包不复制或改编 Host 或 Client 包。子会话模型选择、最大并发和深度配置由官方宿主实现。会话创建限制在官方实例上包装 startActivation，并依赖该版本管理器的内部调用顺序；加载时检查官方 subagent 入口的 SHA-256，不匹配则拒绝启动插件。插件不替换或停用官方 Host，因此仍保留原生设置。其他 DSH/Cordis 核心均由宿主提供。详见 [第三方声明](THIRD_PARTY_NOTICES.md)。
