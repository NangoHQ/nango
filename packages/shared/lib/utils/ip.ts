import { isIP } from 'node:net';

/**
 * Returns the IPv4 address behind an IPv4-mapped IPv6 address, in whatever way it is written,
 * and any other address unchanged. Postgres does not match a mapped address against an IPv4 range.
 */
export function unmapIpv4(ip: string): string {
    if (isIP(ip) !== 6 || !URL.canParse(`http://[${ip}]`)) {
        return ip;
    }
    const mapped = /^\[::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})\]$/.exec(new URL(`http://[${ip}]`).hostname);
    if (!mapped) {
        return ip;
    }
    const high = parseInt(mapped[1]!, 16);
    const low = parseInt(mapped[2]!, 16);
    return [high >> 8, high & 0xff, low >> 8, low & 0xff].join('.');
}
