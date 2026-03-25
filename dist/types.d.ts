export interface PluginHookContext {
    channelId?: string;
    sessionKey?: string;
    agentId?: string;
    accountId?: string;
    conversationId?: string;
    from?: string;
    to?: string;
    [key: string]: unknown;
}
export interface OpenClawPluginApi {
    config: Record<string, unknown>;
    pluginConfig?: Record<string, unknown>;
    logger: {
        info(message: string): void;
        error(message: string): void;
        warn(message: string): void;
        debug?(message: string): void;
    };
    on<T = unknown>(hookName: string, handler: (event: T, ctx: PluginHookContext) => Promise<void> | void, options?: {
        priority?: number;
    }): void;
}
export interface OpenClawPlugin {
    id: string;
    name: string;
    version: string;
    description: string;
    activate(api: OpenClawPluginApi): Promise<void> | void;
}
export interface ArmsTraceConfig {
    endpoint: string;
    headers: Record<string, string>;
    serviceName: string;
    debug: boolean;
    batchSize: number;
    flushIntervalMs: number;
    enabledHooks?: string[];
}
export type SpanType = "entry" | "model" | "tool" | "agent" | "prompt" | "rag" | "message" | "session" | "gateway";
export interface SpanData {
    name: string;
    type: SpanType;
    startTime: number;
    endTime?: number;
    attributes: Record<string, string | number | boolean>;
    input?: unknown;
    output?: unknown;
    parentSpanId?: string;
    traceId?: string;
    spanId?: string;
}
export interface GatewayStartEvent {
    version?: string;
    config?: Record<string, unknown>;
    workingDir?: string;
}
export interface SessionStartEvent {
    sessionId?: string;
    config?: Record<string, unknown>;
}
export interface SessionEndEvent {
    sessionId?: string;
    messageCount?: number;
    totalTokens?: number;
    duration?: number;
}
export interface MessageReceivedEvent {
    messageId?: string;
    role?: string;
    from?: string;
    content: unknown;
    metadata?: {
        senderId?: string;
        [key: string]: unknown;
    };
}
export interface MessageSendingEvent {
    to?: string;
    content: unknown;
}
export interface MessageSentEvent {
    to?: string;
    content?: string;
    success: boolean;
    error?: string;
}
export interface LlmInputEvent {
    runId: string;
    sessionId: string;
    provider: string;
    model: string;
    systemPrompt?: string;
    prompt: string;
    historyMessages: Array<{
        role: string;
        content: unknown;
    }>;
    imagesCount: number;
}
export interface LlmOutputEvent {
    runId: string;
    sessionId: string;
    provider: string;
    model: string;
    assistantTexts: string[];
    lastAssistant?: {
        usage?: {
            input?: number;
            output?: number;
        };
    };
    usage?: {
        input?: number;
        output?: number;
        cacheRead?: number;
        cacheWrite?: number;
        total?: number;
    };
}
export interface BeforeToolCallEvent {
    toolName: string;
    params: Record<string, unknown>;
}
export interface AfterToolCallEvent {
    toolName: string;
    params: Record<string, unknown>;
    result?: unknown;
    error?: string;
    durationMs?: number;
}
export interface BeforeAgentStartEvent {
    agentId?: string;
    config?: Record<string, unknown>;
}
export interface AgentEndEvent {
    usage?: {
        input?: number;
        output?: number;
        total?: number;
    };
    cost?: number;
    messageCount?: number;
    toolCallCount?: number;
    durationMs?: number;
}
//# sourceMappingURL=types.d.ts.map