import { trace, context, SpanKind, SpanStatusCode, } from "@opentelemetry/api";
import { BasicTracerProvider, BatchSpanProcessor, } from "@opentelemetry/sdk-trace-base";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { ATTR_SERVICE_NAME } from "@opentelemetry/semantic-conventions";
import { hostname } from "node:os";
import { basename } from "node:path";
import { PLUGIN_VERSION } from "./version.js";
const MAX_ATTR_LENGTH = 3_200_000;
function truncate(value) {
    return value.length > MAX_ATTR_LENGTH
        ? value.substring(0, MAX_ATTR_LENGTH)
        : value;
}
/**
 * Exports OpenClaw trace spans to Alibaba Cloud CMS via OTLP/Protobuf.
 *
 * Uses a dedicated BasicTracerProvider (without calling `.register()`) to
 * avoid conflicts with the global provider registered by diagnostics-otel.
 */
export class ArmsExporter {
    config;
    api;
    provider = null;
    tracer = null;
    initialized = false;
    initPromise = null;
    currentRootSpan = null;
    currentRootContext = null;
    currentAgentSpan = null;
    currentAgentContext = null;
    openSpans = new Map();
    constructor(api, config) {
        this.api = api;
        this.config = config;
    }
    async ensureInitialized() {
        if (this.initialized)
            return;
        if (this.initPromise)
            return this.initPromise;
        this.initPromise = this.initialize();
        await this.initPromise;
    }
    async initialize() {
        const instanceName = this.config.serviceName || basename(process.cwd()) || "openclaw-agent";
        const instanceId = `${instanceName}@${hostname()}:${process.pid}`;
        const resource = resourceFromAttributes({
            [ATTR_SERVICE_NAME]: this.config.serviceName,
            "service.instance.id": instanceId,
            "host.name": hostname(),
            "telemetry.sdk.language": "nodejs",
            "acs.arms.service.feature": "genai_app",
        });
        const traceUrl = this.resolveTraceUrl();
        this.api.logger.info(`[ArmsTrace] Initializing exporter → ${traceUrl}`);
        const exporter = new OTLPTraceExporter({
            url: traceUrl,
            headers: this.config.headers,
        });
        const spanProcessor = new BatchSpanProcessor(exporter, {
            maxQueueSize: 100,
            maxExportBatchSize: this.config.batchSize,
            scheduledDelayMillis: this.config.flushIntervalMs,
        });
        this.provider = new BasicTracerProvider({
            resource,
            spanProcessors: [spanProcessor],
        });
        // Intentionally NOT calling provider.register() to avoid overriding
        // the global TracerProvider that diagnostics-otel may have registered.
        this.tracer = this.provider.getTracer("openclaw-cms-plugin", PLUGIN_VERSION);
        this.initialized = true;
        this.api.logger.info(`[ArmsTrace] Exporter initialized (service=${this.config.serviceName})`);
    }
    resolveTraceUrl() {
        const endpoint = this.config.endpoint.replace(/\/+$/, "");
        if (/\/v1\/traces$/i.test(endpoint)) {
            return endpoint;
        }
        return `${endpoint}/v1/traces`;
    }
    // ---------------------------------------------------------------------------
    // Long-lived span management (root / agent spans that start and end later)
    // ---------------------------------------------------------------------------
    async startSpan(spanData, spanId) {
        try {
            await this.ensureInitialized();
            this.doStartSpan(spanData, spanId);
        }
        catch (err) {
            this.api.logger.error(`[ArmsTrace] Failed to start span: ${err}`);
        }
    }
    doStartSpan(spanData, spanId) {
        if (!this.tracer)
            return;
        const spanKind = this.mapSpanKind(spanData.type);
        const isRoot = !spanData.parentSpanId;
        const isAgent = spanData.type === "agent";
        let parentContext;
        if (isRoot) {
            this.currentRootSpan = null;
            this.currentRootContext = null;
            this.currentAgentSpan = null;
            this.currentAgentContext = null;
            parentContext = context.active();
        }
        else if (isAgent) {
            parentContext = this.currentRootContext || context.active();
        }
        else {
            parentContext =
                this.currentAgentContext ||
                    this.currentRootContext ||
                    context.active();
        }
        const genAiSpanKind = this.mapGenAiSpanKind(spanData.type);
        const spanAttrs = this.flattenAttributes(spanData.attributes);
        if (genAiSpanKind) {
            spanAttrs["gen_ai.span.kind"] = genAiSpanKind;
        }
        const span = this.tracer.startSpan(spanData.name, {
            kind: spanKind,
            startTime: spanData.startTime,
            attributes: spanAttrs,
        }, parentContext);
        if (isRoot) {
            this.currentRootSpan = span;
            this.currentRootContext = trace.setSpan(context.active(), span);
        }
        if (isAgent) {
            this.currentAgentSpan = span;
            this.currentAgentContext = trace.setSpan(this.currentRootContext || context.active(), span);
        }
        this.openSpans.set(spanId, span);
        if (this.config.debug) {
            const sc = span.spanContext();
            this.api.logger.info(`[ArmsTrace] Started span: name=${spanData.name}, type=${spanData.type}, traceId=${sc.traceId}, spanId=${sc.spanId}`);
        }
    }
    endSpanById(spanId, endTime, additionalAttrs, output, input) {
        const span = this.openSpans.get(spanId);
        if (!span)
            return;
        if (additionalAttrs) {
            for (const [key, value] of Object.entries(additionalAttrs)) {
                if (value !== undefined && value !== null) {
                    span.setAttribute(key, value);
                }
            }
        }
        span.setStatus({ code: SpanStatusCode.OK });
        span.end(endTime || Date.now());
        this.openSpans.delete(spanId);
        if (this.config.debug) {
            const sc = span.spanContext();
            this.api.logger.info(`[ArmsTrace] Ended span: spanId=${spanId}, traceId=${sc.traceId}`);
        }
    }
    // ---------------------------------------------------------------------------
    // Fire-and-forget span export (short-lived spans that start and end atomically)
    // ---------------------------------------------------------------------------
    async export(spanData) {
        await this.ensureInitialized();
        if (!this.tracer)
            return;
        const spanKind = this.mapSpanKind(spanData.type);
        const isRoot = !spanData.parentSpanId;
        const isAgent = spanData.type === "agent";
        let parentContext;
        if (isRoot) {
            this.currentRootSpan = null;
            this.currentRootContext = null;
            parentContext = context.active();
        }
        else if (isAgent) {
            parentContext = this.currentRootContext || context.active();
        }
        else {
            parentContext =
                this.currentAgentContext ||
                    this.currentRootContext ||
                    context.active();
        }
        const exportGenAiSpanKind = this.mapGenAiSpanKind(spanData.type);
        const exportSpanAttrs = this.flattenAttributes(spanData.attributes);
        if (exportGenAiSpanKind) {
            exportSpanAttrs["gen_ai.span.kind"] = exportGenAiSpanKind;
        }
        const span = this.tracer.startSpan(spanData.name, {
            kind: spanKind,
            startTime: spanData.startTime,
            attributes: exportSpanAttrs,
        }, parentContext);
        if (isRoot) {
            this.currentRootSpan = span;
            this.currentRootContext = trace.setSpan(context.active(), span);
        }
        const hasError = spanData.attributes["error"] === true ||
            !!spanData.attributes["error.type"];
        span.setStatus({
            code: hasError ? SpanStatusCode.ERROR : SpanStatusCode.OK,
        });
        span.end(spanData.endTime || Date.now());
        if (this.config.debug) {
            const sc = span.spanContext();
            this.api.logger.info(`[ArmsTrace] Exported span: name=${spanData.name}, type=${spanData.type}, traceId=${sc.traceId}, spanId=${sc.spanId}`);
        }
    }
    // ---------------------------------------------------------------------------
    // Trace lifecycle
    // ---------------------------------------------------------------------------
    endTrace() {
        this.currentRootSpan = null;
        this.currentRootContext = null;
        this.currentAgentSpan = null;
        this.currentAgentContext = null;
        this.openSpans.clear();
    }
    async flush() {
        if (this.provider) {
            await this.provider.forceFlush();
        }
    }
    async dispose() {
        if (this.provider) {
            await this.provider.shutdown();
        }
    }
    // ---------------------------------------------------------------------------
    // Helpers
    // ---------------------------------------------------------------------------
    mapSpanKind(type) {
        switch (type) {
            case "entry":
            case "gateway":
                return SpanKind.SERVER;
            case "model":
                return SpanKind.CLIENT;
            case "tool":
                return SpanKind.INTERNAL;
            default:
                return SpanKind.INTERNAL;
        }
    }
    mapGenAiSpanKind(type) {
        switch (type) {
            case "model":
                return "LLM";
            case "tool":
                return "TOOL";
            case "agent":
                return "AGENT";
            case "entry":
                return "ENTRY";
            case "message":
                return "TASK";
            case "session":
            case "gateway":
                return "";
            default:
                return "";
        }
    }
    flattenAttributes(attrs) {
        const result = {};
        for (const [key, value] of Object.entries(attrs)) {
            if (value !== undefined && value !== null) {
                result[key] = value;
            }
        }
        return result;
    }
}
//# sourceMappingURL=arms-exporter.js.map