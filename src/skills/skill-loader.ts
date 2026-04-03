/**
 * Filesystem skill loader — discovers and loads skills from directories
 * following the Agent Skills standard (SKILL.md + scripts/).
 */

import { readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { Tool } from "../tools/types";
import type { FilesystemSkill, SkillFrontmatter } from "./types";

/**
 * Load a single skill from a directory. Parses SKILL.md frontmatter,
 * extracts instructions, and dynamically imports scripts.
 */
export async function loadSkillFromDirectory(
	dirPath: string,
): Promise<FilesystemSkill> {
	const absolutePath = resolve(dirPath);
	const skillMdPath = join(absolutePath, "SKILL.md");
	const raw = await Bun.file(skillMdPath).text();

	const { frontmatter, body } = parseFrontmatter(raw);
	const scripts = await loadScripts(absolutePath);

	return {
		directoryPath: dirPath,
		frontmatter,
		instructions: body.trim(),
		scripts,
	};
}

/**
 * Discover all skill directories under a base path.
 * Each subdirectory containing a SKILL.md is treated as a skill.
 */
export async function discoverSkills(
	basePath: string,
): Promise<FilesystemSkill[]> {
	const absoluteBase = resolve(basePath);
	const entries = await readdir(absoluteBase, { withFileTypes: true });
	const skills: FilesystemSkill[] = [];

	for (const entry of entries) {
		if (!entry.isDirectory()) continue;
		const dirPath = join(absoluteBase, entry.name);
		const skillMdExists = await Bun.file(join(dirPath, "SKILL.md")).exists();
		if (!skillMdExists) continue;

		skills.push(await loadSkillFromDirectory(dirPath));
	}

	return skills;
}

/**
 * Parse YAML-style frontmatter from a SKILL.md file.
 * Handles simple key: value and key: [item1, item2] patterns.
 */
function parseFrontmatter(raw: string): {
	frontmatter: SkillFrontmatter;
	body: string;
} {
	const fmRegex = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/;
	const match = raw.match(fmRegex);

	if (!match) {
		return {
			frontmatter: { name: "", description: "" },
			body: raw,
		};
	}

	const fmBlock = match[1];
	const body = match[2];
	const frontmatter: SkillFrontmatter = { name: "", description: "" };

	for (const line of fmBlock.split("\n")) {
		const kvMatch = line.match(/^(\w+):\s*(.+)$/);
		if (!kvMatch) continue;

		const [, key, value] = kvMatch;
		if (key === "name") {
			frontmatter.name = value.trim();
		} else if (key === "description") {
			frontmatter.description = value.trim();
		}
	}

	return { frontmatter, body };
}

/**
 * Load all .ts scripts from a skill's scripts/ directory.
 * Each script must default-export a Tool.
 */
async function loadScripts(skillDir: string): Promise<Tool[]> {
	const scriptsDir = join(skillDir, "scripts");

	let entries: import("node:fs").Dirent[];
	try {
		entries = await readdir(scriptsDir, { withFileTypes: true });
	} catch {
		return [];
	}

	const tools: Tool[] = [];
	for (const entry of entries) {
		const name = String(entry.name);
		if (!entry.isFile() || !name.endsWith(".ts")) continue;
		const scriptPath = join(scriptsDir, name);
		const mod = await import(scriptPath);
		const tool = mod.default as Tool;
		if (tool?.name && typeof tool.execute === "function") {
			tools.push(tool);
		}
	}

	return tools;
}
