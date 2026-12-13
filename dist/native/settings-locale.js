/** Descriptions consumed by the official schema form. */
export const SETTINGS_LOCALES = {
    en: {
        modelSource: 'Model source for new subagents: native (default, follows live official session authorization; if official child-model authorization is disabled, explicit parent-model routes are allowed; an unspecified model follows the official default) or all (allows every registered provider). Official adapters validate routes.',
        teamRequestLimit: 'Shared automatic message allowance across the agent tree (default: 32). Resets on user input, refunded on delivery failure, and official completion notices do not count.',
        disableWaitAgent: 'Disable blocking waits via wait_agent (off by default). Prompts agents to yield the turn and await official completion wake-ups.',
    },
    zh: {
        modelSource: '新建子代理的模型来源：native（默认，沿用官方实时会话授权；官方关闭子模型授权时允许显式使用父模型路由；未指定模型时沿用官方默认模型）或 all（允许所有已注册提供方）。路由由官方适配器校验。',
        teamRequestLimit: '协作树内所有 Agent 共享的自动消息次数上限（默认 32 次）。用户发送新消息时自动重置，发送失败退还额度，官方任务完成通知不计入。',
        disableWaitAgent: '禁用 wait_agent 阻塞等待（默认关闭）。开启后 Agent 不再阻塞等待子任务，转由官方完成通知自动唤醒。',
    },
};
