// Runs as source inside the sandbox context, so it must not reference anything outside its own body.
// Every helper is built from the context's own built-ins. Nothing from the runner is passed in, since a runner object would let the code reach `process` through its constructor.
export function installHelpers(): void {
    const scope = globalThis as Record<string, unknown>;
    const REPLACEMENT = 0xfffd;
    const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const BASE64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const strictSextets = new Map<string, number>();
    const looseSextets = new Map<string, number>();
    for (let i = 0; i < 64; i++) {
        strictSextets.set(BASE64.charAt(i), i);
        looseSextets.set(BASE64.charAt(i), i);
        looseSextets.set(BASE64URL.charAt(i), i);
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

    const encodeBase64 = (bytes: ArrayLike<number>, alphabet: string, pad: boolean): string => {
        let out = '';
        for (let i = 0; i < bytes.length; i += 3) {
            const n = ((bytes[i] as number) << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
            out += alphabet.charAt((n >> 18) & 63) + alphabet.charAt((n >> 12) & 63);
            out += i + 1 < bytes.length ? alphabet.charAt((n >> 6) & 63) : pad ? '=' : '';
            out += i + 2 < bytes.length ? alphabet.charAt(n & 63) : pad ? '=' : '';
        }
        return out;
    };

    const sextetsToBytes = (sextets: number[]): Uint8Array => {
        const bytes = new Uint8Array(Math.floor((sextets.length * 3) / 4));
        let at = 0;
        for (let i = 0; i < sextets.length; i += 4) {
            const n = ((sextets[i] as number) << 18) | ((sextets[i + 1] as number) << 12) | ((sextets[i + 2] ?? 0) << 6) | (sextets[i + 3] ?? 0);
            bytes[at++] = n >> 16;
            if (i + 2 < sextets.length) {
                bytes[at++] = (n >> 8) & 255;
            }
            if (i + 3 < sextets.length) {
                bytes[at++] = n & 255;
            }
        }
        return bytes;
    };

    // Like Node: either alphabet, anything else skipped, stops at the first '='.
    const decodeBase64Loose = (str: string): Uint8Array => {
        const sextets: number[] = [];
        for (const char of str) {
            if (char === '=') {
                break;
            }
            const value = looseSextets.get(char);
            if (value !== undefined) {
                sextets.push(value);
            }
        }
        if (sextets.length % 4 === 1) {
            sextets.pop();
        }
        return sextetsToBytes(sextets);
    };

    function atob(data: unknown): string {
        let str = String(data).replace(/[\t\n\f\r ]/g, '');
        if (str.length % 4 === 0) {
            str = str.replace(/={1,2}$/, '');
        }
        if (str.length % 4 === 1) {
            throw namedError('InvalidCharacterError', 'The string to be decoded is not correctly encoded.');
        }
        const sextets: number[] = [];
        for (const char of str) {
            const value = strictSextets.get(char);
            if (value === undefined) {
                throw namedError('InvalidCharacterError', 'The string to be decoded is not correctly encoded.');
            }
            sextets.push(value);
        }
        return codeUnitsToString(sextetsToBytes(sextets));
    }

    function btoa(data: unknown): string {
        const str = String(data);
        const bytes = new Uint8Array(str.length);
        for (let i = 0; i < str.length; i++) {
            const code = str.charCodeAt(i);
            if (code > 0xff) {
                throw namedError('InvalidCharacterError', 'Invalid character');
            }
            bytes[i] = code;
        }
        return encodeBase64(bytes, BASE64, true);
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

    const normalizeEncoding = (encoding: string = 'utf8'): 'utf8' | 'base64' | 'base64url' => {
        const name = String(encoding).toLowerCase();
        if (name === 'utf8' || name === 'utf-8') {
            return 'utf8';
        }
        if (name === 'base64' || name === 'base64url') {
            return name;
        }
        throw new TypeError(`Unknown encoding: ${encoding}. Only utf8, base64 and base64url are supported`);
    };

    class Buffer extends Uint8Array {
        static override from(value: unknown, encoding?: unknown): Buffer {
            if (encoding !== undefined && typeof encoding !== 'string') {
                throw new TypeError('The encoding must be a string');
            }
            let bytes: ArrayLike<number>;
            if (typeof value === 'string') {
                bytes = normalizeEncoding(encoding) === 'utf8' ? encodeUtf8(value) : decodeBase64Loose(value);
            } else if (Array.isArray(value)) {
                bytes = value.map((byte) => Number(byte) & 255);
            } else {
                bytes = toBytes(value);
            }
            const buffer = new Buffer(bytes.length);
            buffer.set(bytes);
            return buffer;
        }
        static isBuffer(value: unknown): boolean {
            return value instanceof Buffer;
        }
        override toString(encoding?: string): string {
            const name = normalizeEncoding(encoding);
            if (name === 'utf8') {
                return decodeUtf8(this);
            }
            return encodeBase64(this, name === 'base64' ? BASE64 : BASE64URL, name === 'base64');
        }
    }

    const isHexByte = (byte: number | undefined): boolean =>
        byte !== undefined && ((byte >= 0x30 && byte <= 0x39) || (byte >= 0x41 && byte <= 0x46) || (byte >= 0x61 && byte <= 0x66));

    const percentDecode = (str: string): string => {
        const bytes = encodeUtf8(str);
        const out: number[] = [];
        for (let i = 0; i < bytes.length; i++) {
            if (bytes[i] === 0x25 && isHexByte(bytes[i + 1]) && isHexByte(bytes[i + 2])) {
                out.push(parseInt(String.fromCharCode(bytes[i + 1] as number, bytes[i + 2] as number), 16));
                i += 2;
            } else {
                out.push(bytes[i] as number);
            }
        }
        return decodeUtf8(out);
    };

    const formEncode = (str: string): string => {
        let out = '';
        for (const byte of encodeUtf8(str)) {
            const unreserved =
                (byte >= 0x30 && byte <= 0x39) || (byte >= 0x41 && byte <= 0x5a) || (byte >= 0x61 && byte <= 0x7a) || [0x2a, 0x2d, 0x2e, 0x5f].includes(byte);
            if (unreserved) {
                out += String.fromCharCode(byte);
            } else if (byte === 0x20) {
                out += '+';
            } else {
                out += `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
            }
        }
        return out;
    };

    class URLSearchParams {
        #list: [string, string][] = [];
        constructor(init: unknown = '') {
            if (typeof init === 'object' && init !== null) {
                if (Symbol.iterator in init) {
                    for (const pair of init as Iterable<Iterable<unknown>>) {
                        const entry = Array.from(pair);
                        if (entry.length !== 2) {
                            throw new TypeError('Each pair must have exactly two items');
                        }
                        this.#list.push([String(entry[0]), String(entry[1])]);
                    }
                } else {
                    for (const [key, value] of Object.entries(init)) {
                        this.#list.push([key, String(value)]);
                    }
                }
                return;
            }
            let str = String(init);
            if (str.startsWith('?')) {
                str = str.slice(1);
            }
            for (const part of str.split('&')) {
                if (part === '') {
                    continue;
                }
                const at = part.indexOf('=');
                const name = at === -1 ? part : part.slice(0, at);
                const value = at === -1 ? '' : part.slice(at + 1);
                this.#list.push([percentDecode(name.replace(/\+/g, ' ')), percentDecode(value.replace(/\+/g, ' '))]);
            }
        }
        get size(): number {
            return this.#list.length;
        }
        append(name: unknown, value: unknown): void {
            this.#list.push([String(name), String(value)]);
        }
        delete(name: unknown, value?: string): void {
            const key = String(name);
            this.#list = this.#list.filter(([n, v]) => n !== key || (value !== undefined && v !== String(value)));
        }
        get(name: unknown): string | null {
            const key = String(name);
            const entry = this.#list.find(([n]) => n === key);
            return entry ? entry[1] : null;
        }
        getAll(name: unknown): string[] {
            const key = String(name);
            return this.#list.filter(([n]) => n === key).map(([, v]) => v);
        }
        has(name: unknown, value?: string): boolean {
            const key = String(name);
            return this.#list.some(([n, v]) => n === key && (value === undefined || v === String(value)));
        }
        set(name: unknown, value: unknown): void {
            const key = String(name);
            const entry: [string, string] = [key, String(value)];
            const at = this.#list.findIndex(([n]) => n === key);
            if (at === -1) {
                this.#list.push(entry);
                return;
            }
            this.#list = this.#list.filter(([n], i) => n !== key || i === at).map((pair, i) => (i === at ? entry : pair));
        }
        sort(): void {
            this.#list.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
        }
        forEach(callback: (value: string, name: string, params: URLSearchParams) => void, thisArg?: unknown): void {
            for (const [name, value] of this.#list) {
                callback.call(thisArg, value, name, this);
            }
        }
        *entries(): Generator<[string, string]> {
            for (const [name, value] of this.#list) {
                yield [name, value];
            }
        }
        *keys(): Generator<string> {
            for (const [name] of this.#list) {
                yield name;
            }
        }
        *values(): Generator<string> {
            for (const [, value] of this.#list) {
                yield value;
            }
        }
        [Symbol.iterator](): Generator<[string, string]> {
            return this.entries();
        }
        toString(): string {
            return this.#list.map(([name, value]) => `${formEncode(name)}=${formEncode(value)}`).join('&');
        }
    }

    // Covers what query code holds: JSON values plus the built-in collections, dates and binary data.
    function structuredClone<T>(value: T): T {
        const seen = new Map<object, unknown>();
        const clone = (input: unknown): unknown => {
            if (typeof input === 'function' || typeof input === 'symbol') {
                throw namedError('DataCloneError', `${String(input)} could not be cloned.`);
            }
            if (input === null || typeof input !== 'object') {
                return input;
            }
            if (seen.has(input)) {
                return seen.get(input);
            }
            if (input instanceof Date) {
                return new Date(input.getTime());
            }
            if (input instanceof RegExp) {
                return new RegExp(input.source, input.flags);
            }
            if (input instanceof ArrayBuffer) {
                return input.slice(0);
            }
            if (ArrayBuffer.isView(input)) {
                const view = input as unknown as { slice: () => unknown };
                return view.slice();
            }
            if (input instanceof Map) {
                const out = new Map<unknown, unknown>();
                seen.set(input, out);
                for (const [key, entry] of input) {
                    out.set(clone(key), clone(entry));
                }
                return out;
            }
            if (input instanceof Set) {
                const out = new Set<unknown>();
                seen.set(input, out);
                for (const entry of input) {
                    out.add(clone(entry));
                }
                return out;
            }
            if (input instanceof Error) {
                const out = new Error(input.message);
                out.name = input.name;
                return out;
            }
            const out = (Array.isArray(input) ? [] : {}) as Record<string, unknown>;
            seen.set(input, out);
            for (const [key, entry] of Object.entries(input)) {
                out[key] = clone(entry);
            }
            return out;
        };
        return clone(value) as T;
    }

    function queueMicrotask(callback: () => void): void {
        if (typeof callback !== 'function') {
            throw new TypeError('The callback must be a function');
        }
        void Promise.resolve().then(callback);
    }

    for (const [name, value] of Object.entries({ atob, btoa, TextEncoder, TextDecoder, Buffer, URLSearchParams, structuredClone, queueMicrotask })) {
        Object.defineProperty(scope, name, { value, writable: true, configurable: true, enumerable: false });
    }
}
