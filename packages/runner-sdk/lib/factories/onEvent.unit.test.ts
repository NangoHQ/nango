import { describe, expect, it } from 'vitest';
import * as z from 'zod';

import { createOnEvent } from './onEvent.js';

describe('scripts', () => {
    describe('createOnEvent', () => {
        it('should create an onEvent', () => {
            const onEvent = createOnEvent({
                description: 'Create a new issue in GitHub',
                event: 'post-connection-creation',
                metadata: z.void(),
                version: '0.0.1',
                exec: async (nango) => {
                    await nango.log('Hello, world!');
                }
            });

            expect(onEvent).toStrictEqual({
                description: 'Create a new issue in GitHub',
                event: 'post-connection-creation',
                metadata: expect.any(Object),
                version: '0.0.1',
                type: 'onEvent',
                exec: expect.any(Function)
            });
        });
    });
});
