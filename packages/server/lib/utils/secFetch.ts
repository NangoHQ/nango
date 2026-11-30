// Sec-Fetch-* are forbidden headers for browsers (they set them, JS can't), but a non-browser caller can
// send arbitrary values. Validate against the spec-defined sets before tagging so untrusted input can't blow
// up metric cardinality, while still preserving the values we actually discriminate on (navigate/cors/...).
export const SEC_FETCH_MODE_VALUES = new Set(['navigate', 'cors', 'no-cors', 'same-origin', 'websocket']);
export const SEC_FETCH_DEST_VALUES = new Set(['document', 'empty', 'iframe', 'frame', 'nested-document']);
export const SEC_FETCH_SITE_VALUES = new Set(['cross-site', 'same-origin', 'same-site', 'none']);

export function normalizeHeaderTag(value: string | undefined, allowed: Set<string>): string {
    if (!value) {
        return 'absent';
    }
    const normalized = value.toLowerCase();
    return allowed.has(normalized) ? normalized : 'other';
}
