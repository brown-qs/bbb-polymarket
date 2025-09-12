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




