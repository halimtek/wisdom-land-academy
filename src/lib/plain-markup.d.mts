export type TextBlock = { heading: boolean; parts: { text: string; bold: boolean }[] };
export function textBlocks(text: string | null | undefined): TextBlock[];
