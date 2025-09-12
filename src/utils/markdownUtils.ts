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

  // First, protect MarkdownV2 link syntax by temporarily replacing it
  const linkRegex = /\[([^\]]*)\]\(([^)]*)\)/g;
  const protectedLinks: string[] = [];
  let protectedMessage = message.replace(linkRegex, (match, text, url) => {
    const index = protectedLinks.length;
    protectedLinks.push(match);
    return `__LINK_${index}__`;
  });

  // Escape all special characters in the protected message
  const escapedMessage = escapeMarkdownV2(protectedMessage);

  // Restore the original link syntax (which should not be escaped)
  let finalMessage = escapedMessage;
  protectedLinks.forEach((link, index) => {
    finalMessage = finalMessage.replace(`__LINK_${index}__`, link);
  });

  return finalMessage;
}



