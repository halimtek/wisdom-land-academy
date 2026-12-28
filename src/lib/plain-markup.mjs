// Simple text formatting for school text typed in Admin (plain JS so it can be unit tested).
// Understands only paragraphs, "# headings" and **bold**; everything else stays plain text.
import { paragraphs } from './news-format.mjs';

/** Splits a line of text into normal and **bold** parts. Unpaired ** stays as typed. */
function boldParts(text) {
  return text.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((part) => {
    const bold = /^\*\*([^*]+)\*\*$/.exec(part);
    return bold ? { text: bold[1], bold: true } : { text: part, bold: false };
  });
}

/**
 * @param {string | null | undefined} text
 * @returns {{ heading: boolean; parts: { text: string; bold: boolean }[] }[]}
 */
export function textBlocks(text) {
  return paragraphs(text).flatMap((paragraph) => {
    const blocks = [];
    let lines = [];
    const flush = () => {
      if (lines.length) blocks.push({ heading: false, parts: boldParts(lines.join('\n')) });
      lines = [];
    };
    for (const line of paragraph.split('\n')) {
      const heading = /^#{1,6}\s+(.+)$/.exec(line.trim());
      if (!heading) { lines.push(line); continue; }
      flush();
      blocks.push({ heading: true, parts: boldParts(heading[1]) });
    }
    flush();
    return blocks;
  });
}
