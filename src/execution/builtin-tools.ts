/**
 * Builtin tool infrastructure for system-level tools that execute
 * in-process (no HTTP calls). Each handler is a factory that closes
 * over the client context provided at execution time.
 */

import { and, eq } from "drizzle-orm";
import { db } from "../db/client";
import { agentDefinitions, skillDefinitions, toolDefinitions, workflowDefinitions } from "../db/schema";
import type { Tool } from "../tools/types";
import { formatModelCatalog, isValidModel } from "./model-catalog";
import { formatThemeCatalog, isValidTheme } from "./theme-catalog";

export interface ClientContext {
	modelOverride: { providerId: string; model: string } | null;
	themeId: string;
	selectedAgentId: string | null;
	selectedAgentName: string | null;
	lastRoutedAgent: string | null;
	tenantId?: string;
}

type BuiltinHandler = (
	args: Record<string, unknown>,
	context?: ClientContext,
) => Promise<string>;

const BUILTIN_HANDLERS: Record<string, BuiltinHandler> = {
	get_config: async (_args, context) => {
		if (!context) return "Client context not available.";
		const modelInfo = context.modelOverride
			? `${context.modelOverride.model} (${context.modelOverride.providerId})`
			: "Agent default (no override)";
		const agentInfo =
			context.selectedAgentName ?? context.selectedAgentId ?? "Auto Route";
		return [
			`Current Configuration:`,
			`  Model: ${modelInfo}`,
			`  Theme: ${context.themeId}`,
			`  Selected Agent: ${agentInfo}`,
		].join("\n");
	},

	set_model: async (args) => {
		const providerId = args.providerId as string;
		const model = args.model as string;
		if (!isValidModel(providerId, model)) {
			return `Invalid model: "${model}" for provider "${providerId}". Use list_models to see available options.`;
		}
		return `Model switched to ${model} (${providerId}). The change takes effect on the next message.`;
	},

	set_theme: async (args) => {
		const themeId = args.themeId as string;
		if (!isValidTheme(themeId)) {
			return `Invalid theme: "${themeId}". Use list_themes to see available options.`;
		}
		return `Theme switched to ${themeId}. The change has been applied.`;
	},

	list_models: async () => {
		return `Available models:\n\n${formatModelCatalog()}`;
	},

	list_themes: async () => {
		return `Available themes:\n\n${formatThemeCatalog()}`;
	},

	list_agents: async (_args, context) => {
		if (!context?.tenantId) return "Tenant context not available.";
		const agents = await db
			.select({
				id: agentDefinitions.id,
				name: agentDefinitions.name,
				description: agentDefinitions.description,
				capabilities: agentDefinitions.capabilities,
				providerId: agentDefinitions.providerId,
				model: agentDefinitions.model,
			})
			.from(agentDefinitions)
			.where(
				and(
					eq(agentDefinitions.tenantId, context.tenantId),
					eq(agentDefinitions.status, "active"),
				),
			);

		if (agents.length === 0) return "No active agents found.";

		const lines = agents.map((a) => {
			const caps = a.capabilities.length ? ` [${a.capabilities.join(", ")}]` : "";
			return `• ${a.name} (id: ${a.id})${caps}\n  ${a.description}\n  Provider: ${a.providerId} / ${a.model}`;
		});
		return `Active agents (${agents.length}):\n\n${lines.join("\n\n")}`;
	},

	list_workflows: async (_args, context) => {
		if (!context?.tenantId) return "Tenant context not available.";
		const workflows = await db
			.select({
				name: workflowDefinitions.name,
				description: workflowDefinitions.description,
				steps: workflowDefinitions.steps,
			})
			.from(workflowDefinitions)
			.where(
				and(
					eq(workflowDefinitions.tenantId, context.tenantId),
					eq(workflowDefinitions.status, "active"),
				),
			);

		if (workflows.length === 0) return "No active workflows found.";

		const lines = workflows.map((w) => {
			const steps = (w.steps as Array<{ name: string; type: string }>) ?? [];
			const stepList = steps.map((s) => `${s.name} (${s.type})`).join(" → ");
			return `• ${w.name}\n  ${w.description}\n  Steps: ${stepList}`;
		});
		return `Active workflows (${workflows.length}):\n\n${lines.join("\n\n")}`;
	},

	list_skills: async (_args, context) => {
		if (!context?.tenantId) return "Tenant context not available.";
		const skills = await db
			.select({
				name: skillDefinitions.name,
				description: skillDefinitions.description,
				tags: skillDefinitions.tags,
			})
			.from(skillDefinitions)
			.where(
				and(
					eq(skillDefinitions.tenantId, context.tenantId),
					eq(skillDefinitions.status, "active"),
				),
			);

		if (skills.length === 0) return "No active skills found.";

		const lines = skills.map((s) => {
			const tags = s.tags.length ? ` [${s.tags.join(", ")}]` : "";
			return `• ${s.name}${tags}\n  ${s.description}`;
		});
		return `Active skills (${skills.length}):\n\n${lines.join("\n\n")}`;
	},

	set_agent: async (args, context) => {
		if (!context?.tenantId) return "Tenant context not available.";
		const agentId = args.agentId as string;

		if (!agentId || agentId === "auto") {
			return "Agent selection set to Auto Route. The change takes effect on the next message.";
		}

		const [agent] = await db
			.select({ name: agentDefinitions.name, status: agentDefinitions.status })
			.from(agentDefinitions)
			.where(
				and(
					eq(agentDefinitions.id, agentId),
					eq(agentDefinitions.tenantId, context.tenantId),
				),
			);

		if (!agent) return `Agent not found: "${agentId}". Use list_agents to see available agents.`;
		if (agent.status !== "active") return `Agent "${agent.name}" is not active.`;

		return `Agent switched to "${agent.name}". The change takes effect on the next message.`;
	},

	list_tools: async (_args, context) => {
		if (!context?.tenantId) return "Tenant context not available.";
		const tools = await db
			.select({
				name: toolDefinitions.name,
				description: toolDefinitions.description,
				type: toolDefinitions.type,
			})
			.from(toolDefinitions)
			.where(
				and(
					eq(toolDefinitions.tenantId, context.tenantId),
					eq(toolDefinitions.status, "active"),
				),
			);

		if (tools.length === 0) return "No active tools found.";

		const lines = tools.map((t) => `• ${t.name} (${t.type})\n  ${t.description}`);
		return `Active tools (${tools.length}):\n\n${lines.join("\n\n")}`;
	},
};

const BUILTIN_DESCRIPTIONS: Record<string, string> = {
	get_config: "Get the current session configuration (model, theme, selected agent)",
	set_model: "Switch the active LLM model and provider for this session",
	set_theme: "Switch the UI color theme for this session",
	list_models: "List all available LLM models grouped by provider",
	list_themes: "List all available UI themes",
	list_agents: "List all active agents with their IDs, descriptions, capabilities, and models",
	set_agent: "Switch the active agent for this session by agent ID (use list_agents to find IDs), or pass 'auto' for auto-routing",
	list_workflows: "List all active workflows with their steps",
	list_skills: "List all active skills with their descriptions",
	list_tools: "List all active tools (HTTP and builtin) with their descriptions",
};

/**
 * Build a Tool instance for a builtin tool. Returns null if the builtinId
 * is not recognized. The tool's execute function closes over the client
 * context so builtin handlers can read current session state.
 */
export function buildBuiltinTool(
	builtinId: string,
	context?: ClientContext,
): Tool | null {
	const handler = BUILTIN_HANDLERS[builtinId];
	if (!handler) return null;

	return {
		name: builtinId,
		description: BUILTIN_DESCRIPTIONS[builtinId] ?? "",
		parameters: {},
		async execute(args: Record<string, unknown>): Promise<string> {
			return handler(args, context);
		},
	};
}
