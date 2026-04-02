import type { Tool } from "../tools/types";

export interface SkillFrontmatter {
	name: string;
	description: string;
}

export interface FilesystemSkill {
	directoryPath: string;
	frontmatter: SkillFrontmatter;
	instructions: string;
	scripts: Tool[];
}

export interface LoadedSkill {
	name: string;
	instructions: string;
	tools: Tool[];
	resources: SkillResource[];
}

export interface SkillResource {
	name: string;
	content: string;
	contentType?: string;
}
