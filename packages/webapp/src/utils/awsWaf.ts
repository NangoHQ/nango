const LOAD_TIMEOUT_MS = 10_000;

export interface AwsWafIntegration {
    getToken: () => Promise<string | null>;
}

let loading: Promise<void> | undefined;

export function loadAwsWaf(integrationUrl: string): Promise<void> {
    loading ??= new Promise<void>((resolve, reject) => {
        // The dashboard and the API are on different subdomains, and the API's WAF reads the token from the cookie.
        window.awsWafCookieDomainList = ['nango.dev'];

        const script = document.createElement('script');
        script.src = `${integrationUrl.replace(/\/$/, '')}/challenge.js`;
        script.async = true;
        const fail = () => {
            clearTimeout(timer);
            script.remove();
            loading = undefined;
            reject(new Error('Failed to load the AWS WAF script'));
        };
        const timer = setTimeout(fail, LOAD_TIMEOUT_MS);
        script.onload = () => {
            clearTimeout(timer);
            resolve();
        };
        script.onerror = fail;
        document.head.appendChild(script);
    });
    return loading;
}

/** Sets the `aws-waf-token` cookie. Never rejects: the WAF decides whether a request without a token gets through. */
export async function ensureAwsWafToken(integrationUrl: string): Promise<void> {
    try {
        await loadAwsWaf(integrationUrl);
        await window.AwsWafIntegration?.getToken();
    } catch {
        return;
    }
}
