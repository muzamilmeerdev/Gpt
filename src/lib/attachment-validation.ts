type Attachment = { name: string; type: string; path: string; text?: string; data?: string };

export function documentContext(message: { content: string; attachments?: Attachment[] }) {
  const documents = (message.attachments ?? [])
    .filter(file => file.text?.trim())
    .map(file => JSON.stringify({ filename: file.name, text: file.text }));
  if (!documents.length) return message.content;
  return [
    "The files have already been read. Use the following extracted text as source material.",
    ...documents,
    "Question about the source material:",
    message.content,
  ].join("\n\n");
}

export function validAttachments(files: unknown, userId: string, temporary: boolean): files is Attachment[] {
      if (!Array.isArray(files) || files.length > 8) return false;
      return files.every((file) => file && typeof file.name === "string" && file.name.length <= 512 &&
        typeof file.type === "string" && ["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "text/plain", "image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type) &&
        typeof file.path === "string" && file.path.split("/").length === 2 && file.path.startsWith((temporary ? "temporary" : userId) + "/") &&
        !file.path.split("/").some((part: string) => !part || part === "." || part === "..") &&
        !file.path.includes("\\") && (file.text === undefined || (typeof file.text === "string" && file.text.length <= 100_000)) &&
        (file.data === undefined ? !(temporary && file.type.startsWith("image/")) : temporary && file.type.startsWith("image/") &&
          typeof file.data === "string" && file.data.startsWith("data:" + file.type + ";base64,") && file.data.length <= 14_000_100));
    }
