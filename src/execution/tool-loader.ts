/**
 * Loads tool definitions from the DB for a given agent and builds
 * an executable ToolRegistry. Supports both HTTP and builtin tool types.
 */

import { and, eq, getTableColumns } from "drizzle-orm";
import { db } from "../db/client";
import { agentToolRefs, toolDefinitions } from "../db/schema";
import { ToolRegistry } from "../tools/registry";
import type { Tool } from "../tools/types";
import { buildBuiltinTool, type ClientContext } from "./builtin-tools";
import { executeHttpTool, type HttpToolConfig } from "./http-tool-executor";

export async function loadToolsForAgent(
	agentId: string,
	clientContext?: ClientContext,
): Promise<ToolRegistry> {
	const rows = await db
		.select(getTableColumns(toolDefinitions))
		.from(agentToolRefs)
		.innerJoin(
			toolDefinitions,
			eq(agentToolRefs.toolDefinitionId, toolDefinitions.id),
		)
		.where(
			and(
				eq(agentToolRefs.agentDefinitionId, agentId),
				eq(toolDefinitions.status, "active"),
			),
		);

	const registry = new ToolRegistry();
	for (const row of rows) {
		registry.register(buildToolFromRow(row, clientContext));
	}
	return registry;
}

function buildToolFromRow(
	row: typeof toolDefinitions.$inferSelect,
	clientContext?: ClientContext,
): Tool {
	return {
		name: row.name,
		description: row.description,
		parameters: row.inputSchema as Record<string, unknown>,

		async execute(args: Record<string, unknown>): Promise<string> {
			switch (row.type) {
				case "http":
					return executeHttpTool(row.config as HttpToolConfig, args);
				case "builtin": {
					const { builtinId } = row.config as { builtinId: string };
					const tool = buildBuiltinTool(builtinId, clientContext);
					if (!tool) return `Error: unknown builtin tool "${builtinId}"`;
					return tool.execute(args);
				}
				default:
					return `Error: unsupported tool type "${row.type}"`;
			}
		},
	};
}
