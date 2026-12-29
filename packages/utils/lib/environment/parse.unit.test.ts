import { generateKeyPairSync } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { ENVS, parseEnvs } from './parse.js';

describe('parse', () => {
    it('should parse correctly', () => {
        const res = parseEnvs(ENVS.required({ NANGO_DATABASE_URL: true }), { NANGO_DATABASE_URL: 'http://example.com' });
        expect(res).toMatchObject({ NANGO_DATABASE_URL: 'http://example.com' });
    });

    it('should throw on error', () => {
        expect(() => {
            parseEnvs(ENVS.required({ NANGO_DATABASE_URL: true }), {});
        }).toThrowError();
    });

    it('should have some default', () => {
        const res = parseEnvs(ENVS, {});
        expect(res).toMatchObject({ NANGO_DB_SSL: false, NANGO_PERSIST_PORT: 3007, ORCHESTRATOR_THROTTLED_IMMEDIATE_PER_MIN: 0 });
    });

    it.each([undefined, '', '   '])('allows an unset or blank signup ad cookie name while disabled (%j)', (name) => {
        const res = parseEnvs(ENVS, { SIGNUP_AD_CONTEXT_COOKIE_NAME: name });
        expect(res.SIGNUP_AD_CONTEXT_ENABLED).toBe(false);
        expect(res.SIGNUP_AD_CONTEXT_COOKIE_NAME).toBeUndefined();
    });

    it.each([undefined, '', '   '])('requires a cookie name when signup ad context is enabled (%j)', (name) => {
        expect(() => parseEnvs(ENVS, { SIGNUP_AD_CONTEXT_ENABLED: 'true', SIGNUP_AD_CONTEXT_COOKIE_NAME: name })).toThrowError(
            /SIGNUP_AD_CONTEXT_COOKIE_NAME is required/
        );
    });

    it('accepts a custom signup ad cookie name when enabled', () => {
        const res = parseEnvs(ENVS, { SIGNUP_AD_CONTEXT_ENABLED: 'true', SIGNUP_AD_CONTEXT_COOKIE_NAME: 'nango_signup_ads_prod' });
        expect(res.SIGNUP_AD_CONTEXT_ENABLED).toBe(true);
        expect(res.SIGNUP_AD_CONTEXT_COOKIE_NAME).toBe('nango_signup_ads_prod');
    });

    it.each(['invalid;name', 'a'.repeat(65)])('rejects an invalid nonempty signup ad cookie name', (name) => {
        expect(() => parseEnvs(ENVS, { SIGNUP_AD_CONTEXT_COOKIE_NAME: name })).toThrowError(/SIGNUP_AD_CONTEXT_COOKIE_NAME/);
    });

    it('defaults the signing tokens to the admin key', () => {
        expect(parseEnvs(ENVS, { NANGO_ADMIN_KEY: 'admin' })).toMatchObject({
            NANGO_SESSION_SIGNING_TOKEN: 'admin',
            NANGO_PASSWORD_RESET_SIGNING_TOKEN: 'admin'
        });
    });

    it('prefers explicit signing tokens over the admin key', () => {
        const envs = { NANGO_ADMIN_KEY: 'admin', NANGO_SESSION_SIGNING_TOKEN: 'session', NANGO_PASSWORD_RESET_SIGNING_TOKEN: 'reset' };
        expect(parseEnvs(ENVS, envs)).toMatchObject(envs);
    });

    it.each([undefined, '', '   '])('leaves the signing tokens unset when nothing usable is configured (%j)', (value) => {
        const res = parseEnvs(ENVS, { NANGO_ADMIN_KEY: value, NANGO_SESSION_SIGNING_TOKEN: value, NANGO_PASSWORD_RESET_SIGNING_TOKEN: value });
        expect(res.NANGO_SESSION_SIGNING_TOKEN).toBeUndefined();
        expect(res.NANGO_PASSWORD_RESET_SIGNING_TOKEN).toBeUndefined();
    });

    it('parses the local Nango user id as a non-negative integer', () => {
        expect(parseEnvs(ENVS, { LOCAL_NANGO_USER_ID: '0' }).LOCAL_NANGO_USER_ID).toBe(0);
        expect(parseEnvs(ENVS, { LOCAL_NANGO_USER_ID: '1e2' }).LOCAL_NANGO_USER_ID).toBe(100);
        expect(() => parseEnvs(ENVS, { LOCAL_NANGO_USER_ID: '1.5' })).toThrowError(/LOCAL_NANGO_USER_ID/);
        expect(() => parseEnvs(ENVS, { LOCAL_NANGO_USER_ID: '-1' })).toThrowError(/LOCAL_NANGO_USER_ID/);
    });

    it('rejects an audit batch window the visibility timeout cannot cover', () => {
        // 30 s visibility leaves 10 s after the 20 s write, half of it for the delete: 5 s.
        expect(parseEnvs(ENVS, {}).NANGO_AUDIT_CONSUMER_BATCH_MAX_WAIT_MS).toBe(5000);
        expect(() => parseEnvs(ENVS, { NANGO_AUDIT_CONSUMER_BATCH_MAX_WAIT_MS: '5001' })).toThrowError(/NANGO_AUDIT_CONSUMER_BATCH_MAX_WAIT_MS/);
        expect(
            parseEnvs(ENVS, { NANGO_AUDIT_CONSUMER_BATCH_MAX_WAIT_MS: '10000', NANGO_AUDIT_CONSUMER_VISIBILITY_TIMEOUT_SECONDS: '60' })
                .NANGO_AUDIT_CONSUMER_BATCH_MAX_WAIT_MS
        ).toBe(10000);
    });

    it('parses the audit trail data-plane scopes', () => {
        expect(parseEnvs(ENVS, {}).FLAG_AUDIT_TRAIL_DATA_PLANE_SCOPES).toEqual(['read_credentials']);
        expect(parseEnvs(ENVS, { FLAG_AUDIT_TRAIL_DATA_PLANE_SCOPES: '' }).FLAG_AUDIT_TRAIL_DATA_PLANE_SCOPES).toEqual(['read_credentials']);
        expect(parseEnvs(ENVS, { FLAG_AUDIT_TRAIL_DATA_PLANE_SCOPES: 'all' }).FLAG_AUDIT_TRAIL_DATA_PLANE_SCOPES).toEqual(['read_credentials']);
        expect(parseEnvs(ENVS, { FLAG_AUDIT_TRAIL_DATA_PLANE_SCOPES: 'none' }).FLAG_AUDIT_TRAIL_DATA_PLANE_SCOPES).toEqual([]);
        expect(parseEnvs(ENVS, { FLAG_AUDIT_TRAIL_DATA_PLANE_SCOPES: ' read_credentials ' }).FLAG_AUDIT_TRAIL_DATA_PLANE_SCOPES).toEqual(['read_credentials']);
        expect(() => parseEnvs(ENVS, { FLAG_AUDIT_TRAIL_DATA_PLANE_SCOPES: 'read_records' })).toThrowError(/FLAG_AUDIT_TRAIL_DATA_PLANE_SCOPES/);
        expect(() => parseEnvs(ENVS, { FLAG_AUDIT_TRAIL_DATA_PLANE_SCOPES: 'none,read_credentials' })).toThrowError(/FLAG_AUDIT_TRAIL_DATA_PLANE_SCOPES/);
    });

    it('should parse the throttled immediate limit', () => {
        expect(parseEnvs(ENVS, { ORCHESTRATOR_THROTTLED_IMMEDIATE_PER_MIN: '123' }).ORCHESTRATOR_THROTTLED_IMMEDIATE_PER_MIN).toBe(123);
        // 0 disables throttling
        expect(parseEnvs(ENVS, { ORCHESTRATOR_THROTTLED_IMMEDIATE_PER_MIN: '0' }).ORCHESTRATOR_THROTTLED_IMMEDIATE_PER_MIN).toBe(0);
        expect(() => parseEnvs(ENVS, { ORCHESTRATOR_THROTTLED_IMMEDIATE_PER_MIN: '-1' })).toThrowError();
    });

    it('accepts the templates bucket settings unset or non-empty, and rejects empty or blank strings', () => {
        expect(parseEnvs(ENVS, {}).AWS_TEMPLATES_BUCKET_NAME).toBeUndefined();
        expect(parseEnvs(ENVS, { AWS_TEMPLATES_BUCKET_NAME: 'templates', AWS_TEMPLATES_REGION: 'us-west-2' })).toMatchObject({
            AWS_TEMPLATES_BUCKET_NAME: 'templates',
            AWS_TEMPLATES_REGION: 'us-west-2'
        });
        expect(() => parseEnvs(ENVS, { AWS_TEMPLATES_BUCKET_NAME: '' })).toThrowError(/AWS_TEMPLATES_BUCKET_NAME/);
        expect(() => parseEnvs(ENVS, { AWS_TEMPLATES_REGION: '' })).toThrowError(/AWS_TEMPLATES_REGION/);
        expect(() => parseEnvs(ENVS, { AWS_TEMPLATES_BUCKET_NAME: '  ' })).toThrowError(/AWS_TEMPLATES_BUCKET_NAME/);
        expect(parseEnvs(ENVS, { AWS_TEMPLATES_BUCKET_NAME: ' templates ' }).AWS_TEMPLATES_BUCKET_NAME).toBe('templates');
    });

    it('rejects NANGO_INTERNAL_AUTH_REQUIRED=1', () => {
        expect(() => parseEnvs(ENVS, { NANGO_INTERNAL_AUTH_REQUIRED: '1' })).toThrowError(/NANGO_INTERNAL_AUTH_REQUIRED/);
    });

    it('defaults NANGO_INTERNAL_AUTH_REQUIRED to false', () => {
        const res = parseEnvs(ENVS, {});
        expect(res.NANGO_INTERNAL_AUTH_REQUIRED).toBe(false);
        expect(res.NANGO_INTERNAL_AUTH_OMIT_SECRET_KEY).toBe(false);
        expect(res.NANGO_INTERNAL_AUTH_TOKEN).toBeUndefined();
        expect(res.NANGO_INTERNAL_AUTH_SIGNING_KEY).toBeUndefined();
        expect(res).not.toHaveProperty('NANGO_INTERNAL_AUTH_TOKEN_FILE');
        expect(res.NANGO_INTERNAL_AUTH_RUNNER_NODE_TOKEN).toBeUndefined();
        expect(res.NANGO_INTERNAL_AUTH_RUNNER_PUBLIC_KEY).toBeUndefined();
        expect(res).not.toHaveProperty('NANGO_INTERNAL_AUTH_RUNNER_SERVICE_ACCOUNT');
        expect(res).not.toHaveProperty('NANGO_INTERNAL_AUTH_AUDIENCE');
        expect(res.NANGO_INTERNAL_AUTH_JOBS_PRIVATE_KEY).toBeUndefined();
        expect(res.NANGO_INTERNAL_AUTH_JOBS_PUBLIC_KEYS).toEqual([]);
        expect(res.NANGO_INTERNAL_AUTH_SERVER_PRIVATE_KEY).toBeUndefined();
        expect(res.NANGO_INTERNAL_AUTH_SERVER_PUBLIC_KEYS).toEqual([]);
    });

    it('rejects a jobs private key that is not paired with its public key', () => {
        const { privateKey, publicKey } = generateKeyPairSync('ed25519');
        const pem = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
        const raw = Buffer.from(publicKey.export({ format: 'der', type: 'spki' }))
            .subarray(12)
            .toString('base64url');
        expect(() => parseEnvs(ENVS, { NANGO_INTERNAL_AUTH_JOBS_PRIVATE_KEY: pem })).toThrowError(/NANGO_INTERNAL_AUTH_JOBS_KEY_ID/);
        expect(() =>
            parseEnvs(ENVS, {
                NANGO_INTERNAL_AUTH_JOBS_PRIVATE_KEY: pem,
                NANGO_INTERNAL_AUTH_JOBS_KEY_ID: 'jobs-2026-09',
                NANGO_INTERNAL_AUTH_JOBS_PUBLIC_KEYS: JSON.stringify([{ kid: 'other', publicKey: raw }])
            })
        ).toThrowError(/NANGO_INTERNAL_AUTH_JOBS_PUBLIC_KEYS/);
    });

    it('rejects internal auth public keys that are not a JSON array', () => {
        expect(() => parseEnvs(ENVS, { NANGO_INTERNAL_AUTH_JOBS_PUBLIC_KEYS: 'jobs-2026-09:not-json' })).toThrowError(/Invalid JSON/);
        expect(() =>
            parseEnvs(ENVS, {
                NANGO_INTERNAL_AUTH_JOBS_PUBLIC_KEYS: JSON.stringify({ kid: 'jobs-2026-09', publicKey: 'A'.repeat(43) })
            })
        ).toThrowError(/expected array/);
        expect(() =>
            parseEnvs(ENVS, {
                NANGO_INTERNAL_AUTH_JOBS_PUBLIC_KEYS: JSON.stringify([
                    { kid: 'jobs-2026-09', publicKey: 'A'.repeat(43) },
                    { kid: 'jobs-2026-09', publicKey: 'B'.repeat(43) }
                ])
            })
        ).toThrowError(/repeats kid jobs-2026-09/);
    });

    it('rejects __proto__ as an internal auth key id', () => {
        expect(() => parseEnvs(ENVS, { NANGO_INTERNAL_AUTH_JOBS_PUBLIC_KEYS: JSON.stringify([{ kid: '__proto__', publicKey: 'A'.repeat(43) }]) })).toThrowError(
            /NANGO_INTERNAL_AUTH_JOBS_PUBLIC_KEYS/
        );
    });

    it('rejects a jobs public key that does not match the private key', () => {
        const { privateKey } = generateKeyPairSync('ed25519');
        const { publicKey: otherPublicKey } = generateKeyPairSync('ed25519');
        const pem = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
        const otherRaw = Buffer.from(otherPublicKey.export({ format: 'der', type: 'spki' }))
            .subarray(12)
            .toString('base64url');
        expect(() =>
            parseEnvs(ENVS, {
                NANGO_INTERNAL_AUTH_JOBS_PRIVATE_KEY: pem,
                NANGO_INTERNAL_AUTH_JOBS_KEY_ID: 'jobs-2026-09',
                NANGO_INTERNAL_AUTH_JOBS_PUBLIC_KEYS: JSON.stringify([{ kid: 'jobs-2026-09', publicKey: otherRaw }])
            })
        ).toThrowError(/does not match/);
    });

    it('accepts a jobs key pair whose kid is in the public key list', () => {
        const { privateKey, publicKey } = generateKeyPairSync('ed25519');
        const pem = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
        const raw = Buffer.from(publicKey.export({ format: 'der', type: 'spki' }))
            .subarray(12)
            .toString('base64url');
        const res = parseEnvs(ENVS, {
            NANGO_INTERNAL_AUTH_JOBS_PRIVATE_KEY: pem,
            NANGO_INTERNAL_AUTH_JOBS_KEY_ID: 'jobs-2026-09',
            NANGO_INTERNAL_AUTH_JOBS_PUBLIC_KEYS: JSON.stringify([
                { kid: 'jobs-2026-09', publicKey: raw },
                { kid: 'jobs-2026-10', publicKey: raw }
            ])
        });
        expect(res.NANGO_INTERNAL_AUTH_JOBS_KEY_ID).toBe('jobs-2026-09');
        expect(res.NANGO_INTERNAL_AUTH_JOBS_PUBLIC_KEYS).toEqual([
            { kid: 'jobs-2026-09', publicKey: raw },
            { kid: 'jobs-2026-10', publicKey: raw }
        ]);
    });

    it('defaults NANGO_LOG_FUNCTION_INPUT to true and parses false', () => {
        expect(parseEnvs(ENVS, {}).NANGO_LOG_FUNCTION_INPUT).toBe(true);
        expect(parseEnvs(ENVS, { NANGO_LOG_FUNCTION_INPUT: 'false' }).NANGO_LOG_FUNCTION_INPUT).toBe(false);
        expect(parseEnvs(ENVS, { NANGO_LOG_FUNCTION_INPUT: 'true' }).NANGO_LOG_FUNCTION_INPUT).toBe(true);
    });

    it('defaults NANGO_LOG_FUNCTION_OUTPUT to true and parses false', () => {
        expect(parseEnvs(ENVS, {}).NANGO_LOG_FUNCTION_OUTPUT).toBe(true);
        expect(parseEnvs(ENVS, { NANGO_LOG_FUNCTION_OUTPUT: 'false' }).NANGO_LOG_FUNCTION_OUTPUT).toBe(false);
        expect(parseEnvs(ENVS, { NANGO_LOG_FUNCTION_OUTPUT: 'true' }).NANGO_LOG_FUNCTION_OUTPUT).toBe(true);
    });

    it('defaults NANGO_METRICS_INCLUDE_PROVIDER_CONFIG_KEY to false', () => {
        const res = parseEnvs(ENVS, {});
        expect(res.NANGO_METRICS_INCLUDE_PROVIDER_CONFIG_KEY).toBe(false);
    });

    it('parses NANGO_METRICS_INCLUDE_PROVIDER_CONFIG_KEY', () => {
        expect(parseEnvs(ENVS, { NANGO_METRICS_INCLUDE_PROVIDER_CONFIG_KEY: 'true' }).NANGO_METRICS_INCLUDE_PROVIDER_CONFIG_KEY).toBe(true);
        expect(parseEnvs(ENVS, { NANGO_METRICS_INCLUDE_PROVIDER_CONFIG_KEY: 'false' }).NANGO_METRICS_INCLUDE_PROVIDER_CONFIG_KEY).toBe(false);
    });

    it('defaults NANGO_METRICS_HIGH_CARDINALITY_DIMENSIONS to no overrides', () => {
        expect(parseEnvs(ENVS, {}).NANGO_METRICS_HIGH_CARDINALITY_DIMENSIONS).toEqual({});
        expect(parseEnvs(ENVS, { NANGO_METRICS_HIGH_CARDINALITY_DIMENSIONS: ' ' }).NANGO_METRICS_HIGH_CARDINALITY_DIMENSIONS).toEqual({});
    });

    it('parses NANGO_METRICS_HIGH_CARDINALITY_DIMENSIONS', () => {
        const res = parseEnvs(ENVS, { NANGO_METRICS_HIGH_CARDINALITY_DIMENSIONS: '{"environmentId": true, "accountId": false}' });
        expect(res.NANGO_METRICS_HIGH_CARDINALITY_DIMENSIONS).toEqual({ environmentId: true, accountId: false });
    });

    it.each(['not json', '["environmentId"]', '{"environmentId": "true"}', '{"": true}'])('rejects NANGO_METRICS_HIGH_CARDINALITY_DIMENSIONS=%s', (value) => {
        expect(() => parseEnvs(ENVS, { NANGO_METRICS_HIGH_CARDINALITY_DIMENSIONS: value })).toThrow();
    });

    it('should parse the management MCP server URL', () => {
        const res = parseEnvs(ENVS, { NANGO_MANAGEMENT_MCP_SERVER_URL: 'https://mcp-development.nango.dev' });
        expect(res.NANGO_MANAGEMENT_MCP_SERVER_URL).toBe('https://mcp-development.nango.dev');
    });

    it('should parse the OpenAI Apps challenge token', () => {
        const res = parseEnvs(ENVS, { NANGO_OPENAI_APPS_CHALLENGE_TOKEN: 'challenge-token' });
        expect(res.NANGO_OPENAI_APPS_CHALLENGE_TOKEN).toBe('challenge-token');
    });

    it('parses OAuth server settings', () => {
        const res = parseEnvs(ENVS, {
            NANGO_OAUTH_SERVER_BASE_URL: 'https://api.example.com',
            NANGO_OAUTH_SERVER_COOKIE_KEYS: '["first","second"]',
            NANGO_OAUTH_SERVER_JWKS: '{"keys":[]}'
        });
        expect(res).toMatchObject({
            NANGO_OAUTH_SERVER_BASE_URL: 'https://api.example.com'
        });
    });

    it('should accept `/` as NANGO_DASHBOARD_API_URL', () => {
        const res = parseEnvs(ENVS, { NANGO_DASHBOARD_API_URL: '/' });
        expect(res.NANGO_DASHBOARD_API_URL).toBe('/');
    });

    it('should reject a path other than `/` for NANGO_DASHBOARD_API_URL', () => {
        expect(() => {
            parseEnvs(ENVS, { NANGO_DASHBOARD_API_URL: '/nango-api' });
        }).toThrow();
    });

    it('should parse the sandbox provider', () => {
        const res = parseEnvs(ENVS, { SANDBOX_PROVIDER: 'agentcore' });
        expect(res.SANDBOX_PROVIDER).toBe('agentcore');
    });

    it('should parse AgentCore sandbox settings', () => {
        const res = parseEnvs(ENVS, {
            AGENTCORE_RUNTIME_ARN: 'arn:aws:bedrock-agentcore:us-east-1:123456789012:runtime/nango-runtime',
            AGENTCORE_RUNTIME_QUALIFIER: 'dev'
        });
        expect(res.AGENTCORE_RUNTIME_ARN).toBe('arn:aws:bedrock-agentcore:us-east-1:123456789012:runtime/nango-runtime');
        expect(res.AGENTCORE_RUNTIME_QUALIFIER).toBe('dev');
    });

    it('should default the AgentCore runtime qualifier', () => {
        const res = parseEnvs(ENVS, {
            AGENTCORE_RUNTIME_ARN: 'arn:aws:bedrock-agentcore:us-east-1:123456789012:runtime/nango-runtime'
        });
        expect(res.AGENTCORE_RUNTIME_QUALIFIER).toBe('DEFAULT');
    });

    it('should coerce boolean and number', () => {
        const res = parseEnvs(ENVS, { NANGO_DB_SSL: 'true', NANGO_LOGS_ENABLED: 'false', NANGO_PERSIST_PORT: '3008' });
        expect(res).toMatchObject({ NANGO_DB_SSL: true, NANGO_PERSIST_PORT: 3008, NANGO_LOGS_ENABLED: false, NANGO_CLOUD: false, NANGO_CACHE_ENV_KEYS: false });
    });

    it('should throw on invalid JSON', () => {
        expect(() => {
            parseEnvs(ENVS, { JOBS_PROCESSOR_CONFIG: 'invalid' });
        }).toThrow('Invalid JSON in JOBS_PROCESSOR_CONFIG');
    });

    it('should throw on invalid JSON in NANGO_PUBSUB_SNS_SQS_CONFIG', () => {
        expect(() => {
            parseEnvs(ENVS, { NANGO_PUBSUB_SNS_SQS_CONFIG: 'not-json' });
        }).toThrow('Invalid JSON in NANGO_PUBSUB_SNS_SQS_CONFIG');
    });

    it('should throw on invalid topicArns keys in NANGO_PUBSUB_SNS_SQS_CONFIG', () => {
        expect(() => {
            parseEnvs(ENVS, {
                NANGO_PUBSUB_SNS_SQS_CONFIG: JSON.stringify({
                    topicArns: { usage: 'arn:x', invalid: 'arn:y' },
                    queueUrls: {}
                })
            });
        }).toThrow();
    });

    it('should throw on invalid queueUrls keys in NANGO_PUBSUB_SNS_SQS_CONFIG', () => {
        expect(() => {
            parseEnvs(ENVS, {
                NANGO_PUBSUB_SNS_SQS_CONFIG: JSON.stringify({
                    topicArns: {},
                    queueUrls: { 'workers:usage': 'https://sqs.example/1', 'no-subject-segment': 'https://sqs.example/2' }
                })
            });
        }).toThrow();
    });

    it('should throw when queueUrls subject suffix is not a known pubsub subject', () => {
        expect(() => {
            parseEnvs(ENVS, {
                NANGO_PUBSUB_SNS_SQS_CONFIG: JSON.stringify({
                    topicArns: {},
                    queueUrls: { 'workers:other': 'https://sqs.example/1' }
                })
            });
        }).toThrow();
    });

    it('should parse valid NANGO_PUBSUB_SNS_SQS_CONFIG', () => {
        const topicArns = { usage: 'arn:aws:sns:us-east-1:123456789012:usage-events' };
        const queueUrls = { 'default:usage': 'https://sqs.us-east-1.amazonaws.com/123456789012/usage-queue' };
        const res = parseEnvs(ENVS, {
            NANGO_PUBSUB_SNS_SQS_CONFIG: JSON.stringify({ topicArns, queueUrls })
        });
        expect(res.NANGO_PUBSUB_SNS_SQS_CONFIG).toEqual({ topicArns, queueUrls });
    });

    it('should parse NANGO_PUBSUB_SNS_SQS_CONFIG with lambda_keep_warm subject', () => {
        const topicArns = { lambda_keep_warm: 'arn:aws:sns:us-east-1:123456789012:lambda-keep-warm' };
        const queueUrls = { 'jobs:lambda_keep_warm': 'https://sqs.us-east-1.amazonaws.com/123456789012/lambda-keep-warm-queue' };
        const res = parseEnvs(ENVS, {
            NANGO_PUBSUB_SNS_SQS_CONFIG: JSON.stringify({ topicArns, queueUrls })
        });
        expect(res.NANGO_PUBSUB_SNS_SQS_CONFIG).toEqual({ topicArns, queueUrls });
    });

    it('should throw on invalid SNS topic ARN value in NANGO_PUBSUB_SNS_SQS_CONFIG', () => {
        expect(() => {
            parseEnvs(ENVS, {
                NANGO_PUBSUB_SNS_SQS_CONFIG: JSON.stringify({
                    topicArns: { usage: 'arn:aws:sns:us-east-1:1234:too-short-account:topic' },
                    queueUrls: {}
                })
            });
        }).toThrow();
    });

    it('should throw on invalid queue URL value in NANGO_PUBSUB_SNS_SQS_CONFIG', () => {
        expect(() => {
            parseEnvs(ENVS, {
                NANGO_PUBSUB_SNS_SQS_CONFIG: JSON.stringify({
                    topicArns: {},
                    queueUrls: { 'default:usage': 'not-a-url' }
                })
            });
        }).toThrow();
    });

    it('should parse JOBS_PROCESSOR_CONFIG', () => {
        const res = parseEnvs(ENVS, {
            JOBS_PROCESSOR_CONFIG:
                '[{"groupKeyPattern":"sync","maxConcurrency":200},{"groupKeyPattern":"action","maxConcurrency":200},{"groupKeyPattern":"function","maxConcurrency":200},{"groupKeyPattern":"webhook","maxConcurrency":200},{"groupKeyPattern":"on-event","maxConcurrency":50}]'
        });
        expect(res).toMatchObject({
            JOBS_PROCESSOR_CONFIG: [
                { groupKeyPattern: 'sync', maxConcurrency: 200 },
                { groupKeyPattern: 'action', maxConcurrency: 200 },
                { groupKeyPattern: 'function', maxConcurrency: 200 },
                { groupKeyPattern: 'webhook', maxConcurrency: 200 },
                { groupKeyPattern: 'on-event', maxConcurrency: 50 }
            ]
        });
    });

    it('should default NANGO_OUTBOUND_URL_POLICY to undefined when unset', () => {
        const res = parseEnvs(ENVS, {});
        expect(res.NANGO_OUTBOUND_URL_POLICY).toBeUndefined();
    });

    it('should parse a valid NANGO_OUTBOUND_URL_POLICY', () => {
        const res = parseEnvs(ENVS, {
            NANGO_OUTBOUND_URL_POLICY: JSON.stringify({ mode: 'allowlist', allowlist: ['.hubspot.com'], blockPrivateIps: true, maxRedirects: 3 })
        });
        expect(res.NANGO_OUTBOUND_URL_POLICY).toEqual({ mode: 'allowlist', allowlist: ['.hubspot.com'], blockPrivateIps: true, maxRedirects: 3 });
    });

    it('should throw on invalid JSON in NANGO_OUTBOUND_URL_POLICY', () => {
        expect(() => {
            parseEnvs(ENVS, { NANGO_OUTBOUND_URL_POLICY: 'not-json' });
        }).toThrow('Invalid JSON in NANGO_OUTBOUND_URL_POLICY');
    });

    it('should throw on an invalid NANGO_OUTBOUND_URL_POLICY shape', () => {
        expect(() => {
            parseEnvs(ENVS, { NANGO_OUTBOUND_URL_POLICY: JSON.stringify({ mode: 'bogus' }) });
        }).toThrow();
    });

    it('should throw on unknown keys in NANGO_OUTBOUND_URL_POLICY (typos fail fast)', () => {
        expect(() => {
            // `blockPrivateIp` (missing trailing s) must not be silently dropped.
            parseEnvs(ENVS, { NANGO_OUTBOUND_URL_POLICY: JSON.stringify({ blockPrivateIp: false }) });
        }).toThrow();
    });

    it('should default NANGO_OUTBOUND_URL_POLICY_OAUTH to undefined when unset', () => {
        const res = parseEnvs(ENVS, {});
        expect(res.NANGO_OUTBOUND_URL_POLICY_OAUTH).toBeUndefined();
    });

    it('should parse a valid NANGO_OUTBOUND_URL_POLICY_OAUTH', () => {
        const res = parseEnvs(ENVS, {
            NANGO_OUTBOUND_URL_POLICY_OAUTH: JSON.stringify({ blockPrivateIps: true, maxRedirects: 2 })
        });
        expect(res.NANGO_OUTBOUND_URL_POLICY_OAUTH).toEqual({ blockPrivateIps: true, maxRedirects: 2 });
    });

    it('should throw on invalid JSON in NANGO_OUTBOUND_URL_POLICY_OAUTH', () => {
        expect(() => {
            parseEnvs(ENVS, { NANGO_OUTBOUND_URL_POLICY_OAUTH: 'not-json' });
        }).toThrow('Invalid JSON in NANGO_OUTBOUND_URL_POLICY_OAUTH');
    });

    it('should throw on an invalid NANGO_OUTBOUND_URL_POLICY_OAUTH shape', () => {
        expect(() => {
            parseEnvs(ENVS, { NANGO_OUTBOUND_URL_POLICY_OAUTH: JSON.stringify({ mode: 'bogus' }) });
        }).toThrow();
    });

    it('should default NANGO_OUTBOUND_URL_POLICY_MCP to undefined when unset', () => {
        const res = parseEnvs(ENVS, {});
        expect(res.NANGO_OUTBOUND_URL_POLICY_MCP).toBeUndefined();
    });

    it('should parse a valid NANGO_OUTBOUND_URL_POLICY_MCP', () => {
        const res = parseEnvs(ENVS, { NANGO_OUTBOUND_URL_POLICY_MCP: JSON.stringify({ blockPrivateIps: true }) });
        expect(res.NANGO_OUTBOUND_URL_POLICY_MCP).toEqual({ blockPrivateIps: true });
    });

    it('should throw on invalid JSON in NANGO_OUTBOUND_URL_POLICY_MCP', () => {
        expect(() => {
            parseEnvs(ENVS, { NANGO_OUTBOUND_URL_POLICY_MCP: 'not-json' });
        }).toThrow('Invalid JSON in NANGO_OUTBOUND_URL_POLICY_MCP');
    });

    it('should throw on unknown keys in NANGO_OUTBOUND_URL_POLICY_OAUTH (typos fail fast)', () => {
        expect(() => {
            parseEnvs(ENVS, { NANGO_OUTBOUND_URL_POLICY_OAUTH: JSON.stringify({ blockPrivateIp: false }) });
        }).toThrow();
    });

    it('should default RUNNER_EGRESS_NANGO_POD_SELECTOR to persist, jobs, and server', () => {
        const res = parseEnvs(ENVS, {});
        expect(res.RUNNER_EGRESS_NANGO_POD_SELECTOR).toEqual({
            matchExpressions: [{ key: 'app.kubernetes.io/component', operator: 'In', values: ['persist', 'jobs', 'server'] }]
        });
    });

    it('should parse a valid RUNNER_EGRESS_NANGO_POD_SELECTOR', () => {
        const selector = { matchLabels: { app: 'persist' } };
        const res = parseEnvs(ENVS, { RUNNER_EGRESS_NANGO_POD_SELECTOR: JSON.stringify(selector) });
        expect(res.RUNNER_EGRESS_NANGO_POD_SELECTOR).toEqual(selector);
    });

    it('should throw on an empty RUNNER_EGRESS_NANGO_POD_SELECTOR', () => {
        expect(() => {
            parseEnvs(ENVS, { RUNNER_EGRESS_NANGO_POD_SELECTOR: JSON.stringify({}) });
        }).toThrow(/empty selector is not allowed/);
    });

    it('should throw on invalid JSON in RUNNER_EGRESS_NANGO_POD_SELECTOR', () => {
        expect(() => {
            parseEnvs(ENVS, { RUNNER_EGRESS_NANGO_POD_SELECTOR: 'not-json' });
        }).toThrow('Invalid JSON in RUNNER_EGRESS_NANGO_POD_SELECTOR');
    });

    it('should parse Exists without values', () => {
        const selector = { matchExpressions: [{ key: 'app.kubernetes.io/component', operator: 'Exists' }] };
        const res = parseEnvs(ENVS, { RUNNER_EGRESS_NANGO_POD_SELECTOR: JSON.stringify(selector) });
        expect(res.RUNNER_EGRESS_NANGO_POD_SELECTOR).toEqual(selector);
    });

    it('should throw when In/NotIn is missing values', () => {
        expect(() => {
            parseEnvs(ENVS, {
                RUNNER_EGRESS_NANGO_POD_SELECTOR: JSON.stringify({
                    matchExpressions: [{ key: 'app.kubernetes.io/component', operator: 'In' }]
                })
            });
        }).toThrow(/require values for In\/NotIn/);
    });

    it('should throw when Exists/DoesNotExist includes values', () => {
        expect(() => {
            parseEnvs(ENVS, {
                RUNNER_EGRESS_NANGO_POD_SELECTOR: JSON.stringify({
                    matchExpressions: [{ key: 'app.kubernetes.io/component', operator: 'Exists', values: ['persist'] }]
                })
            });
        }).toThrow(/must omit values for Exists\/DoesNotExist/);
    });

    it('should throw on an empty label key in RUNNER_EGRESS_NANGO_POD_SELECTOR', () => {
        expect(() => {
            parseEnvs(ENVS, { RUNNER_EGRESS_NANGO_POD_SELECTOR: JSON.stringify({ matchLabels: { '': 'persist' } }) });
        }).toThrow(/invalid Kubernetes label key/);
    });

    it('should throw on a syntactically invalid label key in RUNNER_EGRESS_NANGO_POD_SELECTOR', () => {
        expect(() => {
            parseEnvs(ENVS, { RUNNER_EGRESS_NANGO_POD_SELECTOR: JSON.stringify({ matchLabels: { '-app': 'persist' } }) });
        }).toThrow(/invalid Kubernetes label key/);
    });

    it('should parse a label key whose DNS prefix segments are 63 characters', () => {
        const segment = 'a'.repeat(63);
        const selector = { matchLabels: { [`${segment}.io/app`]: 'persist' } };
        const res = parseEnvs(ENVS, { RUNNER_EGRESS_NANGO_POD_SELECTOR: JSON.stringify(selector) });
        expect(res.RUNNER_EGRESS_NANGO_POD_SELECTOR).toEqual(selector);
    });

    it('should throw when a label-key prefix has a DNS segment longer than 63 characters', () => {
        const segment = 'a'.repeat(64);
        expect(() => {
            parseEnvs(ENVS, { RUNNER_EGRESS_NANGO_POD_SELECTOR: JSON.stringify({ matchLabels: { [`${segment}.io/app`]: 'persist' } }) });
        }).toThrow(/invalid Kubernetes label key/);
    });

    it('should throw on a syntactically invalid label value in RUNNER_EGRESS_NANGO_POD_SELECTOR', () => {
        expect(() => {
            parseEnvs(ENVS, { RUNNER_EGRESS_NANGO_POD_SELECTOR: JSON.stringify({ matchLabels: { app: 'persist!' } }) });
        }).toThrow(/invalid Kubernetes label value/);
    });

    it('should throw on an invalid matchExpression key in RUNNER_EGRESS_NANGO_POD_SELECTOR', () => {
        expect(() => {
            parseEnvs(ENVS, {
                RUNNER_EGRESS_NANGO_POD_SELECTOR: JSON.stringify({
                    matchExpressions: [{ key: 'not a key', operator: 'In', values: ['persist'] }]
                })
            });
        }).toThrow(/invalid Kubernetes label key/);
    });

    it('should throw on an invalid matchExpression value in RUNNER_EGRESS_NANGO_POD_SELECTOR', () => {
        expect(() => {
            parseEnvs(ENVS, {
                RUNNER_EGRESS_NANGO_POD_SELECTOR: JSON.stringify({
                    matchExpressions: [{ key: 'app', operator: 'In', values: ['persist!'] }]
                })
            });
        }).toThrow(/invalid Kubernetes label value/);
    });

    it('should default AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS to every domain', () => {
        const res = parseEnvs(ENVS, {});
        expect(res.AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS).toEqual([]);
    });

    it('should parse a comma-separated AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS list', () => {
        const res = parseEnvs(ENVS, { AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS: ' Example.com, example.org,,example.com ' });
        expect(res.AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS).toEqual(['example.com', 'example.org']);
    });

    it('should treat a blank AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS as unset', () => {
        expect(parseEnvs(ENVS, { AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS: '  ' }).AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS).toEqual([]);
    });

    // Each is a domain no signup email can have, so listing it could never match.
    it.each([
        'admin@example.com',
        'https://example.com',
        '*.example.com',
        '.example.com',
        'example.com.',
        'example..com',
        '-example.com',
        'localhost',
        '1.2.3.4',
        'exa mple.com',
        'bücher.example'
    ])('should throw on %s in AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS', (value) => {
        expect(() => {
            parseEnvs(ENVS, { AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS: value });
        }).toThrow(/Invalid domain in AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS/);
    });

    it('should throw on an AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS with only separators, rather than allow every domain', () => {
        expect(() => {
            parseEnvs(ENVS, { AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS: ', ,' });
        }).toThrow(/AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS must include at least one domain/);
    });

    it('should accept an internationalized domain in its ASCII (punycode) form, as signup emails use it', () => {
        expect(parseEnvs(ENVS, { AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS: 'xn--bcher-kva.example' }).AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS).toEqual([
            'xn--bcher-kva.example'
        ]);
    });

    it('should default RUNNER_EGRESS_NANGO_PORTS to the jobs, persist, and server pod ports', () => {
        const res = parseEnvs(ENVS, {});
        expect(res.RUNNER_EGRESS_NANGO_PORTS).toEqual([3005, 3007, 8080]);
    });

    it('should parse a comma-separated RUNNER_EGRESS_NANGO_PORTS list', () => {
        const res = parseEnvs(ENVS, { RUNNER_EGRESS_NANGO_PORTS: '443, 80, 443' });
        expect(res.RUNNER_EGRESS_NANGO_PORTS).toEqual([80, 443]);
    });

    it('should throw on an empty RUNNER_EGRESS_NANGO_PORTS list', () => {
        expect(() => {
            parseEnvs(ENVS, { RUNNER_EGRESS_NANGO_PORTS: ',' });
        }).toThrow(/at least one port/);
    });

    it('should throw on an invalid port in RUNNER_EGRESS_NANGO_PORTS', () => {
        expect(() => {
            parseEnvs(ENVS, { RUNNER_EGRESS_NANGO_PORTS: '80,not-a-port' });
        }).toThrow('Invalid port in RUNNER_EGRESS_NANGO_PORTS');
    });

    it('should default RUNNER_EGRESS_DNS_CIDRS to none', () => {
        const res = parseEnvs(ENVS, {});
        expect(res.RUNNER_EGRESS_DNS_CIDRS).toEqual([]);
    });

    it('should parse a JSON array of RUNNER_EGRESS_DNS_CIDRS', () => {
        const res = parseEnvs(ENVS, { RUNNER_EGRESS_DNS_CIDRS: '["172.20.0.10/32", "fd00::a/128", "172.20.0.10/32"]' });
        expect(res.RUNNER_EGRESS_DNS_CIDRS).toEqual(['172.20.0.10/32', 'fd00::a/128']);
    });

    it('should throw on an invalid CIDR in RUNNER_EGRESS_DNS_CIDRS', () => {
        expect(() => {
            parseEnvs(ENVS, { RUNNER_EGRESS_DNS_CIDRS: '["172.20.0.10"]' });
        }).toThrow('RUNNER_EGRESS_DNS_CIDRS contains an invalid CIDR');
    });

    it('should throw when RUNNER_EGRESS_DNS_CIDRS is not a JSON array', () => {
        expect(() => {
            parseEnvs(ENVS, { RUNNER_EGRESS_DNS_CIDRS: '172.20.0.10/32' });
        }).toThrow('Invalid JSON in RUNNER_EGRESS_DNS_CIDRS');
        expect(() => {
            parseEnvs(ENVS, { RUNNER_EGRESS_DNS_CIDRS: '"172.20.0.10/32"' });
        }).toThrow('RUNNER_EGRESS_DNS_CIDRS must be a JSON array of CIDRs');
    });

    it('should default NANGO_LOGS_PROVIDER to elasticsearch', () => {
        const res = parseEnvs(ENVS, {});
        expect(res.NANGO_LOGS_PROVIDER).toBe('elasticsearch');
    });

    it('should accept ec-serverless as NANGO_LOGS_PROVIDER', () => {
        const res = parseEnvs(ENVS, { NANGO_LOGS_PROVIDER: 'ec-serverless' });
        expect(res.NANGO_LOGS_PROVIDER).toBe('ec-serverless');
    });

    it('should throw on an unknown NANGO_LOGS_PROVIDER', () => {
        expect(() => parseEnvs(ENVS, { NANGO_LOGS_PROVIDER: 'not-a-provider' })).toThrow();
    });

    it('should default NANGO_HOSTED_TELEMETRY_POSTGRES_RETENTION_DAYS to 90', () => {
        const res = parseEnvs(ENVS, {});
        expect(res.NANGO_HOSTED_TELEMETRY_POSTGRES_RETENTION_DAYS).toBe(90);
    });

    it('should refuse a NANGO_HOSTED_TELEMETRY_POSTGRES_RETENTION_DAYS below the 90-day floor', () => {
        expect(parseEnvs(ENVS, { NANGO_HOSTED_TELEMETRY_POSTGRES_RETENTION_DAYS: '90' }).NANGO_HOSTED_TELEMETRY_POSTGRES_RETENTION_DAYS).toBe(90);
        expect(() => parseEnvs(ENVS, { NANGO_HOSTED_TELEMETRY_POSTGRES_RETENTION_DAYS: '89' })).toThrow();
        expect(() => parseEnvs(ENVS, { NANGO_HOSTED_TELEMETRY_POSTGRES_RETENTION_DAYS: '0' })).toThrow();
    });

    it('should default NANGO_LOGS_ES_RETENTION_DAYS to 15', () => {
        const res = parseEnvs(ENVS, {});
        expect(res.NANGO_LOGS_ES_RETENTION_DAYS).toBe(15);
    });

    it('should coerce NANGO_LOGS_ES_RETENTION_DAYS from a numeric string', () => {
        const res = parseEnvs(ENVS, { NANGO_LOGS_ES_RETENTION_DAYS: '30' });
        expect(res.NANGO_LOGS_ES_RETENTION_DAYS).toBe(30);
    });

    it('should throw on a non-positive NANGO_LOGS_ES_RETENTION_DAYS', () => {
        expect(() => parseEnvs(ENVS, { NANGO_LOGS_ES_RETENTION_DAYS: '0' })).toThrow();
        expect(() => parseEnvs(ENVS, { NANGO_LOGS_ES_RETENTION_DAYS: '-5' })).toThrow();
    });

    it('should throw on a non-integer NANGO_LOGS_ES_RETENTION_DAYS', () => {
        expect(() => parseEnvs(ENVS, { NANGO_LOGS_ES_RETENTION_DAYS: '15.5' })).toThrow();
    });

    it('should throw on a non-numeric NANGO_LOGS_ES_RETENTION_DAYS', () => {
        expect(() => parseEnvs(ENVS, { NANGO_LOGS_ES_RETENTION_DAYS: 'abc' })).toThrow();
    });

    it('should default NANGO_PROXY_BASE_URL_OVERRIDE_ENABLED to true', () => {
        const res = parseEnvs(ENVS, {});
        expect(res.NANGO_PROXY_BASE_URL_OVERRIDE_ENABLED).toBe(true);
    });

    it('should parse NANGO_PROXY_BASE_URL_OVERRIDE_ENABLED false', () => {
        const res = parseEnvs(ENVS, { NANGO_PROXY_BASE_URL_OVERRIDE_ENABLED: 'false' });
        expect(res.NANGO_PROXY_BASE_URL_OVERRIDE_ENABLED).toBe(false);
    });

    it('should default NANGO_PROXY_BASE_URL_OVERRIDE_DENYLIST to secure defaults when unset', () => {
        const res = parseEnvs(ENVS, {});
        expect(res.NANGO_PROXY_BASE_URL_OVERRIDE_DENYLIST).toEqual([
            '169.254.169.254',
            'metadata.google.internal',
            'localhost',
            '127.0.0.1',
            '[::1]',
            '[::ffff:127.0.0.1]',
            '[::ffff:169.254.169.254]'
        ]);
    });

    it('should allow explicit opt-out of NANGO_PROXY_BASE_URL_OVERRIDE_DENYLIST', () => {
        const resEmpty = parseEnvs(ENVS, { NANGO_PROXY_BASE_URL_OVERRIDE_DENYLIST: '[]' });
        expect(resEmpty.NANGO_PROXY_BASE_URL_OVERRIDE_DENYLIST).toEqual([]);
        const resWhitespaceEmpty = parseEnvs(ENVS, { NANGO_PROXY_BASE_URL_OVERRIDE_DENYLIST: '[ ]' });
        expect(resWhitespaceEmpty.NANGO_PROXY_BASE_URL_OVERRIDE_DENYLIST).toEqual([]);
        const resBlank = parseEnvs(ENVS, { NANGO_PROXY_BASE_URL_OVERRIDE_DENYLIST: '' });
        expect(resBlank.NANGO_PROXY_BASE_URL_OVERRIDE_DENYLIST).toEqual([]);
    });

    it('should merge custom NANGO_PROXY_BASE_URL_OVERRIDE_DENYLIST entries with defaults', () => {
        const res = parseEnvs(ENVS, {
            NANGO_PROXY_BASE_URL_OVERRIDE_DENYLIST: JSON.stringify(['denylisted-proxy-test.invalid', ''])
        });
        expect(res.NANGO_PROXY_BASE_URL_OVERRIDE_DENYLIST).toEqual([
            '169.254.169.254',
            'metadata.google.internal',
            'localhost',
            '127.0.0.1',
            '[::1]',
            '[::ffff:127.0.0.1]',
            '[::ffff:169.254.169.254]',
            'denylisted-proxy-test.invalid'
        ]);
    });

    it('should throw on invalid NANGO_PROXY_BASE_URL_OVERRIDE_DENYLIST JSON', () => {
        expect(() => {
            parseEnvs(ENVS, { NANGO_PROXY_BASE_URL_OVERRIDE_DENYLIST: 'not-json' });
        }).toThrow('NANGO_PROXY_BASE_URL_OVERRIDE_DENYLIST');
    });

    it('should throw when NANGO_PROXY_BASE_URL_OVERRIDE_DENYLIST is not a string array', () => {
        expect(() => {
            parseEnvs(ENVS, { NANGO_PROXY_BASE_URL_OVERRIDE_DENYLIST: JSON.stringify([1, 2]) });
        }).toThrow('NANGO_PROXY_BASE_URL_OVERRIDE_DENYLIST');
    });

    describe('EMAIL_PROVIDER', () => {
        it('should leave EMAIL_PROVIDER undefined when unset, without requiring any provider env', () => {
            const res = parseEnvs(ENVS, {});
            expect(res.EMAIL_PROVIDER).toBeUndefined();
        });

        it('should reject an unknown provider', () => {
            expect(() => parseEnvs(ENVS, { EMAIL_PROVIDER: 'sendgrid' })).toThrow('EMAIL_PROVIDER');
        });

        const missingCases = [
            { provider: 'mailgun', missing: 'MAILGUN_API_KEY' },
            { provider: 'smtp', missing: 'SMTP_URL' },
            { provider: 'http', missing: 'EMAIL_HTTP_URL' },
            { provider: 'ses', missing: 'AWS_REGION' },
            { provider: 'ses', missing: 'EMAIL_SES_FROM' }
        ];
        for (const { provider, missing } of missingCases) {
            it(`should throw when EMAIL_PROVIDER=${provider} is set without ${missing}`, () => {
                expect(() => parseEnvs(ENVS, { EMAIL_PROVIDER: provider })).toThrow(`${missing} is required when EMAIL_PROVIDER=${provider}`);
            });
        }

        it('should default EMAIL_SES_TIMEOUT_MS to 10 seconds', () => {
            expect(parseEnvs(ENVS, {}).EMAIL_SES_TIMEOUT_MS).toBe(10_000);
        });

        it('should parse EMAIL_SES_TIMEOUT_MS and reject non-positive values', () => {
            expect(parseEnvs(ENVS, { EMAIL_SES_TIMEOUT_MS: '5000' }).EMAIL_SES_TIMEOUT_MS).toBe(5000);
            expect(() => parseEnvs(ENVS, { EMAIL_SES_TIMEOUT_MS: '0' })).toThrow('EMAIL_SES_TIMEOUT_MS');
        });

        it('should accept EMAIL_PROVIDER=ses with AWS_REGION and EMAIL_SES_FROM', () => {
            const res = parseEnvs(ENVS, { EMAIL_PROVIDER: 'ses', AWS_REGION: 'us-east-1', EMAIL_SES_FROM: 'noreply@example.com' });
            expect(res.EMAIL_PROVIDER).toBe('ses');
        });

        const unusedHttpCases = ['ses', 'smtp', 'mailgun', 'none'];
        for (const provider of unusedHttpCases) {
            it(`should ignore a half-configured HTTP provider when EMAIL_PROVIDER=${provider}`, () => {
                const res = parseEnvs(ENVS, {
                    EMAIL_PROVIDER: provider,
                    EMAIL_HTTP_URL: 'https://api.example.com/send',
                    AWS_REGION: 'us-east-1',
                    EMAIL_SES_FROM: 'noreply@example.com',
                    SMTP_URL: 'smtp://localhost',
                    MAILGUN_API_KEY: 'key'
                });
                expect(res.EMAIL_PROVIDER).toBe(provider);
            });
        }

        it('should still require EMAIL_HTTP_BODY when EMAIL_PROVIDER=http', () => {
            expect(() => parseEnvs(ENVS, { EMAIL_PROVIDER: 'http', EMAIL_HTTP_URL: 'https://api.example.com/send' })).toThrow(
                'EMAIL_HTTP_BODY is required when EMAIL_HTTP_URL is set'
            );
        });

        it('should accept EMAIL_PROVIDER=none without any provider env', () => {
            const res = parseEnvs(ENVS, { EMAIL_PROVIDER: 'none' });
            expect(res.EMAIL_PROVIDER).toBe('none');
        });
    });

    describe('EMAIL_HTTP_*', () => {
        const body = JSON.stringify({ from: '{{from}}', subject: '{{subject}}' });

        it('should leave EMAIL_HTTP_BODY undefined when unset', () => {
            const res = parseEnvs(ENVS, {});
            expect(res.EMAIL_HTTP_BODY).toBeUndefined();
        });

        it('should parse EMAIL_HTTP_BODY into an object', () => {
            const res = parseEnvs(ENVS, { EMAIL_HTTP_BODY: body });
            expect(res.EMAIL_HTTP_BODY).toEqual({ from: '{{from}}', subject: '{{subject}}' });
        });

        it('should throw on invalid JSON in EMAIL_HTTP_BODY', () => {
            expect(() => {
                parseEnvs(ENVS, { EMAIL_HTTP_BODY: 'not-json' });
            }).toThrow('Invalid JSON in EMAIL_HTTP_BODY');
        });

        it('should reject an EMAIL_HTTP_BODY that is valid JSON but not an object', () => {
            // A mail API takes a JSON object; an array or scalar would only fail at send time.
            expect(() => parseEnvs(ENVS, { EMAIL_HTTP_BODY: '[]' })).toThrow();
            expect(() => parseEnvs(ENVS, { EMAIL_HTTP_BODY: '"a string"' })).toThrow();
            expect(() => parseEnvs(ENVS, { EMAIL_HTTP_BODY: '3' })).toThrow();
        });

        it('should throw when EMAIL_HTTP_URL is set without EMAIL_HTTP_BODY', () => {
            expect(() => {
                parseEnvs(ENVS, { EMAIL_HTTP_URL: 'https://api.example.com/send' });
            }).toThrow('EMAIL_HTTP_BODY is required when EMAIL_HTTP_URL is set');
        });

        it('should throw when EMAIL_HTTP_BODY is blank alongside EMAIL_HTTP_URL', () => {
            expect(() => {
                parseEnvs(ENVS, { EMAIL_HTTP_URL: 'https://api.example.com/send', EMAIL_HTTP_BODY: '   ' });
            }).toThrow('EMAIL_HTTP_BODY is required when EMAIL_HTTP_URL is set');
        });

        it('should accept EMAIL_HTTP_URL together with EMAIL_HTTP_BODY', () => {
            const res = parseEnvs(ENVS, { EMAIL_HTTP_URL: 'https://api.example.com/send', EMAIL_HTTP_BODY: body });
            expect(res.EMAIL_HTTP_URL).toBe('https://api.example.com/send');
            expect(res.EMAIL_HTTP_BODY).toEqual({ from: '{{from}}', subject: '{{subject}}' });
        });

        it('should allow EMAIL_HTTP_BODY on its own, since it selects no provider', () => {
            const res = parseEnvs(ENVS, { EMAIL_HTTP_BODY: body });
            expect(res.EMAIL_HTTP_URL).toBeUndefined();
        });

        it('should default EMAIL_HTTP_TIMEOUT_MS to 10000', () => {
            const res = parseEnvs(ENVS, {});
            expect(res.EMAIL_HTTP_TIMEOUT_MS).toBe(10_000);
        });

        it('should accept a custom EMAIL_HTTP_TIMEOUT_MS', () => {
            const res = parseEnvs(ENVS, { EMAIL_HTTP_TIMEOUT_MS: '30000' });
            expect(res.EMAIL_HTTP_TIMEOUT_MS).toBe(30_000);
        });
    });

    describe('AUTH_SIGNUP_BLOCKED_EMAIL_DOMAINS', () => {
        it('should default to an empty list', () => {
            expect(parseEnvs(ENVS, {}).AUTH_SIGNUP_BLOCKED_EMAIL_DOMAINS).toStrictEqual([]);
        });

        it('should split, trim, lowercase and drop empty entries', () => {
            const res = parseEnvs(ENVS, { AUTH_SIGNUP_BLOCKED_EMAIL_DOMAINS: ' One.example ,,two.example, ' });
            expect(res.AUTH_SIGNUP_BLOCKED_EMAIL_DOMAINS).toStrictEqual(['one.example', 'two.example']);
        });

        it.each(['@one.example', 'https://one.example', '*.one.example', 'localhost', ', ,'])('should reject %s', (value) => {
            expect(() => parseEnvs(ENVS, { AUTH_SIGNUP_BLOCKED_EMAIL_DOMAINS: value })).toThrow();
        });
    });

    describe('WEBHOOK_INGRESS_USE_DISPATCH_QUEUE', () => {
        it('should default to false', () => {
            const res = parseEnvs(ENVS, {});
            expect(res.WEBHOOK_INGRESS_USE_DISPATCH_QUEUE).toBe(false);
        });

        it('should coerce "true"/"false" strings', () => {
            expect(parseEnvs(ENVS, { WEBHOOK_INGRESS_USE_DISPATCH_QUEUE: 'true' }).WEBHOOK_INGRESS_USE_DISPATCH_QUEUE).toBe(true);
            expect(parseEnvs(ENVS, { WEBHOOK_INGRESS_USE_DISPATCH_QUEUE: 'false' }).WEBHOOK_INGRESS_USE_DISPATCH_QUEUE).toBe(false);
        });
    });

    describe('NANGO_WEBHOOK_INGRESS_RATE_LIMIT_PER_MIN', () => {
        it('should default to 4000', () => {
            const res = parseEnvs(ENVS, {});
            expect(res.NANGO_WEBHOOK_INGRESS_RATE_LIMIT_PER_MIN).toBe(4000);
        });

        it('should accept 0 (disabled)', () => {
            const res = parseEnvs(ENVS, { NANGO_WEBHOOK_INGRESS_RATE_LIMIT_PER_MIN: '0' });
            expect(res.NANGO_WEBHOOK_INGRESS_RATE_LIMIT_PER_MIN).toBe(0);
        });

        it('should accept positive overrides', () => {
            const res = parseEnvs(ENVS, { NANGO_WEBHOOK_INGRESS_RATE_LIMIT_PER_MIN: '120' });
            expect(res.NANGO_WEBHOOK_INGRESS_RATE_LIMIT_PER_MIN).toBe(120);
        });

        it('should reject negatives', () => {
            expect(() => {
                parseEnvs(ENVS, { NANGO_WEBHOOK_INGRESS_RATE_LIMIT_PER_MIN: '-1' });
            }).toThrowError();
        });
    });

    describe('NANGO_WEBHOOK_INGRESS_RATE_LIMIT_ENFORCE', () => {
        it('should default to false', () => {
            const res = parseEnvs(ENVS, {});
            expect(res.NANGO_WEBHOOK_INGRESS_RATE_LIMIT_ENFORCE).toBe(false);
        });

        it('should coerce "true"/"false" strings', () => {
            expect(parseEnvs(ENVS, { NANGO_WEBHOOK_INGRESS_RATE_LIMIT_ENFORCE: 'true' }).NANGO_WEBHOOK_INGRESS_RATE_LIMIT_ENFORCE).toBe(true);
            expect(parseEnvs(ENVS, { NANGO_WEBHOOK_INGRESS_RATE_LIMIT_ENFORCE: 'false' }).NANGO_WEBHOOK_INGRESS_RATE_LIMIT_ENFORCE).toBe(false);
        });
    });

    describe('NANGO_TASK_DISPATCH_*', () => {
        it('should apply defaults when task-dispatch vars are absent', () => {
            const res = parseEnvs(ENVS, {});
            expect(res).toMatchObject({
                NANGO_TASK_DISPATCH_MAX_MESSAGES: 10,
                NANGO_TASK_DISPATCH_WAIT_TIME_SECONDS: 20,
                NANGO_TASK_DISPATCH_VISIBILITY_TIMEOUT_SECONDS: 30,
                NANGO_TASK_DISPATCH_CONSUMER_CONCURRENCY: 5,
                NANGO_TASK_DISPATCH_PUBLISH_BATCH_SIZE: 10,
                NANGO_TASK_DISPATCH_PUBLISH_CONCURRENCY: 10,
                NANGO_TASK_DISPATCH_TASK_CAP_DEFER_MS: 15_000
            });
            expect(res.NANGO_TASK_DISPATCH_QUEUE_URL).toBeUndefined();
            expect(res.NANGO_TASK_DISPATCH_DLQ_URL).toBeUndefined();
        });

        it('should accept valid SQS URLs for queue and DLQ', () => {
            const res = parseEnvs(ENVS, {
                NANGO_TASK_DISPATCH_QUEUE_URL: 'https://sqs.us-west-2.amazonaws.com/123456789012/nango-task-dispatch-development',
                NANGO_TASK_DISPATCH_DLQ_URL: 'https://sqs.us-west-2.amazonaws.com/123456789012/nango-task-dispatch-dlq-development'
            });
            expect(res.NANGO_TASK_DISPATCH_QUEUE_URL).toBe('https://sqs.us-west-2.amazonaws.com/123456789012/nango-task-dispatch-development');
            expect(res.NANGO_TASK_DISPATCH_DLQ_URL).toBe('https://sqs.us-west-2.amazonaws.com/123456789012/nango-task-dispatch-dlq-development');
        });

        it('should throw on invalid NANGO_TASK_DISPATCH_QUEUE_URL', () => {
            expect(() => {
                parseEnvs(ENVS, { NANGO_TASK_DISPATCH_QUEUE_URL: 'not-a-url' });
            }).toThrow();
        });

        it('should throw on invalid NANGO_TASK_DISPATCH_DLQ_URL', () => {
            expect(() => {
                parseEnvs(ENVS, { NANGO_TASK_DISPATCH_DLQ_URL: 'not-a-url' });
            }).toThrow();
        });

        it('should coerce numeric vars from strings', () => {
            const res = parseEnvs(ENVS, {
                NANGO_TASK_DISPATCH_MAX_MESSAGES: '5',
                NANGO_TASK_DISPATCH_WAIT_TIME_SECONDS: '10',
                NANGO_TASK_DISPATCH_VISIBILITY_TIMEOUT_SECONDS: '60',
                NANGO_TASK_DISPATCH_CONSUMER_CONCURRENCY: '100',
                NANGO_TASK_DISPATCH_PUBLISH_BATCH_SIZE: '8',
                NANGO_TASK_DISPATCH_PUBLISH_CONCURRENCY: '3'
            });
            expect(res).toMatchObject({
                NANGO_TASK_DISPATCH_MAX_MESSAGES: 5,
                NANGO_TASK_DISPATCH_WAIT_TIME_SECONDS: 10,
                NANGO_TASK_DISPATCH_VISIBILITY_TIMEOUT_SECONDS: 60,
                NANGO_TASK_DISPATCH_CONSUMER_CONCURRENCY: 100,
                NANGO_TASK_DISPATCH_PUBLISH_BATCH_SIZE: 8,
                NANGO_TASK_DISPATCH_PUBLISH_CONCURRENCY: 3
            });
        });

        it('should reject NANGO_TASK_DISPATCH_MAX_MESSAGES outside [1,10]', () => {
            expect(() => parseEnvs(ENVS, { NANGO_TASK_DISPATCH_MAX_MESSAGES: '0' })).toThrow();
            expect(() => parseEnvs(ENVS, { NANGO_TASK_DISPATCH_MAX_MESSAGES: '11' })).toThrow();
        });

        it('should reject NANGO_TASK_DISPATCH_WAIT_TIME_SECONDS outside [0,20]', () => {
            expect(() => parseEnvs(ENVS, { NANGO_TASK_DISPATCH_WAIT_TIME_SECONDS: '-1' })).toThrow();
            expect(() => parseEnvs(ENVS, { NANGO_TASK_DISPATCH_WAIT_TIME_SECONDS: '21' })).toThrow();
        });

        it('should reject NANGO_TASK_DISPATCH_VISIBILITY_TIMEOUT_SECONDS outside [0,43200]', () => {
            expect(() => parseEnvs(ENVS, { NANGO_TASK_DISPATCH_VISIBILITY_TIMEOUT_SECONDS: '-1' })).toThrow();
            expect(() => parseEnvs(ENVS, { NANGO_TASK_DISPATCH_VISIBILITY_TIMEOUT_SECONDS: '43201' })).toThrow();
        });

        it('should reject NANGO_TASK_DISPATCH_PUBLISH_BATCH_SIZE outside [1,10]', () => {
            expect(() => parseEnvs(ENVS, { NANGO_TASK_DISPATCH_PUBLISH_BATCH_SIZE: '0' })).toThrow();
            expect(() => parseEnvs(ENVS, { NANGO_TASK_DISPATCH_PUBLISH_BATCH_SIZE: '11' })).toThrow();
        });

        it('should reject NANGO_TASK_DISPATCH_CONSUMER_CONCURRENCY below 1', () => {
            expect(() => parseEnvs(ENVS, { NANGO_TASK_DISPATCH_CONSUMER_CONCURRENCY: '0' })).toThrow();
        });

        it('should reject NANGO_TASK_DISPATCH_PUBLISH_CONCURRENCY below 1', () => {
            expect(() => parseEnvs(ENVS, { NANGO_TASK_DISPATCH_PUBLISH_CONCURRENCY: '0' })).toThrow();
        });
    });
});
