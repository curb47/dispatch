type ModelEntry = {
	id: string;
	label: string;
	providerId: string;
};

type ProviderGroup = {
	providerId: string;
	label: string;
	models: ModelEntry[];
};

export const MODEL_CATALOG: ProviderGroup[] = [
	{
		providerId: "anthropic",
		label: "Anthropic",
		models: [
			{
				id: "claude-opus-4-6",
				label: "Claude Opus 4.6",
				providerId: "anthropic",
			},
			{
				id: "claude-sonnet-4-6",
				label: "Claude Sonnet 4.6",
				providerId: "anthropic",
			},
			{
				id: "claude-haiku-4-5-20251001",
				label: "Claude Haiku 4.5",
				providerId: "anthropic",
			},
		],
	},
	{
		providerId: "openai",
		label: "OpenAI",
		models: [
			{ id: "gpt-5.4", label: "GPT-5.4", providerId: "openai" },
			{ id: "gpt-5.4-mini", label: "GPT-5.4 Mini", providerId: "openai" },
			{ id: "gpt-5.4-nano", label: "GPT-5.4 Nano", providerId: "openai" },
		],
	},
	{
		providerId: "gemini",
		label: "Google",
		models: [
			{
				id: "gemini-3.1-pro-preview",
				label: "Gemini 3.1 Pro Preview",
				providerId: "gemini",
			},
			{
				id: "gemini-3.1-flash-preview",
				label: "Gemini 3.1 Flash Preview",
				providerId: "gemini",
			},
			{
				id: "gemini-3.1-flash-lite-preview",
				label: "Gemini 3.1 Flash Lite Preview",
				providerId: "gemini",
			},
		],
	},
];

export function isValidModel(providerId: string, model: string): boolean {
	const group = MODEL_CATALOG.find((g) => g.providerId === providerId);
	return group?.models.some((m) => m.id === model) ?? false;
}

export function formatModelCatalog(): string {
	return MODEL_CATALOG.map((group) => {
		const models = group.models
			.map((m) => `  - ${m.label} (${m.id})`)
			.join("\n");
		return `${group.label} (providerId: "${group.providerId}"):\n${models}`;
	}).join("\n\n");
}
