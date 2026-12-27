import { describe, expect, it } from 'vitest';
import * as z from 'zod';

import { createAction } from './action.js';

describe('scripts', () => {
    describe('createAction', () => {
        it('should create an action without endpoint', () => {
            const action = createAction({
                description: 'Create a new issue in GitHub',
                input: z.object({ title: z.string() }),
                output: z.object({ issueId: z.string() }),
                exec: async (nango, input) => {
                    await nango.log('Hello, world!', input);
                    return { issueId: '123' };
                }
            });

            expect(action).toStrictEqual({
                description: 'Create a new issue in GitHub',
                input: expect.any(Object),
                output: expect.any(Object),
                type: 'action',
                exec: expect.any(Function)
            });
            expect(action.endpoint).toBeUndefined();
        });

        it('should create an action', () => {
            const action = createAction({
                description: 'Create a new issue in GitHub',
                endpoint: { method: 'POST', path: '/github/issues' },
                input: z.object({
                    title: z.string()
                }),
                output: z.object({
                    issueId: z.string()
                }),
                metadata: z.void(),
                scopes: ['read:user', 'write:user'],
                version: '0.0.1',
                exec: async (nango, input) => {
                    await nango.log('Hello, world!', input);
                    return { issueId: '123' };
                }
            });

            expect(action).toStrictEqual({
                description: 'Create a new issue in GitHub',
                endpoint: { method: 'POST', path: '/github/issues' },
                input: expect.any(Object),
                output: expect.any(Object),
                metadata: expect.any(Object),
                scopes: ['read:user', 'write:user'],
                version: '0.0.1',
                type: 'action',
                exec: expect.any(Function)
            });
        });
    });
});
