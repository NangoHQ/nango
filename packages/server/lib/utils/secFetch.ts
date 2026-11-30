// Sec-Fetch-* are forbidden headers for browsers (they set them, JS can't), but a non-browser caller can
// send arbitrary values. Only tag the values we discriminate on (navigate/cors/document/...) so untrusted
// input can't blow up metric cardinality. Anything else is tagged `other`.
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
