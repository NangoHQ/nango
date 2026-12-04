const en = {
    common: {
        dialogLabel: 'Connect an integration',
        close: 'Close',
        loading: 'Loading',
        back: 'Back',
        copy: 'Copy',
        copied: 'Copied',
        tryAgain: 'Try again',
        connecting: 'Connecting...',
        connect: 'Connect',
        viewGuide: 'View docs',
        needHelp: 'Need help?'
    },
    status: {
        expiredTitle: 'This link has expired',
        expiredDescription: 'Connection links are valid for 30 minutes. Go back to the app and start the connection again.',
        openedDirectlyTitle: 'Open this from your app',
        openedDirectlyDescription: 'This page only works when the app you use opens it for you. Go back to that app and choose Connect again.',
        errorTitle: 'Something went wrong',
        errorDescription: "Refresh the page and try again. If it keeps happening, contact the app's support team."
    },
    integrationsList: {
        title: 'Choose an app to connect',
        description: "You'll sign in to it on the next step.",
        search: 'Search apps',
        noResults: 'No apps match "{query}"',
        noIntegrations: 'No apps to connect',
        noIntegrationsDescription: "This app hasn't set up any integrations. Contact its support team if you expected to see some here.",
        connectTo: 'Connect to {provider}',
        error: 'An error occurred while loading configuration',
        authOAuth: 'OAuth',
        authApiKey: 'API key',
        authBasic: 'Username and password',
        authApp: 'App installation',
        authCredentials: 'Credentials'
    },
    go: {
        connectTitle: 'Connect {provider}',
        connectTo: 'Connect to {provider}',
        formDescription: 'Enter the details from your {provider} account',
        waitingFor: 'Waiting for {provider}…',
        reopenPopup: 'Reopen pop-up',
        optional: 'Optional',
        prefilled: 'Pre-filled',
        showValue: 'Show value',
        hideValue: 'Hide value',
        externalIdLabel: 'External ID',
        externalIdDescription: 'Use this External ID when configuring your IAM trust policy.',
        connect: 'Connect',
        successTitle: '{provider} connected',
        successDescription: 'You can go back to the app.',
        successDescriptionTab: 'You can close this tab and go back to the app.',
        failedTitle: "Couldn't connect {provider}",
        failedDescription: 'Something went wrong while connecting to {provider}. Try again, or check the error details.',
        copyErrorDetails: 'Copy error details',
        showErrorDetails: 'Show error details',
        hideErrorDetails: 'Hide error details',
        tryAgain: 'Please try again',
        backToList: 'Back to integrations list',
        willConnect: "We'll connect you to {provider}.",
        popupWarning: "A pop-up will open, please make sure your browser doesn't block pop-ups.",
        popupBlocked: 'Your browser blocked the pop-up. Allow pop-ups for this site, then try again.',
        popupClosed: "The pop-up was closed. Sign-in to {provider} wasn't finished, so nothing was connected.",
        authorizationFailed: 'Authorization failed.',
        invalidCredentials: '{provider} did not validate your credentials. Please check the values and try again.',
        resourceCapped: 'You have reached the maximum number of connections allowed. Please reach out to the admin.',
        invalidPreconfigured: 'A pre-configured field set by the administrator is invalid, please reach out to support.'
    }
};

export default en;
export type Translation = typeof en;
