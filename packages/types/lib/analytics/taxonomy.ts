export type AnalyticsSurface = 'app' | 'cli' | 'server';

export interface AnalyticsCategories {
    auth: 'Signing up, logging in and account access';
    audit: "The account's audit trail: who did what in the account. Not function logs";
    onboarding: 'Getting Started';
    connections: 'Creating and managing connections';
    playground: 'The dashboard Playground';
    functions: 'Writing, deploying and running syncs and actions, including from the CLI';
    billing: 'Plans, usage and payment';
    agents: 'Agent sessions and the tools agents call through them';
    integrations: 'Creating and configuring integrations';
    catalog: 'Browsing the catalog of APIs and their pre-built functions, before an integration exists';
    environments: 'Environments and their settings';
    team: 'The people in an account and their roles';
    logs: 'Searching and reading operation logs';
}

export interface AnalyticsObjects {
    account: 'A Nango account';
    agent_signup: 'An account an agent created for its user, which the user claims later';
    user: 'A person in an account';
    connection: "An end user's authorised link to an integration";
    integration: 'A provider configured in an environment. Never `provider`';
    deploy: 'Pushing functions to an environment';
    command: 'A CLI command, such as `compile` or `deploy`';
    function: 'A sync or an action';
    run: 'One execution of a function';
    api_key: 'An account or environment key';
    environment: 'Dev, prod or a custom environment';
    plan: "The account's pricing plan";
    session: 'An agent session';
    tool_call: 'One call an agent makes to a tool in its session';
    proxy_request: "One request an agent sends to an integration's API through the proxy";
    tool_search: 'One search an agent runs for tools in its session';
    usage: "The Usage page's metrics and charts";
    playground: 'The dashboard Playground panel';
    agent_turn: 'One message and its reply in an Agent Playground chat';
    approval: 'A tool call in an Agent Playground chat that waits for the user to approve or deny it';
    two_factor: "A user's two-factor authentication";
    recovery_codes: "A user's two-factor recovery codes";
    password: "A user's password";
    join_request: 'A request to join an existing account';
    export: 'A file of records produced for download, such as the audit trail';
    sync_command: "A run, full resync, pause, resume or cancel sent to a connection's sync";
    operation: 'One entry in the logs, such as a sync run or an auth attempt';
    filter: 'A search or filter on a dashboard list';
}

export interface AnalyticsUiElements {
    button: 'A dashboard button, such as `create_button`';
    link: 'A dashboard link, such as `invoice_link`';
    tab: 'A dashboard tab';
    modal: 'A dashboard modal';
    page: 'A dashboard page, such as `create_page`';
}

export interface AnalyticsActions {
    click: 'A UI element was clicked';
    submit: 'A form or request was sent';
    create: 'A new thing was created, or a creation attempt finished. Include `is_success` when failures are tracked';
    authorize: "Someone's credentials were checked to connect them, by any flow. Always carries `is_success`";
    view: 'A page or item was seen';
    add: 'Something was added to an existing thing';
    invite: 'Someone was invited';
    claim: 'Someone took ownership of something created for them';
    update: 'Something changed';
    delete: 'Something was destroyed';
    remove: 'Something was taken out of an existing thing, not destroyed';
    start: 'Something with a lifetime began, such as a session. Pairs with `end`';
    end: 'Something with a lifetime stopped. Pairs with `start`';
    complete: 'An operation that produces no new thing finished, such as a run or a tool call. Always carries `is_success`';
    cancel: 'Someone stopped a process';
    generate: 'Something was produced automatically';
    send: 'Something was sent to someone';
}

export type AnalyticsCategory = keyof AnalyticsCategories;
export type AnalyticsObject = keyof AnalyticsObjects | `${string}_${keyof AnalyticsUiElements}`;
export type AnalyticsAction = keyof AnalyticsActions;

export type AnalyticsEventName = `${AnalyticsCategory}:${AnalyticsObject}_${AnalyticsAction}`;
