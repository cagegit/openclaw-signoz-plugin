import type { ArmsTraceConfig, OpenClawPluginApi, SpanData } from "./types.js";
/**
 * Exports OpenClaw trace spans to Alibaba Cloud CMS via OTLP/Protobuf.
 *
 * Uses a dedicated BasicTracerProvider (without calling `.register()`) to
 * avoid conflicts with the global provider registered by diagnostics-otel.
 */
export declare class ArmsExporter {
    private readonly config;
    private readonly api;
    private provider;
    private tracer;
    private initialized;
    private initPromise;
    private currentRootSpan;
    private currentRootContext;
    private currentAgentSpan;
    private currentAgentContext;
    private openSpans;
    constructor(api: OpenClawPluginApi, config: ArmsTraceConfig);
    ensureInitialized(): Promise<void>;
    private initialize;
    private resolveTraceUrl;
    startSpan(spanData: SpanData, spanId: string): Promise<void>;
    private doStartSpan;
    endSpanById(spanId: string, endTime: number, additionalAttrs?: Record<string, string | number | boolean>, output?: unknown, input?: unknown): void;
    export(spanData: SpanData): Promise<void>;
    endTrace(): void;
    flush(): Promise<void>;
    dispose(): Promise<void>;
    private mapSpanKind;
    private mapGenAiSpanKind;
    private flattenAttributes;
}
//# sourceMappingURL=arms-exporter.d.ts.map