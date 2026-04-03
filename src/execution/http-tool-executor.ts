/**
 * Generic HTTP tool executor.
 *
 * Takes a tool's config (url, method, headers, queryParams, bodyTemplate)
 * and input args from the LLM, performs template substitution, makes the
 * HTTP request, and returns the response body as a string.
 *
 * Template syntax: {{argName}} in any config string gets replaced with
 * the corresponding value from args.
 */

export interface HttpToolConfig {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  queryParams?: Record<string, string>;
  bodyTemplate?: string | null;
}

function substituteTemplates(
  template: string,
  args: Record<string, unknown>,
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => {
    const value = args[key];
    return value !== undefined ? String(value) : '';
  });
}

function substituteRecord(
  record: Record<string, string>,
  args: Record<string, unknown>,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(record)) {
    result[substituteTemplates(key, args)] = substituteTemplates(value, args);
  }
  return result;
}

const MAX_RESPONSE_LENGTH = 4000;
const MAX_ERROR_LENGTH = 500;

const PRIVATE_HOSTNAME_PATTERNS = [
  /^127\./,
  /^10\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^192\.168\./,
  /^0\./,
  /^169\.254\./,
  /^::1$/,
  /^fc00:/i,
  /^fe80:/i,
  /^localhost$/i,
];

export function isPrivateHostname(hostname: string): boolean {
  return PRIVATE_HOSTNAME_PATTERNS.some((pattern) => pattern.test(hostname));
}

export async function executeHttpTool(
  config: HttpToolConfig,
  args: Record<string, unknown>,
  idempotencyKey?: string,
): Promise<string> {
  try {
    const url = new URL(substituteTemplates(config.url, args));

    // SSRF protection: reject private/internal IP ranges
    if (isPrivateHostname(url.hostname)) {
      return `Error: HTTP tool cannot access private/internal addresses (${url.hostname})`;
    }

    if (config.queryParams) {
      const params = substituteRecord(config.queryParams, args);
      for (const [key, value] of Object.entries(params)) {
        url.searchParams.set(key, value);
      }
    }

    const headers: Record<string, string> = config.headers
      ? substituteRecord(config.headers, args)
      : {};

    if (idempotencyKey) {
      headers['Idempotency-Key'] = idempotencyKey;
    }

    const method = (config.method ?? 'GET').toUpperCase();

    const fetchOptions: RequestInit = { method, headers };

    if (config.bodyTemplate && method !== 'GET' && method !== 'HEAD') {
      fetchOptions.body = substituteTemplates(config.bodyTemplate, args);
      if (!headers['Content-Type']) {
        headers['Content-Type'] = 'application/json';
      }
    }

    const response = await fetch(url.toString(), fetchOptions);

    const body = await response.text();

    if (!response.ok) {
      return `HTTP ${response.status}: ${body.slice(0, MAX_ERROR_LENGTH)}`;
    }

    // Truncate very large responses to keep LLM context manageable
    if (body.length > MAX_RESPONSE_LENGTH) {
      return `${body.slice(0, MAX_RESPONSE_LENGTH)}\n... (truncated)`;
    }

    return body;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return `Error executing HTTP tool: ${message}`;
  }
}
