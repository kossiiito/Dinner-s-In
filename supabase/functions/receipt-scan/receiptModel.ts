export function parseReceiptModelContent(content: string): unknown {
  try {
    return JSON.parse(content);
  } catch {
    throw new Error('OpenAI returned non-JSON content');
  }
}
