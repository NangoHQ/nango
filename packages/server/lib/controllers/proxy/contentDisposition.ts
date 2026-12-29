import contentDisposition from 'content-disposition';

const UNSAFE_HEADER_CHAR = /[^\t\x20-\x7e]/u;
const UNSAFE_HEADER_CHARS = /[^\t\x20-\x7e]/gu;

/**
 * Makes a provider's Content-Disposition safe to forward (tab and visible ASCII only), since non-ASCII
 * header bytes can break the response. A non-ASCII filename is rewritten per RFC 6266 / RFC 8187:
 * `attachment; filename="S%C3%A3o.pdf"; filename*=UTF-8''S%C3%A3o.pdf`
 */
export function sanitizeContentDisposition(value: string): string {
    if (!UNSAFE_HEADER_CHAR.test(value)) {
        return value;
    }

    let parsed: contentDisposition.ContentDisposition | undefined;
    try {
        parsed = contentDisposition.parse(value);
    } catch {
        parsed = undefined;
    }
    const filename = parsed?.parameters['filename'];
    if (!parsed || !filename) {
        return percentEncodeUnsafe(decodeLatin1AsUtf8(value));
    }

    // parse() already decodes filename*, so only a plain filename needs re-decoding
    const source = hasExtendedFilename(value) ? filename : decodeLatin1AsUtf8(filename);
    // The library would drop everything before the last `/` or `\`
    const decoded = source.replace(/[/\\]/g, '_');
    // The fallback is percent-encoded too, so clients that only read `filename` can decode the exact name
    const fallback = encodeURIComponent(decoded.toWellFormed());
    return percentEncodeUnsafe(contentDisposition(decoded, { type: parsed.type, fallback }));
}

/** Node exposes header bytes as latin1: re-decode them as UTF-8 when they are valid UTF-8. */
function decodeLatin1AsUtf8(value: string): string {
    if (/[\u0100-\uffff]/.test(value)) {
        return value;
    }
    const decoded = Buffer.from(value, 'latin1').toString('utf8');
    return decoded.includes('\uFFFD') ? value : decoded;
}

/** Quoted strings are blanked first, so a quoted filename can't fake a `filename*` parameter. */
function hasExtendedFilename(value: string): boolean {
    return /;\s*filename\*\s*=/i.test(value.replace(/"(?:[^"\\]|\\.)*"/g, '""'));
}

function percentEncodeUnsafe(value: string): string {
    // toWellFormed: encodeURIComponent throws on lone surrogates
    return value.toWellFormed().replace(UNSAFE_HEADER_CHARS, (char) => encodeURIComponent(char));
}
