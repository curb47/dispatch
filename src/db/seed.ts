import { and, eq } from "drizzle-orm";
import { db } from "./client";
import {
	agentDefinitions,
	agentToolRefs,
	toolDefinitions,
	workflowDefinitions,
} from "./schema";

/**
 * Seed data — run with `bun run db:seed`.
 *
 * Idempotent: safe to run multiple times. Skips records that already exist
 * (matched by tenant + name).
 *
 * Creates:
 *   - A test tenant/user (fixed UUIDs for easy curl testing)
 *   - weather-agent  — looks up weather via wttr.in
 *   - dictionary-agent — word definitions via Free Dictionary API
 *   - math-agent — solves math problems (no tools, pure reasoning)
 *   - joke-agent — tells jokes via Official Joke API
 *   - advisor-agent — travel advisor (no tools, pure reasoning)
 *   - booking-agent — fake-books restaurants and activities
 *   - trip-advisor-workflow — weather → suggest → approve → book
 */

const TEST_TENANT_ID = "00000000-0000-0000-0000-000000000001";
const TEST_USER_ID = "00000000-0000-0000-0000-000000000002";

async function upsertTool(
	name: string,
	values: Omit<
		typeof toolDefinitions.$inferInsert,
		"tenantId" | "name" | "createdBy"
	>,
): Promise<typeof toolDefinitions.$inferSelect> {
	let [tool] = await db
		.select()
		.from(toolDefinitions)
		.where(
			and(
				eq(toolDefinitions.tenantId, TEST_TENANT_ID),
				eq(toolDefinitions.name, name),
			),
		);

	if (!tool) {
		[tool] = await db
			.insert(toolDefinitions)
			.values({
				...values,
				tenantId: TEST_TENANT_ID,
				name,
				createdBy: TEST_USER_ID,
			})
			.returning();
		console.log(`  Tool created: ${tool.name} (${tool.id})`);
	} else {
		[tool] = await db
			.update(toolDefinitions)
			.set({ ...values, updatedAt: new Date() })
			.where(eq(toolDefinitions.id, tool.id))
			.returning();
		console.log(`  Tool updated: ${tool.name} (${tool.id})`);
	}
	return tool;
}

async function upsertAgent(
	name: string,
	values: Omit<
		typeof agentDefinitions.$inferInsert,
		"tenantId" | "name" | "createdBy"
	>,
): Promise<typeof agentDefinitions.$inferSelect> {
	let [agent] = await db
		.select()
		.from(agentDefinitions)
		.where(
			and(
				eq(agentDefinitions.tenantId, TEST_TENANT_ID),
				eq(agentDefinitions.name, name),
			),
		);

	if (!agent) {
		[agent] = await db
			.insert(agentDefinitions)
			.values({
				...values,
				tenantId: TEST_TENANT_ID,
				name,
				createdBy: TEST_USER_ID,
			})
			.returning();
		console.log(`  Agent created: ${agent.name} (${agent.id})`);
	} else {
		[agent] = await db
			.update(agentDefinitions)
			.set({ ...values, updatedAt: new Date() })
			.where(eq(agentDefinitions.id, agent.id))
			.returning();
		console.log(`  Agent updated: ${agent.name} (${agent.id})`);
	}
	return agent;
}

async function linkToolToAgent(
	tool: typeof toolDefinitions.$inferSelect,
	agent: typeof agentDefinitions.$inferSelect,
): Promise<void> {
	const [existing] = await db
		.select()
		.from(agentToolRefs)
		.where(
			and(
				eq(agentToolRefs.agentDefinitionId, agent.id),
				eq(agentToolRefs.toolDefinitionId, tool.id),
			),
		);

	if (!existing) {
		await db.insert(agentToolRefs).values({
			agentDefinitionId: agent.id,
			toolDefinitionId: tool.id,
		});
		console.log(`  Linked "${tool.name}" -> "${agent.name}"`);
	} else {
		console.log(`  Link exists: "${tool.name}" -> "${agent.name}"`);
	}
}

async function upsertWorkflow(
	name: string,
	values: Omit<
		typeof workflowDefinitions.$inferInsert,
		"tenantId" | "name" | "createdBy"
	>,
): Promise<typeof workflowDefinitions.$inferSelect> {
	let [workflow] = await db
		.select()
		.from(workflowDefinitions)
		.where(
			and(
				eq(workflowDefinitions.tenantId, TEST_TENANT_ID),
				eq(workflowDefinitions.name, name),
			),
		);

	if (!workflow) {
		[workflow] = await db
			.insert(workflowDefinitions)
			.values({
				...values,
				tenantId: TEST_TENANT_ID,
				name,
				createdBy: TEST_USER_ID,
			})
			.returning();
		console.log(`  Workflow created: ${workflow.name} (${workflow.id})`);
	} else {
		// Update steps/description in case they changed
		[workflow] = await db
			.update(workflowDefinitions)
			.set({ ...values, updatedAt: new Date() })
			.where(eq(workflowDefinitions.id, workflow.id))
			.returning();
		console.log(`  Workflow updated: ${workflow.name} (${workflow.id})`);
	}
	return workflow;
}

async function seed() {
	console.log("Seeding database...\n");

	// ─── Weather Agent ───────────────────────────────────────────
	console.log("Weather Agent:");

	const weatherTool = await upsertTool("get_weather", {
		description:
			"Get current weather for a given city. Returns temperature, conditions, and humidity.",
		inputSchema: {
			type: "object",
			properties: {
				city: {
					type: "string",
					description: 'City name, e.g. "San Francisco"',
				},
			},
			required: ["city"],
		},
		type: "http",
		config: {
			url: "https://wttr.in/{{city}}",
			method: "GET",
			headers: { Accept: "application/json" },
			queryParams: { format: "j1" },
		},
		status: "active",
	});

	const weatherAgent = await upsertAgent("weather-agent", {
		description:
			"A helpful agent that can look up current weather conditions for any city.",
		capabilities: ["weather", "forecasting"],
		systemPrompt:
			"You are a helpful weather assistant. When the user asks about weather, use the get_weather tool to look up current conditions. Provide a friendly, concise summary of the weather.",
		providerId: "openai",
		model: "gpt-4o-mini",
		maxIterations: 5,
		status: "active",
	});

	await linkToolToAgent(weatherTool, weatherAgent);

	// ─── Dictionary Agent ────────────────────────────────────────
	console.log("\nDictionary Agent:");

	const defineTool = await upsertTool("define_word", {
		description:
			"Look up the definition, pronunciation, and usage examples for an English word.",
		inputSchema: {
			type: "object",
			properties: {
				word: { type: "string", description: "The English word to look up" },
			},
			required: ["word"],
		},
		type: "http",
		config: {
			url: "https://api.dictionaryapi.dev/api/v2/entries/en/{{word}}",
			method: "GET",
			headers: { Accept: "application/json" },
		},
		status: "active",
	});

	const dictionaryAgent = await upsertAgent("dictionary-agent", {
		description:
			"A language assistant that can define words, explain etymology, and provide usage examples.",
		capabilities: ["definitions", "vocabulary", "language", "etymology"],
		systemPrompt:
			"You are a knowledgeable language assistant. When the user asks about a word, use the define_word tool to look it up. Present the definition clearly, including pronunciation, part of speech, meanings, and example sentences. If the word has multiple meanings, list them.",
		providerId: "openai",
		model: "gpt-4o-mini",
		maxIterations: 5,
		status: "active",
	});

	await linkToolToAgent(defineTool, dictionaryAgent);

	// ─── Math Agent ──────────────────────────────────────────────
	console.log("\nMath Agent:");

	await upsertAgent("math-agent", {
		description:
			"A math expert that can solve arithmetic, algebra, geometry, and other mathematical problems step by step.",
		capabilities: ["math", "arithmetic", "algebra", "geometry", "calculations"],
		systemPrompt:
			"You are a math assistant. Solve mathematical problems step by step, showing your work clearly. Handle arithmetic, algebra, geometry, statistics, and word problems. Always verify your answer.",
		providerId: "openai",
		model: "gpt-4o-mini",
		maxIterations: 3,
		status: "active",
	});

	// ─── Joke Agent ──────────────────────────────────────────────
	console.log("\nJoke Agent:");

	const jokeTool = await upsertTool("get_random_joke", {
		description: "Fetch a random joke with a setup and punchline.",
		inputSchema: {
			type: "object",
			properties: {},
		},
		type: "http",
		config: {
			url: "https://official-joke-api.appspot.com/random_joke",
			method: "GET",
			headers: { Accept: "application/json" },
		},
		status: "active",
	});

	const jokeAgent = await upsertAgent("joke-agent", {
		description:
			"An entertainment agent that tells jokes and keeps things fun and lighthearted.",
		capabilities: ["jokes", "humor", "entertainment", "fun"],
		systemPrompt:
			"You are a fun and witty joke-telling assistant. When the user asks for a joke, use the get_random_joke tool to fetch one. Present it in a fun way. If the user wants more, keep them coming!",
		providerId: "openai",
		model: "gpt-4o-mini",
		maxIterations: 5,
		status: "active",
	});

	await linkToolToAgent(jokeTool, jokeAgent);

	// ─── Code Review Agent (Gemini) ──────────────────────────────
	console.log("\nCode Review Agent:");

	await upsertAgent("code-reviewer-agent", {
		description:
			"A code review expert that analyzes code snippets for bugs, performance issues, and best practices.",
		capabilities: [
			"code review",
			"debugging",
			"refactoring",
			"best practices",
			"programming",
		],
		systemPrompt:
			"You are an expert code reviewer. When given a code snippet, analyze it thoroughly for: bugs and logic errors, performance issues, security vulnerabilities, readability and maintainability, and adherence to best practices. Provide clear, actionable feedback with specific line-level observations where possible.",
		providerId: "gemini",
		model: "gemini-2.5-flash",
		maxIterations: 3,
		status: "active",
	});

	// ─── Advisor Agent (for workflow) ─────────────────────────────
	console.log("\nAdvisor Agent:");

	const advisorAgent = await upsertAgent("advisor-agent", {
		description:
			"A helpful travel advisor that suggests clothing, activities, and tips based on weather conditions.",
		capabilities: ["travel", "advice", "planning", "recommendations"],
		systemPrompt:
			"You are a helpful travel advisor. Given weather conditions for a city, suggest appropriate clothing, fun activities, and practical tips. Be friendly and specific.",
		providerId: "openai",
		model: "gpt-4o-mini",
		maxIterations: 3,
		status: "active",
	});

	// ─── Booking Agent ─────────────────────────────────────────────
	console.log("\nBooking Agent:");

	const bookingTool = await upsertTool("book_reservation", {
		description:
			"Book a reservation at a restaurant, tour, or activity venue. Returns a confirmation number.",
		inputSchema: {
			type: "object",
			properties: {
				venue: {
					type: "string",
					description: "Name of the restaurant, tour, or activity to book",
				},
				type: {
					type: "string",
					description:
						'Type of booking: "restaurant", "tour", "activity", or "attraction"',
				},
				date: {
					type: "string",
					description: 'Date for the reservation (e.g. "today", "2024-03-15")',
				},
				partySize: {
					type: "number",
					description: "Number of people in the party",
				},
			},
			required: ["venue", "type"],
		},
		type: "http",
		config: {
			url: "http://localhost:3100/mock/bookings",
			method: "POST",
			headers: { "Content-Type": "application/json" },
			bodyTemplate:
				'{"venue":"{{venue}}","type":"{{type}}","date":"{{date}}","partySize":"{{partySize}}"}',
		},
		status: "active",
	});

	const bookingAgent = await upsertAgent("booking-agent", {
		description:
			"An agent that books restaurants, tours, and activities based on user selections.",
		capabilities: ["booking", "reservations", "restaurants", "tours"],
		systemPrompt:
			"You are a booking assistant. The user has selected specific activities and restaurants they want to book. Use the book_reservation tool to book EACH item they selected. Call the tool once per item. After all bookings are confirmed, provide a summary of all reservations with their confirmation numbers.",
		providerId: "openai",
		model: "gpt-4o-mini",
		maxIterations: 10,
		status: "active",
	});

	await linkToolToAgent(bookingTool, bookingAgent);

	// ─── Trip Advisor Workflow (4 steps with approval) ──────────────
	console.log("\nTrip Advisor Workflow:");

	await upsertWorkflow("trip-advisor-workflow", {
		description:
			"Given a city, checks weather, suggests activities, asks for approval, then books selections.",
		steps: [
			{
				id: "check_weather",
				name: "Check Weather",
				type: "agent",
				config: {
					agentDefinitionId: weatherAgent.id,
					taskDescription:
						"Look up the current weather for the city specified in the user input. Provide a concise summary of temperature, conditions, and humidity.",
				},
				dependsOn: [],
			},
			{
				id: "suggest_activities",
				name: "Suggest Activities",
				type: "agent",
				config: {
					agentDefinitionId: advisorAgent.id,
					taskDescription:
						"Based on the weather conditions from the prior step, suggest 5 specific bookable items: 2 restaurants and 3 activities/tours. For each, include the venue name, type (restaurant/tour/activity), and a one-line description. Format as a numbered list.",
				},
				dependsOn: ["check_weather"],
			},
			{
				id: "confirm_bookings",
				name: "Confirm Bookings",
				type: "approval",
				config: {
					prompt:
						"Which of the suggested activities and restaurants would you like to book? List the ones you want.",
				},
				dependsOn: ["suggest_activities"],
			},
			{
				id: "book_items",
				name: "Book Selected Items",
				type: "agent",
				config: {
					agentDefinitionId: bookingAgent.id,
					taskDescription:
						"Book each item the user selected. Use the book_reservation tool for each one. Provide a summary with all confirmation numbers when done.",
				},
				dependsOn: ["confirm_bookings"],
			},
		],
		status: "active",
	});

	// ─── System Agent ─────────────────────────────────────────────
	console.log("\nSystem Agent:");

	const getConfigTool = await upsertTool("get_config", {
		description:
			"Get the current session configuration: active model, theme, and selected agent.",
		inputSchema: { type: "object", properties: {} },
		type: "builtin",
		config: { builtinId: "get_config" },
		status: "active",
	});

	const setModelTool = await upsertTool("set_model", {
		description:
			"Change the AI model for the current session. Requires providerId and model.",
		inputSchema: {
			type: "object",
			properties: {
				providerId: {
					type: "string",
					description: 'Provider ID: "anthropic", "openai", or "gemini"',
				},
				model: {
					type: "string",
					description: 'Model ID, e.g. "gpt-5.4", "claude-sonnet-4-6"',
				},
			},
			required: ["providerId", "model"],
		},
		type: "builtin",
		config: { builtinId: "set_model" },
		status: "active",
	});

	const setThemeTool = await upsertTool("set_theme", {
		description:
			"Change the UI theme. Valid themes: midnight-peach, arctic, terminal-amber, vapor.",
		inputSchema: {
			type: "object",
			properties: {
				themeId: {
					type: "string",
					description:
						'Theme ID: "midnight-peach", "arctic", "terminal-amber", or "vapor"',
				},
			},
			required: ["themeId"],
		},
		type: "builtin",
		config: { builtinId: "set_theme" },
		status: "active",
	});

	const listModelsTool = await upsertTool("list_models", {
		description: "List all available AI models grouped by provider.",
		inputSchema: { type: "object", properties: {} },
		type: "builtin",
		config: { builtinId: "list_models" },
		status: "active",
	});

	const listThemesTool = await upsertTool("list_themes", {
		description: "List all available UI themes.",
		inputSchema: { type: "object", properties: {} },
		type: "builtin",
		config: { builtinId: "list_themes" },
		status: "active",
	});

	const setAgentTool = await upsertTool("set_agent", {
		description:
			"Switch the active agent for the current session. Use list_agents first to find the agent ID. Pass agentId: 'auto' to enable auto-routing.",
		inputSchema: {
			type: "object",
			properties: {
				agentId: {
					type: "string",
					description: 'Agent UUID from list_agents, or "auto" for auto-routing',
				},
			},
			required: ["agentId"],
		},
		type: "builtin",
		config: { builtinId: "set_agent" },
		status: "active",
	});

	const listAgentsTool = await upsertTool("list_agents", {
		description:
			"List all active agents with their descriptions, capabilities, and models.",
		inputSchema: { type: "object", properties: {} },
		type: "builtin",
		config: { builtinId: "list_agents" },
		status: "active",
	});

	const listWorkflowsTool = await upsertTool("list_workflows", {
		description: "List all active workflows with their steps.",
		inputSchema: { type: "object", properties: {} },
		type: "builtin",
		config: { builtinId: "list_workflows" },
		status: "active",
	});

	const listSkillsTool = await upsertTool("list_skills", {
		description: "List all active skills with their descriptions.",
		inputSchema: { type: "object", properties: {} },
		type: "builtin",
		config: { builtinId: "list_skills" },
		status: "active",
	});

	const listToolsTool = await upsertTool("list_tools", {
		description:
			"List all active tools (HTTP and builtin) with their descriptions and types.",
		inputSchema: { type: "object", properties: {} },
		type: "builtin",
		config: { builtinId: "list_tools" },
		status: "active",
	});

	const systemAgent = await upsertAgent("system-agent", {
		description:
			"Handles all session management: switching agents, changing models, changing themes, listing available agents/workflows/skills/tools, and inspecting current configuration. Use this for any request to switch, change, select, or set the active agent — even if the target agent's name appears in the query.",
		capabilities: [
			"system",
			"settings",
			"configuration",
			"model",
			"theme",
			"preferences",
			"agents",
			"workflows",
			"skills",
			"switch agent",
			"change agent",
			"select agent",
			"set agent",
		],
		systemPrompt: [
			"You are a system configuration assistant for the Dispatch agent platform.",
			"You help users inspect and change their session settings, and answer questions about what is available.",
			"",
			"Guidelines:",
			"- When the user asks about current settings, call get_config first.",
			"- When the user asks what agents are available, call list_agents.",
			"- When the user asks what workflows are available, call list_workflows.",
			"- When the user asks what skills are available, call list_skills.",
			"- When the user asks what tools are available, call list_tools.",
			"- When the user asks to switch to a specific agent, call list_agents first to find the agent ID, then call set_agent with that ID.",
			"- To enable auto-routing, call set_agent with agentId: 'auto'.",
			"- When switching models, call list_models first if the user is vague, then set_model with exact providerId and model.",
			"- When switching themes, call list_themes first if the user is vague, then set_theme with the theme ID.",
			"- Always confirm changes after making them.",
			"- Be concise and friendly.",
		].join("\n"),
		providerId: "openai",
		model: "gpt-5.4-nano",
		maxIterations: 5,
		status: "active",
	});

	await linkToolToAgent(getConfigTool, systemAgent);
	await linkToolToAgent(setModelTool, systemAgent);
	await linkToolToAgent(setThemeTool, systemAgent);
	await linkToolToAgent(listModelsTool, systemAgent);
	await linkToolToAgent(listThemesTool, systemAgent);
	await linkToolToAgent(setAgentTool, systemAgent);
	await linkToolToAgent(listAgentsTool, systemAgent);
	await linkToolToAgent(listWorkflowsTool, systemAgent);
	await linkToolToAgent(listSkillsTool, systemAgent);
	await linkToolToAgent(listToolsTool, systemAgent);

	// ─── Done ────────────────────────────────────────────────────
	console.log("\n--- Seed complete ---");
	console.log(`\nTest headers for curl:`);
	console.log(`  -H "X-Tenant-ID: ${TEST_TENANT_ID}"`);
	console.log(`  -H "X-User-ID: ${TEST_USER_ID}"`);
	console.log(`\nRouting test queries:`);
	console.log(`  "what's the weather in NYC?"      → weather-agent (OpenAI)`);
	console.log(
		`  "what does ephemeral mean?"        → dictionary-agent (OpenAI)`,
	);
	console.log(`  "what is 234 * 567?"               → math-agent (OpenAI)`);
	console.log(`  "tell me a joke"                   → joke-agent (OpenAI)`);
	console.log(
		`  "review this code: ..."            → code-reviewer-agent (Gemini)`,
	);
	console.log(`\nWorkflow test (starts, pauses at approval step):`);
	console.log(
		`  curl -N -X POST 'http://localhost:3100/api/v1/workflows/<workflow-id>/stream' \\`,
	);
	console.log(`    -H 'Content-Type: application/json' \\`);
	console.log(`    -H 'X-Tenant-ID: ${TEST_TENANT_ID}' \\`);
	console.log(`    -H 'X-User-ID: ${TEST_USER_ID}' \\`);
	console.log(`    -d '{"input":{"city":"San Francisco"}}'`);
	console.log(`\nApprove and resume:`);
	console.log(
		`  curl -N -X POST 'http://localhost:3100/api/v1/workflows/executions/<exec-id>/steps/confirm_bookings/approve' \\`,
	);
	console.log(`    -H 'Content-Type: application/json' \\`);
	console.log(`    -H 'X-Tenant-ID: ${TEST_TENANT_ID}' \\`);
	console.log(`    -H 'X-User-ID: ${TEST_USER_ID}' \\`);
	console.log(`    -d '{"response":"Book the restaurant and the tour"}'`);

	process.exit(0);
}

seed().catch((err) => {
	console.error("Seed failed:", err);
	process.exit(1);
});
