// Runs as source inside the sandbox context, so it must not reference anything outside its own body.
// Every helper is built from the context's own built-ins. Nothing from the runner is passed in, since a runner object would let the code reach `process` through its constructor.
export function installHelpers(): void {
    const scope = globalThis as Record<string, unknown>;
    const REPLACEMENT = 0xfffd;
    const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const BASE64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const sextets = new Map<string, number>();
    for (let i = 0; i < 64; i++) {
        sextets.set(BASE64.charAt(i), i);
        sextets.set(BASE64URL.charAt(i), i);
    }

    const namedError = (name: string, message: string): Error => {
        const error = new Error(message);
        error.name = name;
        return error;
    };

    const codeUnitsToString = (units: ArrayLike<number>): string => {
        let out = '';
        for (let i = 0; i < units.length; i += 0x2000) {
            out += String.fromCharCode(...(Array.prototype.slice.call(units, i, i + 0x2000) as number[]));
        }
        return out;
    };

    const encodeUtf8 = (str: string): Uint8Array => {
        const bytes: number[] = [];
        for (let i = 0; i < str.length; i++) {
            let cp = str.charCodeAt(i);
            if (cp >= 0xd800 && cp <= 0xdbff) {
                const next = str.charCodeAt(i + 1);
                if (next >= 0xdc00 && next <= 0xdfff) {
                    cp = 0x10000 + ((cp - 0xd800) << 10) + (next - 0xdc00);
                    i++;
                } else {
                    cp = REPLACEMENT;
                }
            } else if (cp >= 0xdc00 && cp <= 0xdfff) {
                cp = REPLACEMENT;
            }
            if (cp < 0x80) {
                bytes.push(cp);
            } else if (cp < 0x800) {
                bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
            } else if (cp < 0x10000) {
                bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
            } else {
                bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
            }
        }
        return new Uint8Array(bytes);
    };

    // The WHATWG UTF-8 decoder: each invalid sequence becomes U+FFFD, or throws when fatal.
    const decodeUtf8 = (bytes: ArrayLike<number>, { fatal = false, stripBOM = false } = {}): string => {
        const units: number[] = [];
        let needed = 0;
        let seen = 0;
        let cp = 0;
        let lower = 0x80;
        let upper = 0xbf;
        const invalid = (): void => {
            if (fatal) {
                throw new TypeError('The encoded data was not valid utf-8');
            }
            units.push(REPLACEMENT);
        };
        for (let i = 0; i < bytes.length; i++) {
            const byte = bytes[i] as number;
            if (needed === 0) {
                if (byte <= 0x7f) {
                    units.push(byte);
                } else if (byte >= 0xc2 && byte <= 0xdf) {
                    needed = 1;
                    cp = byte & 0x1f;
                } else if (byte >= 0xe0 && byte <= 0xef) {
                    if (byte === 0xe0) {
                        lower = 0xa0;
                    }
                    if (byte === 0xed) {
                        upper = 0x9f;
                    }
                    needed = 2;
                    cp = byte & 0xf;
                } else if (byte >= 0xf0 && byte <= 0xf4) {
                    if (byte === 0xf0) {
                        lower = 0x90;
                    }
                    if (byte === 0xf4) {
                        upper = 0x8f;
                    }
                    needed = 3;
                    cp = byte & 0x7;
                } else {
                    invalid();
                }
                continue;
            }
            if (byte < lower || byte > upper) {
                needed = seen = cp = 0;
                lower = 0x80;
                upper = 0xbf;
                invalid();
                i--;
                continue;
            }
            lower = 0x80;
            upper = 0xbf;
            cp = (cp << 6) | (byte & 0x3f);
            if (++seen !== needed) {
                continue;
            }
            if (cp >= 0x10000) {
                cp -= 0x10000;
                units.push(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
            } else {
                units.push(cp);
            }
            needed = seen = cp = 0;
        }
        if (needed !== 0) {
            invalid();
        }
        if (stripBOM && units[0] === 0xfeff) {
            units.shift();
        }
        return codeUnitsToString(units);
    };

    const encodeBase64 = (bytes: ArrayLike<number>): string => {
        let out = '';
        for (let i = 0; i < bytes.length; i += 3) {
            const n = ((bytes[i] as number) << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
            out += BASE64.charAt((n >> 18) & 63) + BASE64.charAt((n >> 12) & 63);
            out += i + 1 < bytes.length ? BASE64.charAt((n >> 6) & 63) : '=';
            out += i + 2 < bytes.length ? BASE64.charAt(n & 63) : '=';
        }
        return out;
    };

    const sextetsToBytes = (values: number[]): Uint8Array => {
        const bytes = new Uint8Array(Math.floor((values.length * 3) / 4));
        let at = 0;
        for (let i = 0; i < values.length; i += 4) {
            const n = ((values[i] as number) << 18) | ((values[i + 1] as number) << 12) | ((values[i + 2] ?? 0) << 6) | (values[i + 3] ?? 0);
            bytes[at++] = n >> 16;
            if (i + 2 < values.length) {
                bytes[at++] = (n >> 8) & 255;
            }
            if (i + 3 < values.length) {
                bytes[at++] = n & 255;
            }
        }
        return bytes;
    };

    // Unlike the platform atob, it also accepts base64url, since provider APIs such as Gmail return it.
    function atob(data: unknown): string {
        if (arguments.length === 0) {
            throw new TypeError('The "data" argument must be specified');
        }
        let str = String(data).replace(/[\t\n\f\r ]/g, '');
        if (str.length % 4 === 0) {
            str = str.replace(/={1,2}$/, '');
        }
        if (str.length % 4 === 1) {
            throw namedError('InvalidCharacterError', 'The string to be decoded is not correctly encoded.');
        }
        const values: number[] = [];
        for (const char of str) {
            const value = sextets.get(char);
            if (value === undefined) {
                throw namedError('InvalidCharacterError', 'The string to be decoded is not correctly encoded.');
            }
            values.push(value);
        }
        return codeUnitsToString(sextetsToBytes(values));
    }

    function btoa(data: unknown): string {
        if (arguments.length === 0) {
            throw new TypeError('The "data" argument must be specified');
        }
        const str = String(data);
        const bytes = new Uint8Array(str.length);
        for (let i = 0; i < str.length; i++) {
            const code = str.charCodeAt(i);
            if (code > 0xff) {
                throw namedError('InvalidCharacterError', 'Invalid character');
            }
            bytes[i] = code;
        }
        return encodeBase64(bytes);
    }

    const toBytes = (input: unknown): Uint8Array => {
        if (input === undefined) {
            return new Uint8Array(0);
        }
        if (input instanceof ArrayBuffer) {
            return new Uint8Array(input);
        }
        if (ArrayBuffer.isView(input)) {
            return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
        }
        throw new TypeError('The input must be an ArrayBuffer or a typed array');
    };

    const utf8Labels = ['unicode-1-1-utf-8', 'unicode11utf8', 'unicode20utf8', 'utf-8', 'utf8', 'x-unicode20utf8'];

    class TextEncoder {
        get encoding(): string {
            return 'utf-8';
        }
        encode(input: unknown = ''): Uint8Array {
            return encodeUtf8(String(input));
        }
    }

    class TextDecoder {
        readonly #fatal: boolean;
        readonly #ignoreBOM: boolean;
        constructor(label: unknown = 'utf-8', options: { fatal?: boolean; ignoreBOM?: boolean } = {}) {
            if (!utf8Labels.includes(String(label).trim().toLowerCase())) {
                throw new RangeError(`Only utf-8 is supported, got "${String(label)}"`);
            }
            this.#fatal = Boolean(options.fatal);
            this.#ignoreBOM = Boolean(options.ignoreBOM);
        }
        get encoding(): string {
            return 'utf-8';
        }
        get fatal(): boolean {
            return this.#fatal;
        }
        get ignoreBOM(): boolean {
            return this.#ignoreBOM;
        }
        decode(input?: unknown): string {
            return decodeUtf8(toBytes(input), { fatal: this.#fatal, stripBOM: !this.#ignoreBOM });
        }
    }

    for (const [name, value] of Object.entries({ atob, btoa, TextEncoder, TextDecoder })) {
        Object.defineProperty(scope, name, { value, writable: true, configurable: true, enumerable: false });
    }
}
