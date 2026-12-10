// Runs inside the sandbox context before the code, so every helper is built from that context's own built-ins.
// Nothing from the runner is passed in: a runner object would let the code reach `process` through its constructor.
export const transformPrelude = `(() => {
    const REPLACEMENT = 0xfffd;
    const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const BASE64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const STRICT_SEXTETS = new Map();
    const LOOSE_SEXTETS = new Map();
    for (let i = 0; i < 64; i++) {
        STRICT_SEXTETS.set(BASE64[i], i);
        LOOSE_SEXTETS.set(BASE64[i], i);
        LOOSE_SEXTETS.set(BASE64URL[i], i);
    }

    function codeUnitsToString(units) {
        let out = '';
        for (let i = 0; i < units.length; i += 0x2000) {
            out += String.fromCharCode.apply(null, units.slice(i, i + 0x2000));
        }
        return out;
    }

    function encodeUtf8(input) {
        const str = String(input);
        const bytes = [];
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
    }

    // The WHATWG UTF-8 decoder: each invalid sequence becomes U+FFFD, or throws when fatal.
    function decodeUtf8(bytes, { fatal = false, stripBOM = false } = {}) {
        const units = [];
        let needed = 0;
        let seen = 0;
        let cp = 0;
        let lower = 0x80;
        let upper = 0xbf;
        const invalid = () => {
            if (fatal) {
                throw new TypeError('The encoded data was not valid utf-8');
            }
            units.push(REPLACEMENT);
        };
        for (let i = 0; i < bytes.length; i++) {
            const byte = bytes[i];
            if (needed === 0) {
                if (byte <= 0x7f) {
                    units.push(byte);
                } else if (byte >= 0xc2 && byte <= 0xdf) {
                    needed = 1;
                    cp = byte & 0x1f;
                } else if (byte >= 0xe0 && byte <= 0xef) {
                    if (byte === 0xe0) lower = 0xa0;
                    if (byte === 0xed) upper = 0x9f;
                    needed = 2;
                    cp = byte & 0xf;
                } else if (byte >= 0xf0 && byte <= 0xf4) {
                    if (byte === 0xf0) lower = 0x90;
                    if (byte === 0xf4) upper = 0x8f;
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
    }

    function encodeBase64(bytes, alphabet, pad) {
        let out = '';
        for (let i = 0; i < bytes.length; i += 3) {
            const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
            out += alphabet[(n >> 18) & 63] + alphabet[(n >> 12) & 63];
            out += i + 1 < bytes.length ? alphabet[(n >> 6) & 63] : pad ? '=' : '';
            out += i + 2 < bytes.length ? alphabet[n & 63] : pad ? '=' : '';
        }
        return out;
    }

    function sextetsToBytes(sextets) {
        const bytes = new Uint8Array(Math.floor((sextets.length * 3) / 4));
        let at = 0;
        for (let i = 0; i < sextets.length; i += 4) {
            const n = (sextets[i] << 18) | (sextets[i + 1] << 12) | ((sextets[i + 2] ?? 0) << 6) | (sextets[i + 3] ?? 0);
            bytes[at++] = n >> 16;
            if (i + 2 < sextets.length) bytes[at++] = (n >> 8) & 255;
            if (i + 3 < sextets.length) bytes[at++] = n & 255;
        }
        return bytes;
    }

    // Like Node: either alphabet, anything else skipped, stops at the first '='.
    function decodeBase64Loose(str) {
        const sextets = [];
        for (const char of str) {
            if (char === '=') break;
            const value = LOOSE_SEXTETS.get(char);
            if (value !== undefined) sextets.push(value);
        }
        if (sextets.length % 4 === 1) sextets.pop();
        return sextetsToBytes(sextets);
    }

    function invalidCharacter(message) {
        const error = new Error(message);
        error.name = 'InvalidCharacterError';
        return error;
    }

    function atob(data) {
        if (arguments.length === 0) throw new TypeError('The "data" argument must be specified');
        let str = String(data).replace(/[\\t\\n\\f\\r ]/g, '');
        if (str.length % 4 === 0) str = str.replace(/={1,2}$/, '');
        if (str.length % 4 === 1) throw invalidCharacter('The string to be decoded is not correctly encoded.');
        const sextets = [];
        for (const char of str) {
            const value = STRICT_SEXTETS.get(char);
            if (value === undefined) throw invalidCharacter('The string to be decoded is not correctly encoded.');
            sextets.push(value);
        }
        return codeUnitsToString(Array.from(sextetsToBytes(sextets)));
    }

    function btoa(data) {
        if (arguments.length === 0) throw new TypeError('The "data" argument must be specified');
        const str = String(data);
        const bytes = new Uint8Array(str.length);
        for (let i = 0; i < str.length; i++) {
            const code = str.charCodeAt(i);
            if (code > 0xff) throw invalidCharacter('Invalid character');
            bytes[i] = code;
        }
        return encodeBase64(bytes, BASE64, true);
    }

    function toBytes(input) {
        if (input === undefined) return new Uint8Array(0);
        if (input instanceof ArrayBuffer) return new Uint8Array(input);
        if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
        throw new TypeError('The input must be an ArrayBuffer or a typed array');
    }

    const UTF8_LABELS = ['unicode-1-1-utf-8', 'unicode11utf8', 'unicode20utf8', 'utf-8', 'utf8', 'x-unicode20utf8'];

    class TextEncoder {
        get encoding() {
            return 'utf-8';
        }
        encode(input = '') {
            return encodeUtf8(input);
        }
    }

    class TextDecoder {
        #fatal;
        #ignoreBOM;
        constructor(label = 'utf-8', options = {}) {
            if (!UTF8_LABELS.includes(String(label).trim().toLowerCase())) {
                throw new RangeError('Only utf-8 is supported, got "' + label + '"');
            }
            this.#fatal = Boolean(options.fatal);
            this.#ignoreBOM = Boolean(options.ignoreBOM);
        }
        get encoding() {
            return 'utf-8';
        }
        get fatal() {
            return this.#fatal;
        }
        get ignoreBOM() {
            return this.#ignoreBOM;
        }
        decode(input) {
            return decodeUtf8(toBytes(input), { fatal: this.#fatal, stripBOM: !this.#ignoreBOM });
        }
    }

    function normalizeEncoding(encoding) {
        const name = String(encoding ?? 'utf8').toLowerCase();
        if (name === 'utf8' || name === 'utf-8') return 'utf8';
        if (name === 'base64' || name === 'base64url') return name;
        throw new TypeError('Unknown encoding: ' + encoding + '. Only utf8, base64 and base64url are supported');
    }

    class Buffer extends Uint8Array {
        static from(value, encoding) {
            if (typeof value !== 'string') {
                throw new TypeError('Buffer.from only takes a string here');
            }
            const bytes = normalizeEncoding(encoding) === 'utf8' ? encodeUtf8(value) : decodeBase64Loose(value);
            const buffer = new Buffer(bytes.length);
            buffer.set(bytes);
            return buffer;
        }
        toString(encoding) {
            const name = normalizeEncoding(encoding);
            if (name === 'utf8') return decodeUtf8(this);
            return encodeBase64(this, name === 'base64' ? BASE64 : BASE64URL, name === 'base64');
        }
    }

    function percentDecode(str) {
        const bytes = encodeUtf8(str);
        const out = [];
        const hex = (b) => (b >= 0x30 && b <= 0x39) || (b >= 0x41 && b <= 0x46) || (b >= 0x61 && b <= 0x66);
        for (let i = 0; i < bytes.length; i++) {
            if (bytes[i] === 0x25 && hex(bytes[i + 1]) && hex(bytes[i + 2])) {
                out.push(parseInt(String.fromCharCode(bytes[i + 1], bytes[i + 2]), 16));
                i += 2;
            } else {
                out.push(bytes[i]);
            }
        }
        return decodeUtf8(out);
    }

    function formEncode(str) {
        let out = '';
        for (const byte of encodeUtf8(str)) {
            if ((byte >= 0x30 && byte <= 0x39) || (byte >= 0x41 && byte <= 0x5a) || (byte >= 0x61 && byte <= 0x7a) || byte === 0x2a || byte === 0x2d || byte === 0x2e || byte === 0x5f) {
                out += String.fromCharCode(byte);
            } else if (byte === 0x20) {
                out += '+';
            } else {
                out += '%' + byte.toString(16).toUpperCase().padStart(2, '0');
            }
        }
        return out;
    }

    class URLSearchParams {
        #list = [];
        constructor(init = '') {
            if (typeof init === 'object' && init !== null) {
                if (typeof init[Symbol.iterator] === 'function') {
                    for (const pair of init) {
                        const entry = Array.from(pair);
                        if (entry.length !== 2) throw new TypeError('Each pair must have exactly two items');
                        this.#list.push([String(entry[0]), String(entry[1])]);
                    }
                } else {
                    for (const key of Object.keys(init)) {
                        this.#list.push([key, String(init[key])]);
                    }
                }
                return;
            }
            let str = String(init);
            if (str.startsWith('?')) str = str.slice(1);
            for (const part of str.split('&')) {
                if (part === '') continue;
                const at = part.indexOf('=');
                const name = at === -1 ? part : part.slice(0, at);
                const value = at === -1 ? '' : part.slice(at + 1);
                this.#list.push([percentDecode(name.replace(/\\+/g, ' ')), percentDecode(value.replace(/\\+/g, ' '))]);
            }
        }
        get size() {
            return this.#list.length;
        }
        append(name, value) {
            this.#list.push([String(name), String(value)]);
        }
        delete(name, value) {
            name = String(name);
            this.#list = this.#list.filter(([n, v]) => n !== name || (value !== undefined && v !== String(value)));
        }
        get(name) {
            name = String(name);
            const entry = this.#list.find(([n]) => n === name);
            return entry ? entry[1] : null;
        }
        getAll(name) {
            name = String(name);
            return this.#list.filter(([n]) => n === name).map(([, v]) => v);
        }
        has(name, value) {
            name = String(name);
            return this.#list.some(([n, v]) => n === name && (value === undefined || v === String(value)));
        }
        set(name, value) {
            name = String(name);
            value = String(value);
            const at = this.#list.findIndex(([n]) => n === name);
            if (at === -1) {
                this.#list.push([name, value]);
                return;
            }
            this.#list[at] = [name, value];
            this.#list = this.#list.filter(([n], i) => n !== name || i <= at);
        }
        sort() {
            this.#list.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
        }
        forEach(callback, thisArg) {
            for (const [name, value] of this.#list) callback.call(thisArg, value, name, this);
        }
        *entries() {
            for (const [name, value] of this.#list) yield [name, value];
        }
        *keys() {
            for (const [name] of this.#list) yield name;
        }
        *values() {
            for (const [, value] of this.#list) yield value;
        }
        [Symbol.iterator]() {
            return this.entries();
        }
        toString() {
            return this.#list.map(([name, value]) => formEncode(name) + '=' + formEncode(value)).join('&');
        }
    }

    for (const [name, value] of Object.entries({ atob, btoa, TextEncoder, TextDecoder, Buffer, URLSearchParams })) {
        Object.defineProperty(globalThis, name, { value, writable: true, configurable: true, enumerable: false });
    }
})();`;
