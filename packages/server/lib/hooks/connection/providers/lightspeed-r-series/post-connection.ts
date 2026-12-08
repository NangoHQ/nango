import axios from 'axios';

import type { InternalNango as Nango } from '../../internal-nango.js';
import type { LightspeedRSeriesAccountResponse } from './types.js';

export default async function execute(nango: Nango) {
    const connection = await nango.getConnection();

    // nango.proxy throws on HTTP and network errors (the proxy result is unwrapped); the account ID is a convenience,
    // so a failure must not fail the connection.
    const response = await nango
        .proxy<LightspeedRSeriesAccountResponse>({
            method: 'GET',
            // https://developers.lightspeedhq.com/retail/endpoints/Account/
            endpoint: '/V3/Account.json',
            providerConfigKey: connection.provider_config_key
        })
        .catch(() => undefined);

    if (!response || axios.isAxiosError(response) || !response.data) {
        return;
    }

    const { Account } = response.data;
    const account = Array.isArray(Account) ? Account[0] : Account;

    if (!account?.accountID) {
        return;
    }

    await nango.updateConnectionConfig({ accountId: String(account.accountID) });
}
