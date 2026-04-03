import { describe, expect, it, mock } from "bun:test";
import { sandboxTool, type SandboxContext, type SandboxedTool } from "../tool-sandbox";

// Stub the DB import so audit logging doesn't hit a real database
mock.module("../../db/client", () => ({
	db: {
		insert: () => ({
			values: () => ({
				catch: () => {},
			}),
		}),
	},
}));

function createContext(overrides: Partial<SandboxContext> = {}): SandboxContext {
	return {
		executionId: "exec-1",
		tenantId: "tenant-1",
		agentPermissions: ["read", "write"],
		iteration: 0,
		...overrides,
	};
}

function createTool(overrides: Partial<SandboxedTool> = {}): SandboxedTool {
	return {
		name: "test_tool",
		description: "A test tool",
		parameters: {},
		toolType: "builtin",
		requiredPermissions: [],
		inputSchema: {},
		execute: async () => "ok",
		...overrides,
	};
}

describe("sandboxTool", () => {
	describe("permission enforcement", () => {
		it("allows execution when agent has all required permissions", async () => {
			const tool = createTool({ requiredPermissions: ["read"] });
			const ctx = createContext({ agentPermissions: ["read", "write"] });
			const wrapped = sandboxTool(tool, ctx);

			const result = await wrapped.execute({});
			expect(result).toBe("ok");
		});

		it("blocks execution when agent lacks required permissions", async () => {
			const tool = createTool({ requiredPermissions: ["execute"] });
			const ctx = createContext({ agentPermissions: ["read"] });
			const wrapped = sandboxTool(tool, ctx);

			const result = await wrapped.execute({});
			expect(result).toContain("Error:");
			expect(result).toContain("permissions");
			expect(result).toContain("execute");
		});

		it("blocks when agent has some but not all required permissions", async () => {
			const tool = createTool({ requiredPermissions: ["read", "execute"] });
			const ctx = createContext({ agentPermissions: ["read"] });
			const wrapped = sandboxTool(tool, ctx);

			const result = await wrapped.execute({});
			expect(result).toContain("Error:");
			expect(result).toContain("execute");
		});

		it("allows execution when tool requires no permissions", async () => {
			const tool = createTool({ requiredPermissions: [] });
			const ctx = createContext({ agentPermissions: [] });
			const wrapped = sandboxTool(tool, ctx);

			const result = await wrapped.execute({});
			expect(result).toBe("ok");
		});
	});

	describe("input validation", () => {
		it("passes when required fields are present with correct types", async () => {
			const tool = createTool({
				inputSchema: {
					properties: {
						city: { type: "string" },
						count: { type: "number" },
					},
					required: ["city"],
				},
			});
			const wrapped = sandboxTool(tool, createContext());

			const result = await wrapped.execute({ city: "Portland", count: 5 });
			expect(result).toBe("ok");
		});

		it("rejects when required field is missing", async () => {
			const tool = createTool({
				inputSchema: {
					properties: {
						city: { type: "string" },
					},
					required: ["city"],
				},
			});
			const wrapped = sandboxTool(tool, createContext());

			const result = await wrapped.execute({});
			expect(result).toContain("Error:");
			expect(result).toContain("missing required field");
			expect(result).toContain("city");
		});

		it("rejects when field has wrong type", async () => {
			const tool = createTool({
				inputSchema: {
					properties: {
						count: { type: "number" },
					},
					required: [],
				},
			});
			const wrapped = sandboxTool(tool, createContext());

			const result = await wrapped.execute({ count: "not a number" });
			expect(result).toContain("Error:");
			expect(result).toContain("expected number");
		});

		it("skips validation when no inputSchema properties exist", async () => {
			const tool = createTool({ inputSchema: {} });
			const wrapped = sandboxTool(tool, createContext());

			const result = await wrapped.execute({ anything: true });
			expect(result).toBe("ok");
		});

		it("reports multiple validation errors at once", async () => {
			const tool = createTool({
				inputSchema: {
					properties: {
						name: { type: "string" },
						age: { type: "number" },
					},
					required: ["name", "age"],
				},
			});
			const wrapped = sandboxTool(tool, createContext());

			const result = await wrapped.execute({});
			expect(result).toContain("name");
			expect(result).toContain("age");
		});
	});

	describe("execution wrapping", () => {
		it("returns the inner tool result on success", async () => {
			const tool = createTool({
				execute: async (args) => `Hello ${args.name}`,
			});
			const wrapped = sandboxTool(tool, createContext());

			const result = await wrapped.execute({ name: "World" });
			expect(result).toBe("Hello World");
		});

		it("catches and returns inner tool errors gracefully", async () => {
			const tool = createTool({
				execute: async () => {
					throw new Error("Network timeout");
				},
			});
			const wrapped = sandboxTool(tool, createContext());

			const result = await wrapped.execute({});
			expect(result).toContain("Error executing tool");
			expect(result).toContain("Network timeout");
		});

		it("preserves tool name and description on the wrapper", () => {
			const tool = createTool({
				name: "my_tool",
				description: "Does things",
			});
			const wrapped = sandboxTool(tool, createContext());

			expect(wrapped.name).toBe("my_tool");
			expect(wrapped.description).toBe("Does things");
		});

		it("runs permission check before validation", async () => {
			const tool = createTool({
				requiredPermissions: ["execute"],
				inputSchema: {
					properties: { x: { type: "string" } },
					required: ["x"],
				},
			});
			const ctx = createContext({ agentPermissions: ["read"] });
			const wrapped = sandboxTool(tool, ctx);

			const result = await wrapped.execute({});
			expect(result).toContain("permissions");
			expect(result).not.toContain("missing required field");
		});
	});
});
