import type { sdkMethods } from '../protocol/contracts/sdk.js';
import type { RpcPeer } from '../protocol/peer.js';

export interface SdkFacade {
    log(message: string): Promise<void>;
}

export class SdkCallError extends Error {
    constructor(
        public readonly method: string,
        options: { cause: unknown }
    ) {
        super(`SDK call ${method} failed`, options);
    }
}

export function createSdkFacade(peer: Pick<RpcPeer<typeof sdkMethods>, 'call'>): SdkFacade {
    return {
        async log(message) {
            try {
                await peer.call('log.write', { entries: [{ level: 'info', message }] });
            } catch (err) {
                throw new SdkCallError('log.write', { cause: err });
            }
        }
    };
}
