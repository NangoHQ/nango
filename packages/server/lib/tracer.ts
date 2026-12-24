import tracer from 'dd-trace';

import type { Request } from 'express';

tracer.init({
    service: 'nango',
    samplingRules: [
        { service: 'server-net', sampleRate: 0.01, name: '*' },
        { service: 'nango-elasticsearch', sampleRate: 0.1, name: '*' },
        { service: 'nango-redis', sampleRate: 0.1, name: '*' }
    ]
});
tracer.use('pg', {
    service: (params: { database: string }) => `postgres-${params.database}`
});
tracer.use('elasticsearch', {
    service: 'nango-elasticsearch'
});
tracer.use('express', {
    headers: ['x-forwarded-for'],
    hooks: {
        request: (span, req) => {
            // dd-trace reads x-forwarded-for from the left and ignores trust proxy, so the client can forge it.
            const { ip } = req as Request;
            if (ip) {
                span?.setTag('http.client_ip', ip);
            }
        }
    }
});
tracer.use('http', {
    blocklist: ['/health', '/favicon.ico', '/logo-dark.svg', '/logo-text.svg', /^\/static\//, /^\/images\//, '/manifest.json']
});
tracer.use('net', {
    enabled: true,
    service: 'server-net'
});
tracer.use('dns', {
    enabled: false
});
