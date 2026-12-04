import axios from 'axios';

import type { InternalNango as Nango } from '../../internal-nango.js';
import type { LightspeedRSeriesAccountResponse } from './types.js';

export default async function execute(nango: Nango) {
    const connection = await nango.getConnection();

    const response = await nango.proxy<LightspeedRSeriesAccountResponse>({
        method: 'GET',
        // https://developers.lightspeedhq.com/retail/endpoints/Account/
        endpoint: '/V3/Account.json',
        providerConfigKey: connection.provider_config_key
    });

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
