import { describe, expect, it } from 'vitest';

import { unmapIpv4 } from './ip.js';

describe('unmapIpv4', () => {
    it('should return the IPv4 address behind every way of writing an IPv4-mapped address', () => {
        for (const ip of ['::ffff:203.0.113.7', '::FFFF:203.0.113.7', '::ffff:cb00:7107', '0:0:0:0:0:ffff:cb00:7107']) {
            expect(unmapIpv4(ip), ip).toBe('203.0.113.7');
        }
    });

    it('should return any other value unchanged', () => {
        for (const ip of ['203.0.113.7', '2001:db8::1', '::1', 'fe80::1%eth0', 'not-an-ip', '']) {
            expect(unmapIpv4(ip), ip).toBe(ip);
        }
    });
});
