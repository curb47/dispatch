/**
 * Builtin tool infrastructure for system-level tools that execute
 * in-process (no HTTP calls). Each handler is a factory that closes
 * over the client context provided at execution time.
 */

import type { Tool } from "../tools/types";
import { formatModelCatalog, isValidModel } from "./model-catalog";
import { formatThemeCatalog, isValidTheme } from "./theme-catalog";

export interface ClientContext {
	modelOverride: { providerId: string; model: string } | null;
	themeId: string;
	selectedAgentId: string | null;
	selectedAgentName: string | null;
	lastRoutedAgent: string | null;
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

	const descriptions: Record<string, string> = {
		get_config: "Get the current session configuration (model, theme, selected agent)",
		set_model: "Switch the active LLM model and provider for this session",
		set_theme: "Switch the UI color theme for this session",
		list_models: "List all available LLM models grouped by provider",
		list_themes: "List all available UI themes",
	};

	return {
		name: builtinId,
		description: descriptions[builtinId] ?? "",
		parameters: {},
		async execute(args: Record<string, unknown>): Promise<string> {
			return handler(args, context);
		},
	};
}
