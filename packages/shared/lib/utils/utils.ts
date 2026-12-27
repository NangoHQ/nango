import crypto, { createPrivateKey, createPublicKey } from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc.js';
import get from 'lodash-es/get.js';

import { getLogger, isEnterprise, localhostUrl } from '@nangohq/utils';

import { envs } from '../env.js';

import type { DBConnection, NangoProps, Provider } from '@nangohq/types';

const urlLogger = getLogger('UrlInterpolation');

export enum NodeEnv {
    Dev = 'development',
    Staging = 'staging',
    Prod = 'production'
}

dayjs.extend(utc);

export function getPort() {
    if (process.env['SERVER_PORT']) {
        return +process.env['SERVER_PORT'];
    } else if (process.env['PORT']) {
        return +process.env['PORT']; // For Heroku (dynamic port)
    } else if (process.env['NANGO_PORT']) {
        return +process.env['NANGO_PORT']; // more friendly cli port name
    } else {
        return 3003;
    }
}

export function getServerPort() {
    if (process.env['SERVER_PORT']) {
        return +process.env['SERVER_PORT'];
    } else if (process.env['PORT']) {
        return +process.env['PORT']; // For Heroku (dynamic port)
    } else if (process.env['NANGO_PORT']) {
        return +process.env['NANGO_PORT']; // more friendly cli port name
    } else {
        return 3003;
    }
}

export function getPersistAPIUrl() {
    return process.env['PERSIST_SERVICE_URL'] || 'http://localhost:3007';
}

export function getJobsUrl() {
    return process.env['JOBS_SERVICE_URL'] || 'http://localhost:3005';
}

function getServerHost() {
    return process.env['SERVER_HOST'] || process.env['SERVER_RUN_MODE'] === 'DOCKERIZED' ? 'http://nango-server' : 'http://localhost';
}

export function getServerBaseUrl() {
    return getServerHost() + `:${getServerPort()}`;
}

export function getOrchestratorUrl() {
    return process.env['ORCHESTRATOR_SERVICE_URL'] || `http://localhost:${process.env['NANGO_ORCHESTRATOR_PORT'] || 3008}`;
}

export function isValidUrl(str: string) {
    try {
        new URL(str);
        return true;
    } catch {
        return false;
    }
}

export function dirname(thisFile?: string) {
    return path.dirname(fileURLToPath(thisFile || import.meta.url));
}

export function parseTokenExpirationDate(expirationDate: any): Date | undefined {
    if (expirationDate instanceof Date) {
        return expirationDate;
    }

    if (typeof expirationDate === 'number') {
        const dateFromValue = new Date(expirationDate);
        // Check if expirationDate is a full timestamp in milliseconds
        const isMs = dateFromValue.getFullYear() > 1971;
        if (isMs) {
            return new Date(expirationDate);
        }
        // UNIX timestamp
        return new Date(expirationDate * 1000);
    }

    if (typeof expirationDate === 'string') {
        // ISO 8601 string
        const date = new Date(expirationDate);
        if (!isNaN(date.getTime())) {
            return date;
        }

        // Check for "D+:HH:MM" format (e.g., "177:05:38")(tableau expire in value)
        if (/^\d+:\d{2}:\d{2}$/.test(expirationDate)) {
            return parseDayHourMinuteDuration(expirationDate);
        }
    }

    return undefined;
}

function parseDayHourMinuteDuration(timeStr: string): Date | undefined {
    // sample estimatedTimeToExpire: "estimatedTimeToExpiration": "177:05:38"
    const parts = timeStr.split(':');
    if (parts.length !== 3) return undefined;

    const [daysStr, hoursStr, minutesStr] = parts;
    const days = Number(daysStr);
    const hours = Number(hoursStr);
    const minutes = Number(minutesStr);

    const isValidDayCount = (n: number) => !isNaN(n) && n >= 0;
    const isValidHourValue = (n: number) => !isNaN(n) && n >= 0 && n < 24;
    const isValidMinuteValue = (n: number) => !isNaN(n) && n >= 0 && n < 60;

    if (isValidDayCount(days) && isValidHourValue(hours) && isValidMinuteValue(minutes)) {
        const totalMilliseconds = ((days * 24 + hours) * 60 + minutes) * 60 * 1000;
        return new Date(Date.now() + totalMilliseconds);
    }

    return undefined;
}

export function isTokenExpired(expireDate: Date | undefined, bufferInSeconds: number): boolean {
    if (!expireDate) {
        throw new Error('expireDate is required');
    }
    const currDate = new Date();
    const dateDiffMs = expireDate.getTime() - currDate.getTime();
    return dateDiffMs < bufferInSeconds * 1000;
}

/**
 * Get Oauth callback url base url.
 * @desc for ease of use with APIs that require a secure redirect
 * redirectmeto is automatically used. This is intentioned
 * for local development
 * @see https://github.com/kodie/redirectmeto
 */
export function getLocalOAuthCallbackUrlBaseUrl() {
    return 'https://redirectmeto.com/' + localhostUrl;
}

export function getApiUrl() {
    if (process.env['SERVER_SERVICE_URL']) {
        return process.env['SERVER_SERVICE_URL'];
    }
    if (isEnterprise) {
        return process.env['NANGO_SERVER_URL'] as string;
    }
    return getServerBaseUrl();
}

export function getProvidersUrl() {
    return `${getApiUrl()}/providers.json`;
}

export function getGlobalOAuthCallbackUrl() {
    const baseUrl = process.env['NANGO_SERVER_URL'] || getLocalOAuthCallbackUrlBaseUrl();
    return baseUrl + '/oauth/callback';
}

export function getGlobalWebhookReceiveUrl() {
    const baseUrl = process.env['NANGO_SERVER_URL'] || getLocalOAuthCallbackUrlBaseUrl();
    return baseUrl + '/webhook';
}

/**
 * Public URL of the per-integration OAuth Client ID Metadata Document (CIMD).
 * The URL is used as the OAuth client_id and must match the hosted document's
 * client_id byte-for-byte, so this helper is the single source of that string.
 * Returns null when NANGO_SERVER_URL is unset or not https: the authorization
 * server fetches this URL server-side, so the redirectmeto local-dev fallback
 * cannot work and callers must fall back to dynamic client registration.
 */
export function getGlobalClientMetadataDocumentUrl(environmentUuid: string, providerConfigKey: string): string | null {
    const baseUrl = process.env['NANGO_SERVER_URL'];
    if (!baseUrl || !baseUrl.startsWith('https://')) {
        return null;
    }
    return `${baseUrl.replace(/\/+$/, '')}/oauth/client-metadata/${environmentUuid}/${encodeURIComponent(providerConfigKey)}`;
}

/**
 * Get any custom path for the websockets server.
 * Defaults to '/' for backwards compatibility
 *
 * @returns the path for the websockets server
 */
export function getWebsocketsPath(): string {
    return process.env['NANGO_SERVER_WEBSOCKETS_PATH'] || '/';
}

function replaceBase64Expression(str: string, resolveInner: (inner: string) => string): string {
    return str.replace(/\${base64\((.*?)\)}/g, (_, inner) => Buffer.from(resolveInner(inner)).toString('base64'));
}

function replaceSha256HexExpression(str: string, resolveInner: (inner: string) => string): string {
    return str.replace(/\${sha256Hex\((.*?)\)}/g, (_, inner) => crypto.createHash('sha256').update(resolveInner(inner), 'utf8').digest('hex'));
}

function replaceSha256Base64Expression(str: string, resolveInner: (inner: string) => string): string {
    return str.replace(/\${sha256Base64\((.*?)\)}/g, (_, inner) => crypto.createHash('sha256').update(resolveInner(inner), 'utf8').digest('base64'));
}

function replaceEd25519SignExpression(str: string, resolveInner: (inner: string) => string): string {
    return str.replace(/\${ed25519Sign\(([\s\S]*?)\)}/g, (match, inner) => {
        const lastComma = inner.lastIndexOf(',');
        if (lastComma === -1) return match;
        const message = resolveInner(inner.slice(0, lastComma));
        const privateKeyPem = resolveInner(inner.slice(lastComma + 1).trim());
        if (!message || !privateKeyPem || message.includes('${') || privateKeyPem.includes('${')) return match;
        try {
            const privateKey = createPrivateKey({ key: formatPem(privateKeyPem, 'PRIVATE KEY'), format: 'pem' });
            return crypto.sign(null, Buffer.from(message, 'utf8'), privateKey).toString('base64');
        } catch {
            return match;
        }
    });
}

function replaceHmacSha1HexExpression(str: string, resolveInner: (inner: string) => string): string {
    return str.replace(/\${hmacSha1Hex\(([\s\S]*?)\)}/g, (match, inner) => {
        const lastComma = inner.lastIndexOf(',');
        if (lastComma === -1) return match;
        const message = resolveInner(inner.slice(0, lastComma));
        const key = resolveInner(inner.slice(lastComma + 1).trim());
        return crypto.createHmac('sha1', key).update(message, 'utf8').digest('hex');
    });
}

function replaceHmacSha256HexExpression(str: string, resolveInner: (inner: string) => string): string {
    return str.replace(/\${hmacSha256Hex\(([\s\S]*?)\)}/g, (match, inner) => {
        const lastComma = inner.lastIndexOf(',');
        if (lastComma === -1) return match;
        const message = resolveInner(inner.slice(0, lastComma));
        const key = resolveInner(inner.slice(lastComma + 1).trim());
        return crypto.createHmac('sha256', key).update(message, 'utf8').digest('hex');
    });
}

function formatAwsSigV4Date(date: Date): string {
    return date.toISOString().replace(/[:-]|\.\d{3}/g, '');
}

function splitTopLevelArgs(inner: string): string[] {
    const args: string[] = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < inner.length; i++) {
        if (inner[i] === '(') depth++;
        else if (inner[i] === ')') depth--;
        else if (inner[i] === ',' && depth === 0) {
            args.push(inner.slice(start, i).trim());
            start = i + 1;
        }
    }
    args.push(inner.slice(start).trim());
    return args;
}

function replaceAwsSigV4Expression(str: string, resolveInner: (inner: string) => string, replacers: Record<string, any>): string {
    return str.replace(/\${awsSigV4\(([\s\S]*?)\)}/g, (match, inner) => {
        const args = splitTopLevelArgs(inner);
        if (args.length !== 4 && args.length !== 5) return match;

        const [accessKeyId, secretKey, region, service, customHost] = args.map(resolveInner);
        if (!accessKeyId || !secretKey || !region || !service) return match;

        const date = formatAwsSigV4Date(getNowDate(replacers));
        const dateStamp = date.slice(0, 8);
        const method = (replacers['method'] as string | undefined) ?? 'GET';
        const path = (replacers['path'] as string | undefined) ?? '/';
        const host = customHost || `${service}.amazonaws.com`;

        const urlCanonicalParams = (replacers['urlCanonicalParams'] as string | undefined) ?? (replacers['params'] as string | undefined) ?? '';
        const bodyCanonicalParams = (replacers['bodyCanonicalParams'] as string | undefined) ?? '';
        const contentType = (replacers['contentType'] as string | undefined) ?? '';
        const querystring = urlCanonicalParams;
        const payloadHash = crypto.createHash('sha256').update(bodyCanonicalParams).digest('hex');
        // content-type sorts before host alphabetically
        const canonicalHeaders = contentType ? `content-type:${contentType}\nhost:${host}\nx-amz-date:${date}\n` : `host:${host}\nx-amz-date:${date}\n`;
        const signedHeaders = contentType ? 'content-type;host;x-amz-date' : 'host;x-amz-date';
        const canonicalRequest = `${method}\n${path}\n${querystring}\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;

        const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
        const stringToSign = `AWS4-HMAC-SHA256\n${date}\n${credentialScope}\n${crypto.createHash('sha256').update(canonicalRequest).digest('hex')}`;

        const kDate = crypto.createHmac('sha256', `AWS4${secretKey}`).update(dateStamp).digest();
        const kRegion = crypto.createHmac('sha256', kDate).update(region).digest();
        const kService = crypto.createHmac('sha256', kRegion).update(service).digest();
        const kSigning = crypto.createHmac('sha256', kService).update('aws4_request').digest();
        const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

        return `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
    });
}

/**
 * A helper function to interpolate a string.
 * interpolateString('Hello ${name} of ${age} years", {name: 'Tester', age: 234}) -> returns 'Hello Tester of age 234 years'
 *
 * @param optionalReplacers - Optional extra replacers (e.g. stable random/now) merged on top of replacers; avoids mutating the main replacers object.
 *
 * @remarks
 * Copied from https://stackoverflow.com/a/1408373/250880
 */
export function interpolateString(
    str: string,
    replacers: Record<string, any>,
    optionalReplacers?: Record<string, any>,
    onResolved?: (field: string) => void
): string {
    const effective = optionalReplacers ? { ...replacers, ...optionalReplacers } : replacers;

    str = replaceHmacSha1HexExpression(str, (inner) => interpolateString(inner, effective, undefined, onResolved));
    str = replaceHmacSha256HexExpression(str, (inner) => interpolateString(inner, effective, undefined, onResolved));
    str = replaceAwsSigV4Expression(str, (inner) => interpolateString(inner, effective, undefined, onResolved), effective);

    str = replaceBase64Expression(str, (inner) => interpolateString(inner, effective, undefined, onResolved));

    str = str.replace(/\${fingerprint\((.*?)\)}/g, (_, inner) => {
        const resolvedInner = interpolateString(inner, effective, undefined, onResolved);
        return getFingerprint(resolvedInner);
    });

    str = replaceSha256HexExpression(str, (inner) => interpolateString(inner, effective, undefined, onResolved));
    str = replaceSha256Base64Expression(str, (inner) => interpolateString(inner, effective, undefined, onResolved));
    str = replaceEd25519SignExpression(str, (inner) => interpolateString(inner, effective, undefined, onResolved));

    const interpolated = str.replace(/\${([^{}]*)}/g, (a, b) => {
        const nowValue = resolveNowExpression(b, effective);
        if (nowValue !== null) {
            onResolved?.('now');
            return nowValue;
        }
        if (b === 'random') {
            onResolved?.('random');
            return (effective['random'] as string | undefined) ?? crypto.randomUUID();
        }
        if (b.startsWith('base64(')) {
            return a;
        }
        if (b in effective && effective[b] != null) {
            onResolved?.(b);
            return `${effective[b]}`;
        }
        const r = resolveKey(b, effective);
        if (typeof r === 'string' || typeof r === 'number') {
            onResolved?.(b);
            return r as string;
        }
        return a;
    });

    return interpolated;
}
function resolveKey(key: string, replacers: Record<string, any>): any {
    if (key in replacers) {
        return replacers[key];
    }

    const keys = key.split('.');
    let value = replacers;

    for (const part of keys) {
        if (value && part in value) {
            value = value[part];
        } else {
            return undefined;
        }
    }

    return value;
}
export function interpolateStringFromObject(str: string, replacers: Record<string, any>, onResolved?: (field: string) => void): string {
    str = replaceHmacSha1HexExpression(str, (inner) => interpolateStringFromObject(inner, replacers, onResolved));
    str = replaceHmacSha256HexExpression(str, (inner) => interpolateStringFromObject(inner, replacers, onResolved));
    str = replaceAwsSigV4Expression(str, (inner) => interpolateStringFromObject(inner, replacers, onResolved), replacers);
    str = replaceBase64Expression(str, (inner) => interpolateStringFromObject(inner, replacers, onResolved));
    str = replaceSha256HexExpression(str, (inner) => interpolateString(inner, replacers, undefined, onResolved));
    str = replaceSha256Base64Expression(str, (inner) => interpolateStringFromObject(inner, replacers, onResolved));
    str = replaceEd25519SignExpression(str, (inner) => interpolateStringFromObject(inner, replacers, onResolved));

    if (str.includes('||')) {
        const [left, right = ''] = str.split('||').map((part) => part.trim());

        if (left) {
            const interpolated = interpolateStringFromObject(left, replacers, onResolved);
            if (interpolated && interpolated !== left) return interpolated;
        }

        return right ? interpolateStringFromObject(right, replacers, onResolved) : '';
    }

    const interpolated = str.replace(/\${([^{}]*)}/g, (a, b) => {
        const nowValue = resolveNowExpression(b, replacers);
        if (nowValue !== null) {
            onResolved?.('now');
            return nowValue;
        }
        if (b === 'random') {
            onResolved?.('random');
            return (replacers['random'] as string | undefined) ?? crypto.randomUUID();
        }
        if (b === 'endpoint') {
            onResolved?.('endpoint');
            return (replacers['endpoint'] as string | undefined) ?? '';
        }
        // try dot-notation path first, fall back to a flat key lookup
        // for callers that pass top-level keys containing literal dots in their name.
        const r =
            b
                .split('.')
                .reduce((o: Record<string, any> | undefined, i: string) => (o != null ? o[i] : undefined), replacers as Record<string, any> | undefined) ??
            replacers[b];
        if (typeof r === 'string' || typeof r === 'number') {
            onResolved?.(b);
            return r as string;
        }
        return a;
    });
    return interpolated;
}

export function interpolateObjectValues(obj: Record<string, string | undefined>, connectionConfig: Record<string, any>): Record<string, string | undefined> {
    const interpolated: Record<string, string | undefined> = {};
    for (const [key, value] of Object.entries(obj)) {
        if (typeof value === 'string') {
            interpolated[key] = interpolateStringFromObject(value, { connectionConfig });
        } else {
            interpolated[key] = value;
        }
    }
    return interpolated;
}

export function interpolateObject(obj: Record<string, any>, dynamicValues: Record<string, any>, optionalReplacers?: Record<string, any>): Record<string, any> {
    const effective = optionalReplacers ? { ...dynamicValues, ...optionalReplacers } : dynamicValues;
    const interpolated: Record<string, any> = {};

    for (const [key, value] of Object.entries(obj)) {
        if (typeof value === 'string') {
            interpolated[key] = interpolateString(value, effective);
        } else if (typeof value === 'object' && value !== null) {
            interpolated[key] = interpolateObject(value, effective);
        } else {
            interpolated[key] = value;
        }
    }

    return interpolated;
}

export function getStableInterpolationReplacers(values: string[]): Record<string, string> {
    const has = (pattern: string) => values.some((v) => v.includes(pattern));
    const now = new Date();

    return {
        ...(has('${random}') && { random: crypto.randomUUID() }),
        ...((has('${now}') || has('${now:') || has('${awsSigV4(')) && { now: now.toISOString() })
    };
}

export function stripCredential(obj: any): any {
    if (typeof obj === 'string') {
        return obj.replace(/credentials\./g, '');
    } else if (typeof obj === 'object' && obj !== null) {
        const strippedObject: any = {};
        for (const [key, value] of Object.entries(obj)) {
            strippedObject[key] = stripCredential(value);
        }
        return strippedObject;
    }
    return obj;
}

export function stripStepResponse(obj: any): any {
    if (typeof obj === 'string') {
        return obj.replace(/step\d+\./g, '');
    } else if (typeof obj === 'object' && obj !== null) {
        const strippedObject: any = {};
        for (const [key, value] of Object.entries(obj)) {
            strippedObject[key] = stripStepResponse(value);
        }
        return strippedObject;
    }
    return obj;
}

export function extractStepNumber(str: string): number | null {
    const match = str.match(/\${step(\d+)\..*?}/);

    if (match && match[1]) {
        const stepNumber = parseInt(match[1], 10);
        return stepNumber;
    }

    return null;
}

export function getStepResponse(stepNumber: number, stepResponses: any[]): Record<string, any> {
    if (stepResponses && stepResponses.length > stepNumber - 1 && stepResponses[stepNumber - 1]) {
        return stepResponses[stepNumber - 1];
    }
    return {};
}

export function extractValueByPath(obj: Record<string, any>, path: string): any {
    return get(obj, path);
}

export function connectionCopyWithParsedConnectionConfig(connection: Pick<DBConnection, 'connection_config'>) {
    const connectionCopy = Object.assign({}, connection);

    const rawConfig: Record<string, string> = connectionCopy.connection_config;

    if (!rawConfig || Object.keys(rawConfig).length === 0) {
        return connectionCopy;
    }

    const parsedConfig: Record<string, string> = {};

    Object.keys(rawConfig).forEach(function (key) {
        const newKey = key.replace('connectionConfig.', '');
        const value = rawConfig[key];

        if (newKey && value) {
            parsedConfig[newKey] = value;
        }
    });

    connectionCopy.connection_config = parsedConfig;
    return connectionCopy;
}

export function interpolateProxyUrlParts(proxyUrlPart: string | undefined): string | undefined {
    // Maps the format that is used in providers.yaml (inherited from oauth), to the format of the Connection model.
    return proxyUrlPart ? proxyUrlPart.replace(/connectionConfig/g, 'connection_config') : proxyUrlPart;
}

export function interpolateIfNeeded(str: string, replacers: Record<string, any>, onResolved?: (field: string) => void) {
    if (str.includes('${')) {
        if (str.includes('||')) {
            const parts = str.split('||').map((part) => part.trim());
            const left = parts[0] ? interpolateStringFromObject(parts[0], replacers, onResolved) : undefined;

            if (left && left !== parts[0]) {
                return left;
            }

            return parts[1] ? interpolateStringFromObject(parts[1], replacers, onResolved) : '';
        }

        return interpolateStringFromObject(str, replacers, onResolved);
    }

    return str;
}

// Connection config keys a client is not allowed to supply: they are privileged and only set by the backend.
const CLIENT_FORBIDDEN_CONNECTION_CONFIG_KEYS = new Set([
    // `webhook_url` routes a connection's webhooks, so it is only honored from trusted actors (connect session, public API, dashboard).
    'webhook_url'
]);

export function getConnectionConfig(queryParams: any): Record<string, string> {
    const arr = Object.entries(queryParams).filter(([k, v]) => typeof v === 'string' && !CLIENT_FORBIDDEN_CONNECTION_CONFIG_KEYS.has(k));
    return Object.fromEntries(arr) as Record<string, string>;
}

export function encodeParameters(params: Record<string, any>): Record<string, string> {
    return Object.fromEntries(Object.entries(params).map(([key, value]) => [key, encodeURIComponent(String(value))]));
}

/**
 * A helper function to extract the additional connection metadata returned from the Provider in the webhook and token response.
 * It can parse booleans or strings only
 */
export function getConnectionMetadata(
    params: any,
    provider: Provider,
    metadataField: 'webhook_response_metadata' | 'token_response_metadata'
): Record<string, any> {
    if (!params || !provider[metadataField]) {
        return {};
    }

    const whitelistedKeys = provider[metadataField];

    const getValueFromDotNotation = (obj: any, key: string): any => {
        return key.split('.').reduce((o, k) => (o && o[k] !== undefined ? o[k] : undefined), obj);
    };

    // Filter out non-strings, non-booleans & non-whitelisted keys.
    const arr = Object.entries(params).filter(([k, v]) => {
        const isStringValueOrBoolean = typeof v === 'string' || typeof v === 'boolean';
        if (isStringValueOrBoolean && whitelistedKeys.includes(k)) {
            return true;
        }
        // Check for dot notation keys
        const dotNotationValue = getValueFromDotNotation(params, k);
        return isStringValueOrBoolean && whitelistedKeys.includes(dotNotationValue);
    });

    // Add support for dot notation keys
    const dotNotationArr = whitelistedKeys
        .map((key) => {
            const value = getValueFromDotNotation(params, key);
            const isStringValueOrBoolean = typeof value === 'string' || typeof value === 'boolean';
            return isStringValueOrBoolean ? [key, value] : null;
        })
        .filter(Boolean);

    const combinedArr: [string, any][] = [...arr, ...dotNotationArr].filter((item) => item !== null) as [string, any][];

    return combinedArr.length > 0 ? (Object.fromEntries(combinedArr) as Record<string, any>) : {};
}

/**
 * Encodes a value for interpolation into a URL template. Everything that could end the host or start a path,
 * query, fragment or userinfo is encoded. ':' is kept so a value can still carry a port (`host:8443`).
 */
function encodeUrlParameters(params: Record<string, unknown>): Record<string, string> {
    return Object.fromEntries(Object.entries(params).map(([key, value]) => [key, encodeURIComponent(String(value)).replace(/%3A/gi, ':')]));
}

/**
 * Keys whose placeholder starts a URL alternative (`${connectionConfig.accounts-server}/oauth/v2/token`).
 * Their value is a whole URL by design, so it is inserted as is; the provider's `allowed_hosts` restricts it.
 */
function getLeadingUrlKeys(template: string): Set<string> {
    const keys = new Set<string>();
    for (const segment of template.split('||')) {
        const match = segment.trim().match(/^\$\{([^{}]+)\}/);
        if (match?.[1]) {
            keys.add(match[1]);
        }
    }
    return keys;
}

/**
 * Encodes a value that fills a URL's whole host, keeping the slashes of a path after the host.
 * A scheme (`https://sellercentral.amazon.com`) and trailing slashes are dropped, since the template supplies both.
 * A value that starts with `/` or contains `//` isn't a host and path, so it stays fully encoded and the URL fails.
 */
function encodeWholeHostValue(value: string): string {
    const hostAndPath = value.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    const encoded = encodeUrlParameters({ value: hostAndPath })['value'] as string;
    if (hostAndPath.startsWith('/') || hostAndPath.includes('//')) {
        return encoded;
    }
    return encoded.replace(/%2F/gi, '/');
}

/**
 * Keys whose every placeholder is the URL's whole host (`https://${connectionConfig.domain}/Login`).
 * The value already decides the host there, so it may also carry a path (`my-server.com:50000/b1s/v1`).
 */
function getWholeHostKeys(template: string): Set<string> {
    const keys = new Set<string>();
    const partial = new Set<string>();
    for (const match of template.matchAll(/\$\{([^{}]+)\}/g)) {
        const key = match[1];
        if (!key) {
            continue;
        }
        const before = template.slice(0, match.index);
        const after = template.slice(match.index + match[0].length);
        if (before.endsWith('://') && /^(?:[/?#\s]|\|\||$)/.test(after)) {
            keys.add(key);
        } else {
            partial.add(key);
        }
    }
    return new Set([...keys].filter((key) => !partial.has(key)));
}

export function makeUrl(template: string, config: Record<string, any>, skipEncodeKeys: string[] = []): URL {
    const cleanTemplate = template.replace(/connectionConfig\./g, '').replace(/credentials\./g, '');
    let encodedParams: Record<string, unknown> = config;
    if (!skipEncodeKeys.includes('base_url')) {
        encodedParams = encodeUrlParameters(config);
        for (const key of getWholeHostKeys(cleanTemplate)) {
            if (key in config) {
                encodedParams[key] = encodeWholeHostValue(String(config[key]));
            }
        }
        for (const key of getLeadingUrlKeys(cleanTemplate)) {
            if (key in config) {
                encodedParams[key] = config[key] as unknown;
            }
        }
    }
    const interpolatedUrl = interpolateStringFromObject(cleanTemplate, removeEmptyValues(encodedParams));

    if (interpolatedUrl.includes('${')) {
        throw new Error(`Failed to interpolate URL template: ${template}. Missing config parameters.`);
    }

    try {
        return new URL(interpolatedUrl);
    } catch {
        // Decoding undoes the encoding above and lets a value rewrite the URL's host, so it only happens under NANGO_URL_INTERPOLATION=legacy.
        const decodedUrl = parseDecodedUrl(interpolatedUrl);
        if (decodedUrl) {
            if (envs.NANGO_URL_INTERPOLATION === 'legacy') {
                return decodedUrl;
            }
            urlLogger.warning('URL template produced an invalid URL that NANGO_URL_INTERPOLATION=legacy would accept', { template });
        }
        throw new Error(`Invalid URL after interpolation: ${interpolatedUrl}. Template: ${template}`);
    }
}

function parseDecodedUrl(url: string): URL | null {
    try {
        return new URL(decodeURIComponent(url));
    } catch {
        return null;
    }
}

export function formatPem(
    pem: string,
    type: 'CERTIFICATE' | 'PRIVATE KEY' | 'ENCRYPTED PRIVATE KEY' | 'PUBLIC KEY' | 'RSA PRIVATE KEY' | 'EC PRIVATE KEY'
): string {
    if (!pem || typeof pem !== 'string') {
        throw new Error('Invalid PEM input: must be a non-empty string');
    }

    const withRealNewlines = pem.includes('\\n') ? pem.replace(/\\n/g, '\n') : pem;

    const normalized = withRealNewlines
        .replace(/\r\n/g, '\n')
        .replace(/^\s+|\s+$/g, '')
        .replace(/-----(BEGIN|END) [^-]+-----/g, '')
        .replace(/\s+/g, '');

    if (!normalized) {
        throw new Error('PEM content is empty after normalization');
    }

    if (!/^[a-zA-Z0-9+/=]+$/.test(normalized)) {
        throw new Error('PEM contains invalid characters (must be base64)');
    }

    const chunked = normalized.match(/.{1,64}/g);
    if (!chunked) {
        throw new Error('Failed to chunk PEM content');
    }

    return `-----BEGIN ${type}-----\n${chunked.join('\n')}\n-----END ${type}-----\n`;
}

export function decryptPrivateKey(privateKeyPEM: string, passphrase: string): string {
    if (!/-----BEGIN ENCRYPTED PRIVATE KEY-----/.test(privateKeyPEM.replace(/\\n/g, '\n'))) {
        return privateKeyPEM;
    }

    const key = formatPem(privateKeyPEM, 'ENCRYPTED PRIVATE KEY');

    try {
        const keyObj = createPrivateKey({
            key,
            format: 'pem',
            passphrase
        });
        return keyObj.export({ type: 'pkcs8', format: 'pem' }).toString();
    } catch (err) {
        throw new Error('Failed to decrypt the private key, check that the passphrase is correct', { cause: err });
    }
}

function getFingerprint(privateKeyPEM: string): string {
    const privateKeyObj = createPrivateKey({
        key: formatPem(privateKeyPEM, 'PRIVATE KEY'),
        format: 'pem'
    });

    const publicKeyObj = createPublicKey(privateKeyObj);
    const publicKeyDER = publicKeyObj.export({ type: 'spki', format: 'der' });

    const hash = crypto.createHash('sha256').update(publicKeyDER).digest('base64');

    return `SHA256:${hash}`;
}

function removeEmptyValues(obj: Record<string, any>): Record<string, any> {
    const cleaned: Record<string, any> = {};
    for (const [key, value] of Object.entries(obj)) {
        if (value !== '' && value !== undefined && value !== null) {
            cleaned[key] = typeof value === 'object' && !Array.isArray(value) ? removeEmptyValues(value) : value;
        }
    }
    return cleaned;
}
function formatDayjs(d: dayjs.Dayjs, format: string): string {
    if (format === 'X') return String(d.unix());
    if (format === 'x') return String(d.valueOf());
    return d.format(format);
}

function resolveNowExpression(expression: string, replacers: Record<string, any>): string | null {
    if (expression === 'now') {
        const isoNow = replacers['now'] as string | undefined;
        return isoNow ?? new Date().toISOString();
    }

    // `${now+7:days:YYYY-MM-DD}` -> now offset by the amount/unit, formatted.
    const offsetMatch = expression.match(/^now([+-]\d+):([a-zA-Z]+):(.+)$/);
    if (offsetMatch) {
        const [, amount, unit, format] = offsetMatch;
        return formatDayjs(dayjs.utc(getNowDate(replacers)).add(Number(amount), unit as dayjs.ManipulateType), format as string);
    }

    const formatMatch = expression.match(/^now:(.+)$/);
    if (formatMatch) {
        const format = formatMatch[1];
        return format ? formatDayjs(dayjs.utc(getNowDate(replacers)), format) : null;
    }

    return null;
}

function getNowDate(replacers: Record<string, any>): Date {
    const isoNow = replacers['now'] as string | undefined;
    return isoNow ? new Date(isoNow) : new Date();
}

const __dirname = dirname();
const basePath = process.env['NANGO_INTEGRATIONS_FULL_PATH'] || path.resolve(__dirname, `../nango-integrations`);

export function resolveLocalFileName({
    syncName,
    providerConfigKey,
    scriptType
}: {
    syncName: string;
    providerConfigKey: string;
    scriptType?: NangoProps['scriptType'] | undefined;
}): string {
    if (scriptType === 'function') {
        return `${syncName}.js`;
    }
    return `${syncName}-${providerConfigKey}.js`;
}

export function resolveLocalFilePath({
    fileName,
    providerConfigKey,
    scriptType
}: {
    fileName: string;
    providerConfigKey?: string | undefined;
    scriptType?: NangoProps['scriptType'] | undefined;
}): string {
    if (scriptType === 'function') {
        if (!providerConfigKey) {
            throw new Error('providerConfigKey is required to resolve a local function path');
        }
        return path.resolve(basePath, providerConfigKey, 'functions', fileName);
    }
    return path.resolve(basePath, fileName);
}
