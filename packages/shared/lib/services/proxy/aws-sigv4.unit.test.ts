import { describe, expect, it } from 'vitest';

import { signAwsSigV4Request } from './aws-sigv4.js';

import type { AwsSigV4Credentials } from '@nangohq/types';

const baseCredentials: AwsSigV4Credentials = {
    type: 'AWS_SIGV4',
    raw: {},
    role_arn: 'arn:aws:iam::123456789012:role/TestRole',
    region: 'us-east-1',
    service: 'execute-api',
    access_key_id: 'AKIDEXAMPLE',
    secret_access_key: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',
    session_token: 'session-token'
};

describe('signAwsSigV4Request', () => {
    it('signs GET requests with canonical query params and headers', () => {
        const signed = signAwsSigV4Request({
            url: 'https://example.amazonaws.com/test/resource?baz=qux&foo=bar&baz=aaa',
            method: 'GET',
            headers: { 'content-type': 'application/json' },
            credentials: baseCredentials,
            now: new Date('2025-01-02T03:04:05.000Z')
        });

        expect(signed['authorization']).toBe(
            'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20250102/us-east-1/execute-api/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date;x-amz-security-token, Signature=3b3a97589b9cd7d1b94293d46a558de6801f06a65442669291c0b6e2126c2550'
        );
        expect(signed['host']).toBe('example.amazonaws.com');
        expect(signed['x-amz-date']).toBe('20250102T030405Z');
        expect(signed['x-amz-content-sha256']).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    });

    it('uses UNSIGNED-PAYLOAD for S3 when body is empty', () => {
        const signed = signAwsSigV4Request({
            url: 'https://s3.us-west-2.amazonaws.com/example-bucket/object',
            method: 'GET',
            headers: {},
            credentials: {
                ...baseCredentials,
                region: 'us-west-2',
                service: 's3'
            },
            now: new Date('2025-01-02T03:04:05.000Z')
        });

        expect(signed['x-amz-content-sha256']).toBe('UNSIGNED-PAYLOAD');
        expect(signed['authorization']).toContain('/us-west-2/s3/aws4_request');
    });

    it('hashes empty string for non-S3 services when body is empty', () => {
        const signed = signAwsSigV4Request({
            url: 'https://sts.us-east-1.amazonaws.com/?Action=GetCallerIdentity&Version=2011-06-15',
            method: 'GET',
            headers: {},
            credentials: {
                ...baseCredentials,
                service: 'sts'
            },
            now: new Date('2025-01-02T03:04:05.000Z')
        });

        expect(signed['x-amz-content-sha256']).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
        expect(signed['authorization']).toContain('/us-east-1/sts/aws4_request');
    });

    it('does not double-encode S3 paths containing percent-encoded sequences', () => {
        // S3 object keys can legitimately contain "/" as part of the key name (not a delimiter),
        // encoded as %2F in the URL. AWS SigV4 requires S3 canonical URIs to be encoded once,
        // so %2F must be preserved in the signature rather than re-encoded to %252F.
        const sharedArgs = {
            url: 'https://bucket.s3.amazonaws.com/key%2Fwith%2Fslashes',
            method: 'GET' as const,
            headers: {},
            now: new Date('2025-01-02T03:04:05.000Z')
        };

        const s3Signed = signAwsSigV4Request({
            ...sharedArgs,
            credentials: { ...baseCredentials, region: 'us-east-1', service: 's3' }
        });
        const nonS3Signed = signAwsSigV4Request({
            ...sharedArgs,
            credentials: { ...baseCredentials, region: 'us-east-1', service: 'execute-api' }
        });

        // S3 signs the path as-is (encoded once); a non-S3 service applies a second encoding pass.
        // The signatures must therefore differ — if they match, the S3 branch is double-encoding.
        expect(s3Signed['authorization']).not.toBe(nonS3Signed['authorization']);

        // Lock in the S3 signature so future regressions (e.g. reintroduced double-encoding) fail here.
        expect(s3Signed['authorization']).toBe(
            'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20250102/us-east-1/s3/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date;x-amz-security-token, Signature=a5dcabbbf8c402583c348e54fd45d043e2098148cdbdd57a3ff19b81216a9b72'
        );
    });

    it('encodes reserved characters in S3 object keys the way the AWS SDK signs them', () => {
        // URL.pathname keeps ( ) + = , ! as is, but S3 signs them percent-encoded. The expected signature
        // was generated with @smithy/signature-v4 for the path /reports/a%281%29%2Bb%3Dc%2Cd%21.txt.
        const expected =
            'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20250102/us-east-1/s3/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date;x-amz-security-token, Signature=6faa2ef6a77d540fc0eb01312012a4c56d3eca3d9ca8f86909f89ae627b1bbf6';
        const sign = (url: string) =>
            signAwsSigV4Request({
                url,
                method: 'GET',
                headers: {},
                credentials: { ...baseCredentials, region: 'us-east-1', service: 's3' },
                now: new Date('2025-01-02T03:04:05.000Z')
            });

        expect(sign('https://bucket.s3.amazonaws.com/reports/a(1)+b=c,d!.txt')['authorization']).toBe(expected);
        // A caller that already encoded the key gets the same signature: segments are not encoded twice.
        expect(sign('https://bucket.s3.amazonaws.com/reports/a%281%29%2Bb%3Dc%2Cd%21.txt')['authorization']).toBe(expected);
    });

    it('keeps a lone % in an S3 object key without throwing', () => {
        const signed = signAwsSigV4Request({
            url: 'https://bucket.s3.amazonaws.com/100%-done.txt',
            method: 'GET',
            headers: {},
            credentials: { ...baseCredentials, region: 'us-east-1', service: 's3' },
            now: new Date('2025-01-02T03:04:05.000Z')
        });

        expect(signed['authorization']).toMatch(/^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\/20250102\/us-east-1\/s3\/aws4_request, /);
    });
});
