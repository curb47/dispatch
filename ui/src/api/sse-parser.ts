import type { StreamEvent } from '../types';

function parseRawEvent(raw: string): StreamEvent | null {
  if (!raw) return null;

  const dataLines: string[] = [];

  for (const line of raw.split('\n')) {
    if (line.startsWith('data:')) {
      dataLines.push(line.slice('data:'.length).trim());
    }
  }

  if (dataLines.length === 0) return null;

  const data = dataLines.join('');

  try {
    return JSON.parse(data) as StreamEvent;
  } catch (err) {
    console.warn('[SSE] Failed to parse event:', data.slice(0, 200), err);
    return null;
  }
}

export async function parseSSEStream(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  onEvent: (event: StreamEvent) => void,
): Promise<void> {
  const decoder = new TextDecoder();
  let buffer = '';

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;

    const chunk = decoder.decode(value, { stream: true });
    console.debug('[SSE] chunk received, length:', chunk.length);
    buffer += chunk;
    const events = buffer.split('\n\n');
    buffer = events.pop() ?? '';

    for (const rawEvent of events) {
      const parsed = parseRawEvent(rawEvent.trim());
      if (parsed) {
        console.debug('[SSE] event:', parsed.type);
        onEvent(parsed);
      }
    }
  }

  // Process any remaining buffer
  if (buffer.trim()) {
    const parsed = parseRawEvent(buffer.trim());
    if (parsed) onEvent(parsed);
  }
}
