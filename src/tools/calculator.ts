import type { Tool } from "./types";

export const calculatorTool: Tool = {
  name: "calculator",
  description: "Evaluate a mathematical expression. Supports basic arithmetic (+, -, *, /, **, %).",
  parameters: {
    type: "object",
    properties: {
      expression: {
        type: "string",
        description: "The math expression to evaluate, e.g. '23 * 47 + 12'",
      },
    },
    required: ["expression"],
  },
  async execute(args) {
    const expr = args.expression as string;

    // Only allow safe math characters
    if (!/^[\d\s+\-*/().%^]+$/.test(expr)) {
      return `Error: invalid expression "${expr}"`;
    }

    try {
      const sanitized = expr.replace(/\^/g, "**");
      const result = new Function(`return (${sanitized})`)();
      return String(result);
    } catch {
      return `Error: could not evaluate "${expr}"`;
    }
  },
};
