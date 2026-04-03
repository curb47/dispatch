export class NotFoundError extends Error {
  constructor(resource: string, id: string) {
    super(`${resource} not found: ${id}`);
    this.name = 'NotFoundError';
  }
}

export class ValidationError extends Error {
  constructor(
    message: string,
    public details: unknown,
  ) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class PermissionDeniedError extends Error {
  constructor(message = 'Permission denied') {
    super(message);
    this.name = 'PermissionDeniedError';
  }
}

export class ExecutionTimeoutError extends Error {
  constructor(public timeoutMs: number) {
    super(`Execution timed out after ${timeoutMs}ms`);
    this.name = 'ExecutionTimeoutError';
  }
}

export class ToolValidationError extends Error {
  constructor(
    public toolName: string,
    public details: string[],
  ) {
    super(`Tool "${toolName}" input validation failed: ${details.join('; ')}`);
    this.name = 'ToolValidationError';
  }
}

export class ToolPermissionDeniedError extends Error {
  constructor(
    public toolName: string,
    public required: string[],
    public granted: string[],
  ) {
    super(`Tool "${toolName}" requires permissions [${required.join(', ')}] but agent only has [${granted.join(', ')}]`);
    this.name = 'ToolPermissionDeniedError';
  }
}

export class TokenBudgetExhaustedError extends Error {
  constructor(
    public budgetTokens: number,
    public usedTokens: number,
  ) {
    super(`Token budget exhausted: used ${usedTokens} of ${budgetTokens} allowed tokens`);
    this.name = 'TokenBudgetExhaustedError';
  }
}
