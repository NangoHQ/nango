import contentDisposition from 'content-disposition';

// Node reads raw header bytes as latin1, so a provider that sends a UTF-8 filename (`filename="São.pdf"`)
// gives us "SÃ£o.pdf", and forwarding it sends the same raw bytes. Strict intermediaries such as AWS ALB
// reject a response with non-ASCII header bytes and answer the client with an empty 502.

const UNSAFE_HEADER_CHAR = /[^\t\x20-\x7e]/u;
const UNSAFE_HEADER_CHARS = /[^\t\x20-\x7e]/gu;

/**
 * Returns a Content-Disposition value that only contains tab and visible ASCII (0x20–0x7E).
 * A non-ASCII filename is rewritten per RFC 6266 / RFC 8187, keeping the type and filename only:
 * `attachment; filename="Sao.pdf"; filename*=UTF-8''S%C3%A3o.pdf`
 * A value that is already ASCII is returned unchanged. A value with no filename, or that can't be parsed,
 * has its non-ASCII characters percent-encoded.
 */
export function sanitizeContentDisposition(value: string): string {
    if (!UNSAFE_HEADER_CHAR.test(value)) {
        return value;
    }

    let parsed: contentDisposition.ContentDisposition | undefined;
    try {
        // Parses the latin1 string as received; an existing filename* is decoded and takes precedence
        parsed = contentDisposition.parse(value);
    } catch {
        parsed = undefined;
    }
    const filename = parsed?.parameters['filename'];
    if (!parsed || !filename) {
        return percentEncodeUnsafe(decodeLatin1AsUtf8(value));
    }

    // The library decodes filename* (and prefers it), so only a plain filename still holds raw latin1 bytes.
    // Re-decoding an already-decoded filename* would turn a real name like "Â£.pdf" into "£.pdf".
    const source = hasExtendedFilename(value) ? filename : decodeLatin1AsUtf8(filename);
    // The library keeps only the part after the last `/` or `\`; replace them instead of losing the start of the name
    const decoded = source.replace(/[/\\]/g, '_');
    // The library's default fallback keeps latin1 characters such as "ã", which are still unsafe on the wire
    return percentEncodeUnsafe(contentDisposition(decoded, { type: parsed.type, fallback: asciiFallback(decoded) }));
}

/**
 * Node exposes header bytes as latin1. If they were really UTF-8, re-decode them.
 * If they are not valid UTF-8, the provider really sent latin1, and the string is already right.
 */
function decodeLatin1AsUtf8(value: string): string {
    if (/[\u0100-\uffff]/.test(value)) {
        // Not a latin1 byte string: already decoded text
        return value;
    }
    const decoded = Buffer.from(value, 'latin1').toString('utf8');
    return decoded.includes('\uFFFD') ? value : decoded;
}

/** Whether the header has a `filename*` parameter. Quoted strings are blanked first so a quoted filename can't match. */
function hasExtendedFilename(value: string): boolean {
    return /;\s*filename\*\s*=/i.test(value.replace(/"(?:[^"\\]|\\.)*"/g, '""'));
}

/** "São Paulo.pdf" -> "Sao Paulo.pdf"; characters with no ASCII form, and `"` and `\`, become `_`. */
function asciiFallback(filename: string): string {
    return filename
        .normalize('NFKD')
        .replace(/\p{M}/gu, '')
        .replace(/[^\x20-\x7e]|["\\]/gu, '_');
}

function percentEncodeUnsafe(value: string): string {
    // toWellFormed: encodeURIComponent throws on lone surrogates
    return value.toWellFormed().replace(UNSAFE_HEADER_CHARS, (char) => encodeURIComponent(char));
}
