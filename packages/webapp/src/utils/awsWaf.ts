const TIMEOUT_MS = 15_000;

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
        script.onload = () => resolve();
        script.onerror = () => {
            script.remove();
            loading = undefined;
            reject(new Error('Failed to load the AWS WAF script'));
        };
        document.head.appendChild(script);
    });
    return loading;
}

/** Sets the `aws-waf-token` cookie. Never rejects: the WAF decides whether a request without a token gets through. */
export async function ensureAwsWafToken(integrationUrl: string): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<void>((resolve) => {
        timer = setTimeout(resolve, TIMEOUT_MS);
    });
    const token = loadAwsWaf(integrationUrl)
        .then(() => window.AwsWafIntegration?.getToken())
        .catch(() => undefined);

    await Promise.race([token, timeout]);
    clearTimeout(timer);
}
