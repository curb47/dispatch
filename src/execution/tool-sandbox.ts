/**
 * Tool execution sandbox.
 *
 * Wraps tool execution with three layers:
 *   1. Input validation against JSON Schema
 *   2. Permission tier enforcement
 *   3. Structured audit logging
 */

import { db } from "../db/client";
import { toolExecutionLogs } from "../db/schema";
import type { Tool } from "../tools/types";
import {
	ToolPermissionDeniedError,
	ToolValidationError,
} from "../shared/errors";

/** Permission tiers in escalating order of trust required. */
export type PermissionTier = "read" | "write" | "execute";

export interface SandboxContext {
	executionId: string;
	tenantId: string;
	agentPermissions: string[];
	iteration: number;
}

export interface SandboxedTool extends Tool {
	toolType: string;
	requiredPermissions: string[];
	inputSchema: Record<string, unknown>;
}

/**
 * Validate that a JSON object satisfies a JSON Schema-like structure.
 * Checks `properties` types and `required` fields.
 */
function validateArgs(
	toolName: string,
	args: Record<string, unknown>,
	schema: Record<string, unknown>,
): void {
	const properties = schema.properties as
		| Record<string, { type?: string }>
		| undefined;
	const required = (schema.required as string[]) ?? [];

	if (!properties) return;

	const errors: string[] = [];

	for (const field of required) {
		if (args[field] === undefined || args[field] === null) {
			errors.push(`missing required field "${field}"`);
		}
	}

	for (const [key, value] of Object.entries(args)) {
		const propSchema = properties[key];
		if (!propSchema) continue;

		const expectedType = propSchema.type;
		if (!expectedType) continue;

		const actualType = typeof value;
		if (expectedType === "string" && actualType !== "string") {
			errors.push(`"${key}" expected string, got ${actualType}`);
		} else if (expectedType === "number" && actualType !== "number") {
			errors.push(`"${key}" expected number, got ${actualType}`);
		} else if (expectedType === "boolean" && actualType !== "boolean") {
			errors.push(`"${key}" expected boolean, got ${actualType}`);
		}
	}

	if (errors.length > 0) {
		throw new ToolValidationError(toolName, errors);
	}
}

/**
 * Check that the agent has all permissions required by the tool.
 */
function checkPermissions(
	toolName: string,
	toolPermissions: string[],
	agentPermissions: string[],
): void {
	const missing = toolPermissions.filter((p) => !agentPermissions.includes(p));
	if (missing.length > 0) {
		throw new ToolPermissionDeniedError(toolName, missing, agentPermissions);
	}
}

const MAX_AUDIT_RESULT_LENGTH = 500;

/**
 * Log a tool execution event to the audit trail.
 * Fire-and-forget: audit logging should never block execution.
 */
function logToolExecution(
	context: SandboxContext,
	toolName: string,
	toolType: string,
	args: Record<string, unknown>,
	result: string | null,
	status: string,
	permissionDecision: string,
	durationMs: number,
): void {
	db.insert(toolExecutionLogs)
		.values({
			executionId: context.executionId,
			tenantId: context.tenantId,
			toolName,
			toolType,
			arguments: args,
			result: result?.slice(0, MAX_AUDIT_RESULT_LENGTH) ?? null,
			status,
			permissionDecision,
			durationMs,
			iteration: context.iteration,
		})
		.catch(() => {
			// Audit logging must never fail the execution
		});
}

/**
 * Wrap a tool with sandbox protections:
 * input validation, permission checks, and audit logging.
 */
export function sandboxTool(
	tool: SandboxedTool,
	context: SandboxContext,
): Tool {
	return {
		name: tool.name,
		description: tool.description,
		parameters: tool.parameters,

		async execute(args: Record<string, unknown>): Promise<string> {
			const start = Date.now();

			// 1. Permission check
			try {
				checkPermissions(
					tool.name,
					tool.requiredPermissions,
					context.agentPermissions,
				);
			} catch (err) {
				const msg =
					err instanceof ToolPermissionDeniedError
						? err.message
						: "Permission check failed";
				logToolExecution(
					context,
					tool.name,
					tool.toolType,
					args,
					msg,
					"permission_denied",
					`denied: ${msg}`,
					Date.now() - start,
				);
				return `Error: ${msg}`;
			}

			// 2. Input validation
			try {
				validateArgs(tool.name, args, tool.inputSchema);
			} catch (err) {
				const msg =
					err instanceof ToolValidationError
						? err.message
						: "Validation failed";
				logToolExecution(
					context,
					tool.name,
					tool.toolType,
					args,
					msg,
					"validation_failed",
					"allowed",
					Date.now() - start,
				);
				return `Error: ${msg}. Please check the required parameters and try again.`;
			}

			// 3. Execute with audit logging
			try {
				const result = await tool.execute(args);
				logToolExecution(
					context,
					tool.name,
					tool.toolType,
					args,
					result,
					"success",
					"allowed",
					Date.now() - start,
				);
				return result;
			} catch (err) {
				const msg = err instanceof Error ? err.message : String(err);
				logToolExecution(
					context,
					tool.name,
					tool.toolType,
					args,
					msg,
					"error",
					"allowed",
					Date.now() - start,
				);
				return `Error executing tool "${tool.name}": ${msg}`;
			}
		},
	};
}
