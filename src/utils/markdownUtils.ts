/**
 * Utility functions for Markdown formatting
 */

/**
 * Escapes special characters for Telegram MarkdownV2
 * @param text - The text to escape
 * @returns The escaped text safe for MarkdownV2
 */
export function escapeMarkdownV2(text: string): string {
  if (!text) return text;

  // Characters that need to be escaped in Markdown V2
  const specialChars = /([_*\[\]()~`>#+=|{}.!-])/g;
  return text.replace(specialChars, "\\$1");
}

/**
 * Escapes a complete MarkdownV2 message, preserving link syntax
 * @param message - The complete message to escape
 * @returns The escaped message safe for MarkdownV2
 */
export function escapeMarkdownV2Message(message: string): string {
  if (!message) return message;

  // Split message into parts: raw text and link syntax [text](url)
  const linkRegex = /\[([^\]]*)\]\(([^)]*)\)/g;
  const parts: string[] = [];
  let lastIndex = 0;
  let match;

  while ((match = linkRegex.exec(message)) !== null) {
    // Add raw text before the link
    if (match.index > lastIndex) {
      parts.push(escapeMarkdownV2(message.slice(lastIndex, match.index)));
    }
    // Add the link syntax without escaping
    parts.push(match[0]);
    lastIndex = match.index + match[0].length;
  }

  // Add remaining raw text
  if (lastIndex < message.length) {
    parts.push(escapeMarkdownV2(message.slice(lastIndex)));
  }

  return parts.join('');
}



