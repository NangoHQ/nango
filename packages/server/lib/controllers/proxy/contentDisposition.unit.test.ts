import { describe, expect, it } from 'vitest';

import { sanitizeContentDisposition } from './contentDisposition.js';

const SAFE_HEADER_VALUE = /^[\t\x20-\x7e]*$/;

// Node reads raw header bytes as latin1: a provider sending UTF-8 "São" gives us "SÃ£o"
function asReceived(utf8: string): string {
    return Buffer.from(utf8, 'utf8').toString('latin1');
}

describe('sanitizeContentDisposition', () => {
    it('leaves ASCII values exactly as they are', () => {
        const values = [
            'attachment; filename="report.pdf"',
            'inline;filename=report.pdf',
            `attachment; filename="a b.pdf"; filename*=UTF-8''a%20b.pdf`,
            'attachment; filename="report.pdf"; size=12',
            'attachment'
        ];
        for (const value of values) {
            expect(sanitizeContentDisposition(value)).toBe(value);
        }
    });

    it('rewrites a UTF-8 filename into a percent-encoded filename and an RFC 8187 filename*', () => {
        expect(sanitizeContentDisposition(asReceived('attachment; filename="Contrato São Paulo.pdf"'))).toBe(
            `attachment; filename="Contrato%20S%C3%A3o%20Paulo.pdf"; filename*=UTF-8''Contrato%20S%C3%A3o%20Paulo.pdf`
        );
    });

    it('keeps the inline type and drops other parameters', () => {
        expect(sanitizeContentDisposition(asReceived('inline; filename="Ünïcödé.txt"; size=12'))).toBe(
            `inline; filename="%C3%9Cn%C3%AFc%C3%B6d%C3%A9.txt"; filename*=UTF-8''%C3%9Cn%C3%AFc%C3%B6d%C3%A9.txt`
        );
    });

    it('lets a client that only reads filename decode the exact name', () => {
        const names = ['한국어 계약서.pdf', 'किताब.pdf', 'São q̃.pdf'.normalize('NFD'), '100% año.pdf', 'say "olá" (1).pdf'];
        for (const name of names) {
            const header = sanitizeContentDisposition(asReceived(`attachment; filename="${name.replace(/"/g, '\\"')}"`));
            const fallback = /filename="([^"]*)"/.exec(header)?.[1] ?? '';
            expect(decodeURIComponent(fallback), name).toBe(name);
        }
    });

    it('encodes the RFC 8187 attr-chars that encodeURIComponent leaves alone in filename*', () => {
        expect(sanitizeContentDisposition(asReceived(`attachment; filename="l'été (*).pdf"`))).toBe(
            `attachment; filename="l'%C3%A9t%C3%A9%20(*).pdf"; filename*=UTF-8''l%27%C3%A9t%C3%A9%20%28%2A%29.pdf`
        );
    });

    it('replaces path separators instead of dropping the start of the filename', () => {
        expect(sanitizeContentDisposition(asReceived('attachment; filename="Relatório/2024\\\\Q1.pdf"'))).toBe(
            `attachment; filename="Relat%C3%B3rio_2024_Q1.pdf"; filename*=UTF-8''Relat%C3%B3rio_2024_Q1.pdf`
        );
    });

    it('does not split on a semicolon inside the quoted filename', () => {
        expect(sanitizeContentDisposition(asReceived('attachment; filename="a;ñ.pdf"'))).toBe(
            `attachment; filename="a%3B%C3%B1.pdf"; filename*=UTF-8''a%3B%C3%B1.pdf`
        );
    });

    it('uses an existing filename* and fixes the plain filename', () => {
        expect(sanitizeContentDisposition(asReceived(`attachment; filename="São.pdf"; filename*=UTF-8''S%C3%A3o.pdf`))).toBe(
            `attachment; filename="S%C3%A3o.pdf"; filename*=UTF-8''S%C3%A3o.pdf`
        );
    });

    it('does not re-decode an existing filename* that looks like UTF-8 mojibake', () => {
        // filename* decodes to "Â£.pdf", whose latin1 bytes happen to be valid UTF-8 for "£"
        expect(sanitizeContentDisposition(asReceived(`attachment; filename="£.pdf"; filename*=UTF-8''%C3%82%C2%A3.pdf`))).toBe(
            `attachment; filename="%C3%82%C2%A3.pdf"; filename*=UTF-8''%C3%82%C2%A3.pdf`
        );
        expect(sanitizeContentDisposition(asReceived(`attachment; filename*=UTF-8''%C3%83%C2%A9.pdf; filename="é.pdf"`))).toBe(
            `attachment; filename="%C3%83%C2%A9.pdf"; filename*=UTF-8''%C3%83%C2%A9.pdf`
        );
    });

    it('keeps real latin1 bytes as latin1 text', () => {
        // The provider really sent latin1: 0xE9 alone is not valid UTF-8
        expect(sanitizeContentDisposition('attachment; filename="caf\xe9.pdf"')).toBe(`attachment; filename="caf%C3%A9.pdf"; filename*=UTF-8''caf%C3%A9.pdf`);
    });

    it('percent-encodes a value with no filename', () => {
        expect(sanitizeContentDisposition(asReceived('attachment; name="ñ"'))).toBe('attachment; name="%C3%B1"');
    });

    it('percent-encodes a value it cannot parse', () => {
        // A token can't contain non-ASCII, so the parser rejects an unquoted non-ASCII filename
        expect(sanitizeContentDisposition(asReceived('attachment; filename=São.pdf'))).toBe('attachment; filename=S%C3%A3o.pdf');
        expect(sanitizeContentDisposition('attachment; filename="a\x00b.pdf"')).toBe('attachment; filename="a%00b.pdf"');
    });

    it('handles text that is already decoded, including lone surrogates', () => {
        expect(sanitizeContentDisposition('attachment; filename="報告.pdf"')).toBe('attachment; filename="%E5%A0%B1%E5%91%8A.pdf"');
        expect(sanitizeContentDisposition('attachment; filename="\uDC00.pdf"')).toBe('attachment; filename="%EF%BF%BD.pdf"');
    });

    it('always returns tab and visible ASCII only', () => {
        // Deterministic PRNG so failures can be reproduced
        let seed = 0x2f6b1d;
        const random = () => {
            seed = (seed * 1103515245 + 12345) & 0x7fffffff;
            return seed / 0x7fffffff;
        };
        const pieces = [
            'attachment',
            'inline',
            ';',
            '; ',
            '=',
            '"',
            '\\',
            "'",
            'filename',
            'filename*',
            'UTF-8',
            'São',
            '報告',
            '👍',
            '\t',
            ' ',
            'é',
            '\x00',
            '\x7f',
            '\uD800',
            '.pdf'
        ];

        for (let i = 0; i < 2000; i++) {
            let text = '';
            const length = Math.floor(random() * 12);
            for (let j = 0; j < length; j++) {
                text += pieces[Math.floor(random() * pieces.length)];
            }
            // Mostly as Node delivers them (latin1 bytes), sometimes already-decoded text
            const value = random() < 0.8 ? asReceived(text) : text;
            expect(sanitizeContentDisposition(value), JSON.stringify(value)).toMatch(SAFE_HEADER_VALUE);
        }

        for (let i = 0; i < 2000; i++) {
            const bytes = Buffer.alloc(Math.floor(random() * 24));
            for (let j = 0; j < bytes.length; j++) {
                bytes[j] = Math.floor(random() * 256);
            }
            const value = `attachment; filename="${bytes.toString('latin1')}"`;
            expect(sanitizeContentDisposition(value), JSON.stringify(value)).toMatch(SAFE_HEADER_VALUE);
        }
    });
});
