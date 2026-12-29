import type { HTTP_METHOD } from '../../nangoYaml/index.js';
import type { UserProvidedProxyConfiguration } from '../../proxy/api.js';

export type ProxyConfiguration = Omit<UserProvidedProxyConfiguration, 'files' | 'providerConfigKey' | 'connectionId'> & {
    providerConfigKey?: string;
    connectionId?: string;
};

export type UncontrolledFetchRedirect = 'follow' | 'error';

export interface UncontrolledFetchOptions {
    url: URL;
    method?: HTTP_METHOD;
    headers?: Record<string, string> | undefined;
    body?: string | null;
    redirect?: UncontrolledFetchRedirect | undefined;
}

export interface HttpResponse<T = unknown> {
    data: T;
    status: number;
    headers: Record<string, unknown>;
}
