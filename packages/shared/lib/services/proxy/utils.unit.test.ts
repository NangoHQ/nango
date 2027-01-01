import * as crypto from 'node:crypto';

import FormData from 'form-data';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getProvider } from '@nangohq/providers';

import { getTestConnection } from '../../seeders/connection.seeder.js';
import {
    absoluteUrlFromRedirectRequestOptions,
    buildCanonicalParams,
    buildProxyBody,
    buildProxyHeaders,
    buildProxyURL,
    deriveIntegrationConfigProxy,
    enforceProxyOutboundUrlPolicy,
    getAxiosConfiguration,
    getProxyConfiguration,
    ProxyError,
    proxyUsesConfigurableBaseUrlOverride
} from './utils.js';
import { getDefaultProxy } from './utils.test.js';

import type { InternalProxyConfiguration, TwoStepCredentials, UserProvidedProxyConfiguration } from '@nangohq/types';

describe('buildProxyHeaders', () => {
    it('should correctly construct a header using an api key with multiple headers', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                authorization_url: 'https://api.nangostarter.com',
                token_url: 'https://api.nangostarter.com',
                proxy: {
                    base_url: 'https://api.nangostarter.com',
                    headers: {
                        'my-token': '${apiKey}',
                        'x-test': 'test'
                    }
                }
            }
        });

        const headers = buildProxyHeaders({
            config,
            url: 'https://api.nangostarter.com',
            connection: getTestConnection({
                credentials: { type: 'API_KEY', apiKey: 'sweet-secret-token' },
                connection_config: {
                    instance_url: 'bar'
                }
            })
        });

        expect(headers).toEqual({
            'my-token': 'sweet-secret-token',
            'x-test': 'test'
        });
    });

    it('does not throw when the request body is a non-serializable object (e.g. a stream) and the provider has custom headers', () => {
        const circularBody: Record<string, unknown> = {};
        circularBody['self'] = circularBody;

        const config = getDefaultProxy({
            method: 'PUT',
            data: circularBody,
            provider: {
                auth_mode: 'API_KEY',
                authorization_url: 'https://api.nangostarter.com',
                token_url: 'https://api.nangostarter.com',
                proxy: {
                    base_url: 'https://api.nangostarter.com',
                    headers: {
                        'my-token': '${apiKey}'
                    }
                }
            }
        });

        expect(() =>
            buildProxyHeaders({
                config,
                url: 'https://api.nangostarter.com',
                connection: getTestConnection({
                    credentials: { type: 'API_KEY', apiKey: 'sweet-secret-token' }
                })
            })
        ).not.toThrow();
    });

    it('does not throw when the request body has a genuinely unserializable value (not a stream)', () => {
        const config = getDefaultProxy({
            method: 'PUT',
            data: { amount: BigInt(10) },
            provider: {
                auth_mode: 'API_KEY',
                authorization_url: 'https://api.nangostarter.com',
                token_url: 'https://api.nangostarter.com',
                proxy: {
                    base_url: 'https://api.nangostarter.com',
                    headers: {
                        'my-token': '${apiKey}'
                    }
                }
            }
        });

        expect(() =>
            buildProxyHeaders({
                config,
                url: 'https://api.nangostarter.com',
                connection: getTestConnection({
                    credentials: { type: 'API_KEY', apiKey: 'sweet-secret-token' }
                })
            })
        ).not.toThrow();
    });

    it('should correctly construct headers for Basic auth', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'BASIC',
                proxy: { base_url: '' }
            }
        });

        const result = buildProxyHeaders({
            config,
            url: 'https://api.nangostarter.com',
            connection: getTestConnection({
                credentials: { type: 'BASIC', username: 'testuser', password: 'testpassword' }
            })
        });

        expect(result).toEqual({
            authorization: 'Basic ' + Buffer.from('testuser:testpassword').toString('base64')
        });
    });

    it('should correctly construct headers for Basic auth with no password', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'BASIC',
                proxy: { base_url: '' }
            }
        });

        const result = buildProxyHeaders({
            config,
            url: 'https://api.nangostarter.com',
            connection: getTestConnection({
                credentials: { type: 'BASIC', username: 'testuser', password: '' }
            })
        });

        expect(result).toEqual({
            authorization: 'Basic ' + Buffer.from('testuser:').toString('base64')
        });
    });

    it('should correctly construct headers for Basic auth + any custom headers', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'BASIC',
                proxy: {
                    base_url: 'http://example.com',
                    headers: {
                        'x-test': 'test'
                    }
                }
            }
        });

        const result = buildProxyHeaders({
            config,
            url: 'https://api.nangostarter.com',
            connection: getTestConnection({
                credentials: { type: 'BASIC', username: 'testuser', password: 'testpassword' }
            })
        });

        expect(result).toEqual({
            authorization: 'Basic ' + Buffer.from('testuser:testpassword').toString('base64'),
            'x-test': 'test'
        });
    });

    it('should use the final URL host for signed proxy header interpolation', () => {
        const requestDate = 'Tue, 21 Apr 2026 12:34:56 +0000';
        const username = 'DIABCDEFGHIJKLMNOPQR';
        const password = 'secret';
        const authorizationTemplate =
            'Basic ${base64(${credentials.username}:${hmacSha1Hex(' + requestDate + '\n${method}\n${host}\n${path}\n${params}, ${credentials.password})})}';
        const expectedAuthorization = (host: string) => {
            const canonical = `${requestDate}\nGET\n${host}\n/admin/v1/users\naccount_id=DA123`;
            const signature = crypto.createHmac('sha1', password).update(canonical, 'utf8').digest('hex');
            return 'Basic ' + Buffer.from(`${username}:${signature}`).toString('base64');
        };

        const config = getDefaultProxy({
            provider: {
                auth_mode: 'BASIC',
                proxy: {
                    base_url: 'https://${connectionConfig.hostname}',
                    headers: {
                        authorization: authorizationTemplate
                    }
                }
            },
            endpoint: '/admin/v1/users',
            method: 'GET'
        });
        const connection = getTestConnection({
            credentials: { type: 'BASIC', username, password },
            connection_config: { hostname: 'api-parent.duosecurity.com' }
        });

        const childHeaders = buildProxyHeaders({
            config,
            url: 'https://api-child.duosecurity.com/admin/v1/users?account_id=DA123',
            connection
        });
        const parentHeaders = buildProxyHeaders({
            config,
            url: 'https://api-parent.duosecurity.com/admin/v1/users?account_id=DA123',
            connection
        });

        expect(childHeaders['authorization']).toBe(expectedAuthorization('api-child.duosecurity.com'));
        expect(childHeaders['authorization']).not.toBe(expectedAuthorization('api-parent.duosecurity.com'));
        expect(parentHeaders['authorization']).toBe(expectedAuthorization('api-parent.duosecurity.com'));
    });

    it('should correctly construct headers with an authorization override', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'BASIC'
            },
            headers: {
                authorization: 'Bearer testtoken'
            }
        });

        const result = buildProxyHeaders({
            config,
            url: 'https://api.nangostarter.com',
            connection: getTestConnection({
                credentials: { type: 'BASIC', username: 'testuser', password: 'testpassword' }
            })
        });

        expect(result).toEqual({
            authorization: 'Bearer testtoken'
        });
    });

    describe('authorization header precedence', () => {
        it('level 1: BASIC auto-sets authorization as Basic base64', () => {
            const config = getDefaultProxy({
                provider: {
                    auth_mode: 'BASIC',
                    proxy: { base_url: '' }
                }
            });
            const result = buildProxyHeaders({
                config,
                url: 'https://api.example.com',
                connection: getTestConnection({
                    credentials: { type: 'BASIC', username: 'user', password: 'pass' }
                })
            });
            expect(result['authorization']).toBe('Basic ' + Buffer.from('user:pass').toString('base64'));
        });

        it('level 2: provider proxy.headers authorization overrides the BASIC auto-header', () => {
            const config = getDefaultProxy({
                provider: {
                    auth_mode: 'BASIC',
                    proxy: {
                        base_url: '',
                        headers: {
                            authorization: 'ApiKey ${credentials.username}'
                        }
                    }
                }
            });
            const result = buildProxyHeaders({
                config,
                url: 'https://api.example.com',
                connection: getTestConnection({
                    credentials: { type: 'BASIC', username: 'my-api-key', password: 'ignored' }
                })
            });
            // Provider config wins over the automatic Basic header
            expect(result['authorization']).toBe('ApiKey my-api-key');
        });

        it('level 3: script config.headers authorization overrides provider proxy.headers', () => {
            const config = getDefaultProxy({
                provider: {
                    auth_mode: 'BASIC',
                    proxy: {
                        base_url: '',
                        headers: {
                            authorization: 'ApiKey ${credentials.username}'
                        }
                    }
                },
                headers: {
                    authorization: 'Bearer script-token'
                }
            });
            const result = buildProxyHeaders({
                config,
                url: 'https://api.example.com',
                connection: getTestConnection({
                    credentials: { type: 'BASIC', username: 'my-api-key', password: 'ignored' }
                })
            });
            // Script header wins over both provider config and BASIC auto-header
            expect(result['authorization']).toBe('Bearer script-token');
        });

        it('all three: script > provider config > BASIC auto — final winner is the script header', () => {
            const basicEncoded = Buffer.from('user:pass').toString('base64');
            const config = getDefaultProxy({
                provider: {
                    auth_mode: 'BASIC',
                    proxy: {
                        base_url: '',
                        headers: {
                            authorization: 'ApiKey ${credentials.username}'
                        }
                    }
                },
                headers: {
                    authorization: 'Bearer script-token'
                }
            });
            const result = buildProxyHeaders({
                config,
                url: 'https://api.example.com',
                connection: getTestConnection({
                    credentials: { type: 'BASIC', username: 'user', password: 'pass' }
                })
            });
            expect(result['authorization']).not.toBe(`Basic ${basicEncoded}`); // BASIC auto-header lost
            expect(result['authorization']).not.toBe('ApiKey user'); // provider config lost
            expect(result['authorization']).toBe('Bearer script-token'); // script won
        });
    });

    it('should correctly insert headers with dynamic values for oauth', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'OAUTH2',
                proxy: {
                    base_url: '',
                    headers: {
                        'x-access-token': '${accessToken}'
                    }
                }
            }
        });

        const result = buildProxyHeaders({
            config,
            url: 'https://api.nangostarter.com',
            connection: getTestConnection({
                credentials: { type: 'OAUTH2', access_token: 'some-oauth-access-token', raw: {} }
            })
        });

        expect(result).toEqual({
            authorization: 'Bearer some-oauth-access-token',
            'x-access-token': 'some-oauth-access-token'
        });
    });

    it('should correctly merge provided headers', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: {
                    base_url: '',
                    headers: {
                        'my-token': '${apiKey}'
                    }
                }
            },
            headers: {
                'x-custom-header': 'custom value',
                'y-custom-header': 'custom values'
            }
        });

        const result = buildProxyHeaders({
            config,
            url: 'https://api.nangostarter.com',
            connection: getTestConnection({
                credentials: { type: 'API_KEY', apiKey: 'some-abc-token' }
            })
        });

        expect(result).toEqual({
            'my-token': 'some-abc-token',
            'x-custom-header': 'custom value',
            'y-custom-header': 'custom values'
        });
    });

    it('should construct headers for an api key', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: {
                    base_url: '',
                    headers: {
                        'x-api-key': '${apiKey}',
                        'x-api-password': '${connectionConfig.API_PASSWORD}'
                    }
                }
            }
        });

        const result = buildProxyHeaders({
            config,
            url: 'https://api.nangostarter.com',
            connection: getTestConnection({
                credentials: { type: 'API_KEY', apiKey: 'api-key-value' },
                connection_config: {
                    API_PASSWORD: 'api-password-value'
                }
            })
        });

        expect(result).toEqual({
            'x-api-key': 'api-key-value',
            'x-api-password': 'api-password-value'
        });
    });

    it('drops a header entirely when its optional connectionConfig value is missing', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: {
                    base_url: '',
                    headers: {
                        'x-foo': '${connectionConfig.foo}',
                        'x-bar': '${connectionConfig.bar}'
                    }
                }
            }
        });

        const result = buildProxyHeaders({
            config,
            url: 'https://api.nangostarter.com',
            connection: getTestConnection({
                credentials: { type: 'API_KEY', apiKey: 'api-key-value' },
                connection_config: {
                    foo: 'foo-value'
                }
            })
        });

        expect(result).toEqual({
            'x-foo': 'foo-value'
        });
        expect(result['x-bar']).toBeUndefined();
    });

    it('keeps a resolved header whose connectionConfig value literally contains a ${...} sequence', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: {
                    base_url: '',
                    headers: {
                        'x-foo': '${connectionConfig.foo}'
                    }
                }
            }
        });

        const result = buildProxyHeaders({
            config,
            url: 'https://api.nangostarter.com',
            connection: getTestConnection({
                credentials: { type: 'API_KEY', apiKey: 'api-key-value' },
                connection_config: {
                    foo: 'literal-${not-a-placeholder}-value'
                }
            })
        });

        expect(result).toEqual({
            'x-foo': 'literal-${not-a-placeholder}-value'
        });
    });

    it('keeps a resolved header whose value literally contains a different ${connectionConfig.X}-shaped string', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: {
                    base_url: '',
                    headers: {
                        'x-foo': '${connectionConfig.foo}'
                    }
                }
            }
        });

        const result = buildProxyHeaders({
            config,
            url: 'https://api.nangostarter.com',
            connection: getTestConnection({
                credentials: { type: 'API_KEY', apiKey: 'api-key-value' },
                connection_config: {
                    // foo's own resolved value happens to mention a *different* connectionConfig field name
                    foo: 'prefix-${connectionConfig.bar}-suffix'
                }
            })
        });

        expect(result).toEqual({
            'x-foo': 'prefix-${connectionConfig.bar}-suffix'
        });
    });

    it('drops a header mixing a resolved connectionConfig value with an unresolved non-connectionConfig placeholder', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: {
                    base_url: '',
                    headers: {
                        'x-foo': '${connectionConfig.foo}-${credentials.missingField}'
                    }
                }
            }
        });

        const result = buildProxyHeaders({
            config,
            url: 'https://api.nangostarter.com',
            connection: getTestConnection({
                credentials: { type: 'API_KEY', apiKey: 'api-key-value' },
                connection_config: {
                    foo: 'foo-value'
                    // credentials.missingField does not exist on API_KEY credentials
                }
            })
        });

        expect(result['x-foo']).toBeUndefined();
    });

    it('should correctly insert headers with dynamic values for signature based', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'SIGNATURE',
                proxy: {
                    base_url: 'http://example.com',
                    headers: {
                        'x-wsse': '${accessToken}'
                    }
                }
            }
        });

        const result = buildProxyHeaders({
            config,
            url: 'https://api.nangostarter.com',
            connection: getTestConnection({
                credentials: { type: 'SIGNATURE', username: 't', password: 'some-oauth-access-token', token: 'some-oauth-access-token' }
            })
        });

        expect(result).toEqual({
            authorization: 'Bearer some-oauth-access-token',
            'x-wsse': 'some-oauth-access-token'
        });
    });

    it('should correctly insert headers with dynamic values for two_step based', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'TWO_STEP',
                proxy: {
                    base_url: 'http://example.com',
                    headers: {
                        'authorization-token': '${accessToken}'
                    }
                }
            }
        });

        const result = buildProxyHeaders({
            config,
            url: 'https://api.nangostarter.com',
            connection: getTestConnection({
                credentials: {
                    type: 'TWO_STEP',
                    username: 't',
                    password: 'some-oauth-access-token',
                    org: 'example',
                    token: 'some-oauth-access-token',
                    raw: { AccessToken: '3432432434324234', RestApiUrl: 'https://example.com' }
                }
            })
        });

        expect(result).toEqual({
            'authorization-token': 'some-oauth-access-token'
        });
    });

    it('TWO_STEP: interpolates proxy.headers ${endpoint} with config.endpoint', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'TWO_STEP',
                proxy: {
                    base_url: 'http://example.com',
                    headers: {
                        'x-request-path': '${endpoint}'
                    }
                }
            },
            endpoint: '/v1.0/msp/tenants'
        });

        const result = buildProxyHeaders({
            config,
            url: 'https://api.nangostarter.com',
            connection: getTestConnection({
                credentials: {
                    type: 'TWO_STEP',
                    token: 'token',
                    raw: {}
                }
            })
        });

        expect(result['x-request-path']).toBe('/v1.0/msp/tenants');
    });

    it('TWO_STEP: interpolates proxy.headers ${random} and uses same value across headers (stable per request)', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'TWO_STEP',
                proxy: {
                    base_url: 'http://example.com',
                    headers: {
                        'x-av-req-id': '${random}',
                        'x-av-req-id-copy': '${random}'
                    }
                }
            }
        });

        const result = buildProxyHeaders({
            config,
            url: 'https://api.nangostarter.com',
            connection: getTestConnection({
                credentials: {
                    type: 'TWO_STEP',
                    token: 't',
                    raw: {}
                }
            })
        });

        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        expect(result['x-av-req-id']).toMatch(uuidRegex);
        expect(result['x-av-req-id-copy']).toMatch(uuidRegex);
        expect(result['x-av-req-id']).toBe(result['x-av-req-id-copy']);
    });

    it('TWO_STEP: interpolates proxy.headers ${now} and uses same value across headers (stable per request)', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'TWO_STEP',
                proxy: {
                    base_url: 'http://example.com',
                    headers: {
                        'x-av-date': '${now}',
                        'x-av-date-copy': '${now}'
                    }
                }
            }
        });

        const result = buildProxyHeaders({
            config,
            url: 'https://api.nangostarter.com',
            connection: getTestConnection({
                credentials: {
                    type: 'TWO_STEP',
                    token: 't',
                    raw: {}
                }
            })
        });

        const isoRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
        expect(result['x-av-date']).toMatch(isoRegex);
        expect(result['x-av-date-copy']).toMatch(isoRegex);
        expect(result['x-av-date']).toBe(result['x-av-date-copy']);
    });

    it('TWO_STEP: interpolates proxy.headers ${now:...} with stable now', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'TWO_STEP',
                proxy: {
                    base_url: 'http://example.com',
                    headers: {
                        'x-date-formatted': '${now:YYYY-MM-DD}'
                    }
                }
            }
        });

        const result = buildProxyHeaders({
            config,
            url: 'https://api.nangostarter.com',
            connection: getTestConnection({
                credentials: {
                    type: 'TWO_STEP',
                    token: 't',
                    raw: {}
                }
            })
        });

        expect(result['x-date-formatted']).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it('TWO_STEP: interpolates proxy.headers with accessToken, random, now, and endpoint together', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'TWO_STEP',
                proxy: {
                    base_url: 'http://example.com',
                    headers: {
                        authorization: 'Bearer ${accessToken}',
                        'x-av-req-id': '${random}',
                        'x-av-date': '${now}',
                        'x-path': '${endpoint}'
                    }
                }
            },
            endpoint: '/v1.0/auth'
        });

        const result = buildProxyHeaders({
            config,
            url: 'https://api.nangostarter.com',
            connection: getTestConnection({
                credentials: {
                    type: 'TWO_STEP',
                    token: 'my-access-token',
                    raw: {}
                }
            })
        });

        expect(result['authorization']).toBe('Bearer my-access-token');
        expect(result['x-path']).toBe('/v1.0/auth');
        expect(result['x-av-req-id']).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
        expect(result['x-av-date']).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    });

    it('should correctly override headers with different casing', () => {
        const config: UserProvidedProxyConfiguration = {
            endpoint: '/top',
            method: 'GET',
            providerConfigKey: 'foobar',
            headers: {
                // authorization can be override by Workable proxy header
                authorization: 'my custom auth',
                foo: 'Bar' // should not change value casing
            }
        };

        const internalConfig: InternalProxyConfiguration = {
            providerName: 'workable'
        };

        const result = getProxyConfiguration({ externalConfig: config, internalConfig });
        const val = result.unwrap();
        expect(val.headers).toStrictEqual({
            authorization: 'my custom auth',
            foo: 'Bar'
        });

        const merge = buildProxyHeaders({ config: val, url: 'http://example.com', connection: getTestConnection() });
        expect(merge).toStrictEqual({
            authorization: 'my custom auth',
            foo: 'Bar'
        });
    });

    it('should include caller-supplied headers in the AWS SigV4 SignedHeaders list', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'AWS_SIGV4',
                proxy: { base_url: 'https://dynamodb.us-east-1.amazonaws.com' }
            },
            headers: {
                'x-amz-target': 'DynamoDB_20120810.GetItem',
                'content-type': 'application/x-amz-json-1.0'
            }
        });

        const result = buildProxyHeaders({
            config,
            url: 'https://dynamodb.us-east-1.amazonaws.com/',
            connection: getTestConnection({
                credentials: {
                    type: 'AWS_SIGV4',
                    raw: {},
                    role_arn: 'arn:aws:iam::123456789012:role/TestRole',
                    region: 'us-east-1',
                    service: 'dynamodb',
                    access_key_id: 'AKIDEXAMPLE',
                    secret_access_key: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',
                    session_token: 'session-token'
                }
            })
        });

        // SignedHeaders must mention x-amz-target so AWS verifies the signature over it;
        // omitting it produces SignatureDoesNotMatch for DynamoDB-style APIs.
        expect(result['authorization']).toMatch(/SignedHeaders=[^,]*\bx-amz-target\b/);
        expect(result['authorization']).toMatch(/SignedHeaders=[^,]*\bcontent-type\b/);
        expect(result['x-amz-target']).toBe('DynamoDB_20120810.GetItem');
        expect(result['content-type']).toBe('application/x-amz-json-1.0');
    });

    it('signs BASIC credentials with AWS SigV4 when the provider sets proxy.aws_sigv4 (e.g. Tigris)', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'BASIC',
                proxy: { base_url: 'https://t3.storage.dev', aws_sigv4: { region: 'auto', service: 's3' } }
            },
            method: 'PUT',
            endpoint: '/my-bucket/a.txt',
            data: 'hello',
            headers: {
                'content-type': 'text/plain',
                'x-amz-meta-owner': 'nango'
            }
        });

        const result = buildProxyHeaders({
            config,
            url: 'https://t3.storage.dev/my-bucket/a.txt',
            connection: getTestConnection({
                credentials: { type: 'BASIC', username: 'tid_EXAMPLE', password: 'tsec_EXAMPLE' }
            })
        });

        expect(result['authorization']).toMatch(/^AWS4-HMAC-SHA256 Credential=tid_EXAMPLE\/\d{8}\/auto\/s3\/aws4_request, /);
        expect(result['authorization']).not.toContain('Basic');
        // S3 verifies the body against x-amz-content-sha256, and every x-amz-* header the caller sends must be signed.
        expect(result['x-amz-content-sha256']).toBe(crypto.createHash('sha256').update('hello').digest('hex'));
        expect(result['authorization']).toMatch(/SignedHeaders=[^,]*\bx-amz-content-sha256\b/);
        expect(result['authorization']).toMatch(/SignedHeaders=[^,]*\bx-amz-meta-owner\b/);
        expect(result['authorization']).toMatch(/SignedHeaders=[^,]*\bcontent-type\b/);
        expect(result['x-amz-meta-owner']).toBe('nango');
    });

    it('leaves a caller-signed request alone when the provider sets proxy.aws_sigv4', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'BASIC',
                proxy: { base_url: 'https://t3.storage.dev', aws_sigv4: { region: 'auto', service: 's3' } }
            },
            baseUrlOverride: 'https://iam.storage.dev',
            headers: {
                authorization: 'AWS4-HMAC-SHA256 Credential=tid_EXAMPLE/20261217/auto/iam/aws4_request, SignedHeaders=host;x-amz-date, Signature=abc',
                'x-amz-date': '20261217T120000Z'
            }
        });

        const result = buildProxyHeaders({
            config,
            url: 'https://iam.storage.dev/?Action=ListUsers',
            connection: getTestConnection({ credentials: { type: 'BASIC', username: 'tid_EXAMPLE', password: 'tsec_EXAMPLE' } })
        });

        expect(result['authorization']).toBe(
            'AWS4-HMAC-SHA256 Credential=tid_EXAMPLE/20261217/auto/iam/aws4_request, SignedHeaders=host;x-amz-date, Signature=abc'
        );
        expect(result['x-amz-date']).toBe('20261217T120000Z');
        expect(result['x-amz-content-sha256']).toBeUndefined();
    });

    it('keeps Basic auth for BASIC providers without proxy.aws_sigv4', () => {
        const config = getDefaultProxy({ provider: { auth_mode: 'BASIC', proxy: { base_url: 'https://example.com' } } });

        const result = buildProxyHeaders({
            config,
            url: 'https://example.com/',
            connection: getTestConnection({ credentials: { type: 'BASIC', username: 'user', password: 'pass' } })
        });

        expect(result['authorization']).toBe(`Basic ${Buffer.from('user:pass').toString('base64')}`);
        expect(result['x-amz-content-sha256']).toBeUndefined();
    });

    it('does not throw on a request body containing a bare "%" for a provider whose header templates never reference the canonical-params replacers', () => {
        const config = getDefaultProxy({
            method: 'PUT',
            baseUrlOverride: 'https://s3.us-east-1.amazonaws.com',
            data: JSON.stringify({ text: 'We closed 50% of the pipeline this quarter, up from 30% last quarter.' }),
            provider: {
                auth_mode: 'API_KEY',
                proxy: {
                    base_url: 'https://api.fireflies.ai',
                    headers: { authorization: 'Bearer ${apiKey}' }
                }
            }
        });

        expect(() =>
            buildProxyHeaders({
                config,
                url: 'https://s3.us-east-1.amazonaws.com/some-bucket/some-key.json',
                connection: getTestConnection({ credentials: { type: 'API_KEY', apiKey: 'fireflies-key' } })
            })
        ).not.toThrow();
    });

    it('still computes params from the request body for a provider whose header template references ${params}', () => {
        const config = getDefaultProxy({
            method: 'POST',
            data: 'name=My%20Group',
            provider: {
                auth_mode: 'API_KEY',
                proxy: {
                    base_url: 'https://api.duosecurity.com',
                    headers: { 'x-duo-params': '${params}' }
                }
            }
        });

        const result = buildProxyHeaders({
            config,
            url: 'https://api.duosecurity.com/admin/v1/groups',
            connection: getTestConnection({ credentials: { type: 'API_KEY', apiKey: 'duo-key' } })
        });

        expect(result['x-duo-params']).toBe('name=My%20Group');
    });

    it('resolves ${params} for the real cisco-duo-admin provider config, not just a synthetic one', () => {
        const provider = getProvider('cisco-duo-admin');
        if (!provider) {
            throw new Error('cisco-duo-admin provider is missing');
        }

        const config = getDefaultProxy({
            method: 'POST',
            data: 'realname=Test%20User',
            provider
        });

        const result = buildProxyHeaders({
            config,
            url: 'https://api-test.duosecurity.com/admin/v1/users',
            connection: getTestConnection({
                credentials: { type: 'BASIC', username: 'ikey', password: 'skey' },
                connection_config: { hostname: 'api-test.duosecurity.com' }
            })
        });

        expect(result['authorization']).not.toContain('${');
        expect(result['authorization']).toMatch(/^Basic [A-Za-z0-9+/=]+$/);
    });

    it('signs the full request URL for the real fiix provider config', () => {
        const provider = getProvider('fiix');
        if (!provider) {
            throw new Error('fiix provider is missing');
        }

        const config = getDefaultProxy({ method: 'POST', endpoint: '/api/', data: { _maCn: 'FindRequest' }, provider });
        const connection = getTestConnection({
            credentials: { type: 'BASIC', username: 'macmmsaakp-access', password: 'secret-key' },
            connection_config: { subdomain: 'acme', appKey: 'macmmsackp-app' }
        });

        const url = buildProxyURL({ config, connection });
        expect(url).toBe(
            'https://acme.macmms.com/api/?service=cmms&appKey=macmmsackp-app&accessKey=macmmsaakp-access&signatureMethod=HmacSHA256&signatureVersion=1'
        );

        const result = buildProxyHeaders({ config, url, connection });

        // Fiix signs the URL minus the protocol with HMAC-SHA256 and the secret key, hex encoded
        const expected = crypto.createHmac('sha256', 'secret-key').update(url.replace('https://', ''), 'utf8').digest('hex');
        expect(result['authorization']).toBe(expected);
        expect(result['content-type']).toBe('text/plain');
    });

    it('resolves ${bodyCanonicalParams} for the real streamline-ai provider config end-to-end through buildProxyHeaders', () => {
        const provider = getProvider('streamline-ai');
        if (!provider) {
            throw new Error('streamline-ai provider is missing');
        }

        const body = JSON.stringify({ requestFormId: 'requestform_1', status: 'submitted' });
        const config = getDefaultProxy({
            method: 'POST',
            data: body,
            provider
        });

        const result = buildProxyHeaders({
            config,
            url: 'https://acme.streamline.ai/api/v0/requests',
            connection: getTestConnection({ credentials: { type: 'BASIC', username: 'slak_test123', password: 'test-ed25519-key' } })
        });

        expect(result['content-digest']).not.toContain('${');
        expect(result['content-digest']).toBe(`sha-256=:${crypto.createHash('sha256').update(body, 'utf8').digest('base64')}:`);
    });

    describe('${awsSigV4(...)} (real aws-iam provider config)', () => {
        beforeEach(() => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
        });

        afterEach(() => {
            vi.useRealTimers();
        });

        it('signs the actual request body, not an empty one (regression: awsSigV4 does not literally contain "${bodyCanonicalParams}")', () => {
            const provider = getProvider('aws-iam');
            if (!provider) {
                throw new Error('aws-iam provider is missing');
            }
            const connection = getTestConnection({ credentials: { type: 'BASIC', username: 'AKIAEXAMPLE', password: 'secretkeyexample' } });

            const withBody = buildProxyHeaders({
                config: getDefaultProxy({ method: 'POST', data: 'Action=ListUsers&Version=2010-05-08', provider }),
                url: 'https://iam.amazonaws.com/',
                connection
            });
            const withoutBody = buildProxyHeaders({
                config: getDefaultProxy({ method: 'POST', provider }),
                url: 'https://iam.amazonaws.com/',
                connection
            });

            expect(withBody['authorization']).not.toContain('${');
            expect(withBody['authorization']).not.toBe(withoutBody['authorization']);
        });

        it('signs the actual request body for aws-inspector2 too, whose header template also matches the connectionConfig branch', () => {
            const provider = getProvider('aws-inspector2');
            if (!provider) {
                throw new Error('aws-inspector2 provider is missing');
            }
            const connection = getTestConnection({
                credentials: { type: 'BASIC', username: 'AKIAEXAMPLE', password: 'secretkeyexample' },
                connection_config: { region: 'us-east-1' }
            });

            const withBody = buildProxyHeaders({
                config: getDefaultProxy({ method: 'POST', data: 'findingArns=arn:aws:inspector2:us-east-1:123456789012:finding/abc', provider }),
                url: 'https://inspector2.us-east-1.amazonaws.com/',
                connection
            });
            const withoutBody = buildProxyHeaders({
                config: getDefaultProxy({ method: 'POST', provider }),
                url: 'https://inspector2.us-east-1.amazonaws.com/',
                connection
            });

            expect(withBody['authorization']).not.toContain('${');
            expect(withBody['authorization']).not.toBe(withoutBody['authorization']);
        });
    });
});

describe('buildCanonicalParams (malformed percent-encoding)', () => {
    it('falls back to the raw value instead of throwing on a bare "%" in a POST body', () => {
        expect(() => buildCanonicalParams('POST', '50% of users', '')).not.toThrow();
    });

    it('falls back to the raw value instead of throwing on a bare "%" in a Buffer body', () => {
        expect(() => buildCanonicalParams('POST', Buffer.from('50% of users'), '')).not.toThrow();
    });

    it('falls back to the raw value instead of throwing on a bare "%" in a GET query string', () => {
        expect(() => buildCanonicalParams('GET', undefined, 'q=50% off')).not.toThrow();
    });
});

describe('proxyUsesConfigurableBaseUrlOverride', () => {
    it('returns true for AWS SigV4 per-connection base_url', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'AWS_SIGV4',
                proxy: { base_url: 'https://dynamodb.us-east-1.amazonaws.com' }
            }
        });
        const connection = getTestConnection({
            credentials: {
                type: 'AWS_SIGV4',
                raw: {},
                role_arn: 'arn:aws:iam::123456789012:role/TestRole',
                region: 'us-east-1',
                service: 'dynamodb',
                access_key_id: 'AKIDEXAMPLE',
                secret_access_key: 'secret',
                session_token: 'token'
            },
            connection_config: { base_url: 'http://localhost:4566' }
        });

        expect(proxyUsesConfigurableBaseUrlOverride({ proxyConfig: config, connection })).toBe(true);
    });

    it('returns false for AWS SigV4 without per-connection base_url', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'AWS_SIGV4',
                proxy: { base_url: 'https://dynamodb.us-east-1.amazonaws.com' }
            }
        });
        const connection = getTestConnection({
            credentials: {
                type: 'AWS_SIGV4',
                raw: {},
                role_arn: 'arn:aws:iam::123456789012:role/TestRole',
                region: 'us-east-1',
                service: 'dynamodb',
                access_key_id: 'AKIDEXAMPLE',
                secret_access_key: 'secret',
                session_token: 'token'
            }
        });

        expect(proxyUsesConfigurableBaseUrlOverride({ proxyConfig: config, connection })).toBe(false);
    });
});

describe('enforceProxyOutboundUrlPolicy', () => {
    it('blocks denylisted resolved URLs from AWS SigV4 connection base_url', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'AWS_SIGV4',
                proxy: { base_url: 'https://dynamodb.us-east-1.amazonaws.com' }
            },
            endpoint: '/'
        });
        const connection = getTestConnection({
            credentials: {
                type: 'AWS_SIGV4',
                raw: {},
                role_arn: 'arn:aws:iam::123456789012:role/TestRole',
                region: 'us-east-1',
                service: 'dynamodb',
                access_key_id: 'AKIDEXAMPLE',
                secret_access_key: 'secret',
                session_token: 'token'
            },
            connection_config: { base_url: 'http://localhost:4566' }
        });
        const absoluteUrl = buildProxyURL({ config, connection });

        expect(() =>
            enforceProxyOutboundUrlPolicy({
                absoluteUrl,
                proxyConfig: config,
                connection,
                overrideEnabled: true,
                denylist: new Set(['localhost'])
            })
        ).toThrow(
            expect.objectContaining({
                code: 'base_url_override_not_allowed'
            })
        );
    });
});

describe('buildProxyURL', () => {
    it.each(['/${missing}||https://attacker.example/collect', '/v1/me?x=${missing}||https://attacker.example/collect'])(
        'keeps the provider origin when the caller supplies a fallback destination: %s',
        (endpoint) => {
            const url = buildProxyURL({
                config: getDefaultProxy({ provider: { proxy: { base_url: 'https://api.example.com/api' } }, endpoint }),
                connection: getTestConnection()
            });
            expect(new URL(url).origin).toBe('https://api.example.com');
        }
    );

    it('uses AWS SigV4 per-connection base_url when no explicit override is set', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'AWS_SIGV4',
                proxy: { base_url: 'https://dynamodb.us-east-1.amazonaws.com' }
            },
            endpoint: '/tables'
        });
        const connection = getTestConnection({
            credentials: {
                type: 'AWS_SIGV4',
                raw: {},
                role_arn: 'arn:aws:iam::123456789012:role/TestRole',
                region: 'us-east-1',
                service: 'dynamodb',
                access_key_id: 'AKIDEXAMPLE',
                secret_access_key: 'secret',
                session_token: 'token'
            },
            connection_config: { base_url: 'http://localhost:4566' }
        });

        expect(buildProxyURL({ config, connection })).toBe('http://localhost:4566/tables');
    });

    it('should correctly construct url with no trailing slash and no leading slash', () => {
        const config = getDefaultProxy({
            provider: {
                proxy: {
                    base_url: 'https://example.com'
                }
            },
            endpoint: 'api/test'
        });

        const result = buildProxyURL({ config, connection: getTestConnection() });

        expect(result).toBe('https://example.com/api/test');
    });

    it('should correctly construct url with trailing slash in base and leading slash in endpoint', () => {
        const config = getDefaultProxy({
            provider: {
                proxy: {
                    base_url: 'https://example.com/'
                }
            }
        });

        const result = buildProxyURL({ config, connection: getTestConnection() });

        expect(result).toBe('https://example.com/api/test');
    });

    it('should correctly construct url with baseUrlOverride', () => {
        const config = getDefaultProxy({
            provider: {
                proxy: {
                    base_url: 'https://example.com/'
                }
            },
            endpoint: '/api/test',
            baseUrlOverride: 'https://override.com'
        });

        const result = buildProxyURL({ config, connection: getTestConnection() });

        // Assuming interpolateIfNeeded doesn't change the input
        expect(result).toBe('https://override.com/api/test');
    });

    it('should correctly construct url with baseUrlOverride with no leading slash', () => {
        const config = getDefaultProxy({
            provider: {
                proxy: {
                    base_url: 'https://example.com/'
                }
            },
            baseUrlOverride: 'https://override.com'
        });

        const result = buildProxyURL({ config, connection: getTestConnection() });

        // Assuming interpolateIfNeeded doesn't change the input
        expect(result).toBe('https://override.com/api/test');
    });

    it('should correctly insert a query param if the auth_mode is API_KEY and the template has a proxy.query.api_key property', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: {
                    base_url: 'https://example.com/',
                    query: {
                        api_key: '${apiKey}'
                    }
                }
            },
            baseUrlOverride: 'https://override.com'
        });

        const result = buildProxyURL({
            config,
            connection: getTestConnection({
                credentials: { type: 'API_KEY', apiKey: 'sweet-secret-token' }
            })
        });

        // Assuming interpolateIfNeeded doesn't change the input
        expect(result).toBe('https://override.com/api/test?api_key=sweet-secret-token');
    });

    it('should correctly insert a query param if the auth_mode is API_KEY and the template has a proxy.query.key property', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: {
                    base_url: 'https://example.com/',
                    query: {
                        key: '${apiKey}'
                    }
                }
            },
            baseUrlOverride: 'https://override.com'
        });

        const result = buildProxyURL({
            config,
            connection: getTestConnection({
                credentials: { type: 'API_KEY', apiKey: 'sweet-secret-token' }
            })
        });

        expect(result).toBe('https://override.com/api/test?key=sweet-secret-token');
    });

    it('should correctly insert a query param if the auth_mode is API_KEY and the template has a proxy.query.api_key property with existing query params', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: {
                    base_url: 'https://example.com/',
                    query: {
                        api_key: '${apiKey}'
                    }
                }
            },
            endpoint: '/api/test?foo=bar',
            baseUrlOverride: 'https://override.com'
        });

        const result = buildProxyURL({
            config,
            connection: getTestConnection({
                credentials: { type: 'API_KEY', apiKey: 'sweet-secret-token' }
            })
        });

        expect(result).toBe('https://override.com/api/test?foo=bar&api_key=sweet-secret-token');
    });

    it('should insert a proxy query and a headers', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: {
                    base_url: 'https://example.com/',
                    query: {
                        api_key: '${apiKey}'
                    },
                    headers: {
                        'x-custom-header': 'custom value',
                        'y-custom-header': 'custom values',
                        'my-token': '${apiKey}'
                    }
                }
            },
            endpoint: '/api/test?foo=bar',
            baseUrlOverride: 'https://override.com'
        });
        const connection = getTestConnection({
            credentials: { type: 'API_KEY', apiKey: 'sweet-secret-token' }
        });
        const url = buildProxyURL({ config, connection });

        expect(url).toBe('https://override.com/api/test?foo=bar&api_key=sweet-secret-token');

        const headers = buildProxyHeaders({ config, connection, url: 'https://override.com/api/test?foo=bar&api_key=sweet-secret-token' });

        expect(headers).toEqual({
            'x-custom-header': 'custom value',
            'y-custom-header': 'custom values',
            'my-token': 'sweet-secret-token'
        });
    });

    it('should handle Proxy base URL interpolation with connection configuration param', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'OAUTH2',
                proxy: {
                    base_url: 'https://www.zohoapis.${connectionConfig.extension}'
                }
            }
        });

        const url = buildProxyURL({
            config,
            connection: getTestConnection({
                credentials: { type: 'API_KEY', apiKey: 'sweet-secret-token' },
                connection_config: { extension: 'eu' }
            })
        });

        expect(url).toBe('https://www.zohoapis.eu/api/test');
    });

    it('should handle Proxy base URL interpolation with connection metadata param', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'OAUTH2',
                proxy: {
                    base_url: '${metadata.instance_url}'
                }
            }
        });

        const url = buildProxyURL({
            config,
            connection: getTestConnection({
                credentials: { type: 'API_KEY', apiKey: 'sweet-secret-token' },
                metadata: { instance_url: 'https://myinstanceurl.com' }
            })
        });

        expect(url).toBe('https://myinstanceurl.com/api/test');
    });

    it('should handle Proxy base URL interpolation where connection configuration param is present', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'OAUTH2',
                proxy: {
                    base_url: '${connectionConfig.api_base_url_for_customer} || https://api.gong.io'
                }
            }
        });

        const url = buildProxyURL({
            config,
            connection: getTestConnection({
                credentials: { type: 'API_KEY', apiKey: 'sweet-secret-token' },
                connection_config: { api_base_url_for_customer: 'https://company-17.api.gong.io' }
            })
        });

        expect(url).toBe('https://company-17.api.gong.io/api/test');
    });

    it('should handle Proxy base URL interpolation where connection configuration param is absent', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'OAUTH2',
                proxy: {
                    base_url: '${connectionConfig.api_base_url_for_customer}||https://api.gong.io'
                }
            }
        });

        const url = buildProxyURL({
            config,
            connection: getTestConnection({
                credentials: { type: 'API_KEY', apiKey: 'sweet-secret-token' }
            })
        });

        expect(url).toBe('https://api.gong.io/api/test');
    });

    it('should use ConnectWise PSA custom hostname when provided', () => {
        const url = buildProxyURL({
            config: getDefaultProxy({
                provider: {
                    auth_mode: 'BASIC',
                    proxy: {
                        base_url:
                            'https://${connectionConfig.hostname}/v4_6_release/apis/3.0 || https://${connectionConfig.subdomain}.myconnectwise.net/v4_6_release/apis/3.0'
                    }
                }
            }),
            connection: getTestConnection({
                credentials: { type: 'BASIC', username: 'testuser', password: 'testpassword' },
                connection_config: { hostname: 'psa.example.com', subdomain: 'api-na' }
            })
        });

        expect(url).toBe('https://psa.example.com/v4_6_release/apis/3.0/api/test');
    });

    it('should keep ConnectWise PSA subdomain behavior when custom hostname is absent', () => {
        const url = buildProxyURL({
            config: getDefaultProxy({
                provider: {
                    auth_mode: 'BASIC',
                    proxy: {
                        base_url:
                            'https://${connectionConfig.hostname}/v4_6_release/apis/3.0 || https://${connectionConfig.subdomain}.myconnectwise.net/v4_6_release/apis/3.0'
                    }
                }
            }),
            connection: getTestConnection({
                credentials: { type: 'BASIC', username: 'testuser', password: 'testpassword' },
                connection_config: { subdomain: 'api-na' }
            })
        });

        expect(url).toBe('https://api-na.myconnectwise.net/v4_6_release/apis/3.0/api/test');
    });

    it('should handle Proxy base URL interpolation with hostname when connection configuration param is present', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'BASIC',
                proxy: {
                    base_url: 'https://${connectionConfig.hostname} || https://amplitude.com'
                }
            }
        });

        const url = buildProxyURL({
            config,
            connection: getTestConnection({
                credentials: { type: 'BASIC', username: 'testuser', password: 'testpassword' },
                connection_config: { hostname: 'analytics.eu.amplitude.com' }
            })
        });

        expect(url).toBe('https://analytics.eu.amplitude.com/api/test');
    });

    it('should handle Proxy base URL interpolation with hostname fallback when connection configuration param is absent', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'BASIC',
                proxy: {
                    base_url: 'https://${connectionConfig.hostname} || https://amplitude.com'
                }
            }
        });

        const url = buildProxyURL({
            config,
            connection: getTestConnection({
                credentials: { type: 'BASIC', username: 'testuser', password: 'testpassword' }
            })
        });

        expect(url).toBe('https://amplitude.com/api/test');
    });

    describe('zoho-desk regional base URL', () => {
        const zohoDeskProxy = (endpoint = '/test') => {
            const provider = getProvider('zoho-desk');
            if (!provider) {
                throw new Error('unknown provider zoho-desk');
            }
            return getDefaultProxy({ endpoint, provider });
        };
        const zohoConnection = (connection_config: Record<string, string>) =>
            getTestConnection({
                credentials: { type: 'OAUTH2', access_token: 'token', raw: {} },
                connection_config
            });

        it.each([
            ['com', 'https://desk.zoho.com/api/test'],
            ['in', 'https://desk.zoho.in/api/test'],
            ['eu', 'https://desk.zoho.eu/api/test'],
            ['com.au', 'https://desk.zoho.com.au/api/test'],
            ['com.cn', 'https://desk.zoho.com.cn/api/test'],
            ['jp', 'https://desk.zoho.jp/api/test'],
            ['sa', 'https://desk.zoho.sa/api/test'],
            ['ae', 'https://desk.zoho.ae/api/test'],
            ['ca', 'https://desk.zohocloud.ca/api/test']
        ])('uses the regional host for extension %s', (extension, expected) => {
            const url = buildProxyURL({ config: zohoDeskProxy(), connection: zohoConnection({ extension }) });

            expect(url).toBe(expected);
        });

        it('falls back to the US host when the connection has no extension', () => {
            const url = buildProxyURL({ config: zohoDeskProxy(), connection: zohoConnection({}) });

            expect(url).toBe('https://desk.zoho.com/api/test');
        });

        it.each([
            ['com', 'https://desk.zoho.com/api/v1/tickets?limit=10', 'https://desk.zoho.com/api/v1/tickets?limit=10'],
            ['eu', 'https://desk.zoho.eu/api/v1/tickets', 'https://desk.zoho.eu/api/v1/tickets'],
            ['ca', 'https://desk.zohocloud.ca/api/v1/tickets', 'https://desk.zohocloud.ca/api/v1/tickets']
        ])('does not duplicate the regional base when the endpoint is absolute (extension %s)', (extension, endpoint, expected) => {
            const url = buildProxyURL({ config: zohoDeskProxy(endpoint), connection: zohoConnection({ extension }) });

            expect(url).toBe(expected);
        });

        it('does not strip a resolved base that only shares a prefix with the endpoint host', () => {
            const url = buildProxyURL({ config: zohoDeskProxy('https://desk.zoho.com/apix/v1'), connection: zohoConnection({ extension: 'com' }) });

            expect(url).toBe('https://desk.zoho.com/api/https://desk.zoho.com/apix/v1');
        });

        it('leaves www.zohoapis.ca untouched for Canadian Zoho connections', () => {
            const provider = getProvider('zoho');
            if (!provider) {
                throw new Error('unknown provider zoho');
            }

            const url = buildProxyURL({ config: getDefaultProxy({ endpoint: '/test', provider }), connection: zohoConnection({ extension: 'ca' }) });

            expect(url).toBe('https://www.zohoapis.ca/test');
        });
    });

    describe.each([
        ['zoho-calendar', 'calendar', '/api'],
        ['zoho-people', 'people', '']
    ])('%s regional base URL', (providerKey, service, path) => {
        const zohoProxy = (endpoint = '/test') => {
            const provider = getProvider(providerKey);
            if (!provider) {
                throw new Error(`unknown provider ${providerKey}`);
            }
            return getDefaultProxy({ endpoint, provider });
        };
        const zohoConnection = (connection_config: Record<string, string>) =>
            getTestConnection({
                credentials: { type: 'OAUTH2', access_token: 'token', raw: {} },
                connection_config
            });

        it.each([
            ['com', `https://${service}.zoho.com${path}/test`],
            ['eu', `https://${service}.zoho.eu${path}/test`],
            ['in', `https://${service}.zoho.in${path}/test`],
            ['com.au', `https://${service}.zoho.com.au${path}/test`],
            ['com.cn', `https://${service}.zoho.com.cn${path}/test`],
            ['jp', `https://${service}.zoho.jp${path}/test`],
            ['sa', `https://${service}.zoho.sa${path}/test`],
            ['ae', `https://${service}.zoho.ae${path}/test`],
            ['ca', `https://${service}.zohocloud.ca${path}/test`]
        ])('uses the regional host for extension %s', (extension, expected) => {
            const url = buildProxyURL({ config: zohoProxy(), connection: zohoConnection({ extension }) });

            expect(url).toBe(expected);
        });

        it.each([
            ['no extension', {}],
            ['an empty extension', { extension: '' }]
        ])('falls back to the US host when the connection has %s', (_, connectionConfig) => {
            const url = buildProxyURL({ config: zohoProxy(), connection: zohoConnection(connectionConfig) });

            expect(url).toBe(`https://${service}.zoho.com${path}/test`);
        });

        it.each([
            ['com', `https://${service}.zoho.com${path}/test?limit=10`, `https://${service}.zoho.com${path}/test?limit=10`],
            ['eu', `https://${service}.zoho.eu${path}/test`, `https://${service}.zoho.eu${path}/test`],
            ['ca', `https://${service}.zohocloud.ca${path}/test`, `https://${service}.zohocloud.ca${path}/test`]
        ])('does not duplicate the regional base when the endpoint is absolute (extension %s)', (extension, endpoint, expected) => {
            const url = buildProxyURL({ config: zohoProxy(endpoint), connection: zohoConnection({ extension }) });

            expect(url).toBe(expected);
        });

        it('does not duplicate the US base when the endpoint is absolute and the connection has no extension', () => {
            const url = buildProxyURL({ config: zohoProxy(`https://${service}.zoho.com${path}/test`), connection: zohoConnection({}) });

            expect(url).toBe(`https://${service}.zoho.com${path}/test`);
        });
    });

    it.each([
        ['send', 'https://send.api.mailtrap.io/api/test'],
        ['sandbox', 'https://sandbox.api.mailtrap.io/api/test']
    ])('should build the base URL from the selected subdomain %s (e.g. mailtrap)', (subdomain, expected) => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: {
                    base_url: 'https://${connectionConfig.subdomain}.api.mailtrap.io'
                }
            }
        });

        const url = buildProxyURL({
            config,
            connection: getTestConnection({
                credentials: { type: 'API_KEY', apiKey: 'test-key' },
                connection_config: { subdomain }
            })
        });

        expect(url).toBe(expected);
    });

    it('should fall back to second base URL when first connectionConfig param is absent (e.g. amazon-selling-partner without subdomain)', () => {
        const url = buildProxyURL({
            config: getDefaultProxy({
                provider: {
                    auth_mode: 'OAUTH2',
                    proxy: {
                        base_url:
                            'https://${connectionConfig.subdomain}-${connectionConfig.region}.amazon.com || https://sellingpartnerapi-${connectionConfig.region}.amazon.com'
                    }
                }
            }),
            connection: getTestConnection({
                credentials: { type: 'OAUTH2', access_token: 'token', raw: {} },
                connection_config: { region: 'na' }
            })
        });

        expect(url).toBe('https://sellingpartnerapi-na.amazon.com/api/test');
    });

    it('should use first base URL when subdomain connectionConfig param is present (e.g. amazon-selling-partner with subdomain)', () => {
        const url = buildProxyURL({
            config: getDefaultProxy({
                provider: {
                    auth_mode: 'OAUTH2',
                    proxy: {
                        base_url:
                            'https://${connectionConfig.subdomain}-${connectionConfig.region}.amazon.com || https://sellingpartnerapi-${connectionConfig.region}.amazon.com'
                    }
                }
            }),
            connection: getTestConnection({
                credentials: { type: 'OAUTH2', access_token: 'token', raw: {} },
                connection_config: { subdomain: 'sellingpartnerapi', region: 'eu' }
            })
        });

        expect(url).toBe('https://sellingpartnerapi-eu.amazon.com/api/test');
    });

    it('should construct url with a string query params with ?', () => {
        const url = buildProxyURL({
            config: getDefaultProxy({
                provider: {
                    auth_mode: 'OAUTH2',
                    proxy: {
                        base_url: 'https://example.com'
                    }
                },
                params: '?foo=bar'
            }),
            connection: getTestConnection()
        });

        expect(url).toBe('https://example.com/api/test?foo=bar');
    });

    it('should construct url with a string query params without ?', () => {
        const url = buildProxyURL({
            config: getDefaultProxy({
                provider: {
                    auth_mode: 'OAUTH2',
                    proxy: {
                        base_url: 'https://example.com'
                    }
                },
                params: 'foo=bar'
            }),
            connection: getTestConnection()
        });

        expect(url).toBe('https://example.com/api/test?foo=bar');
    });

    it('should throw when setting query params in both endpoint and params', () => {
        expect(() => {
            buildProxyURL({
                config: getDefaultProxy({
                    provider: {
                        auth_mode: 'OAUTH2',
                        proxy: {
                            base_url: 'https://example.com'
                        }
                    },
                    endpoint: 'https://example.com?bar=foo',
                    params: '?foo=bar'
                }),
                connection: getTestConnection()
            });
        }).toThrow(new ProxyError('invalid_query_params', 'Can not set query params in endpoint and in params'));
    });

    it('should handle array', () => {
        const url = buildProxyURL({
            config: getDefaultProxy({
                provider: {
                    auth_mode: 'OAUTH2',
                    proxy: {
                        base_url: 'https://example.com'
                    }
                },
                params: { ids: [1, 2] }
            }),
            connection: getTestConnection()
        });

        expect(url).toBe('https://example.com/api/test?ids=1%2C2');
    });

    it('should handle proxy query parameters with connection config interpolation', () => {
        const url = buildProxyURL({
            config: getDefaultProxy({
                provider: {
                    auth_mode: 'API_KEY',
                    proxy: {
                        base_url: 'https://example.com',
                        query: {
                            application_key: '${connectionConfig.application_key}',
                            accesskey: '${connectionConfig.access_key}',
                            version: 'v1'
                        }
                    }
                }
            }),
            connection: getTestConnection({
                connection_config: {
                    application_key: 'app-key-123',
                    access_key: 'access-key-456'
                }
            })
        });

        expect(url).toBe('https://example.com/api/test?application_key=app-key-123&accesskey=access-key-456&version=v1');
    });

    it('should handle proxy query parameters with simple key-value pairs', () => {
        const url = buildProxyURL({
            config: getDefaultProxy({
                provider: {
                    auth_mode: 'API_KEY',
                    proxy: {
                        base_url: 'https://example.com',
                        query: {
                            api_version: 'v2',
                            format: 'json',
                            debug: 'true'
                        }
                    }
                }
            }),
            connection: getTestConnection()
        });

        expect(url).toBe('https://example.com/api/test?api_version=v2&format=json&debug=true');
    });

    it('should handle mixed proxy query parameters (connection config and simple values)', () => {
        const url = buildProxyURL({
            config: getDefaultProxy({
                provider: {
                    auth_mode: 'API_KEY',
                    proxy: {
                        base_url: 'https://example.com',
                        query: {
                            application_key: '${connectionConfig.application_key}',
                            version: 'v1',
                            accesskey: '${connectionConfig.access_key}',
                            format: 'json'
                        }
                    }
                }
            }),
            connection: getTestConnection({
                connection_config: {
                    application_key: 'app-key-789',
                    access_key: 'access-key-101'
                }
            })
        });

        expect(url).toBe('https://example.com/api/test?application_key=app-key-789&version=v1&accesskey=access-key-101&format=json');
    });

    it('should handle proxy query parameters with missing connection config values', () => {
        const url = buildProxyURL({
            config: getDefaultProxy({
                provider: {
                    auth_mode: 'API_KEY',
                    proxy: {
                        base_url: 'https://example.com',
                        query: {
                            application_key: '${connectionConfig.application_key}',
                            version: 'v1',
                            missing_key: '${connectionConfig.missing_key}'
                        }
                    }
                }
            }),
            connection: getTestConnection({
                connection_config: {
                    application_key: 'app-key-123'
                }
            })
        });

        expect(url).toBe('https://example.com/api/test?application_key=app-key-123&version=v1');
    });

    it('should handle proxy query parameters with existing URL query params', () => {
        const url = buildProxyURL({
            config: getDefaultProxy({
                provider: {
                    auth_mode: 'API_KEY',
                    proxy: {
                        base_url: 'https://example.com',
                        query: {
                            application_key: '${connectionConfig.application_key}',
                            version: 'v1'
                        }
                    }
                },
                endpoint: '/api/test?existing=param'
            }),
            connection: getTestConnection({
                connection_config: {
                    application_key: 'app-key-123'
                }
            })
        });

        expect(url).toBe('https://example.com/api/test?existing=param&application_key=app-key-123&version=v1');
    });

    it('should interpolate ${apiKey} in the base URL', () => {
        const url = buildProxyURL({
            config: getDefaultProxy({
                provider: {
                    auth_mode: 'API_KEY',
                    proxy: {
                        base_url: 'https://${apiKey}.example.com'
                    }
                },
                endpoint: '/api/test'
            }),
            connection: getTestConnection({
                credentials: { type: 'API_KEY', apiKey: 'my-secret-key' }
            })
        });

        expect(url).toBe('https://my-secret-key.example.com/api/test');
    });

    it('TWO_STEP: interpolates ${accessToken} in proxy.query from credentials.token', () => {
        const url = buildProxyURL({
            config: getDefaultProxy({
                provider: {
                    auth_mode: 'TWO_STEP',
                    proxy: {
                        base_url: 'https://api.example.com',
                        query: {
                            authToken: '${accessToken}'
                        }
                    }
                }
            }),
            connection: getTestConnection({
                credentials: {
                    type: 'TWO_STEP',
                    token: 'my-auth-token',
                    raw: { authToken: 'my-auth-token', accountID: 'acc-123' }
                }
            })
        });

        expect(url).toBe('https://api.example.com/api/test?authToken=my-auth-token');
    });

    it('TWO_STEP: interpolates ${credentials.raw.xxx} in proxy.query', () => {
        const url = buildProxyURL({
            config: getDefaultProxy({
                provider: {
                    auth_mode: 'TWO_STEP',
                    proxy: {
                        base_url: 'https://api.example.com',
                        query: {
                            account_id: '${credentials.raw.accountID}'
                        }
                    }
                }
            }),
            connection: getTestConnection({
                credentials: {
                    type: 'TWO_STEP',
                    token: 'my-auth-token',
                    raw: { authToken: 'my-auth-token', accountID: 'acc-123' }
                }
            })
        });

        expect(url).toBe('https://api.example.com/api/test?account_id=acc-123');
    });

    it('TWO_STEP: interpolates both ${accessToken} and ${credentials.raw.xxx} in proxy.query (ShopVox pattern)', () => {
        const url = buildProxyURL({
            config: getDefaultProxy({
                provider: {
                    auth_mode: 'TWO_STEP',
                    proxy: {
                        base_url: 'https://api.shopvox.com/',
                        query: {
                            authToken: '${accessToken}',
                            account_id: '${credentials.raw.accountID}'
                        }
                    }
                }
            }),
            connection: getTestConnection({
                credentials: {
                    type: 'TWO_STEP',
                    token: 'shopvox-auth-token',
                    raw: { authToken: 'shopvox-auth-token', accountID: '42' }
                }
            })
        });

        expect(url).toBe('https://api.shopvox.com/api/test?authToken=shopvox-auth-token&account_id=42');
    });
});

describe('getAxiosConfiguration', () => {
    it.each(['PROPFIND', 'REPORT'] as const)('forwards the request body for WebDAV/CalDAV method %s (e.g. Apple Calendar)', (method) => {
        const config = getDefaultProxy({
            method,
            data: '<propfind xmlns="DAV:"><prop><current-user-principal/></prop></propfind>',
            provider: {
                auth_mode: 'BASIC',
                proxy: { base_url: 'https://caldav.icloud.com' }
            }
        });

        const axiosConfig = getAxiosConfiguration({
            proxyConfig: config,
            connection: getTestConnection({ credentials: { type: 'BASIC', username: 'user@icloud.com', password: 'app-specific-pw' } })
        });

        expect(axiosConfig.method).toBe(method);
        expect(axiosConfig.data).toBe('<propfind xmlns="DAV:"><prop><current-user-principal/></prop></propfind>');
    });

    it('should set beforeRedirect by default (headers are forwarded on redirect by default)', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: { base_url: 'https://api.example.com' }
            }
        });

        const axiosConfig = getAxiosConfiguration({
            proxyConfig: config,
            connection: getTestConnection({ credentials: { type: 'API_KEY', apiKey: 'secret' } })
        });

        expect(axiosConfig.beforeRedirect).toBeDefined();
    });

    it('should not forward headers when forwardHeadersOnRedirect is false', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: { base_url: 'https://api.example.com' }
            },
            forwardHeadersOnRedirect: false
        });

        const axiosConfig = getAxiosConfiguration({
            proxyConfig: config,
            connection: getTestConnection({ credentials: { type: 'API_KEY', apiKey: 'secret' } })
        });

        const redirectOptions: Record<string, any> = { headers: {} };
        (axiosConfig.beforeRedirect as (opts: Record<string, any>) => void)(redirectOptions);
        expect(redirectOptions['headers']['authorization']).toBeUndefined();
    });

    it('should forward headers when forwardHeadersOnRedirect is true', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'OAUTH2',
                proxy: { base_url: 'https://api.example.com' }
            },
            forwardHeadersOnRedirect: true
        });

        const axiosConfig = getAxiosConfiguration({
            proxyConfig: config,
            connection: getTestConnection({ credentials: { type: 'OAUTH2', access_token: 'tok123', raw: {} } })
        });

        const redirectOptions: Record<string, any> = { headers: {} };
        (axiosConfig.beforeRedirect as (opts: Record<string, any>) => void)(redirectOptions);
        expect(redirectOptions['headers']['authorization']).toBe('Bearer tok123');
    });

    it('invokes validateProxyRedirectUrl with redirect href before other beforeRedirect work', () => {
        const seen: string[] = [];
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: { base_url: 'https://api.example.com' }
            },
            validateProxyRedirectUrl: (absoluteUrl) => {
                seen.push(absoluteUrl);
            }
        });

        const axiosConfig = getAxiosConfiguration({
            proxyConfig: config,
            connection: getTestConnection({ credentials: { type: 'API_KEY', apiKey: 'secret' } })
        });

        const redirectDetails = { headers: {} as Record<string, string>, statusCode: 302 };
        const requestDetails = { headers: {} as Record<string, string>, url: 'https://api.example.com', method: 'GET' };
        axiosConfig.beforeRedirect!({ href: 'https://redirect.example/next', headers: {} }, redirectDetails, requestDetails);

        expect(seen).toEqual(['https://redirect.example/next']);
    });

    it('propagates throw from validateProxyRedirectUrl', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: { base_url: 'https://api.example.com' }
            },
            validateProxyRedirectUrl: () => {
                throw new ProxyError('proxy_redirect_to_denied_host', 'blocked');
            }
        });

        const axiosConfig = getAxiosConfiguration({
            proxyConfig: config,
            connection: getTestConnection({ credentials: { type: 'API_KEY', apiKey: 'secret' } })
        });

        const redirectDetails = { headers: {} as Record<string, string>, statusCode: 302 };
        const requestDetails = { headers: {} as Record<string, string>, url: 'https://api.example.com', method: 'GET' };
        expect(() => axiosConfig.beforeRedirect!({ href: 'https://redirect.example/next', headers: {} }, redirectDetails, requestDetails)).toThrow(ProxyError);
    });

    it('invokes validateProxyRequestUrl with the resolved outbound URL', () => {
        const seen: string[] = [];
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: { base_url: 'https://api.example.com' }
            },
            endpoint: '/v1/items',
            validateProxyRequestUrl: ({ absoluteUrl }) => {
                seen.push(absoluteUrl);
            }
        });

        getAxiosConfiguration({
            proxyConfig: config,
            connection: getTestConnection({ credentials: { type: 'API_KEY', apiKey: 'secret' } })
        });

        expect(seen).toEqual(['https://api.example.com/v1/items']);
    });

    it('propagates throw from validateProxyRequestUrl', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: { base_url: 'https://api.example.com' }
            },
            validateProxyRequestUrl: () => {
                throw new ProxyError('base_url_override_not_allowed', 'blocked');
            }
        });

        expect(() =>
            getAxiosConfiguration({
                proxyConfig: config,
                connection: getTestConnection({ credentials: { type: 'API_KEY', apiKey: 'secret' } })
            })
        ).toThrow(ProxyError);
    });
});

describe('absoluteUrlFromRedirectRequestOptions', () => {
    it('returns href when present', () => {
        expect(absoluteUrlFromRedirectRequestOptions({ href: 'https://a.example/path' })).toBe('https://a.example/path');
    });

    it('composes from protocol host path when href missing', () => {
        expect(
            absoluteUrlFromRedirectRequestOptions({
                protocol: 'https:',
                host: 'api.example.com',
                path: '/p?q=1'
            })
        ).toBe('https://api.example.com/p?q=1');
    });
});

describe('getProxyConfiguration', () => {
    it('should fail if no endpoint', () => {
        const externalConfig: UserProvidedProxyConfiguration = {
            method: 'GET',
            providerConfigKey: 'provider-config-key-1',
            endpoint: ''
        };
        const internalConfig: InternalProxyConfiguration = {
            providerName: 'provider-1'
        };

        const res = getProxyConfiguration({ externalConfig, internalConfig });
        if (res.isOk()) {
            expect(res.value).toBe(Error);
            return;
        }

        const err = res.error;
        expect(err).toStrictEqual(new ProxyError('missing_api_url'));
    });

    it('should fail if no providerConfigKey', () => {
        const externalConfig: UserProvidedProxyConfiguration = {
            method: 'GET',
            providerConfigKey: '',
            endpoint: 'https://example.com'
        };
        const internalConfig: InternalProxyConfiguration = {
            providerName: 'provider-1'
        };

        const res = getProxyConfiguration({ externalConfig, internalConfig });
        if (res.isOk()) {
            expect(res.value).toBe(Error);
            return;
        }

        const err = res.error;
        expect(err).toStrictEqual(new ProxyError('missing_provider'));
    });

    it('should fail if unknown provider', () => {
        const externalConfig: UserProvidedProxyConfiguration = {
            method: 'GET',
            providerConfigKey: 'provider-config-key-1',
            endpoint: 'https://example.com'
        };
        const internalConfig: InternalProxyConfiguration = {
            providerName: 'unknown'
        };

        const res = getProxyConfiguration({ externalConfig, internalConfig });
        if (res.isOk()) {
            expect(res.value).toBe(Error);
            return;
        }

        const err = res.error;
        expect(err).toStrictEqual(new ProxyError('unknown_provider'));
    });

    it('should succeed', () => {
        const externalConfig: UserProvidedProxyConfiguration = {
            method: 'GET',
            providerConfigKey: 'provider-config-key-1',
            endpoint: '/api/test',
            retries: 3,
            baseUrlOverride: 'https://api.github.com.override',
            headers: {
                'x-custom': 'custom-value'
            },
            params: { foo: 'bar' },
            responseType: 'blob'
        };
        const internalConfig: InternalProxyConfiguration = {
            providerName: 'github'
        };

        const res = getProxyConfiguration({ externalConfig, internalConfig });
        if (res.isErr()) {
            throw res.error;
        }

        const val = res.value;
        expect(val).toMatchObject({
            endpoint: '/api/test',
            method: 'GET',
            provider: {
                auth_mode: 'OAUTH2',
                authorization_url: 'https://github.com/login/oauth/authorize',
                token_url: 'https://github.com/login/oauth/access_token',
                proxy: {
                    base_url: 'https://api.github.com'
                },
                docs: 'https://nango.dev/docs/api-integrations/github'
            },
            providerName: 'github',
            providerConfigKey: 'provider-config-key-1',
            headers: {
                'x-custom': 'custom-value'
            },
            retries: 3,
            baseUrlOverride: 'https://api.github.com.override',
            decompress: false,
            params: { foo: 'bar' },
            responseType: 'blob'
        });
    });

    it('passes through validateProxyRedirectUrl', () => {
        const validateProxyRedirectUrl = (url: string): void => {
            void url;
        };
        const externalConfig: UserProvidedProxyConfiguration = {
            method: 'GET',
            providerConfigKey: 'provider-config-key-1',
            endpoint: '/api/test',
            baseUrlOverride: 'https://api.github.com.override',
            validateProxyRedirectUrl
        };
        const internalConfig: InternalProxyConfiguration = {
            providerName: 'github'
        };

        const res = getProxyConfiguration({ externalConfig, internalConfig });
        if (res.isErr()) {
            throw res.error;
        }

        expect(res.value.validateProxyRedirectUrl).toBe(validateProxyRedirectUrl);
    });

    it('passes through validateProxyRequestUrl', () => {
        const validateProxyRequestUrl = (): void => {};
        const externalConfig: UserProvidedProxyConfiguration = {
            method: 'GET',
            providerConfigKey: 'provider-config-key-1',
            endpoint: '/api/test',
            validateProxyRequestUrl
        };
        const internalConfig: InternalProxyConfiguration = {
            providerName: 'github'
        };

        const res = getProxyConfiguration({ externalConfig, internalConfig });
        if (res.isErr()) {
            throw res.error;
        }

        expect(res.value.validateProxyRequestUrl).toBe(validateProxyRequestUrl);
    });
});

describe('buildCanonicalParams', () => {
    describe('GET — query string from endpoint', () => {
        it('returns empty string when no query string', () => {
            expect(buildCanonicalParams('GET', undefined, '')).toBe('');
        });

        it('returns single param encoded', () => {
            expect(buildCanonicalParams('GET', undefined, 'username=root')).toBe('username=root');
        });

        it('sorts params lexicographically by key', () => {
            expect(buildCanonicalParams('GET', undefined, 'username=root&realname=First Last')).toBe('realname=First%20Last&username=root');
        });

        it('uses uppercase hex digits', () => {
            expect(buildCanonicalParams('GET', undefined, 'email=user@example.com')).toBe('email=user%40example.com');
        });

        it('does not encode RFC 3986 unreserved chars (A-Za-z0-9 - _ . ~)', () => {
            expect(buildCanonicalParams('GET', undefined, 'q=hello-world_test.value~')).toBe('q=hello-world_test.value~');
        });

        it('decodes then re-encodes existing encoding', () => {
            // input already has %20, should decode and re-encode with uppercase
            expect(buildCanonicalParams('GET', undefined, 'realname=First%20Last&username=root')).toBe('realname=First%20Last&username=root');
        });

        it('handles multiple params already sorted', () => {
            expect(buildCanonicalParams('GET', undefined, 'limit=10&offset=0')).toBe('limit=10&offset=0');
        });
    });

    describe('DELETE — same as GET (query string)', () => {
        it('uses query string for DELETE', () => {
            expect(buildCanonicalParams('DELETE', undefined, 'id=123')).toBe('id=123');
        });
    });

    describe('POST — body params (Buffer)', () => {
        it('parses form-encoded Buffer body', () => {
            const body = Buffer.from('name=My%20Group&desc=Test');
            expect(buildCanonicalParams('POST', body, '')).toBe('desc=Test&name=My%20Group');
        });

        it('returns empty string for empty Buffer', () => {
            expect(buildCanonicalParams('POST', Buffer.from(''), '')).toBe('');
        });
    });

    describe('POST — body params (string)', () => {
        it('parses form-encoded string body', () => {
            expect(buildCanonicalParams('POST', 'name=My%20Group', '')).toBe('name=My%20Group');
        });

        it('strips leading ? from string body', () => {
            expect(buildCanonicalParams('POST', '?name=test', '')).toBe('name=test');
        });

        it('sorts string body params', () => {
            expect(buildCanonicalParams('POST', 'username=root&realname=First%20Last', '')).toBe('realname=First%20Last&username=root');
        });
    });

    describe('POST — body params (plain object)', () => {
        it('encodes plain object body', () => {
            expect(buildCanonicalParams('POST', { name: 'My Group' }, '')).toBe('name=My%20Group');
        });

        it('sorts plain object keys', () => {
            expect(buildCanonicalParams('POST', { username: 'root', realname: 'First Last' }, '')).toBe('realname=First%20Last&username=root');
        });

        it('returns empty string for null data', () => {
            expect(buildCanonicalParams('POST', null, '')).toBe('');
        });

        it('returns empty string for FormData', () => {
            expect(buildCanonicalParams('POST', new FormData(), '')).toBe('');
        });
    });

    describe('encoding correctness', () => {
        it('encodes space as %20 (not +)', () => {
            expect(buildCanonicalParams('GET', undefined, 'q=hello world')).toBe('q=hello%20world');
        });

        it('encodes @ with uppercase hex', () => {
            expect(buildCanonicalParams('GET', undefined, 'email=a@b.com')).toBe('email=a%40b.com');
        });

        it('encodes ! ( ) * with uppercase hex', () => {
            const result = buildCanonicalParams('GET', undefined, 'q=a!b(c)d*e');
            expect(result).toBe('q=a%21b%28c%29d%2Ae');
        });
    });
});

describe('buildProxyHeaders TWO_STEP', () => {
    const twoStepBase = {
        auth_mode: 'TWO_STEP' as const,
        display_name: 'Test',
        docs: '',
        token_response: { token: 'token' }
    };

    const twoStepConnection = getTestConnection({
        credentials: { type: 'TWO_STEP', token: 'sess-token-123' } as unknown as TwoStepCredentials
    });

    it('adds Bearer by default when no proxy headers are configured', () => {
        const config = getDefaultProxy({ provider: { ...twoStepBase, proxy: { base_url: '' } } });
        const headers = buildProxyHeaders({ config, url: 'https://example.com', connection: twoStepConnection });
        expect(headers['authorization']).toBe('Bearer sess-token-123');
    });

    it('adds Bearer when proxy headers do not contain ${accessToken} or cookie', () => {
        const config = getDefaultProxy({
            provider: { ...twoStepBase, proxy: { base_url: '', headers: { 'x-custom': 'value' } } }
        });
        const headers = buildProxyHeaders({ config, url: 'https://example.com', connection: twoStepConnection });
        expect(headers['authorization']).toBe('Bearer sess-token-123');
    });

    it('still adds Bearer when cookie header does not reference ${credentials._cookies}', () => {
        const config = getDefaultProxy({
            provider: { ...twoStepBase, proxy: { base_url: '', headers: { cookie: 'static=value' } } }
        });
        const headers = buildProxyHeaders({ config, url: 'https://example.com', connection: twoStepConnection });
        expect(headers['authorization']).toBe('Bearer sess-token-123');
    });

    it('suppresses Bearer when a proxy header contains ${accessToken}', () => {
        const config = getDefaultProxy({
            provider: { ...twoStepBase, proxy: { base_url: '', headers: { 'x-token': '${accessToken}' } } }
        });
        const headers = buildProxyHeaders({ config, url: 'https://example.com', connection: twoStepConnection });
        expect(headers['authorization']).toBeUndefined();
        expect(headers['x-token']).toBe('sess-token-123');
    });

    it('suppresses Bearer when a cookie proxy header is present (session-cookie auth)', () => {
        const config = getDefaultProxy({
            provider: {
                ...twoStepBase,
                proxy: { base_url: '', headers: { cookie: '${credentials._cookies}' } }
            }
        });
        const connection = getTestConnection({
            credentials: { type: 'TWO_STEP', token: 'sess-token-123', _cookies: 'B1SESSION=sess-token-123; ROUTEID=node1' } as unknown as TwoStepCredentials
        });
        const headers = buildProxyHeaders({ config, url: 'https://example.com', connection });
        expect(headers['authorization']).toBeUndefined();
        expect(headers['cookie']).toBe('B1SESSION=sess-token-123; ROUTEID=node1');
    });

    it('cookie header resolves to only B1SESSION when ROUTEID is absent (single-node)', () => {
        const config = getDefaultProxy({
            provider: {
                ...twoStepBase,
                proxy: { base_url: '', headers: { cookie: '${credentials._cookies}' } }
            }
        });
        const connection = getTestConnection({
            credentials: { type: 'TWO_STEP', token: 'sess-token-123', _cookies: 'B1SESSION=sess-token-123' } as unknown as TwoStepCredentials
        });
        const headers = buildProxyHeaders({ config, url: 'https://example.com', connection });
        expect(headers['authorization']).toBeUndefined();
        expect(headers['cookie']).toBe('B1SESSION=sess-token-123');
    });
});

describe('deriveIntegrationConfigProxy (private-api-generic style)', () => {
    const genericProvider = {
        auth_mode: 'API_KEY' as const,
        display_name: 'Private API (Generic)',
        docs: '',
        // presence of integration_config opts the provider into per-integration proxy injection
        integration_config: { keyPlacement: { type: 'string' as const, title: 'Key placement', description: '', order: 1, automated: false } },
        proxy: { base_url: 'https://my-private-api' }
    };

    it('injects the API key into a custom header using the value template', () => {
        const config = getDefaultProxy({ provider: genericProvider });
        const axiosConfig = getAxiosConfiguration({
            proxyConfig: config,
            connection: getTestConnection({ credentials: { type: 'API_KEY', apiKey: 'secret-key' } }),
            integrationConfig: {
                oauth_client_id: null,
                oauth_client_secret: null,
                custom: { keyPlacement: 'header', keyName: 'Authorization', valueTemplate: 'Api-Key ${apiKey}', baseUrl: 'https://api.example.com' }
            }
        });

        expect((axiosConfig.headers as Record<string, string>)['authorization']).toBe('Api-Key secret-key');
        expect(axiosConfig.url).toBe('https://api.example.com/api/test');
    });

    it('injects the API key into a custom non-Authorization header', () => {
        const config = getDefaultProxy({ provider: genericProvider });
        const axiosConfig = getAxiosConfiguration({
            proxyConfig: config,
            connection: getTestConnection({ credentials: { type: 'API_KEY', apiKey: 'abc' } }),
            integrationConfig: {
                oauth_client_id: null,
                oauth_client_secret: null,
                custom: { keyPlacement: 'header', keyName: 'x-ai-calls-api-key', valueTemplate: '${apiKey}', baseUrl: 'https://api.example.com' }
            }
        });

        expect((axiosConfig.headers as Record<string, string>)['x-ai-calls-api-key']).toBe('abc');
    });

    it('injects the API key into a query param', () => {
        const config = getDefaultProxy({ provider: genericProvider });
        const axiosConfig = getAxiosConfiguration({
            proxyConfig: config,
            connection: getTestConnection({ credentials: { type: 'API_KEY', apiKey: 'qkey' } }),
            integrationConfig: {
                oauth_client_id: null,
                oauth_client_secret: null,
                custom: { keyPlacement: 'query', keyName: 'api_key', valueTemplate: '${apiKey}', baseUrl: 'https://api.example.com' }
            }
        });

        expect(axiosConfig.url).toBe('https://api.example.com/api/test?api_key=qkey');
    });

    it('is a no-op when the provider does not declare integration_config', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                display_name: 'x',
                docs: '',
                proxy: { base_url: 'https://static.example.com', headers: { authorization: 'Bearer ${apiKey}' } }
            }
        });
        const derived = deriveIntegrationConfigProxy({
            proxyConfig: config,
            integrationConfig: { oauth_client_id: null, oauth_client_secret: null, custom: { keyName: 'Authorization', valueTemplate: '${apiKey}' } }
        });
        expect(derived).toBe(config);
    });

    it('does not duplicate the base when the endpoint is absolute and equals the custom base', () => {
        const config = getDefaultProxy({ provider: genericProvider, endpoint: 'https://api.example.com/users' });
        const axiosConfig = getAxiosConfiguration({
            proxyConfig: config,
            connection: getTestConnection({ credentials: { type: 'API_KEY', apiKey: 'k' } }),
            integrationConfig: {
                oauth_client_id: null,
                oauth_client_secret: null,
                custom: { keyPlacement: 'header', keyName: 'Authorization', valueTemplate: '${apiKey}', baseUrl: 'https://api.example.com' }
            }
        });

        expect(axiosConfig.url).toBe('https://api.example.com/users');
    });

    it('does not duplicate the base when the absolute endpoint continues with a query string', () => {
        const config = getDefaultProxy({ provider: genericProvider, endpoint: 'https://api.example.com?foo=1' });
        const axiosConfig = getAxiosConfiguration({
            proxyConfig: config,
            connection: getTestConnection({ credentials: { type: 'API_KEY', apiKey: 'k' } }),
            integrationConfig: {
                oauth_client_id: null,
                oauth_client_secret: null,
                custom: { keyPlacement: 'header', keyName: 'Authorization', valueTemplate: '${apiKey}', baseUrl: 'https://api.example.com' }
            }
        });

        const parsed = new URL(axiosConfig.url as string);
        expect(parsed.host).toBe('api.example.com');
        expect(parsed.searchParams.get('foo')).toBe('1');
    });

    it('does not rewrite a different host that merely shares the base string prefix', () => {
        const config = getDefaultProxy({ provider: genericProvider, endpoint: 'https://api.example.com.evil.com/x' });
        const axiosConfig = getAxiosConfiguration({
            proxyConfig: config,
            connection: getTestConnection({ credentials: { type: 'API_KEY', apiKey: 'k' } }),
            integrationConfig: {
                oauth_client_id: null,
                oauth_client_secret: null,
                custom: { keyPlacement: 'header', keyName: 'Authorization', valueTemplate: '${apiKey}', baseUrl: 'https://api.example.com' }
            }
        });

        // The base is not stripped (no path boundary), so the request stays under the configured host, not evil.com.
        expect(new URL(axiosConfig.url as string).host).toBe('api.example.com');
    });
});

describe('buildProxyBody', () => {
    it('returns null when provider has no proxy.body defined', () => {
        const config = getDefaultProxy({
            provider: { auth_mode: 'API_KEY', proxy: { base_url: 'https://example.com' } }
        });
        expect(buildProxyBody({ config, connection: getTestConnection() })).toBeNull();
    });

    it('returns null when proxy.body is empty', () => {
        const config = getDefaultProxy({
            provider: { auth_mode: 'API_KEY', proxy: { base_url: 'https://example.com', body: {} } }
        });
        expect(buildProxyBody({ config, connection: getTestConnection() })).toBeNull();
    });

    it('includes literal values that contain no $ placeholders', () => {
        const config = getDefaultProxy({
            provider: { auth_mode: 'API_KEY', proxy: { base_url: 'https://example.com', body: { grant_type: 'client_credentials' } } }
        });
        const result = buildProxyBody({ config, connection: getTestConnection() });
        expect(result).toEqual({ grant_type: 'client_credentials' });
    });

    it('interpolates ${apiKey} for API_KEY credentials', () => {
        const config = getDefaultProxy({
            provider: { auth_mode: 'API_KEY', proxy: { base_url: 'https://example.com', body: { token: '${apiKey}' } } }
        });
        const result = buildProxyBody({
            config,
            connection: getTestConnection({ credentials: { type: 'API_KEY', apiKey: 'my-secret-key' } })
        });
        expect(result).toEqual({ token: 'my-secret-key' });
    });

    it('interpolates ${access_token} for OAUTH2 credentials', () => {
        const config = getDefaultProxy({
            provider: { auth_mode: 'OAUTH2', proxy: { base_url: 'https://example.com', body: { bearer: '${access_token}' } } }
        });
        const result = buildProxyBody({
            config,
            connection: getTestConnection({ credentials: { type: 'OAUTH2', access_token: 'oauth-tok', raw: {} } })
        });
        expect(result).toEqual({ bearer: 'oauth-tok' });
    });

    it('interpolates ${username} and ${password} for BASIC credentials', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'BASIC',
                proxy: { base_url: 'https://example.com', body: { user: '${username}', pass: '${password}' } }
            }
        });
        const result = buildProxyBody({
            config,
            connection: getTestConnection({ credentials: { type: 'BASIC', username: 'alice', password: 'secret' } })
        });
        expect(result).toEqual({ user: 'alice', pass: 'secret' });
    });

    it('interpolates ${credentials.token} for TWO_STEP credentials', () => {
        const config = getDefaultProxy({
            provider: { auth_mode: 'TWO_STEP', proxy: { base_url: 'https://example.com', body: { session: '${credentials.token}' } } }
        });
        const result = buildProxyBody({
            config,
            connection: getTestConnection({ credentials: { type: 'TWO_STEP', token: 'sess-abc' } as any })
        });
        expect(result).toEqual({ session: 'sess-abc' });
    });

    it('omits a key whose placeholder cannot be resolved', () => {
        const config = getDefaultProxy({
            provider: { auth_mode: 'OAUTH2', proxy: { base_url: 'https://example.com', body: { token: '${apiKey}' } } }
        });
        const result = buildProxyBody({
            config,
            connection: getTestConnection({ credentials: { type: 'OAUTH2', access_token: 'tok', raw: {} } })
        });
        expect(result).toBeNull();
    });

    it('interpolates connectionConfig values', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: { base_url: 'https://example.com', body: { account: '${connectionConfig.account_id}' } }
            }
        });
        const result = buildProxyBody({
            config,
            connection: getTestConnection({ connection_config: { account_id: 'acct-123' } })
        });
        expect(result).toEqual({ account: 'acct-123' });
    });

    it('omits a connectionConfig key when the value is missing from connection_config', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: { base_url: 'https://example.com', body: { account: '${connectionConfig.account_id}' } }
            }
        });
        const result = buildProxyBody({ config, connection: getTestConnection({ connection_config: {} }) });
        expect(result).toBeNull();
    });

    it('mixes literal, credential, and connectionConfig values in one body', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: {
                    base_url: 'https://example.com',
                    body: { grant_type: 'password', api_key: '${apiKey}', tenant: '${connectionConfig.tenant_id}' }
                }
            }
        });
        const result = buildProxyBody({
            config,
            connection: getTestConnection({
                credentials: { type: 'API_KEY', apiKey: 'key-abc' },
                connection_config: { tenant_id: 'tenant-xyz' }
            })
        });
        expect(result).toEqual({ grant_type: 'password', api_key: 'key-abc', tenant: 'tenant-xyz' });
    });

    it('skips non-string values in proxy.body', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: {
                    base_url: 'https://example.com',
                    body: { count: 42 as unknown as string, label: 'static' }
                }
            }
        });
        const result = buildProxyBody({ config, connection: getTestConnection() });
        expect(result).toEqual({ label: 'static' });
    });

    it('builds a nested object from a nested proxy.body map', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: {
                    base_url: 'https://example.com',
                    body: {
                        auth: {
                            acctId: '${connectionConfig.acctId}',
                            loginId: '${connectionConfig.loginId}',
                            key: '${apiKey}'
                        }
                    }
                }
            }
        });
        const result = buildProxyBody({
            config,
            connection: getTestConnection({
                credentials: { type: 'API_KEY', apiKey: 'my-secret-key' },
                connection_config: { acctId: '26878', loginId: 'TestUser' }
            })
        });
        expect(result).toEqual({ auth: { acctId: '26878', loginId: 'TestUser', key: 'my-secret-key' } });
    });

    it('drops unresolved keys from a nested proxy.body map but keeps the resolved ones', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: {
                    base_url: 'https://example.com',
                    body: {
                        auth: {
                            acctId: '${connectionConfig.acctId}',
                            key: '${apiKey}'
                        }
                    }
                }
            }
        });
        const result = buildProxyBody({
            config,
            connection: getTestConnection({ credentials: { type: 'API_KEY', apiKey: 'my-secret-key' }, connection_config: {} })
        });
        expect(result).toEqual({ auth: { key: 'my-secret-key' } });
    });

    it('omits a nested map entirely when none of its keys resolve', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: {
                    base_url: 'https://example.com',
                    body: { auth: { acctId: '${connectionConfig.acctId}' } }
                }
            }
        });
        const result = buildProxyBody({
            config,
            connection: getTestConnection({ connection_config: {} })
        });
        expect(result).toBeNull();
    });

    it('mixes flat and nested values in the same proxy.body map', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: {
                    base_url: 'https://example.com',
                    body: {
                        serviceId: '101',
                        auth: { key: '${apiKey}' }
                    }
                }
            }
        });
        const result = buildProxyBody({
            config,
            connection: getTestConnection({ credentials: { type: 'API_KEY', apiKey: 'my-secret-key' } })
        });
        expect(result).toEqual({ serviceId: '101', auth: { key: 'my-secret-key' } });
    });

    it('builds a value nested more than one level deep', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: {
                    base_url: 'https://example.com',
                    body: {
                        request: {
                            control: {
                                senderid: '${connectionConfig.senderId}',
                                password: '${apiKey}'
                            },
                            operation: {
                                authentication: {
                                    login: {
                                        userid: '${connectionConfig.userId}'
                                    }
                                }
                            }
                        }
                    }
                }
            }
        });
        const result = buildProxyBody({
            config,
            connection: getTestConnection({
                credentials: { type: 'API_KEY', apiKey: 'my-secret-key' },
                connection_config: { senderId: 'sender-1', userId: 'user-1' }
            })
        });
        expect(result).toEqual({
            request: {
                control: { senderid: 'sender-1', password: 'my-secret-key' },
                operation: { authentication: { login: { userid: 'user-1' } } }
            }
        });
    });

    it('drops an unresolved leaf several levels deep but keeps its siblings', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: {
                    base_url: 'https://example.com',
                    body: {
                        a: {
                            b: {
                                c: '${connectionConfig.missing}',
                                d: '${apiKey}'
                            }
                        }
                    }
                }
            }
        });
        const result = buildProxyBody({
            config,
            connection: getTestConnection({ credentials: { type: 'API_KEY', apiKey: 'my-secret-key' }, connection_config: {} })
        });
        expect(result).toEqual({ a: { b: { d: 'my-secret-key' } } });
    });

    it('omits a deeply nested map entirely when every leaf under it fails to resolve', () => {
        const config = getDefaultProxy({
            provider: {
                auth_mode: 'API_KEY',
                proxy: {
                    base_url: 'https://example.com',
                    body: {
                        a: { b: { c: '${connectionConfig.missing}' } }
                    }
                }
            }
        });
        const result = buildProxyBody({
            config,
            connection: getTestConnection({ connection_config: {} })
        });
        expect(result).toBeNull();
    });
});

describe('buildProxyBody merged into an existing request body', () => {
    const provider = {
        auth_mode: 'API_KEY' as const,
        proxy: {
            base_url: 'https://example.com',
            body: {
                auth: {
                    nested: {
                        key: '${apiKey}'
                    }
                }
            }
        }
    };

    it('injects a value nested more than one level deep into an existing URLSearchParams body using bracket notation', () => {
        const config = getDefaultProxy({
            provider,
            method: 'POST',
            data: new URLSearchParams({ existing: 'value' })
        });

        const axiosConfig = getAxiosConfiguration({
            proxyConfig: config,
            connection: getTestConnection({ credentials: { type: 'API_KEY', apiKey: 'my-secret-key' } })
        });

        expect((axiosConfig.data as URLSearchParams).toString()).toBe('existing=value&auth%5Bnested%5D%5Bkey%5D=my-secret-key');
    });

    it('injects a value nested more than one level deep into an existing FormData body using bracket notation', () => {
        const form = new FormData();
        form.append('existing', 'value');
        const config = getDefaultProxy({
            provider,
            method: 'POST',
            data: form
        });

        const axiosConfig = getAxiosConfiguration({
            proxyConfig: config,
            connection: getTestConnection({ credentials: { type: 'API_KEY', apiKey: 'my-secret-key' } })
        });

        const resultForm = axiosConfig.data as FormData;
        expect(resultForm).toBe(form);
        const buffer = resultForm.getBuffer().toString('utf8');
        expect(buffer).toContain('name="existing"');
        expect(buffer).toContain('name="auth[nested][key]"');
        expect(buffer).toContain('my-secret-key');
    });

    const providerDepth1 = {
        auth_mode: 'API_KEY' as const,
        proxy: {
            base_url: 'https://example.com',
            body: {
                auth: {
                    key: '${apiKey}'
                }
            }
        }
    };

    it('injects a value nested exactly one level deep into an existing URLSearchParams body using bracket notation', () => {
        const config = getDefaultProxy({
            provider: providerDepth1,
            method: 'POST',
            data: new URLSearchParams({ existing: 'value' })
        });

        const axiosConfig = getAxiosConfiguration({
            proxyConfig: config,
            connection: getTestConnection({ credentials: { type: 'API_KEY', apiKey: 'my-secret-key' } })
        });

        expect((axiosConfig.data as URLSearchParams).toString()).toBe('existing=value&auth%5Bkey%5D=my-secret-key');
    });

    it('injects a value nested exactly one level deep into an existing FormData body using bracket notation', () => {
        const form = new FormData();
        form.append('existing', 'value');
        const config = getDefaultProxy({
            provider: providerDepth1,
            method: 'POST',
            data: form
        });

        const axiosConfig = getAxiosConfiguration({
            proxyConfig: config,
            connection: getTestConnection({ credentials: { type: 'API_KEY', apiKey: 'my-secret-key' } })
        });

        const resultForm = axiosConfig.data as FormData;
        expect(resultForm).toBe(form);
        const buffer = resultForm.getBuffer().toString('utf8');
        expect(buffer).toContain('name="existing"');
        expect(buffer).toContain('name="auth[key]"');
        expect(buffer).toContain('my-secret-key');
    });

    const providerDepth3 = {
        auth_mode: 'API_KEY' as const,
        proxy: {
            base_url: 'https://example.com',
            body: {
                auth: {
                    a: {
                        b: {
                            key: '${apiKey}'
                        }
                    }
                }
            }
        }
    };

    it('injects a value nested three levels deep into an existing URLSearchParams body using bracket notation', () => {
        const config = getDefaultProxy({
            provider: providerDepth3,
            method: 'POST',
            data: new URLSearchParams({ existing: 'value' })
        });

        const axiosConfig = getAxiosConfiguration({
            proxyConfig: config,
            connection: getTestConnection({ credentials: { type: 'API_KEY', apiKey: 'my-secret-key' } })
        });

        expect((axiosConfig.data as URLSearchParams).toString()).toBe('existing=value&auth%5Ba%5D%5Bb%5D%5Bkey%5D=my-secret-key');
    });

    it('injects a value nested three levels deep into an existing FormData body using bracket notation', () => {
        const form = new FormData();
        form.append('existing', 'value');
        const config = getDefaultProxy({
            provider: providerDepth3,
            method: 'POST',
            data: form
        });

        const axiosConfig = getAxiosConfiguration({
            proxyConfig: config,
            connection: getTestConnection({ credentials: { type: 'API_KEY', apiKey: 'my-secret-key' } })
        });

        const resultForm = axiosConfig.data as FormData;
        expect(resultForm).toBe(form);
        const buffer = resultForm.getBuffer().toString('utf8');
        expect(buffer).toContain('name="existing"');
        expect(buffer).toContain('name="auth[a][b][key]"');
        expect(buffer).toContain('my-secret-key');
    });
});

describe('sage-member (real provider config)', () => {
    const provider = getProvider('sage-member');

    it('is defined in providers.yaml with the expected nested auth body', () => {
        // Guards against providers.yaml drifting out of sync with the nested-body test scenarios below.
        expect(provider).toMatchObject({
            auth_mode: 'API_KEY',
            proxy: {
                base_url: 'https://www.promoplace.com/ws/ws.dll',
                body: {
                    auth: {
                        acctId: '${connectionConfig.acctId}',
                        loginId: '${connectionConfig.loginId}',
                        key: '${apiKey}'
                    }
                }
            }
        });
    });

    const connection = getTestConnection({
        provider_config_key: 'sage-member',
        credentials: { type: 'API_KEY', apiKey: 'deadbeefdeadbeefdeadbeefdeadbeef' },
        connection_config: { acctId: '4353478', loginId: 'TestUser' }
    });

    it('injects account credentials into the auth object', () => {
        const config = getDefaultProxy({ providerConfigKey: 'sage-member', providerName: 'sage-member', provider: provider! });

        const result = buildProxyBody({ config, connection });

        expect(result).toEqual({
            auth: { acctId: '4353478', loginId: 'TestUser', key: 'deadbeefdeadbeefdeadbeefdeadbeef' }
        });
    });

    it('drops the injected auth entirely when connectionConfig is missing (no leaked ${...} placeholders)', () => {
        const config = getDefaultProxy({ providerConfigKey: 'sage-member', providerName: 'sage-member', provider: provider! });

        const result = buildProxyBody({
            config,
            connection: getTestConnection({
                provider_config_key: 'sage-member',
                credentials: { type: 'API_KEY', apiKey: 'deadbeefdeadbeefdeadbeefdeadbeef' },
                connection_config: {}
            })
        });

        expect(result).toEqual({ auth: { key: 'deadbeefdeadbeefdeadbeefdeadbeef' } });
    });

    it('builds the full axios request: merges caller-supplied JSON body with the injected auth object, no auth header added', () => {
        const config = getDefaultProxy({
            providerConfigKey: 'sage-member',
            providerName: 'sage-member',
            provider: provider!,
            endpoint: '/ConnectAPI',
            method: 'POST',
            data: { serviceId: 101, apiVer: 130 }
        });

        const axiosConfig = getAxiosConfiguration({ proxyConfig: config, connection });

        expect(axiosConfig.url).toBe('https://www.promoplace.com/ws/ws.dll/ConnectAPI');
        expect(axiosConfig.data).toEqual({
            serviceId: 101,
            apiVer: 130,
            auth: { acctId: '4353478', loginId: 'TestUser', key: 'deadbeefdeadbeefdeadbeefdeadbeef' }
        });
        // API_KEY has no dedicated header template for this provider, so no default authorization header is added —
        // the key only ever travels inside the JSON body's `auth` object.
        expect(axiosConfig.headers).toEqual({});
    });

    it('does not inject the body for GET requests (methodDataAllowed excludes GET)', () => {
        const config = getDefaultProxy({
            providerConfigKey: 'sage-member',
            providerName: 'sage-member',
            provider: provider!,
            endpoint: '/ConnectAPI',
            method: 'GET'
        });

        const axiosConfig = getAxiosConfiguration({ proxyConfig: config, connection });

        expect(axiosConfig.data).toBeUndefined();
    });
});
