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

  // First, protect only the URLs in links by temporarily replacing them
  const linkRegex = /\[([^\]]*)\]\(([^)]*)\)/g;
  const protectedUrls: string[] = [];
  let protectedMessage = message.replace(linkRegex, (match, text, url) => {
    const index = protectedUrls.length;
    protectedUrls.push(url);
    return `[${text}](URLPLACEHOLDER${index}URLPLACEHOLDER)`;
  });

  // Escape all special characters in the protected message
  const escapedMessage = escapeMarkdownV2(protectedMessage);

  // Restore the original URLs (which should not be escaped)
  let finalMessage = escapedMessage;
  protectedUrls.forEach((url, index) => {
    finalMessage = finalMessage.replace(`URLPLACEHOLDER${index}URLPLACEHOLDER`, url);
  });

  return finalMessage;
}



