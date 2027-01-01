/**
 * Registration emails: a bare name, or a name ending in "@", is completed to
 * @gmail.com. Anything with a domain of its own is left exactly as typed.
 */
export function normalizeEmail(value: string | null | undefined): string {
    const trimmed = String(value ?? '').trim();
    if (!trimmed) return '';
    if (!trimmed.includes('@')) return `${trimmed}@gmail.com`;
    if (trimmed.endsWith('@')) return `${trimmed}gmail.com`;
    return trimmed;
}
