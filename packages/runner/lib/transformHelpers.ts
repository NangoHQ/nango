// Runs as source inside the sandbox context, so it must not reference anything outside its own body.
// Every helper is built from the context's own built-ins. Nothing from the runner is passed in, since a runner object would let the code reach `process` through its constructor.
export function installHelpers(): void {
    const scope = globalThis as Record<string, unknown>;
    const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const invalidCharacter = (message: string): Error => {
        const error = new Error(message);
        error.name = 'InvalidCharacterError';
        return error;
    };

    // Unlike the platform atob, it also accepts base64url, since provider APIs such as Gmail return it.
    function atob(data: string): string {
        if (arguments.length === 0) {
            throw new TypeError('The "data" argument must be specified');
        }
        let str = String(data)
            .replace(/[\t\n\f\r ]/g, '')
            .replace(/-/g, '+')
            .replace(/_/g, '/');
        if (str.length % 4 === 0) {
            str = str.replace(/={1,2}$/, '');
        }
        if (str.length % 4 === 1 || /[^A-Za-z0-9+/]/.test(str)) {
            throw invalidCharacter('The string to be decoded is not correctly encoded.');
        }
        let out = '';
        let buffer = 0;
        let bits = 0;
        for (let i = 0; i < str.length; i++) {
            buffer = ((buffer << 6) | BASE64.indexOf(str.charAt(i))) & 0xffff;
            bits += 6;
            if (bits >= 8) {
                bits -= 8;
                out += String.fromCharCode((buffer >> bits) & 0xff);
            }
        }
        return out;
    }

    function btoa(data: string): string {
        if (arguments.length === 0) {
            throw new TypeError('The "data" argument must be specified');
        }
        const str = String(data);
        let out = '';
        for (let i = 0; i < str.length; i += 3) {
            const [a, b, c] = [str.charCodeAt(i), str.charCodeAt(i + 1), str.charCodeAt(i + 2)];
            if (a > 0xff || b > 0xff || c > 0xff) {
                throw invalidCharacter('Invalid character');
            }
            const n = (a << 16) | ((b || 0) << 8) | (c || 0);
            out += BASE64.charAt((n >> 18) & 63) + BASE64.charAt((n >> 12) & 63);
            out += i + 1 < str.length ? BASE64.charAt((n >> 6) & 63) : '=';
            out += i + 2 < str.length ? BASE64.charAt(n & 63) : '=';
        }
        return out;
    }

    // UTF-8 goes through the language's own URI functions: encodeURIComponent writes UTF-8 bytes as %XX and escape and unescape map those to and from single bytes.
    class TextEncoder {
        get encoding(): string {
            return 'utf-8';
        }
        encode(input = ''): Uint8Array {
            return Uint8Array.from(unescape(encodeURIComponent(String(input))), (char) => char.charCodeAt(0));
        }
    }

    class TextDecoder {
        constructor(label = 'utf-8') {
            if (!/^(utf-?8|unicode-1-1-utf-8|unicode11utf8|(x-)?unicode20utf8)$/i.test(String(label).trim())) {
                throw new RangeError(`Only utf-8 is supported, got "${label}"`);
            }
        }
        get encoding(): string {
            return 'utf-8';
        }
        decode(input?: ArrayBuffer | ArrayBufferView): string {
            const bytes =
                input === undefined
                    ? new Uint8Array(0)
                    : ArrayBuffer.isView(input)
                      ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
                      : new Uint8Array(input);
            let binary = '';
            for (let i = 0; i < bytes.length; i += 0x8000) {
                binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
            }
            let text: string;
            try {
                text = decodeURIComponent(escape(binary));
            } catch {
                throw new TypeError('The encoded data was not valid utf-8');
            }
            return text.replace(/^﻿/, '');
        }
    }

    for (const [name, value] of Object.entries({ atob, btoa, TextEncoder, TextDecoder })) {
        Object.defineProperty(scope, name, { value, writable: true, configurable: true, enumerable: false });
    }
}
