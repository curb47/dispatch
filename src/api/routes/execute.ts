import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import { executeAgent, executeAgentStream } from "../../execution/executor";
import { executeRoutedStream } from "../../execution/routed-executor";
import { resolveSystemIntercept } from "../../execution/system-intercept";
import type { AppEnv } from "../types";

const historyMessageSchema = z.object({
	role: z.enum(["user", "assistant"]),
	content: z.string(),
});

const clientContextSchema = z
	.object({
		modelOverride: z
			.object({ providerId: z.string(), model: z.string() })
			.nullable(),
		themeId: z.string(),
		selectedAgentId: z.string().nullable(),
		selectedAgentName: z.string().nullable(),
		lastRoutedAgent: z.string().nullable(),
	})
	.optional();

const executeRequestSchema = z.object({
	input: z.string().min(1),
	history: z.array(historyMessageSchema).default([]),
	providerId: z.string().optional(),
	model: z.string().optional(),
	context: clientContextSchema,
});

const execute = new Hono<AppEnv>();

// POST /api/v1/agents/:id/execute — run an agent synchronously (JSON response)
execute.post(
	"/agents/:id/execute",
	zValidator("json", executeRequestSchema),
	async (c) => {
		const requestedAgentId = c.req.param("id");
		const { input, history, providerId, model, context } = c.req.valid("json");
		const tenantId = c.get("tenantId");
		const userId = c.get("userId");
		const overrides =
			(providerId ?? model ?? context)
				? { providerId, model, clientContext: context }
				: undefined;

		const agentId =
			(await resolveSystemIntercept(requestedAgentId, input, tenantId)) ??
			requestedAgentId;

		const result = await executeAgent(
			agentId,
			input,
			tenantId,
			userId,
			history,
			overrides,
		);

		const statusCode = result.status === "completed" ? 200 : 500;
		return c.json(result, statusCode);
	},
);

// POST /api/v1/agents/:id/stream — run an agent with SSE streaming
execute.post(
	"/agents/:id/stream",
	zValidator("json", executeRequestSchema),
	async (c) => {
		const requestedAgentId = c.req.param("id");
		const { input, history, providerId, model, context } = c.req.valid("json");
		const tenantId = c.get("tenantId");
		const userId = c.get("userId");
		const overrides =
			(providerId ?? model ?? context)
				? { providerId, model, clientContext: context }
				: undefined;

		const agentId =
			(await resolveSystemIntercept(requestedAgentId, input, tenantId)) ??
			requestedAgentId;

		return streamSSE(c, async (stream) => {
			try {
				for await (const event of executeAgentStream(
					agentId,
					input,
					tenantId,
					userId,
					history,
					overrides,
				)) {
					await stream.writeSSE({
						event: event.type,
						data: JSON.stringify(event),
					});
				}
			} catch (err) {
				const message = err instanceof Error ? err.message : String(err);
				console.error("[stream] Agent stream error:", message);
				await stream.writeSSE({
					event: "error",
					data: JSON.stringify({ type: "error", error: message }),
				});
			}
		});
	},
);

// POST /api/v1/stream — auto-route to best agent and stream
execute.post("/stream", zValidator("json", executeRequestSchema), async (c) => {
	const { input, history, providerId, model, context } = c.req.valid("json");
	const tenantId = c.get("tenantId");
	const userId = c.get("userId");
	const overrides =
		(providerId ?? model ?? context)
			? { providerId, model, clientContext: context }
			: undefined;

	return streamSSE(c, async (stream) => {
		try {
			for await (const event of executeRoutedStream(
				input,
				tenantId,
				userId,
				history,
				overrides,
			)) {
				await stream.writeSSE({
					event: event.type,
					data: JSON.stringify(event),
				});
			}
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			console.error("[stream] Routed stream error:", message);
			await stream.writeSSE({
				event: "error",
				data: JSON.stringify({ type: "error", error: message }),
			});
		}
	});
});

export default execute;
