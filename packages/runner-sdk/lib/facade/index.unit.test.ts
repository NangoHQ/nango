import { describe, expect, it, vi } from 'vitest';

import { createSdkFacade, SdkCallError } from './index.js';

describe('SDK facade', () => {
    it('exposes only log and forwards messages over RPC', async () => {
        const call = vi.fn().mockResolvedValue(null);
        const nango = createSdkFacade({ call });

        expect(Object.keys(nango)).toEqual(['log']);
        await nango.log('hello');
        expect(call).toHaveBeenCalledExactlyOnceWith('log.write', { entries: [{ level: 'info', message: 'hello' }] });
    });

    it('wraps log RPC failures in an SdkCallError', async () => {
        const failure = new Error('Log write failed');
        const call = vi.fn().mockRejectedValue(failure);
        const nango = createSdkFacade({ call });

        const logged = nango.log('hello');
        await expect(logged).rejects.toBeInstanceOf(SdkCallError);
        await expect(logged).rejects.toMatchObject({ method: 'log.write', cause: failure });
    });
});
