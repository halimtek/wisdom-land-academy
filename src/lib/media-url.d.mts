export function mediaVersion(imagePath: string | null | undefined): string | null;
export function mediaUrl(key: string, imagePath: string | null | undefined): string;
export function parseMediaKey(value: string): { key: string; version: string | null };
