import type { Message, Provider } from "../providers/types";
import { parseRoutingToolCall, ROUTING_TOOLS } from "./routing-tools";
import type { AvailableResources, RoutingDecision } from "./types";

/**
 * Brute-force AI-powered request router.
 *
 * Takes all available resources and stuffs them into a single LLM call.
 * Works well for small resource sets (< ~50 definitions).
 *
 * For larger resource sets, use RoutingPipeline instead — it uses semantic
 * search (pgvector) to narrow candidates before asking the LLM.
 *
 * @see RoutingPipeline for the three-stage semantic approach
 */
export class Router {
	constructor(
		private provider: Provider,
		private _model: string,
	) {}

	async route(
		query: string,
		available: AvailableResources,
		history: Message[] = [],
		lastRoutedAgent?: string | null,
	): Promise<RoutingDecision> {
		const resourceList = this.formatResources(available);
		const recentContext = this.formatRecentHistory(history);

		const response = await this.provider.chat(
			[
				{
					role: "user",
					content: [
						...(recentContext
							? [`Recent conversation context:\n${recentContext}`, ""]
							: []),
						...(lastRoutedAgent
							? [
									`Previously routed to: "${lastRoutedAgent}". For follow-up messages, strongly prefer the same agent unless the topic clearly changed.`,
									"",
								]
							: []),
						`User query: "${query}"`,
						"",
						`Available resources:`,
						"",
						resourceList,
						"",
						"Select the best matching resource using one of the available tools.",
						"Use the conversation context to understand follow-up messages — route them to the same domain as the prior exchange.",
						"Match based on capabilities and description — a query about models, themes, settings, or configuration should go to a system/config agent, not a domain-specific one. IMPORTANT: any request that is about the platform itself — asking which agent/model/theme is active, switching/selecting an agent, changing a model or theme — must route to the system/config agent, even if another agent's name appears in the query.",
						"Prefer a specific match over no_match. Only use no_match if truly nothing fits.",
					].join("\n"),
				},
			],
			ROUTING_TOOLS,
		);

		return parseRoutingToolCall(response.toolCalls, "Router");
	}

	private formatRecentHistory(history: Message[]): string | null {
		const RECENT_HISTORY_COUNT = 4;
		const MAX_CONTENT_LENGTH = 200;

		if (history.length === 0) return null;
		const recent = history.slice(-RECENT_HISTORY_COUNT);
		return recent
			.filter((m): m is Message & { content: string } => "content" in m)
			.map((m) => `${m.role}: ${m.content.slice(0, MAX_CONTENT_LENGTH)}`)
			.join("\n");
	}

	private formatResources(available: AvailableResources): string {
		const sections: string[] = [];

		if (available.agents.length > 0) {
			const agentLines = available.agents.map(
				(a) =>
					`  - [agent] id=${a.id} name="${a.name}" description="${a.description}" capabilities=[${a.capabilities.join(", ")}]`,
			);
			sections.push(`Agents:\n${agentLines.join("\n")}`);
		}

		if (available.workflows.length > 0) {
			const wfLines = available.workflows.map(
				(w) =>
					`  - [workflow] id=${w.id} name="${w.name}" description="${w.description}"`,
			);
			sections.push(`Workflows:\n${wfLines.join("\n")}`);
		}

		if (available.skills.length > 0) {
			const skillLines = available.skills.map(
				(s) =>
					`  - [skill] id=${s.id} name="${s.name}" description="${s.description}" tags=[${s.tags.join(", ")}]`,
			);
			sections.push(`Skills:\n${skillLines.join("\n")}`);
		}

		return sections.join("\n\n");
	}
}
