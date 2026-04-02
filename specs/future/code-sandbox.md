# Code Execution Sandbox

> **Status:** Future — not yet implemented

Docker-based sandboxed code execution for agents, supporting Python, Bash, and JavaScript. Sandboxes persist across tool calls within an execution (shared filesystem, installed packages), are opt-in per agent definition via `sandboxConfig`, and are automatically registered as the `code_execute` built-in tool at runtime.

---

### Phase 14: Code Execution Sandbox

Agents often need to run code — data analysis, computation, file generation, validation, format conversion. Rather than building bespoke tools for each of these, the platform provides a sandboxed code execution environment that the LLM can use directly. The agent writes code, the sandbox executes it, and the result (stdout, stderr, exit code, generated files) comes back as a tool result.

Code execution is **opt-in per agent definition** via the `sandboxConfig` column. When set, the runtime automatically registers the `code_execute` built-in tool for that agent — no manual tool wiring required.

**Key design decisions:**

1. **It's just a tool.** `code_execute` is a built-in tool like any other. The agent loop doesn't change. The LLM calls it, gets a tool result, continues.
2. **Sandbox persists across calls within an execution.** The agent might install `pandas` in call 1, write a CSV parser in call 2, and run analysis in call 3. All happen in the same sandbox with shared filesystem and installed packages.
3. **Sandbox is NOT checkpointed.** If the process crashes and resumes from checkpoint, the sandbox is gone. The conversation history has the code and outputs, so the agent knows what it ran and can re-execute if needed. This is a deliberate simplification — snapshotting container filesystems adds enormous complexity for marginal benefit.
4. **Docker is the default sandbox provider.** Well-understood, your infra team already knows it, resource limits are straightforward with cgroups. The provider interface is pluggable for alternatives (E2B, Firecracker, gVisor).

#### Sandbox Provider Interface

**File: `src/runtime/sandbox/types.ts`**

```typescript
interface CodeSandbox {
  readonly id: string;

  /**
   * Execute code in the sandbox. The sandbox persists between calls —
   * installed packages, written files, and environment state carry over.
   */
  execute(params: {
    language: 'python' | 'bash' | 'javascript';
    code: string;
    timeoutMs: number;
  }): Promise<CodeExecutionResult>;

  /**
   * Read a file from the sandbox filesystem.
   * Used to retrieve generated artifacts (charts, CSVs, reports, etc.)
   */
  readFile(path: string): Promise<Buffer>;

  /**
   * Write a file into the sandbox filesystem.
   * Used to inject user-uploaded data for analysis.
   */
  writeFile(path: string, content: Buffer): Promise<void>;

  /**
   * Destroy the sandbox and release all resources.
   * Called when the agent execution completes or is cancelled.
   */
  destroy(): Promise<void>;
}

interface CodeExecutionResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  /** Files written to /output in the sandbox — surfaced to the agent */
  artifacts: Array<{
    path: string;
    mimeType: string;
    sizeBytes: number;
  }>;
  durationMs: number;
  /** True if execution was killed by timeout */
  timedOut: boolean;
}

interface SandboxProvider {
  readonly type: string;  // e.g. 'docker', 'e2b'
  create(config: SandboxConfig): Promise<CodeSandbox>;
}

interface SandboxConfig {
  /** Memory limit in MB. Default: 512 */
  memoryMB: number;
  /** CPU shares (1024 = 1 CPU). Default: 1024 */
  cpuShares: number;
  /** Disk space limit in MB. Default: 1024 */
  diskMB: number;
  /** Whether the sandbox has network access. Default: false */
  networkEnabled: boolean;
  /** Base Docker image. Default: 'agent-platform/sandbox:latest' */
  baseImage: string;
  /** Pre-install commands run once at sandbox creation (e.g. 'pip install pandas numpy') */
  setupCommands?: string[];
}

/** Schema for the agent_definitions.sandboxConfig column */
interface AgentSandboxConfig {
  enabled: boolean;
  memoryMB?: number;        // overrides SandboxConfig default
  cpuShares?: number;
  diskMB?: number;
  networkEnabled?: boolean;
  baseImage?: string;
  setupCommands?: string[];
  /** Languages the agent is allowed to use. Default: all. */
  allowedLanguages?: Array<'python' | 'bash' | 'javascript'>;
  /** Per-execution timeout for code_execute calls in seconds. Default: 30 */
  defaultTimeoutSeconds?: number;
  /** Max timeout the agent can request per call in seconds. Default: 300 */
  maxTimeoutSeconds?: number;
}
```

#### Docker Sandbox Provider

**File: `src/runtime/sandbox/docker-provider.ts`**

```typescript
import { SandboxProvider, SandboxConfig, CodeSandbox, CodeExecutionResult } from './types';

export class DockerSandboxProvider implements SandboxProvider {
  readonly type = 'docker';

  async create(config: SandboxConfig): Promise<CodeSandbox> {
    return new DockerSandbox(config);
  }
}

class DockerSandbox implements CodeSandbox {
  readonly id: string;
  private containerId: string | null = null;
  private config: SandboxConfig;

  constructor(config: SandboxConfig) {
    this.id = crypto.randomUUID();
    this.config = config;
  }

  /**
   * Lazily creates the container on first execute() call.
   * Uses Docker Engine API via unix socket (/var/run/docker.sock).
   *
   * Container config:
   *   - Image: config.baseImage (default: 'agent-platform/sandbox:latest')
   *   - Memory: config.memoryMB (--memory flag)
   *   - CPU: config.cpuShares (--cpu-shares flag)
   *   - Disk: tmpfs mount with size limit at /workspace
   *   - Network: 'none' unless config.networkEnabled
   *   - Security: --read-only rootfs, --no-new-privileges, drop all caps
   *   - Entrypoint: sleep infinity (container stays alive, we exec into it)
   *   - Working dir: /workspace
   *   - User: non-root (uid 1000)
   */
  private async ensureContainer(): Promise<string> {
    if (this.containerId) return this.containerId;

    // POST /containers/create
    const createBody = {
      Image: this.config.baseImage,
      Cmd: ['sleep', 'infinity'],
      WorkingDir: '/workspace',
      User: '1000:1000',
      HostConfig: {
        Memory: this.config.memoryMB * 1024 * 1024,
        CpuShares: this.config.cpuShares,
        NetworkMode: this.config.networkEnabled ? 'bridge' : 'none',
        ReadonlyRootfs: true,
        SecurityOpt: ['no-new-privileges'],
        CapDrop: ['ALL'],
        Tmpfs: {
          '/workspace': `size=${this.config.diskMB}m,uid=1000,gid=1000`,
          '/tmp': 'size=64m',
          '/output': `size=${this.config.diskMB}m,uid=1000,gid=1000`,
        },
      },
      // Labels for cleanup sweeper
      Labels: {
        'agent-platform.sandbox-id': this.id,
        'agent-platform.created-at': new Date().toISOString(),
      },
    };

    // Implementation: Use Bun's fetch against the Docker socket
    // POST http://localhost/containers/create → containerId
    // POST http://localhost/containers/{id}/start
    this.containerId = await dockerCreate(createBody);
    await dockerStart(this.containerId);

    // Run setup commands (e.g. pip install) if configured
    if (this.config.setupCommands?.length) {
      for (const cmd of this.config.setupCommands) {
        await this.execInContainer(['bash', '-c', cmd], 60_000);
      }
    }

    return this.containerId;
  }

  async execute(params: {
    language: 'python' | 'bash' | 'javascript';
    code: string;
    timeoutMs: number;
  }): Promise<CodeExecutionResult> {
    const containerId = await this.ensureContainer();
    const start = Date.now();

    // Write code to a temp file, then exec the appropriate interpreter
    const filename = {
      python: '/workspace/_exec.py',
      bash: '/workspace/_exec.sh',
      javascript: '/workspace/_exec.mjs',
    }[params.language];

    const interpreter = {
      python: ['python3', filename],
      bash: ['bash', filename],
      javascript: ['node', filename],
    }[params.language];

    // Write the code file via docker exec
    await this.execInContainer(
      ['bash', '-c', `cat > ${filename} << 'AGENT_CODE_EOF'\n${params.code}\nAGENT_CODE_EOF`],
      5000,
    );

    // Execute with timeout
    const { stdout, stderr, exitCode, timedOut } = await this.execInContainer(
      interpreter,
      params.timeoutMs,
    );

    // List files in /output directory for artifacts
    const artifacts = await this.listOutputArtifacts();

    return {
      stdout: truncate(stdout, 100_000),  // Cap output to avoid huge tool results
      stderr: truncate(stderr, 50_000),
      exitCode: timedOut ? 124 : exitCode,
      artifacts,
      durationMs: Date.now() - start,
      timedOut,
    };
  }

  async readFile(path: string): Promise<Buffer> {
    const containerId = await this.ensureContainer();
    // GET /containers/{id}/archive?path={path}
    return dockerReadFile(containerId, path);
  }

  async writeFile(path: string, content: Buffer): Promise<void> {
    const containerId = await this.ensureContainer();
    // PUT /containers/{id}/archive?path={dirname}
    await dockerWriteFile(containerId, path, content);
  }

  async destroy(): Promise<void> {
    if (!this.containerId) return;
    // POST /containers/{id}/stop + DELETE /containers/{id}?force=true
    await dockerStop(this.containerId);
    await dockerRemove(this.containerId);
    this.containerId = null;
  }

  /**
   * docker exec with timeout. Returns stdout, stderr, exitCode.
   * Implementation: POST /containers/{id}/exec → exec ID
   *                 POST /exec/{id}/start → multiplexed stream
   *                 Demux stdout/stderr from Docker stream protocol.
   *                 Race against setTimeout for timeout enforcement.
   */
  private async execInContainer(
    cmd: string[],
    timeoutMs: number,
  ): Promise<{ stdout: string; stderr: string; exitCode: number; timedOut: boolean }> {
    // Implementation detail: Docker Engine API exec create + start
    // with AbortController timeout
    throw new Error('Implementation: Docker Engine API');
  }

  private async listOutputArtifacts(): Promise<CodeExecutionResult['artifacts']> {
    // exec: find /output -type f -printf '%p\t%s\n'
    // Parse and return with mimeType inferred from extension
    throw new Error('Implementation: Docker exec + parse');
  }
}

// --- Docker Engine API helpers ---
// All use Bun's fetch against the unix socket:
//   fetch('http://localhost/v1.44/containers/create', { unix: '/var/run/docker.sock', ... })
// These are thin wrappers — no Docker SDK dependency needed.
async function dockerCreate(body: unknown): Promise<string> { /* ... */ }
async function dockerStart(containerId: string): Promise<void> { /* ... */ }
async function dockerStop(containerId: string): Promise<void> { /* ... */ }
async function dockerRemove(containerId: string): Promise<void> { /* ... */ }
async function dockerReadFile(containerId: string, path: string): Promise<Buffer> { /* ... */ }
async function dockerWriteFile(containerId: string, path: string, content: Buffer): Promise<void> { /* ... */ }

function truncate(s: string, maxLength: number): string {
  if (s.length <= maxLength) return s;
  return s.slice(0, maxLength) + `\n... [truncated, ${s.length - maxLength} chars omitted]`;
}
```

#### Sandbox Base Image

**File: `docker/sandbox/Dockerfile`**

```dockerfile
FROM python:3.12-slim

# Non-root user
RUN groupadd -g 1000 sandbox && useradd -u 1000 -g sandbox -m sandbox

# Python essentials (pre-installed so agents don't wait for pip install on every execution)
RUN pip install --no-cache-dir \
    pandas numpy scipy matplotlib seaborn \
    requests httpx beautifulsoup4 \
    pyyaml toml jsonschema \
    tabulate openpyxl xlsxwriter

# Node.js for JavaScript execution
RUN apt-get update && apt-get install -y --no-install-recommends \
    nodejs npm \
    && rm -rf /var/lib/apt/lists/*

# Working directories
RUN mkdir -p /workspace /output && chown sandbox:sandbox /workspace /output

USER sandbox
WORKDIR /workspace
```

Build and tag: `docker build -t agent-platform/sandbox:latest docker/sandbox/`

#### Built-in Tool Registration

**File: `src/runtime/sandbox/code-execute-tool.ts`**

```typescript
import type { RuntimeToolDefinition } from '../execution/types';
import type { CodeSandbox, AgentSandboxConfig } from './types';

/**
 * Creates the code_execute RuntimeToolDefinition for an agent with sandbox enabled.
 * The sandbox reference is captured in the closure — the tool executor doesn't need
 * to know about sandboxes; it just calls the tool handler like any other tool.
 */
export function createCodeExecuteTool(
  sandbox: CodeSandbox,
  agentSandboxConfig: AgentSandboxConfig,
): RuntimeToolDefinition {
  const allowedLanguages = agentSandboxConfig.allowedLanguages ?? ['python', 'bash', 'javascript'];
  const defaultTimeout = (agentSandboxConfig.defaultTimeoutSeconds ?? 30) * 1000;
  const maxTimeout = (agentSandboxConfig.maxTimeoutSeconds ?? 300) * 1000;

  return {
    name: 'code_execute',
    description: `Execute code in a persistent sandboxed environment. ` +
      `Supported languages: ${allowedLanguages.join(', ')}. ` +
      `The sandbox persists across calls — installed packages, written files, and ` +
      `environment state carry over between calls. ` +
      `Write output files to /output/ to make them available as artifacts. ` +
      `Network access is ${agentSandboxConfig.networkEnabled ? 'enabled' : 'disabled'}.`,
    inputSchema: {
      type: 'object',
      properties: {
        language: {
          type: 'string',
          enum: allowedLanguages,
          description: 'Programming language to execute',
        },
        code: {
          type: 'string',
          description: 'Source code to execute. For Python, all output should use print(). For JavaScript, use console.log().',
        },
        timeoutSeconds: {
          type: 'number',
          description: `Execution timeout in seconds. Default: ${agentSandboxConfig.defaultTimeoutSeconds ?? 30}, max: ${agentSandboxConfig.maxTimeoutSeconds ?? 300}`,
          default: agentSandboxConfig.defaultTimeoutSeconds ?? 30,
          maximum: agentSandboxConfig.maxTimeoutSeconds ?? 300,
        },
      },
      required: ['language', 'code'],
    },
    handler: async (input) => {
      const { language, code, timeoutSeconds } = input as {
        language: 'python' | 'bash' | 'javascript';
        code: string;
        timeoutSeconds?: number;
      };

      const timeoutMs = Math.min(
        (timeoutSeconds ?? agentSandboxConfig.defaultTimeoutSeconds ?? 30) * 1000,
        maxTimeout,
      );

      const result = await sandbox.execute({ language, code, timeoutMs });

      // Format as a structured string the LLM can parse
      const parts: string[] = [];
      if (result.stdout) parts.push(`STDOUT:\n${result.stdout}`);
      if (result.stderr) parts.push(`STDERR:\n${result.stderr}`);
      parts.push(`EXIT CODE: ${result.exitCode}`);
      parts.push(`DURATION: ${result.durationMs}ms`);
      if (result.timedOut) parts.push(`⚠ EXECUTION TIMED OUT after ${timeoutMs}ms`);
      if (result.artifacts.length > 0) {
        parts.push(`ARTIFACTS:\n${result.artifacts.map(a => `  ${a.path} (${a.mimeType}, ${a.sizeBytes} bytes)`).join('\n')}`);
      }

      return JSON.stringify({
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
        artifacts: result.artifacts,
        durationMs: result.durationMs,
        timedOut: result.timedOut,
      });
    },
    // No special permissions required — sandbox access is governed by the
    // agent definition's sandboxConfig. If the agent has it, it can use it.
    timeoutMs: maxTimeout + 5000,  // Tool timeout slightly exceeds max code timeout
  };
}
```

#### Sandbox Lifecycle Management

**File: `src/runtime/sandbox/sandbox-manager.ts`**

```typescript
import type { SandboxProvider, CodeSandbox, SandboxConfig, AgentSandboxConfig } from './types';
import { logger } from '../../shared/logger';

const DEFAULT_SANDBOX_CONFIG: SandboxConfig = {
  memoryMB: 512,
  cpuShares: 1024,
  diskMB: 1024,
  networkEnabled: false,
  baseImage: 'agent-platform/sandbox:latest',
};

/**
 * Manages sandbox lifecycle scoped to agent executions.
 *
 * - Sandboxes are created lazily on first code_execute call (via the tool handler).
 * - Sandboxes persist across tool calls within an execution.
 * - Sandboxes are destroyed when the execution completes (or is cancelled).
 * - A cleanup sweeper destroys orphaned sandboxes (crash recovery).
 */
export class SandboxManager {
  // executionId → sandbox
  private sandboxes = new Map<string, CodeSandbox>();

  constructor(private provider: SandboxProvider) {}

  /**
   * Get or create a sandbox for an execution.
   * Called by the durable executor when setting up tools for an agent
   * that has sandboxConfig.enabled = true.
   */
  async getOrCreate(
    executionId: string,
    agentSandboxConfig: AgentSandboxConfig,
  ): Promise<CodeSandbox> {
    const existing = this.sandboxes.get(executionId);
    if (existing) return existing;

    const config: SandboxConfig = {
      ...DEFAULT_SANDBOX_CONFIG,
      ...(agentSandboxConfig.memoryMB && { memoryMB: agentSandboxConfig.memoryMB }),
      ...(agentSandboxConfig.cpuShares && { cpuShares: agentSandboxConfig.cpuShares }),
      ...(agentSandboxConfig.diskMB && { diskMB: agentSandboxConfig.diskMB }),
      ...(agentSandboxConfig.networkEnabled !== undefined && { networkEnabled: agentSandboxConfig.networkEnabled }),
      ...(agentSandboxConfig.baseImage && { baseImage: agentSandboxConfig.baseImage }),
      ...(agentSandboxConfig.setupCommands && { setupCommands: agentSandboxConfig.setupCommands }),
    };

    const sandbox = await this.provider.create(config);
    this.sandboxes.set(executionId, sandbox);

    logger.info({ executionId, sandboxId: sandbox.id, config },
      'Sandbox created for execution');

    return sandbox;
  }

  /**
   * Destroy the sandbox for an execution.
   * Called by the durable executor when the execution completes, fails, or is cancelled.
   */
  async destroy(executionId: string): Promise<void> {
    const sandbox = this.sandboxes.get(executionId);
    if (!sandbox) return;

    try {
      await sandbox.destroy();
      logger.info({ executionId, sandboxId: sandbox.id }, 'Sandbox destroyed');
    } catch (error) {
      logger.error({ executionId, sandboxId: sandbox.id, error },
        'Failed to destroy sandbox — will be cleaned up by sweeper');
    } finally {
      this.sandboxes.delete(executionId);
    }
  }

  /**
   * Destroy all sandboxes managed by this instance.
   * Called on graceful shutdown.
   */
  async destroyAll(): Promise<void> {
    const entries = [...this.sandboxes.entries()];
    await Promise.allSettled(
      entries.map(([executionId]) => this.destroy(executionId)),
    );
  }
}
```

#### Orphan Sandbox Cleanup

Since sandboxes are not checkpointed, a process crash leaves Docker containers running. A periodic sweeper cleans them up:

```typescript
/**
 * Sweeper that destroys orphaned sandbox containers.
 * Runs on a cron interval (default: every 5 minutes).
 *
 * Uses Docker's label filter to find containers tagged with
 * 'agent-platform.sandbox-id' that have been running longer than
 * the max execution timeout (default: 30 minutes).
 *
 * Implementation:
 *   GET /containers/json?filters={"label":["agent-platform.sandbox-id"]}
 *   For each container where created_at + maxAge < now:
 *     POST /containers/{id}/stop
 *     DELETE /containers/{id}?force=true
 */
async function sweepOrphanedSandboxes(maxAgeMs: number = 30 * 60 * 1000): Promise<number> {
  // Returns count of containers cleaned up
}
```

#### Integration with Durable Executor

The durable executor (Phase 7) integrates sandbox lifecycle with agent execution:

```typescript
// In DurableExecutor.start():

// 1. Load agent definition
const agentDef = await agentRegistry.get(agentDefinitionId);

// 2. If agent has sandbox enabled, create the code_execute tool
let sandboxTool: RuntimeToolDefinition | undefined;
if (agentDef.sandboxConfig?.enabled) {
  const sandbox = await sandboxManager.getOrCreate(executionId, agentDef.sandboxConfig);
  sandboxTool = createCodeExecuteTool(sandbox, agentDef.sandboxConfig);
}

// 3. Compose tool list — agent's declared tools + sandbox tool if enabled
const agentTools = await toolRegistry.getForAgent(agentDefinitionId);
const allTools = sandboxTool ? [...agentTools, sandboxTool] : agentTools;

// 4. Run the agent loop with the composed tools
const eventSource = runAgentLoop({
  executionId,
  provider,
  model: agentDef.model,
  systemPrompt: composedPrompt,
  tools: allTools.map(toProviderToolDefinition),  // Strip handler for LLM
  // ...
  onToolCall: async (toolCall) => {
    // Tool executor handles code_execute like any other tool
    return toolExecutor.execute(toolCall.name, toolCall.input, toolCall.id, context, allTools);
  },
});

// 5. When execution completes, destroy the sandbox
try {
  for await (const event of eventSource) {
    await eventBus.publish({ ...event, executionId });
    await persistEvent(executionId, event);
  }
} finally {
  // Always destroy — whether success, failure, or cancellation
  await sandboxManager.destroy(executionId);
}
```

#### Integration with Resume

When an execution resumes from checkpoint, the sandbox is gone (by design). The agent has the conversation history showing what code it ran and what results it got. If it needs to re-execute code, it calls `code_execute` again — which lazily creates a fresh sandbox.

```typescript
// In DurableExecutor.resume():

// Same setup as start() — if the agent has sandbox enabled,
// create a fresh code_execute tool with a new sandbox.
// The agent sees the previous code execution results in its
// conversation history and can decide whether to re-run anything.
if (agentDef.sandboxConfig?.enabled) {
  const sandbox = await sandboxManager.getOrCreate(executionId, agentDef.sandboxConfig);
  sandboxTool = createCodeExecuteTool(sandbox, agentDef.sandboxConfig);
}
```

#### Security Considerations

1. **No root in sandbox.** All code runs as uid 1000. The rootfs is read-only. Only `/workspace`, `/tmp`, and `/output` are writable (via tmpfs).
2. **Network disabled by default.** Agents that need to fetch URLs or call APIs can opt-in via `sandboxConfig.networkEnabled`, but this should be rare and requires explicit configuration.
3. **Resource limits enforced by Docker.** Memory, CPU, and disk are capped at the cgroup level. A runaway process is killed by the OOM killer, not by the platform.
4. **No capability escalation.** `--no-new-privileges` and `CAP_DROP ALL` prevent privilege escalation inside the container.
5. **Truncated output.** stdout/stderr are capped at 100KB/50KB to prevent the LLM context from being overwhelmed by large outputs.
6. **Timeout enforcement.** Every execution has a hard timeout enforced via `AbortController`. Timed-out processes get exit code 124 (matching `timeout(1)` convention).
7. **Cleanup sweeper.** Orphaned containers from crashes are cleaned up by a periodic sweeper that checks Docker labels.

#### Environment Configuration

```bash
# Sandbox provider selection
SANDBOX_PROVIDER=docker               # 'docker' (default) or 'e2b' (future)

# Docker socket path (for Docker provider)
DOCKER_SOCKET_PATH=/var/run/docker.sock

# Default sandbox resource limits (overridden by agent's sandboxConfig)
SANDBOX_DEFAULT_MEMORY_MB=512
SANDBOX_DEFAULT_CPU_SHARES=1024
SANDBOX_DEFAULT_DISK_MB=1024
SANDBOX_DEFAULT_NETWORK=false

# Sandbox cleanup sweeper
SANDBOX_SWEEPER_INTERVAL_MS=300000     # 5 minutes
SANDBOX_MAX_AGE_MS=1800000             # 30 minutes — containers older than this are killed
```

#### File Structure

```
src/runtime/sandbox/
├── types.ts                  # CodeSandbox, SandboxProvider, SandboxConfig interfaces
├── docker-provider.ts        # Docker Engine API implementation
├── code-execute-tool.ts      # Built-in code_execute RuntimeToolDefinition factory
├── sandbox-manager.ts        # Lifecycle: create, get, destroy, cleanup
└── index.ts                  # Export factory: createSandboxProvider()

docker/sandbox/
└── Dockerfile                # Base sandbox image with Python, Node.js, common packages
```
