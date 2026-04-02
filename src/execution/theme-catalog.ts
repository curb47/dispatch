export const THEME_CATALOG: Record<string, string> = {
	"midnight-peach": "Midnight Peach",
	arctic: "Arctic",
	"terminal-amber": "Terminal Amber",
	vapor: "Vapor",
};

export function isValidTheme(themeId: string): boolean {
	return themeId in THEME_CATALOG;
}

export function formatThemeCatalog(): string {
	return Object.entries(THEME_CATALOG)
		.map(([id, label]) => `  - ${label} (${id})`)
		.join("\n");
}
