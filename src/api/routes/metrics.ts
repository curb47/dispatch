/**
 * Execution metrics API endpoints.
 *
 * Pre-aggregated summaries for dashboards and cost analysis.
 * All queries scoped to the requesting tenant.
 */

import { Hono } from "hono";
import { and, eq, gte, sql, desc } from "drizzle-orm";
import { db } from "../../db/client";
import { executionMetrics } from "../../db/schema";
import type { AppEnv } from "../types";

const metrics = new Hono<AppEnv>();

/**
 * GET /api/v1/metrics/summary
 *
 * Per-definition summary: run count, avg tokens, success rate, avg duration.
 * Query params: days (default 30), executionType (optional)
 */
metrics.get("/metrics/summary", async (c) => {
	const tenantId = c.get("tenantId");
	const days = Number(c.req.query("days") ?? "30");
	const executionType = c.req.query("executionType");
	const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

	const conditions = [
		eq(executionMetrics.tenantId, tenantId),
		gte(executionMetrics.createdAt, since),
	];

	if (executionType) {
		conditions.push(eq(executionMetrics.executionType, executionType));
	}

	const rows = await db
		.select({
			definitionId: executionMetrics.definitionId,
			definitionName: executionMetrics.definitionName,
			executionType: executionMetrics.executionType,
			runCount: sql<number>`count(*)::int`,
			avgTokens: sql<number>`round(avg(${executionMetrics.totalTokens}))::int`,
			totalTokens: sql<number>`sum(${executionMetrics.totalTokens})::int`,
			avgDurationMs: sql<number>`round(avg(${executionMetrics.durationMs}))::int`,
			successCount: sql<number>`count(*) filter (where ${executionMetrics.status} = 'completed')::int`,
			failureCount: sql<number>`count(*) filter (where ${executionMetrics.status} != 'completed')::int`,
		})
		.from(executionMetrics)
		.where(and(...conditions))
		.groupBy(
			executionMetrics.definitionId,
			executionMetrics.definitionName,
			executionMetrics.executionType,
		)
		.orderBy(desc(sql`sum(${executionMetrics.totalTokens})`));

	const summary = rows.map((r) => ({
		...r,
		successRate:
			r.runCount > 0
				? Math.round((r.successCount / r.runCount) * 1000) / 10
				: 0,
	}));

	return c.json({ days, summary });
});

/**
 * GET /api/v1/metrics/failures
 *
 * Failure taxonomy with counts and affected definitions.
 * Query params: days (default 7)
 */
metrics.get("/metrics/failures", async (c) => {
	const tenantId = c.get("tenantId");
	const days = Number(c.req.query("days") ?? "7");
	const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

	const rows = await db
		.select({
			errorCategory: executionMetrics.errorCategory,
			stopReason: executionMetrics.stopReason,
			occurrences: sql<number>`count(*)::int`,
			affectedDefinitions: sql<string[]>`array_agg(distinct ${executionMetrics.definitionName})`,
		})
		.from(executionMetrics)
		.where(
			and(
				eq(executionMetrics.tenantId, tenantId),
				gte(executionMetrics.createdAt, since),
				sql`${executionMetrics.status} != 'completed'`,
			),
		)
		.groupBy(executionMetrics.errorCategory, executionMetrics.stopReason)
		.orderBy(desc(sql`count(*)`));

	return c.json({ days, failures: rows });
});

/**
 * GET /api/v1/metrics/definitions/:id
 *
 * Detailed metrics for a specific agent or workflow definition.
 * Query params: days (default 30)
 */
metrics.get("/metrics/definitions/:id", async (c) => {
	const tenantId = c.get("tenantId");
	const definitionId = c.req.param("id");
	const days = Number(c.req.query("days") ?? "30");
	const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

	const rows = await db
		.select()
		.from(executionMetrics)
		.where(
			and(
				eq(executionMetrics.tenantId, tenantId),
				eq(executionMetrics.definitionId, definitionId),
				gte(executionMetrics.createdAt, since),
			),
		)
		.orderBy(desc(executionMetrics.createdAt))
		.limit(100);

	const totals = {
		runCount: rows.length,
		totalTokens: rows.reduce((sum, r) => sum + r.totalTokens, 0),
		avgDurationMs: rows.length > 0
			? Math.round(rows.reduce((sum, r) => sum + r.durationMs, 0) / rows.length)
			: 0,
		successCount: rows.filter((r) => r.status === "completed").length,
		failureCount: rows.filter((r) => r.status !== "completed").length,
	};

	return c.json({ definitionId, days, totals, executions: rows });
});

export default metrics;
