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
 * Escapes URLs for MarkdownV2 (specifically dots in domain names)
 * @param url - The URL to escape
 * @returns The escaped URL safe for MarkdownV2
 */
export function escapeUrlForMarkdownV2(url: string): string {
  if (!url) return url;
  
  // Escape dots in URLs for MarkdownV2
  return url.replace(/\./g, '\\.');
}

/**
 * Escapes numbers with commas for MarkdownV2
 * @param number - The number to escape
 * @returns The escaped number safe for MarkdownV2
 */
export function escapeNumberForMarkdownV2(number: number): string {
  return number.toLocaleString().replace(/,/g, '\\,');
}
