// Presentation pages retain the original segment identity and translation job.
export function captionPages(text: string, limit = 120): string[] {
  const characters = Array.from(text);
  const pages: string[] = [];
  for (let offset = 0; offset < characters.length; offset += limit) {
    pages.push(characters.slice(offset, offset + limit).join(""));
  }
  return pages.length ? pages : [""];
}
