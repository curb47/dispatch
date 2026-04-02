import { zValidator } from "@hono/zod-validator";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import { db } from "../../db/client";
import { workflowDefinitions } from "../../db/schema";
import {
	executeWorkflowStream,
	resumeWorkflowStream,
} from "../../execution/workflow-runner";
import { createDescriptorGenerator } from "../../router/descriptor-service";
import { NotFoundError } from "../../shared/errors";
import {
	createWorkflowSchema,
	statusChangeSchema,
	updateWorkflowSchema,
} from "../../shared/schemas";
import type { AppEnv } from "../types";

const workflows = new Hono<AppEnv>();

// POST /api/v1/workflows — create a new workflow definition
workflows.post("/", zValidator("json", createWorkflowSchema), async (c) => {
	const body = c.req.valid("json");
	const tenantId = c.get("tenantId");
	const userId = c.get("userId");

	const [workflow] = await db
		.insert(workflowDefinitions)
		.values({ ...body, tenantId, createdBy: userId })
		.returning();

	createDescriptorGenerator()
		?.generate({
			resourceKind: "workflow",
			resourceId: workflow.id,
			tenantId,
			name: workflow.name,
			description: workflow.description ?? "",
		})
		.catch((err) => console.error("[descriptor] generation failed:", err));

	return c.json(workflow, 201);
});

// GET /api/v1/workflows — list workflow definitions for tenant
workflows.get("/", async (c) => {
	const tenantId = c.get("tenantId");
	const status = c.req.query("status");
	const limit = Math.min(Number(c.req.query("limit")) || 50, 200);
	const offset = Number(c.req.query("offset")) || 0;

	const conditions = [eq(workflowDefinitions.tenantId, tenantId)];
	if (status) conditions.push(eq(workflowDefinitions.status, status));

	const results = await db
		.select()
		.from(workflowDefinitions)
		.where(and(...conditions))
		.limit(limit)
		.offset(offset);

	return c.json(results);
});

// GET /api/v1/workflows/:id — get workflow by ID
workflows.get("/:id", async (c) => {
	const id = c.req.param("id");
	const tenantId = c.get("tenantId");

	const [workflow] = await db
		.select()
		.from(workflowDefinitions)
		.where(
			and(
				eq(workflowDefinitions.id, id),
				eq(workflowDefinitions.tenantId, tenantId),
			),
		);

	if (!workflow) throw new NotFoundError("Workflow", id);

	return c.json(workflow);
});

// PUT /api/v1/workflows/:id — update workflow definition
workflows.put("/:id", zValidator("json", updateWorkflowSchema), async (c) => {
	const id = c.req.param("id");
	const tenantId = c.get("tenantId");
	const body = c.req.valid("json");

	const [updated] = await db
		.update(workflowDefinitions)
		.set({ ...body, updatedAt: new Date() })
		.where(
			and(
				eq(workflowDefinitions.id, id),
				eq(workflowDefinitions.tenantId, tenantId),
			),
		)
		.returning();

	if (!updated) throw new NotFoundError("Workflow", id);

	createDescriptorGenerator()
		?.generate({
			resourceKind: "workflow",
			resourceId: updated.id,
			tenantId,
			name: updated.name,
			description: updated.description ?? "",
		})
		.catch((err) => console.error("[descriptor] generation failed:", err));

	return c.json(updated);
});

// PATCH /api/v1/workflows/:id/status — change lifecycle status
workflows.patch(
	"/:id/status",
	zValidator("json", statusChangeSchema),
	async (c) => {
		const id = c.req.param("id");
		const tenantId = c.get("tenantId");
		const { status } = c.req.valid("json");

		const [updated] = await db
			.update(workflowDefinitions)
			.set({ status, updatedAt: new Date() })
			.where(
				and(
					eq(workflowDefinitions.id, id),
					eq(workflowDefinitions.tenantId, tenantId),
				),
			)
			.returning();

		if (!updated) throw new NotFoundError("Workflow", id);

		if (status !== "active") {
			createDescriptorGenerator()
				?.delete("workflow", id)
				.catch((err) => console.error("[descriptor] delete failed:", err));
		}

		return c.json(updated);
	},
);

// --- Workflow Execution ---

const executeWorkflowSchema = z.object({
	input: z.record(z.string(), z.unknown()).default({}),
	providerId: z.string().optional(),
	model: z.string().optional(),
	context: z
		.object({
			modelOverride: z
				.object({ providerId: z.string(), model: z.string() })
				.nullable(),
			themeId: z.string(),
			selectedAgentId: z.string().nullable(),
			selectedAgentName: z.string().nullable(),
			lastRoutedAgent: z.string().nullable(),
		})
		.optional(),
});

// POST /api/v1/workflows/:id/stream — execute workflow with SSE streaming
workflows.post(
	"/:id/stream",
	zValidator("json", executeWorkflowSchema),
	async (c) => {
		const id = c.req.param("id");
		const { input, providerId, model, context } = c.req.valid("json");
		const tenantId = c.get("tenantId");
		const userId = c.get("userId");
		const overrides =
			(providerId ?? model ?? context)
				? { providerId, model, clientContext: context }
				: undefined;

		return streamSSE(c, async (stream) => {
			try {
				for await (const event of executeWorkflowStream(
					id,
					input,
					tenantId,
					userId,
					overrides,
				)) {
					await stream.writeSSE({
						event: event.type,
						data: JSON.stringify(event),
					});
				}
			} catch (err) {
				const message = err instanceof Error ? err.message : String(err);
				console.error("[stream] Workflow stream error:", message);
				await stream.writeSSE({
					event: "workflow_failed",
					data: JSON.stringify({
						type: "workflow_failed",
						executionId: "",
						error: message,
					}),
				});
			}
		});
	},
);

// --- Workflow Approval ---

const approveStepSchema = z.object({
	response: z.string().min(1),
});

// POST /api/v1/workflows/executions/:executionId/steps/:stepId/approve
workflows.post(
	"/executions/:executionId/steps/:stepId/approve",
	zValidator("json", approveStepSchema),
	async (c) => {
		const executionId = c.req.param("executionId");
		const stepId = c.req.param("stepId");
		const { response } = c.req.valid("json");
		const tenantId = c.get("tenantId");
		const userId = c.get("userId");

		return streamSSE(c, async (stream) => {
			try {
				for await (const event of resumeWorkflowStream(
					executionId,
					stepId,
					response,
					tenantId,
					userId,
				)) {
					await stream.writeSSE({
						event: event.type,
						data: JSON.stringify(event),
					});
				}
			} catch (err) {
				const message = err instanceof Error ? err.message : String(err);
				console.error("[stream] Workflow resume error:", message);
				await stream.writeSSE({
					event: "workflow_failed",
					data: JSON.stringify({
						type: "workflow_failed",
						executionId,
						error: message,
					}),
				});
			}
		});
	},
);

export default workflows;
