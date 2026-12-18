# Changelog

All notable changes to this project will be documented in this file.

## [v0.72.10] - 2026-12-14

### Added

- *(clickhouse)* Mirror writes to a second cluster with CLICKHOUSE_MIRROR_URL (#8589) by @pfreixes
- *(metrics)* Filter high-cardinality dimensions and allow environmentId (#8633) by @rossmcewan
- *(scheduler)* Debounce keys for task creation (NAN-8111) (#8593) by @pfreixes
- *(orchestrator)* Debounce keys on the immediate route and client (NAN-8111) (#8674) by @pfreixes
- *(server)* Dedup key on tool calls (NAN-8111) (#8675) by @pfreixes
- *(metering)* Export tool_calls as an Orb billing metric (#8728) by @ErickRDev
- *(usage)* Track tool calls usage (#8730) by @ErickRDev
- *(usage)* Track sync data transfers (#8735) by @ErickRDev
- *(usage)* Track sync executions (#8737) by @ErickRDev
- *(node-client)* Dedup key on callTool (NAN-8111) (#8676) by @pfreixes

### Changed

- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/1f74e6027c72968de8780e86482503539bd4aa6a by Victor Lang'at by @github-actions[bot]
- *(runner-sdk)* Reorganize sdk, factories and runtime code (#8719) by @TBonnin
- *(env)* Drop BILLING_EVENTS_S3_WRITER_ROLE_ARN (#8741) by @pfreixes

## [v0.72.9] - 2026-12-14

### Added

- *(server)* Track usage of the deprecated /providers endpoints (NAN-8672) (#8629) by @juangarcia-ts
- *(analytics)* Prepare Google signup conversions with shared ad context (#8017) by @OmMistry25
- *(webapp)* Add a way back to Getting Started from explore tiles (#8656) by @macko911
- *(webapp)* Keep the logs list current while scrolled down (#8653) by @macko911
- *(webapp)* Show tool tags, metadata and implementation type (#8638) by @macko911
- *(integrations)* Add support for Charitylog (#8649) by @E0han
- *(server)* Track connection authorize outcomes in PostHog across auth flows (#8588) by @hassan254-prog
- *(integrations)* Add support for new providers (#8669) by @hassan254-prog
- *(providers)* Add nango_managed_app flag to providers.yaml (#8663) by @kaposke
- *(webhooks)* Add support for Fireflies, Pylon, ElevenLabs, WorkOS and Zendesk webhooks (#8438) by @arctic-char
- *(agent)* Observe nango_query_result over stored results (NAN-8383) (#8544) by @agusayerza
- *(docs)* Generate the managed-app list from providers.yaml (#8664) by @kaposke
- *(server)* Support expiring API keys (#8599) by @kaposke
- *(checkbox)* Add EU, US and Singapore environments (#8684) by @chrismagorian-gcai
- *(webapp)* Add a Getting Started nudge to the Playground (#8658) by @macko911
- *(webhooks)* Add support for SendGrid event webhooks (#8439) by @arctic-char
- *(integrations)* Add support for azure-devops-oauth (#8517) by @digggy
- *(server)* Block public-key connections per account with allow-public-key-connection flag (NAN-8960) (#8693) by @juangarcia-ts
- *(acumatica)* Add authenticated webhook routing (#8666) by @vdeez1
- *(agent-sessions)* Raise the inline result limit to 16 KB (NAN-8957) (#8705) by @agusayerza
- *(design-system)* Move filter menus into the design system (#8682) by @gabrielle-svg
- *(integrations)* Add support for new providers (#8722) by @hassan254-prog
- *(server)* Let environment keys update their environment's settings (#8597) by @kaposke
- *(integrations)* Add support for new providers (#8721) by @hassan254-prog
- *(integrations)* Add support for new providers (#8700) by @hassan254-prog
- *(integrations)* Add support for new providers (#8724) by @hassan254-prog
- *(server)* Add to blocklist (#8731) by @rossmcewan

### Changed

- Move all provider docs to api-integrations (#8634) by @macko911
- Keep setup and connect guides out of the sidebar (#8659) by @hassan254-prog
- Redirect old URLs that still return 404 (#8652) by @mintlify[bot]
- Update API count to 1,600+ (#8667) by @sapnesh-nango
- *(webapp)* Migrate copy fields to the design system (#8661) by @macko911
- Changelog entries for December 9 (#8679) by @sapnesh-nango
- *(agent-sessions)* NAN-8812: group agent session runner props (2/3) (#8643) by @agusayerza
- Reorder the December changelog entries (#8680) by @sapnesh-nango
- Document nango_query_result and stored session results (#8596) by @agusayerza
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/9e408be9579c22bedad27a7b334c4efede369140 by Marcin Dobrowolski by @github-actions[bot]
- Explain how to send raw request bodies through the proxy (#8699) by @juangarcia-ts
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/ed0e3be447eea66e7368395a6db41964c26d8087 by Juan Garcia by @github-actions[bot]
- Deploy the website when the catalog data changes (#8707) by @macko911
- Run provider auto-approval on pull_request (#8671) by @hassan254-prog
- *(webapp)* Move Billing and Catalog onto filter menus (#8686) by @gabrielle-svg
- *(webapp)* Remove unused MultiSelect and SingleSelectFilter (#8687) by @gabrielle-svg
- Point agents to the website API catalog (#8681) by @kaposke
- Use External Client Apps for Salesforce Data Cloud and add Experience Cloud guides (#8716) by @hassan254-prog
- Update API count to 1,800+ (#8729) by @sapnesh-nango
- *(deps)* Bump axios to 1.22.0 (#8715) by @rossmcewan

### Fixed

- *(design-system)* Fix read-only fields looking typeable (#8662) by @macko911
- *(server)* Remove the Nango footer from the OAuth callback page (#8670) by @macko911
- *(server)* Fix unit test teardown errors from tool-call tracking (#8673) by @macko911
- *(webapp)* Fix the default OAuth callback URL in the dashboard (#8655) by @macko911
- *(proxy)* Make retry timestamp tests deterministic (#8412) by @agusayerza
- *(billing)* Remove the unused delete payment method endpoint (#8672) by @rossmcewan
- *(runner)* Keep inline function results as plain text (NAN-8691) (#8678) by @agusayerza
- Fix broken links and typos (#8660) by @mintlify[bot]
- *(agent-sessions)* Return nango_query_result output in full (NAN-8930) (#8683) by @agusayerza
- *(agent-sessions)* Rewrite the truncated result hint (NAN-8962) (#8703) by @agusayerza
- *(mcp)* Run meta tools an agent calls through nango_execute (NAN-8954) (#8706) by @agusayerza
- *(agent-sessions)* Accept nango_query_result false while the tool is off (NAN-9007) (#8723) by @agusayerza
- *(mcp)* Tell agents to get everything they need in one query (NAN-9006) (#8720) by @agusayerza
- *(server)* Stop CI env var enabling the dashboard test auth bypass (#8710) by @macko911
- *(deps)* Upgrade unzipper (#8738) by @rossmcewan

## [v0.72.8] - 2026-12-08

### Added

- *(agent)* Turn stored session results on by default (NAN-8776) (#8617) by @agusayerza
- *(webapp)* Add the total tool count to the catalog header (#8640) by @gabrielle-svg
- *(server)* Drop the default brand colour, return auth_mode (#8612) by @macko911
- *(connect-ui)* Redesign Connect UI on the design system (#8613) by @macko911
- *(cli)* Add --header flag to nango deploy (#8581) by @rossmcewan

### Changed

- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/7e3bbf3c74adb4f134fc2fc83c1d81ef61e81beb by Victor Lang'at by @github-actions[bot]
- Update version in manifest by @actions-user

### Fixed

- *(webapp)* Tidy how the logs toolbar wraps (#8636) by @macko911
- *(integrations)* Fix HiBob OAuth flow and Mercury token auth (#8646) by @hassan254-prog
- *(logs)* Return no results when every log index has expired (#8567) by @hassan254-prog
- *(connect-ui)* Keep the search field full height (#8651) by @macko911
- *(oauth)* Log the provider's status when a token refresh returns a non-JSON error (#8594) by @hassan254-prog
- *(lambda)* Time out the providers fetch and refresh it at most once a min (#8592) by @hassan254-prog
- *(auth)* Expire verification emails after 2 days (#8654) by @rossmcewan

## [v0.72.7] - 2026-12-07

### Added

- *(agent-sessions)* Add endpoint and invalid arguments to proxy request events (NAN-8247) (#8301) by @agusayerza
- *(design-system)* Add CopyButton (#8175) by @gabrielle-svg
- *(playground)* Record what typed Agent Playground first messages ask for (#8293) by @macko911
- *(design-system)* Add SplitButton (#8176) by @gabrielle-svg
- *(server)* Accept task capability tokens on script routes (#7983) by @rossmcewan
- *(webapp)* Rename team and profile settings URLs (#8307) by @macko911
- *(webapp)* Add an explore-first onboarding flow (#8315) by @macko911
- *(integrations)* Add support for new providers (#8324) by @hassan254-prog
- *(integrations)* Add support for microsoft admin with certificate credentials (#8328) by @hassan254-prog
- *(design-system)* Restyle Input Group, Input and Field to Dharma (#8246) by @gabrielle-svg
- *(design-system)* Checkbox + Switch refresh (#8248) by @gabrielle-svg
- *(self-hosting)* Upload the telemetry of past days from the installation (#8244) by @pfreixes
- *(self-hosting)* Export endpoint on the installation for the manual path (#8308) by @pfreixes
- *(metering)* Batch audit events across SQS receives before writing to ClickHouse (#8319) by @pfreixes
- *(agent-sessions)* Serve the 2026-07-28 MCP revision (NAN-8304) (#8316) by @agusayerza
- *(integrations)* Add support for epicor prophet 21 (#8359) by @hassan254-prog
- *(design-system)* Lift SecretInput into the design system (#8325) by @macko911
- *(design-system)* Remove the 2xs icon button size (#8348) by @macko911
- *(shared)* Read integration templates from a separate bucket when configured (#8347) by @marcindobry
- *(integrations)* Add support for new providers (#8369) by @hassan254-prog
- *(integrations)* Add support for new providers (#8387) by @hassan254-prog
- *(integrations)* Add support for new providers (#8376) by @hassan254-prog
- *(audit)* Record data-plane credential reads on self-hosted deployments (#8372) by @pfreixes
- *(integrations)* Add support for new providers (#8390) by @hassan254-prog
- Add OpenCode and Antigravity MCP setup (#8391) by @rguldener
- Support createTool in catalog  definitions (#8354) by @TBonnin
- *(webhooks)* Route Gmail Pub/Sub pushes on the google integration (#8352) by @hassan254-prog
- *(integrations)* Allow presetting scopes on the integration for google service account (#8294) by @hassan254-prog
- *(integrations)* Add support for new providers (#8407) by @hassan254-prog
- *(integrations)* Add support for deputy (#8310) by @hassan254-prog
- *(integrations)* Add support for new providers (#8421) by @hassan254-prog
- *(integrations)* Add support for fuentio mcp (#8411) by @hassan254-prog
- *(webhooks)* Add support for bamboohr webhooks (#8345) by @hassan254-prog
- *(self-hosting)* Report license expiry and last seen per installation (#8392) by @pfreixes
- *(oauth)* Support public OAuth clients and bracketed scopes (#8313) by @hassan254-prog
- *(integrations)* Add support for new providers (#8312) by @hassan254-prog
- *(providers)* Add doc_section to Fathom apiKey field (#8429) by @hassan254-prog
- *(integrations)* Add support for new providers (#8434) by @hassan254-prog
- *(webapp)* Point Getting Started to the catalog (#8428) by @macko911
- *(design-system)* Sync design tokens to Figma with an agent (#8276) by @macko911
- *(design-system)* Settle token differences with Figma (#8441) by @macko911
- *(agent)* Set up playground integrations from typed prompts (#8339) by @macko911
- *(server)* Check the license at boot by default on managed images (#8444) by @pfreixes
- *(integrations)* Add support for LINE Yahoo Ads (#8122) by @ikeyu0806
- *(integrations)* Add Facebook and Instagram Login for Business (#8303) by @gablemire-layerai
- *(integrations)* Add support for new providers (#8447) by @hassan254-prog
- *(agent-sessions)* Return tool tags when listing and searching tools (NAN-8497) (#8452) by @agusayerza
- *(agent)* Store large agent session tool results as records (NAN-8349) (#8357) by @agusayerza
- *(agent)* Hide agent session results from the records API (NAN-8350) (#8358) by @agusayerza
- *(integrations)* Add support for adobe analytics (#8453) by @hassan254-prog
- *(webapp)* Group a turn's tool calls into one collapsed row (#8341) by @macko911
- *(webapp)* Open the integration page on Settings and make the catalog's added state clearer (#8451) by @macko911
- *(webapp)* Distinguish playground messages from agent session output (#8365) by @macko911
- Add the license and usage reporting section to the Self-Managed guide (#8374) by @pfreixes
- *(webhooks)* Add support for okta event hooks (#8344) by @hassan254-prog
- *(integrations)* Add support for SpotDraft MCP (#8463) by @hassan254-prog
- *(integrations)* Add support for Carta (#8299) by @arazorda
- *(integrations)* Add support for new providers (#8461) by @hassan254-prog
- *(webapp)* Align the function lists on the catalog and integration pages (#8459) by @macko911
- *(webapp)* Show your existing test connection on the integration page (#8335) by @macko911
- Load the template catalog one provider at a time (#8386) by @marcindobry
- *(webhooks)* Add Microsoft Graph webhook routing to the microsoft provider (#8353) by @hassan254-prog
- *(server)* Agent-session REST endpoint for tool listing (#8384) by @ErickRDev
- *(integrations)* Add support for new providers (#8490) by @hassan254-prog
- *(integrations)* Add support for new providers (#8494) by @hassan254-prog
- *(self-hosting)* Report active connections for billing (NAN-8467) (#8442) by @pfreixes
- *(integrations)* Add support for new providers (#8498) by @hassan254-prog
- *(self-hosting)* Report the total number of connections (NAN-8467) (#8443) by @pfreixes
- *(integrations)* Add support for new providers (#8497) by @hassan254-prog
- *(jobs)* Run functions from inline source (NAN-8351) (#8413) by @agusayerza
- *(agent)* Add the nango_query_result meta tool (NAN-8353) (#8455) by @agusayerza
- *(runner)* Load a stored agent session result as a function input (NAN-8352) (#8378) by @agusayerza
- *(email)* Support sending through AWS SES (#8491) by @rossmcewan
- *(jobs)* Mint task tokens and let runners use them (#7993) by @rossmcewan
- *(shared)* Add a switch back to the old URL interpolation (#8531) by @rossmcewan
- *(agent)* Store every tool result and return its id (NAN-8560) (#8492) by @agusayerza
- *(self-hosting)* Send the managed version with telemetry uploads and exports (NAN-8584) (#8524) by @pfreixes
- *(webapp)* Replace the logs drawer with a docked operation panel (#8468) by @macko911
- *(webapp)* Show operation properties and payload in the panel (#8480) by @macko911
- *(logs)* Filter an operation's log lines by level and return level counts (#8474) by @macko911
- *(webapp)* Restyle an operation's log lines (#8495) by @macko911
- *(webapp)* List operations in the new data table (#8501) by @macko911
- *(webapp)* Redesign the logs filter toolbar (#8505) by @macko911
- *(webapp)* Redesign the logs empty and error states and add the MCP banner (#8526) by @macko911
- *(agent)* Delete stored agent session data when the session ends (NAN-8354) (#8483) by @agusayerza
- *(server)* Move environment deletion teardown to @nangohq/tasks (#8450) by @kaposke
- *(connect)* Bind connect sessions to the browser they were issued to (NAN-7515) (#8532) by @agusayerza
- Add provider and function version to agent tool call events (#8545) by @marcindobry
- *(webapp)* Implement the environment settings v2 redesign (#8467) by @macko911
- *(integrations)* Add sandbox environment support for Visions Awards (#8551) by @hassan254-prog
- *(server)* Add public catalog providers API (#8503) by @kaposke
- *(server)* Add public catalog functions API (#8506) by @kaposke
- *(server)* Send first paid plan and first integration to ad conversion destinations (#8547) by @Benraham5
- *(webapp)* Redesign the logs time range picker (#8553) by @macko911
- *(webapp)* Move an operation's log lines onto the Table (#8537) by @macko911
- *(dev)* Add port slots for running several local stacks (#8336) by @macko911
- *(webhooks)* Add support for zoho crm webhooks (#8488) by @hassan254-prog
- *(metering)* Upload the billing S3 export from the cron instead of ClickHouse (#8568) by @pfreixes
- *(webapp)* Move the Audit page to the new logs components (#8569) by @macko911
- *(webapp)* Show the Agent Playground to accounts that can't use it (#8572) by @macko911
- *(agent-sessions)* Run query code on its own Lambda tenant (NAN-8690) (#8578) by @agusayerza
- *(integrations)* Add support for BytePlus ModelArk (#8558) by @ikeyu0806
- *(self-hosting)* Billable connections in the license and the registry (NAN-8613) (#8574) by @pfreixes
- *(self-hosting)* Record billable connections when the license names them (NAN-8613) (#8575) by @pfreixes
- Read templates only from catalog.json and remove flows.zero.json (#8479) by @marcindobry
- *(integrations)* Add support for new providers (#8609) by @hassan254-prog
- *(integrations)* Add support for new providers (#8608) by @hassan254-prog
- *(integrations)* Add support for new providers (#8591) by @hassan254-prog
- *(integrations)* Add support for new providers (#8549) by @hassan254-prog
- *(integrations)* Add support for new providers (#8600) by @hassan254-prog
- *(webapp)* Move the function panel to the Logs docked layout (#8616) by @macko911
- Add 14 APIs to the Nango-managed OAuth apps list (#8627) by @viictoo
- *(webhooks)* Add support for incident.io, Clerk, Resend, OpenAI and PostHog webhooks (#8437) by @arctic-char

### Changed

- Remove agent sessions experimental note from API key scopes (#8318) by @rguldener
- Auto-approve PRs that only add new providers (#8291) by @hassan254-prog
- Hold provider auto-approval until Cubic has reviewed (#8321) by @hassan254-prog
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/5ca5bcf3ef4c6d8e64e1de1bbf2be46fbcf93083 by Victor Lang'at by @github-actions[bot]
- Changelog entries for November 17 (#8337) by @sapnesh-nango
- Reposition intro page around agent tool calling (#8342) by @rguldener
- *(managed-release)* Publish the managed image for arm64 (#8296) by @AClarkie
- *(docker-compose)* Run nango-server on the host's platform (#8355) by @AClarkie
- *(design-system)* Make the repo the only source of design tokens (#8256) by @macko911
- Restructure guides around use cases (pass 1: moves & redirects) (#8351) by @rguldener
- *(audit)* Document connection credential reads through the API (#8368) by @pfreixes
- *(managed-release)* Sign the managed image with cosign (#8371) by @AClarkie
- Revamp part two (#8370) by @rguldener
- Revamp Auth and Tools guides (#8415) by @rguldener
- Show tool annotation hints (#8418) by @rguldener
- Validate json input on MCP interfaces (NAN-8405) (#8423) by @agusayerza
- Update version in manifest by @actions-user
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/1e281e917aac9a7b98349405f92fbb981135cb8a by Marcin Dobrowolski by @github-actions[bot]
- *(managed-release)* Stamp the managed version into the released image (#8373) by @pfreixes
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/4e531b18313351b2f3c12ca00a6e83bc6c224c81 by Marcin Dobrowolski by @github-actions[bot]
- *(audit)* Remove the data-plane credential reads rollout flag (#8433) by @pfreixes
- Remove function idling on free plan (#8416) by @rbwest
- Update version in manifest by @actions-user
- Clarify OAuth client overrides for headless auth (#8207) by @hassan254-prog
- Document nango.auth credentials for every auth mode (#8346) by @hassan254-prog
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/8e3a15206016ad0cba462c49fe8f4dbf26183075 by Marcin Dobrowolski by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/754beaf001e1a0657e45f85defdbd33829c80a62 by Marcin Dobrowolski by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/db7ede1a7ac91b8c902d0eb6f76bd32f8ddd6728 by Marcin Dobrowolski by @github-actions[bot]
- Update pre-built tool count to 27,000+ (#8489) by @rguldener
- Agent session tool catalog -> shared service (#8381) by @ErickRDev
- Move agent session preparation to shared services (#8382) by @ErickRDev
- Changelog entries for November 26 (#8493) by @sapnesh-nango
- Remove the template sync to Sanity (#8496) by @macko911
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/e02ae3132cca357f0ad454f2561255a6bd1731e6 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/922d0417cce859f23e3612511689e31d5aef9171 by Victor Lang'at by @github-actions[bot]
- *(integrations)* Say where to set the key instead of "as the docs show" (#8502) by @hassan254-prog
- *(server)* Move agent playground services into a folder (#8446) by @macko911
- Update API count to 1,500+ (#8504) by @sapnesh-nango
- *(agent)* Rename nango_run_code to nango_query_result (NAN-8353) (#8454) by @agusayerza
- Changelog entry for December 1 (#8530) by @sapnesh-nango
- Update version in manifest by @actions-user
- *(deps)* Github.com/aws/aws-sdk-js-v3 (#8512) by @dependency-upgrader-writer[bot]
- *(deps)* Github.com/googleapis/google-cloud-node (#8514) by @dependency-upgrader-writer[bot]
- *(deps)* Github.com/dcastil/tailwind-merge (#8516) by @dependency-upgrader-writer[bot]
- *(deps)* Github.com/definitelytyped/definitelytyped (#8515) by @dependency-upgrader-writer[bot]
- Expand free self-hosting feature comparison (#8562) by @rguldener
- Document log retention for self-hosted logs (#8570) by @hassan254-prog
- *(server)* Serve the catalog endpoints under /catalog (#8557) by @kaposke
- Stop publishing the self-hosted image from merge-queue builds (#8541) by @macko911
- Document NANGO_URL_INTERPOLATION and secret key omission (#8566) by @mintlify[bot]
- *(deps)* Github.com/babel/babel (#8513) by @dependency-upgrader-writer[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/5b712bc76fb4e55120c357a01c055eaf542a9fb7 by Victor Lang'at by @github-actions[bot]
- Redirect old URLs readers still hit (#8556) by @mintlify[bot]
- *(webapp)* Apply design system decisions to the catalog (#8548) by @macko911
- Explain how to add an integration with your own app (#8606) by @mintlify[bot]
- *(server)* Remove ad conversion tracking while preserving migration history (#8598) by @OmMistry25
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/98b1e559255a57a559dfb80b153b12b8f397e63c by Marcin Dobrowolski by @github-actions[bot]

### Fixed

- *(webapp)* Polish the agent-first Getting started page (#8278) by @macko911
- *(analytics)* Rename the dashboard analytics surface to `app` (#8214) by @macko911
- *(providers)* Update 1password-user token url (#8322) by @hassan254-prog
- *(agent)* Tell the agent a new session is needed when its connection was deleted (NAN-7503) (#8333) by @agusayerza
- *(pubsub)* Raise the SNS publish retry count (#8350) by @agusayerza
- *(connect)* Keep connection metadata on reconnect (NAN-7686) (#8332) by @agusayerza
- *(agent)* Slim tool search responses (NAN-8308, NAN-7652) (#8317) by @agusayerza
- *(webapp)* Align Select and Combobox focus with inputs (#8340) by @macko911
- *(integration-tests)* Use pg.getHost to reach pg test containers (#8363) by @TBonnin
- *(records)* Drive the delete size lookup from the batch subquery (#8349) by @hassan254-prog
- *(providers)* Fix redo api key regex pattern (#8366) by @hassan254-prog
- Collapse self managed impact section in PR template (#8364) by @TBonnin
- *(integrations)* Update conta azul oauth hosts (#8356) by @kraskoff
- *(agent)* Stop promoting tied tool search results (NAN-8307) (#8327) by @agusayerza
- Accont for native tools in dashboard /catalog page (#8400) by @TBonnin
- *(actions)* Validate json input on MCP interfaces (NAN-8405) (#8380) by @agusayerza
- *(mcp)* Return provider failure details (NAN-8406) (#8379) by @agusayerza
- *(webapp)* Lighten code block backgrounds across the webapp (#8362) by @macko911
- Version bumps for vuln fixes (#8414) by @rossmcewan
- *(providers)* Stop sending sunset google ads developer token (#8329) by @hassan254-prog
- *(webapp)* Fix scrolling in the Test run function picker (#8432) by @macko911
- *(webapp)* Fix the breadcrumbs on the add-integration page (#8448) by @macko911
- *(webapp)* Fix Getting Started explore tiles to match Figma (#8445) by @macko911
- Functions file location (#8469) by @TBonnin
- *(integrations)* Accept grok_ API keys for cursor and cursor-admin (#8466) by @dudupopkhadze
- *(orchestrator)* Return 429 when task cap is exceeded (#8462) by @TBonnin
- *(webapp,database)* Index _nango_sync_configs.nango_config_id and add pending state to DestructiveActionModal (#8449) by @kaposke
- *(connect-ui)* Stop search engines indexing Connect UI (#8484) by @macko911
- Function filelocation in db (#8470) by @TBonnin
- *(agent)* Match the closest of tied tool search results (NAN-8566) (#8486) by @agusayerza
- *(webapp)* Fix code blocks ignoring the system theme change (#8472) by @macko911
- *(self-hosting)* Count connections without loading shared (NAN-8467) (#8521) by @pfreixes
- *(sso)* Use external id (#8487) by @rossmcewan
- *(logs)* Attach OpenSearch retention policies through ism_template (#8485) by @hassan254-prog
- *(slack-mcp)* Surface Slack refresh errors and keep PKCE on code exchange (#8471) by @hassan254-prog
- *(shared)* Keep a path in a URL value that is the whole host (#8529) by @rossmcewan
- *(shared)* Normalise whole-host values in OAuth URLs (#8539) by @rossmcewan
- *(deps)* Upgrade cross-spawn and react-router-dom (#8546) by @rossmcewan
- *(mcp)* Clear query result errors for timeouts and unsettled promises (NAN-8640) (#8542) by @agusayerza
- *(server)* Drain in-flight lambda keep-warm run on shutdown (#8540) by @AClarkie
- Lock paid features on free self-hosted (#8571) by @macko911
- *(catalog)* Asign provider-specific UUIDs to aliases  (#8561) by @TBonnin
- *(persist)* Bind the agent session id to the task token (NAN-8559) (#8550) by @agusayerza
- *(integrations)* Loosen facebook-system-user token pattern and support neon org keys (#8583) by @hassan254-prog
- *(webapp)* Restore the empty card border and padding (#8584) by @gabrielle-svg
- *(webapp)* Rename the catalog "Advanced…" setup option (#8582) by @macko911
- *(webapp)* Polish the new logs page (#8555) by @gabrielle-svg
- *(integrations)* Retry Hunter rate limits and tighten its key pattern (#7762) by @TonyWu2333
- *(deps)* Pin ws to 8.23.1 (#8595) by @rossmcewan
- *(webapp)* Match the dropdown menu size to the design-system buttons (#8590) by @macko911
- *(vulns)* Upgrade dompurify (#8615) by @rossmcewan
- *(types)* Declare error responses for public endpoints (NAN-7700) (#8580) by @kaposke

## [v0.72.6] - 2026-11-16

### Added

- *(self-hosting)* Telemetry upload endpoint for installations (#8243) by @pfreixes
- *(audit)* Record data-plane connection credential reads behind a rollout flag (#8272) by @pfreixes
- *(CLI)* Compilation to output functions version hash (#8314) by @TBonnin

### Changed

- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/60e41920a22b33d8272a4813b91dc456d50d4fe3 by Victor Lang'at by @github-actions[bot]
- *(agent-sessions)* Note that tools may change at any time (#8309) by @rguldener
- Update version in manifest by @actions-user

## [v0.72.5] - 2026-11-16

### Added

- *(webapp)* Rename actions to tools (#8157) by @TBonnin
- *(docs)* Action -> tools (#8100) by @TBonnin
- *(providers)* Allow skipping token revocation on connection deletion for linear (#8222) by @hassan254-prog
- *(pre-approved)* Expose and update enabled in the internal api (#8213) by @hassan254-prog
- *(integrations)* Add support for new providers (#8225) by @hassan254-prog
- *(webapp)* Restyle sidebar to navigation v2 (#8186) by @kaposke
- *(providers)* Add function counts to provider list (#8198) by @kaposke
- *(webapp)* Keep integrations search in the url (#8199) by @kaposke
- *(webapp)* Add catalog page (#8201) by @kaposke
- Support standalone native function/tool deletion (#8226) by @TBonnin
- *(webapp)* Use breadcrumbs as page titles in the app shell (#8216) by @kaposke
- *(webapp)* Default the webapp theme to the OS preference (#8233) by @macko911
- *(mfa)* Gate 2FA setup to Cloud and enterprise self-hosted (NAN-8096) (#8211) by @agusayerza
- *(integrations)* Add support for new providers (#8230) by @hassan254-prog
- *(agent)* Record result size and latency on tool call events (NAN-8054) (#8191) by @agusayerza
- *(server)* Allow passing GitHub app config overrides on connection (#8215) by @rbwest
- *(integrations)* Add DocuSign Connect webhook routing (#8241) by @hassan254-prog
- *(audit)* Record control-plane credential reads (#8228) by @pfreixes
- *(agent-sessions)* Track session configuration on session start (NAN-7475) (#8240) by @agusayerza
- *(plans)* Add audit_trail_data_plane_scopes to plans (#8237) by @pfreixes
- *(plans)* Backfill audit_trail_data_plane_scopes for paying plans (#8238) by @pfreixes
- *(persist)* Accept task capability tokens (#7980) by @rossmcewan
- *(integrations)* Add support for new providers (#8253) by @hassan254-prog
- *(design-system)* Segmented Control + theme switcher (#8247) by @gabrielle-svg
- *(design-system)* Sync design tokens with Figma (#8251) by @macko911
- *(agent)* Make goal and intent clearer to agents on tool calls (NAN-8183) (#8257) by @agusayerza
- *(agent-sessions)* Name the connected account in session instructions (NAN-8055) (#8232) by @agusayerza
- *(agent)* Ask for goal and intent on direct tool calls and nango_proxy (NAN-8005) (#8255) by @agusayerza
- *(agent-sessions)* Record the function source on tool calls (NAN-8186) (#8254) by @agusayerza
- *(button)* Add danger-ghost variant (#8262) by @gabrielle-svg
- *(self-hosting)* Installation tokens, minted on the installation and verified against the registry (#8224) by @pfreixes
- *(self-hosting)* ClickHouse installations.metrics table and the batch insert (#8239) by @pfreixes
- *(ds)* InlineCode + rebuilt Alert (#8266) by @gabrielle-svg
- *(webhooks)* Add support for woocommerce webhooks (#8273) by @agusayerza
- *(agent)* Accept several queries in one nango_tool_search call (NAN-8053) (#8192) by @agusayerza
- *(webhooks)* Add support for laylo webhooks (#8287) by @hassan254-prog
- *(integrations)* Add support for new providers (#8279) by @hassan254-prog
- *(integrations)* Add support for new providers (#8290) by @hassan254-prog
- *(integrations)* Add support for new providers (#8298) by @hassan254-prog
- *(integrations)* Add support for new providers (#8286) by @hassan254-prog
- *(webapp)* Replace the catalog's Show more button with infinite scroll (#8275) by @macko911
- *(webapp)* Finish the app shell: secondary nav column and page spacing (#8269) by @macko911
- *(design-system)* Add LinkButton and migrate link buttons to it (#8177) by @gabrielle-svg

### Changed

- Changelog entries for November 9 (#8227) by @sapnesh-nango
- *(webapp)* Split function panel into reusable pieces (#8200) by @kaposke
- Pull request template update (#8223) by @TBonnin
- Update version in manifest by @actions-user
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/8ac1f1f4420406fd2d00ac2f47a8da16a1ff9ba4 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/756773c85fc09566c7e91554e25469fa1f233b8e by Victor Lang'at by @github-actions[bot]
- Update Nango-managed OAuth apps list (#8267) by @viictoo
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/2b30b08c8711e68900023e3088ae2d40166229be by Victor Lang'at by @github-actions[bot]
- *(agents)* Move design-system agent conventions into the repo (#8261) by @macko911
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/d52846afe0814ecbbbcde6ba47da2d17ca62f63d by Victor Lang'at by @github-actions[bot]
- Reject action deployments for account without any actions (#8236) by @TBonnin
- *(docker)* Build nangohq/nango and nango-server:hosted for arm64 (#8289) by @AClarkie

### Fixed

- Function with http subscriptions are not tools (#8221) by @TBonnin
- *(server)* Return 400 for paths that cannot be percent-decoded (#8220) by @pfreixes
- *(webapp)* Apply catalog feedback from launch review (#8235) by @macko911
- *(webapp)* Fix keyboard access to integration function details (#8250) by @macko911
- *(webapp)* 12px spacing above sidebar user row (#8242) by @gabrielle-svg
- *(webapp)* Stop theme switcher tooltip flicker on hover (#8264) by @macko911
- *(agent-sessions)* Raise tool name part limit to 64 (NAN-8152) (#8231) by @agusayerza
- *(webapp)* Show the dashboard at desktop width on phones (#8268) by @macko911
- *(server)* Fix missing replay session on Google signup events (#8022) by @macko911
- *(webapp)* Fix dashboard error pages reporting no details to Sentry (#8002) by @macko911
- *(server)* Fix missing Orb link for teams of removed users (#8234) by @macko911
- *(agent)* Promote the leading tool search result (NAN-8248) (#8297) by @agusayerza
- *(providers)* Drop pkce for teamviewer (#8302) by @hassan254-prog
- `nango pull` support for native tools (#8252) by @TBonnin
- *(self-hosting)* Keep idle connections open longer than the load balancer (#8270) by @pfreixes

## [v0.72.4] - 2026-11-09

### Added

- *(integrations)* Add support for new providers (#8210) by @hassan254-prog
- *(integrations)* Add support for new providers (#8212) by @hassan254-prog
- Remote deploy/dryrun to support tools (#8208) by @TBonnin

## [v0.72.3] - 2026-11-06

### Added

- *(oauth2)* Add token_request_auth_method none for public clients (#8156) by @hassan254-prog
- *(webapp)* Load catalog function code from the Nango API instead of GitHub (#8046) by @kaposke
- *(cli)* Remove nango clone (#8059) by @kaposke
- *(db)* Add account_getting_started table (#8144) by @kaposke
- *(server)* Track agent getting started progress per account (#8145) by @kaposke
- *(webapp)* Agent-first getting started page (#8146) by @kaposke
- *(integrations)* Add support for new providers (#8095) by @hassan254-prog
- *(webapp)* Move function drawer actions out of the three-dot menu (#8190) by @macko911
- Add public environment updates (#8150) by @ErickRDev
- Audit public environment updates (#8151) by @ErickRDev
- Allow importing webhook signing keys during rotation (#8164) by @ErickRDev
- *(integrations)* Add support for new providers (#8162) by @hassan254-prog
- *(integrations)* Add support for sharefile (#8127) by @pebbleworks-ai
- *(database)* Add enabled flag to providers_shared_credentials (#8183) by @hassan254-prog
- *(shared-credentials)* Allow disabling Nango-managed apps (#8184) by @hassan254-prog
- *(integrations)* Add support for new providers (#8178) by @hassan254-prog
- *(design-system)* Refresh Button to the Dharma spec (#8172) by @gabrielle-svg
- Prepare CLI/server to tools support in sandbox deploy/dryrun  (#8206) by @TBonnin
- *(design-system)* Add button CTA variant to Alert (#8203) by @gabrielle-svg
- *(design-system)* Align IconButton with the Dharma spec (#8174) by @gabrielle-svg
- *(self-hosting)* Registry services and the license CLI (#8185) by @pfreixes
- *(integrations)* Add support for Anymail Finder (#7764) by @emma-anymailfinder

### Changed

- *(self-hosting)* Explain how to create the first administrator (#8182) by @pfreixes
- Suggest GitHub in quickstart and push agents to install the Management MCP (#8188) by @rguldener
- Update README introduction for AI agents (#8189) by @sapnesh-nango
- Fold webhook settings audit events under environment.updated (#8166) by @ErickRDev
- Update rotate-webhook-signing-key docs (#8195) by @ErickRDev
- Drop the retired MFA flag from self-managed docs (NAN-8077) (#8194) by @agusayerza
- Update version in manifest by @actions-user
- Remove old 0.0.1 package versions from the GitHub registry (#8040) by @macko911

### Fixed

- Support deleting the last legacy scripts (#8154) by @TBonnin
- *(docs)* Rotate-webhook-signing-key response (#8196) by @ErickRDev
- *(dev)* Fix orphaned local dev processes after nodemon restarts (#7994) by @macko911
- *(persist)* Deleting a missing checkpoint is a no-op (#8169) by @hassan254-prog

## [v0.72.2] - 2026-11-05

### Added

- *(license)* License schema, signed envelope and verification (#8108) by @pfreixes
- Add single function deployment (#8158) by @TBonnin
- *(server)* License check at boot behind NANGO_LICENSE_CHECK (#8110) by @pfreixes
- *(agent)* Discover MCP tools for connections added mid-session (NAN-7841) (#8068) by @agusayerza
- *(agent)* Ask agents for their goal and intent on tool calls (NAN-7828) (#8143) by @agusayerza
- *(cli)* Add single function deploy via path (#8160) by @TBonnin

### Changed

- *(cli)* Combine deployments of legacy and functions (#8130) by @TBonnin
- Allow growth plans to temporarily have the add-on flag (#8171) by @ErickRDev
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/bbea1a1231d92b7dcb7223a2ce17dddcf1980b13 by Victor Lang'at by @github-actions[bot]

### Fixed

- Azure identity upgrade (#8170) by @rossmcewan
- More vuln fixes (#8173) by @rossmcewan

## [v0.72.1] - 2026-11-04

### Added

- *(webhooks)* Add support for command-alkon webhooks (#8142) by @hassan254-prog
- *(integrations)* Add support for sendcloud (#7777) by @Jiliac
- Add NANGO_MANAGED credentials and deprecate /integrations/quickstart (#8073) by @marcindobry
- *(deploy)* Add the self-hosting service to the deploy workflow (#8066) by @pfreixes
- *(managed-release)* Build the managed image with the license public key (#8099) by @pfreixes

### Changed

- Document --target and server-backed catalog pulls (#8148) by @kaposke
- Remove integration-templates source code links (#8129) by @viictoo

### Fixed

- *(hosted-telemetry)* Fix flaky double-export test (#8135) by @pfreixes

## [v0.72.0] - 2026-11-03

### Added

- *(hosted-telemetry)* On by default outside cloud (#8079) by @pfreixes
- *(server)* Allow setting webhook signing key on env creation (#8087) by @ErickRDev
- *(authz)* Rename actions:execute scope to tools:call (NAN-7879) (#8084) by @agusayerza
- *(integrations)* Add support for crustdata (#8094) by @hassan254-prog
- *(authz)* Migrate stored actions:execute scopes to tools:call (NAN-7882) (#8093) by @agusayerza
- *(dasbhoard)* Add tools support to functions list and details (#8076) by @TBonnin
- *(agent)* Run tools from agent sessions (#8065) by @agusayerza
- *(integrations)* Add support for envoice (#8052) by @arhaikal
- *(integrations)* Add support for Formstack Documents (#7884) by @juansoultrek
- *(integrations)* Add support for athenahealth-jwks (#8106) by @hassan254-prog
- *(internal-auth)* Task capability claims (#7978) by @rossmcewan
- *(integrations)* Add support for hydradb (#7968) by @arrry-hydraDB
- *(sdk)* Expose metadata and checkpoint in createTool (#8131) by @TBonnin
- Add Close, Google Tasks, Smartsheet, Twitch and Webex Nango managed OAuth apps (#8117) by @viictoo
- *(sdk)* Add `nango.Error()` to function sdk (#8134) by @TBonnin
- *(self-hosting)* Add the package and the cloud database for installations (#8062) by @pfreixes
- *(sdk)* Structured required scopes for createTool (#8139) by @TBonnin
- *(self-hosting)* Add the service with its probe and the cloud migrations at boot (#8064) by @pfreixes
- *(integrations)* Add support for paximal-mcp (#8137) by @hassan254-prog
- *(integrations)* Add support for exotel (#8138) by @hassan254-prog
- *(server)* Add endpoints to fetch catalog function code (#8044) by @kaposke
- *(cli)* Pull catalog functions from the Nango API instead of GitHub (#8045) by @kaposke

### Changed

- October 2026 changelog roundup (#8101) by @sapnesh-nango
- Refine Nango-managed OAuth apps section in the auth guide (#8105) by @rguldener
- Changelog entries for Nango-managed OAuth apps and pre-built tools (#8115) by @sapnesh-nango
- *(spec)* Align integration and provider schemas with the API (#8116) by @hassan254-prog
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/71eb20d512b797f238f17b16a79d4b1b6dc90ea0 by Agustin Ayerza by @github-actions[bot]
- Update the October roundup to 52 new APIs (#8133) by @sapnesh-nango

### Fixed

- *(providers)* Fix symplr CTM to use a selectable hostname (#8102) by @hassan254-prog
- *(providers)* Fix haus api base url (#8111) by @hassan254-prog
- Include the Elastic-2.0 license in the frontend and node packages (#8107) by @rossmcewan
- *(proxy)* Prevent fallback host takeover and add proxy tracking logs (#7847) by @marcindobry
- *(jobs,lambda)* Default schema fields that zod 4.4 made required (#8078) by @hassan254-prog
- *(integrations)* Fix zoho refresh canadian connections against `accounts.zohocloud.ca` (#8109) by @hassan254-prog
- Vulns (#8128) by @rossmcewan
- Dd-trace upgrade (#8136) by @rossmcewan

## [v0.71.14] - 2026-10-29

### Added

- *(integrations)* Add support for microsoft-defender-cc (#7898) by @hassan254-prog
- *(integrations)* Add support for rapid7 (#7899) by @hassan254-prog
- *(orchestrator)* Sample active concurrency per environment (#7895) by @ErickRDev
- *(types)* Add an event catalogue and agent skill for the taxonomy (#7768) by @macko911
- *(integrations)* Add support for tenable (#7900) by @hassan254-prog
- *(integrations)* Add support for chameleoni (#7906) by @hassan254-prog
- *(integrations)* Add preview subdomain for ironclad (#7915) by @hassan254-prog
- *(webapp)* Merge the Agent and Function Playgrounds into one page (#7897) by @macko911
- *(server)* Handle OpenAI outages and spent credits in the Agent Playground (#7875) by @macko911
- *(webapp)* Keep failed and stopped replies in the Agent Playground chat (#7901) by @macko911
- *(webapp)* Keep the Agent Playground chat until 24 hours without a message (#7916) by @macko911
- *(server)* Gate deprecated v1 passthrough and connections search param behind feature flags (#7881) by @hassan254-prog
- *(hosted-telemetry)* Add the Postgres schema for hosted telemetry (#7911) by @pfreixes
- *(analytics)* Track Agent Playground adoption (#7918) by @macko911
- *(agent)* List pinned deployed actions with their input schema (NAN-7663) (#7934) by @agusayerza
- *(server)* Gate Connection MCP behind an account feature flag (#7873) by @kaposke
- *(analytics)* Track the main actions in each dashboard area (#7932) by @macko911
- *(integrations)* Add support for attentive api key (#7923) by @hassan254-prog
- *(integrations)* Add support for vwo (#7924) by @hassan254-prog
- *(integrations)* Add support for fiix (#7891) by @hassan254-prog
- GET /integrations/:key/tools/:name (#7903) by @TBonnin
- GET integrations/:id/tools/:name to fallback to action (#7931) by @TBonnin
- *(integrations)* Add support for Firecrawl (#7737) by @JuampiHernandez
- *(integrations)* Migrate hubspot token and revocation endpoints (#7925) by @hassan254-prog
- *(cli)* Add createTool (NAN-7597) (#7914) by @agusayerza
- Add GET /integrations/:id/tools endpoint (#7942) by @TBonnin
- *(server)* Link to the Integrations tab when an Agent Playground app isn't set up (#7941) by @macko911
- *(integrations)* Add support for litmos (#7922) by @EpicWerf
- Allow scopes when creating env API keys (#7948) by @ErickRDev
- Allow updating env API keys (#7952) by @ErickRDev
- Add POST /connections/:id/tools/:name/calls and node function (#7962) by @TBonnin
- *(hosted-telemetry)* Create the schema on installations that enable it (#7926) by @pfreixes
- *(hosted-telemetry)* Record metrics through OpenTelemetry into Postgres (#7927) by @pfreixes
- *(webapp)* Turn off session recordings for BAA accounts (#7970) by @macko911
- *(webapp)* Unmask text in PostHog session recordings (#7959) by @macko911
- *(webapp)* Report dashboard crashes and error pages to Sentry (#7973) by @macko911
- *(server)* Link Agent Playground events to session replays (#7971) by @macko911
- *(analytics)* Carry permitted ad context on account signup (#7981) by @OmMistry25
- *(webapp)* Move the Function Playground into function and integration pages (#7961) by @macko911
- *(cli)* Add dryrun support for createFunction/createTool (#7972) by @TBonnin
- *(integrations)* Add support for pocket (#7987) by @leo-paz
- *(integrations)* Add support for haus (#8005) by @hassan254-prog
- *(integrations)* Add support for navan (#8006) by @hassan254-prog
- *(integrations)* Add support for buildkite (#8015) by @hassan254-prog
- *(integrations)* Add support for bluebeam (#8010) by @hassan254-prog
- *(webapp)* Rename Nango developer apps to Nango managed OAuth apps (#7995) by @macko911
- *(integrations)* Add support for circleback (#7986) by @leo-paz
- Adding datadog service catalog (#8023) by @rossmcewan
- *(webapp)* Implement new account onboarding choice screen (#8021) by @macko911
- *(webapp)* Animate the Playground hero illustration (#7974) by @macko911
- *(providers)* Add publora (#7087) by @publora-team
- List functions to return function tools (#8024) by @TBonnin
- *(server)* Block disposable email domains during account registration (#8038) by @macko911
- *(agent)* Reconnect a session's connection through nango_create_connection (NAN-7502) (#7944) by @agusayerza
- *(integrations)* Add support for oracle-aconex (#8030) by @hassan254-prog
- *(integrations)* Add support for aha (#8031) by @hassan254-prog
- *(integrations)* Add support for freshservice-oauth (#8037) by @hassan254-prog
- *(integrations)* Add support for loyaltylion (#8039) by @hassan254-prog
- *(integrations)* Add support for attentive mcp (#8041) by @hassan254-prog
- *(integrations)* Add support for arcsite (#8042) by @hassan254-prog
- *(webapp)* Add search by record ID to the Records tab (#8034) by @macko911
- *(integrations)* Improve grain api key to use newer version (#8053) by @hassan254-prog
- *(analytics)* Track onboarding, integration setup and deploy events (#8016) by @kaposke
- *(orch)* Concurrency hosted telemetry for BYOC/self-hosted (#8013) by @ErickRDev
- *(service)* Support initial webhook settings during environment creation (#7998) by @ErickRDev
- *(api)* Support webhook configuration during environment creation (#7999) by @ErickRDev
- *(integrations)* Add support for extensiv (#8051) by @hassan254-prog
- *(api)* Expose environment configuration through GET (#8027) by @ErickRDev
- *(integrations)* Add support for cch-axcess (#8060) by @hassan254-prog
- *(integrations)* Add support for buildkite-token-exchange (#8067) by @hassan254-prog
- Tools support in playground (#8049) by @TBonnin
- *(mcp)* Tools_call (#7979) by @TBonnin
- *(providers)* Add the UK data centre to Zoho's domain extensions (#8056) by @eslamodeh
- *(integrations)* Add support for command-alkon (#8080) by @hassan254-prog
- *(integrations)* Add support for modjo-v2 (#8071) by @hassan254-prog
- *(integrations)* Add support for metaview-mcp (#8072) by @hassan254-prog
- *(integrations)* Add support for zscaler (#8090) by @hassan254-prog
- Add sync functions to quickstart next steps (#8089) by @rguldener

### Changed

- Update version in manifest by @actions-user
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/e1005c8a13199105f43fd32337360a3fc46c28da by Victor Lang'at by @github-actions[bot]
- Update version in manifest by @actions-user
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/5f3a8f2e936a2564852494de879884b8a15aa50b by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/e565103aadcd6a6e6158ed3a3a7827bf9b513e2e by Victor Lang'at by @github-actions[bot]
- Remove deprecated connection endpoint (#7722) by @hassan254-prog
- Document the OAuth state cookie enforcement flag for self-hosting (#7928) by @agusayerza
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/9f836014ab8bd0043dfa5200ad15d298c7149dc6 by arctic-char by @github-actions[bot]
- Changelog entries for mid-October (#7935) by @sapnesh-nango
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/40b2e8c6531c4f034da02cc2fb24905b9c751f7d by Victor Lang'at by @github-actions[bot]
- *(lint)* Rewrite void returns so both lint rules pass (#7920) by @macko911
- *(migrations)* Share the schema migration runner and daily partition daemon (#7912) by @pfreixes
- Tighten Nango-managed OAuth apps wording in auth guide (#7969) by @rguldener
- Changelog entries for the Agent Playground and scoped API keys (#7976) by @sapnesh-nango
- Clarify third-party MCP servers in the agent sessions changelog entry (#7977) by @sapnesh-nango
- Updated security policy (#7990) by @rossmcewan
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/12e121fa6d028e47396e22cc670ff7effa5949b1 by arctic-char by @github-actions[bot]
- *(api)* Remove get/list tools endpoint (#8007) by @TBonnin
- Document the Agent Playground for self-hosted Nango (#8004) by @macko911
- Link self-managed Agent Playground setup from changelog (#8014) by @mintlify[bot]
- Update version in manifest by @actions-user
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/4fdc27a203f56bd8b4f0b79d6e87b010944b31cf by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/a62b7f44f5c843d21146e099576c8246bf7f59ab by Victor Lang'at by @github-actions[bot]
- Stop package-lock.json churn on fresh installs (#8003) by @macko911
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/14ee8f30e859051e0e1f66c2c9391e47ee1bf365 by Fran Ortiz by @github-actions[bot]
- *(connect)* Issue reconnect sessions through createConnectSession (NAN-7684) (#7946) by @agusayerza
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/abea811f1884e7b050e6f70aaeb354209605f592 by Victor Lang'at by @github-actions[bot]
- Document reconnecting connections from agent sessions (NAN-7832) (#8043) by @agusayerza
- Catalog install instructions for self-hosted customers (#8026) by @rbwest
- Webhook configuration on environment creation (#8001) by @ErickRDev
- Update version in manifest by @actions-user
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/4a327634f804719d0dee1d4b44e7977edba04261 by Victor Lang'at by @github-actions[bot]
- Rewrite quickstart around agent sessions (#8075) by @rguldener
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/9afa0aabb8fe907a3c45e1dd559960dea870c35c by Victor Lang'at by @github-actions[bot]
- Update integrations overview to 10,000+ pre-built tools (#8086) by @sapnesh-nango
- Changelog entries for environment configuration API and smaller improvements (#8088) by @sapnesh-nango
- Clarify that Nango-managed OAuth apps can be used in production (#8091) by @rguldener

### Fixed

- *(server)* Null unsafe check in oauth refresh eats error (#7930) by @rbwest
- *(server)* Allow empty credentials when creating integration (#7852) by @rbwest
- *(server)* Invalid config values silently fail connect (#7858) by @rbwest
- *(webapp)* Polish the Agent Playground copy and UX (#7929) by @macko911
- *(server)* Fix the Agent Playground pre-made prompts that fail in prod (#7940) by @macko911
- *(webapp)* Fix the dark-mode OpenAI logo and Connect UI backdrop (#7937) by @macko911
- Set DD_VERSION to commit hash (#7960) by @rossmcewan
- *(hosted-telemetry)* Random producer id, 90-day retention floor (#7989) by @pfreixes
- *(cli)* Allow node:-prefixed url and crypto imports in dryrun (#7991) by @marcindobry
- *(feature-flags)* Default deprecation flags to true (#7957) by @hassan254-prog
- *(slack)* Fix user token proxy header example (#8009) by @hassan254-prog
- *(server)* Show the Agent Playground as unavailable when the model key is missing (#7996) by @macko911
- Vulns (#8012) by @rossmcewan
- Bump Node to 22.23.4 (#8011) by @pfreixes
- *(ci)* Fix the slow CLI verify job in the merge queue (#8036) by @macko911
- *(webapp)* Allow switching env from the getting started page (#8035) by @hassan254-prog
- *(webapp)* Fix the Getting Started redirect loop (#8033) by @macko911
- *(server)* Gracefully terminate syncs that made some progress (#8025) by @rbwest
- *(audit)* Fix audit ClickHouse tests failing on expired TTL (#8054) by @macko911
- Npm audit fix (#8050) by @rossmcewan
- Pin every zod install to 4.6.7 (#8048) by @rossmcewan
- Patch undici, body-parser, and multer advisories (#8057) by @rossmcewan
- *(agent)* Fix the generic error when an agent hits the connection cap (#8032) by @macko911
- *(runner)* Remove required config for env var (#8070) by @rossmcewan
- *(server)* Accept `/action/trigger` requests without input (#8074) by @hassan254-prog
- *(providers)* Correct Atlassian typo in subdomain description (#8083) by @uzagoranski

## [v0.71.13] - 2026-10-14

### Added

- *(webapp)* Build the Agent Playground chat page (#7732) by @macko911
- *(microsoft-teams)* Optionally mint Teams Dev Portal tokens (#7677) by @arctic-char
- *(integrations)* Add support for Pleo MCP (#7767) by @arhaikal
- *(webapp)* Keep the Agent Playground chat across page reloads (#7765) by @macko911
- *(webhooks)* Only show allow unverified webhooks where signatures are enforced (NAN-7346) (#7757) by @agusayerza
- *(integrations)* Add support for imanage (#7806) by @hassan254-prog
- *(integrations)* Add support for netdocuments (#7808) by @hassan254-prog
- Add Connection MCP migration guide (#7814) by @kaposke
- Add API endpoint to create/delete/edit function variants (#7791) by @TBonnin
- *(internal-auth)* Unify token shape (#7676) by @rossmcewan
- *(integrations)* Add support for breathehr (#7813) by @hassan254-prog
- *(integrations)* Add support for charliehr (#7815) by @hassan254-prog
- *(integrations)* Add support for monday api key (#7830) by @hassan254-prog
- *(utils)* Add new headers for redaction (#7836) by @rossmcewan
- *(integrations)* Add support for checkbox.ai (#7825) by @mohsenari
- *(providers)* Add Clarify (#7771) by @dillon-cordova
- *(server)* Attribute server events to the logged-in user in PostHog (#7785) by @macko911
- *(mcp)* List every action in connections MCP tools (#7853) by @kaposke
- *(integrations)* Add opt-in option to skip TLS cert verification (#7793) by @hassan254-prog
- *(webhooks)* Add support for intercom webhooks (#7838) by @hassan254-prog
- *(server)* Set up the Agent Playground's pre-made prompts and their integrations (#7805) by @macko911
- *(webapp)* Track dashboard page views with $pageview (#7820) by @macko911
- *(server)* Hide the overdue invoices banner for Enterprise plans (#7866) by @macko911
- *(integrations)* Add support for timocom (#7864) by @hassan254-prog
- *(integrations)* Add support for sentry mcp (#7865) by @hassan254-prog
- *(server)* Track Agent Playground model cost per account (#7868) by @macko911
- *(agent-sessions)* Send session context through MCP server instructions (NAN-7501) (#7871) by @agusayerza
- *(server)* Let the Agent Playground use the environment's own connections (#7849) by @macko911
- *(server)* Harden the Agent Playground agent against misuse (#7877) by @macko911
- Add tags column to function table (#7876) by @TBonnin
- *(functions)* Treat every action as enabled when tools-catalog is on (#7833) by @kaposke
- *(webapp)* Function list redesign (#7734) by @kaposke
- *(webapp)* Show function details in side panel (#7735) by @kaposke
- *(integrations)* Add eu for lattice (#7882) by @hassan254-prog
- *(integrations)* Add sandbox environment support for Perk (#7883) by @hassan254-prog
- *(agent-sessions)* Discover remote MCP tools when a session is created (NAN-7426) (#7822) by @agusayerza
- *(agent-sessions)* Run remote MCP tools from agent sessions (NAN-7427) (#7823) by @agusayerza
- *(integrations)* Add freshservice-mcp and freshdesk-mcp templates (#7784) by @chauhan176
- *(analytics)* Preserve first visit source through signup (#7872) by @OmMistry25
- Add FunctionTags (#7878) by @TBonnin
- Add support for tags to deployment endpoint (#7880) by @TBonnin
- Add tags to createFunction (#7888) by @TBonnin
- *(server)* Block spend alerts at or below the plan's monthly floor (#7890) by @macko911
- *(cli)* Warn when a sync or action declares a checkpoint schema but never uses it (#7639) by @hassan254-prog

### Changed

- Update version in manifest by @actions-user
- Update version in manifest by @actions-user
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/b8e49829afbdc3b034f62d7e01d9701b8e541f57 by Victor Lang'at by @github-actions[bot]
- *(webapp)* Upgrade posthog-js (#7798) by @macko911
- BYOC supports Azure (#7797) by @pfreixes
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/6cfdaf648692eca18eb25af2a890802fd132305f by arctic-char by @github-actions[bot]
- BYOC runs on Azure too (#7800) by @pfreixes
- Update version in manifest by @actions-user
- Update version in manifest by @actions-user
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/6283e595a7df390dee7e0acb0cdbd2ae7fef75d5 by Victor Lang'at by @github-actions[bot]
- *(webapp)* Upgrade the webapp to zod 4 (#7809) by @macko911
- *(agent-sessions)* Warn that nango_proxy bypasses toolset allow/deny (#7821) by @agusayerza
- *(dev)* Stop local ClickHouse growing its system logs (#7827) by @macko911
- Use function uuid in task payload instead of name (#7756) by @TBonnin
- Changelog entries for late September and early October (#7839) by @sapnesh-nango
- Update version in manifest by @actions-user
- Rename the webhook signing key changelog entry (#7840) by @sapnesh-nango
- Update version in manifest by @actions-user
- Clarify dryrun sandbox token scopes (#7844) by @marcindobry
- *(api)* Mark connections search param as deprecated (#7749) by @hassan254-prog
- Document the webhook signing key rotation API (NAN-7494) (#7851) by @agusayerza
- *(agent-sessions)* Move session creation into agentSession.service (NAN-6869) (#7706) by @agusayerza
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/9782752c3989bbac1c5c37d0c07852471d9c161d by Victor Lang'at by @github-actions[bot]
- Update version in manifest by @actions-user
- *(skills)* Document PostHog setup for local stacks (#7826) by @macko911
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/581fb27397039a2beb931dc2c02179c21e7291c4 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/4e61bff484f0ab28810e3f252be8bff1f49928a9 by Taofeeq Oluderu by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/474eb90c257863cbff03cc929946cee3a5f36e6d by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/36eab417ae0e04013f0fab0ca2dfd032a05bef53 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/53cb24a11924d1d9c9a91aea452484986067b99c by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/43c1b6dda88311f549746c22e874ca2cc0673559 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/04ca5cf8d7946e9bba788d4a2c43da3afaffea99 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/25a51a308ad65bd435ad68effcc1aab37de55345 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/e55c6d314acc1a5120386bfe9cee2f14726422eb by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/52809239314d79fb2d74cac635f877f9c186bc6a by dillon-cordova by @github-actions[bot]
- *(docs)* Update release cadence (#7885) by @rossmcewan
- Updates with new catalog actions behaviors (#7859) by @kaposke
- Clarify integration action guidance (#7870) by @kaposke
- Describe catalog rows on FunctionAvailability (#7893) by @kaposke
- Document MCP server tools in agent sessions (NAN-7428) (#7894) by @agusayerza
- Drop the MCP tool name collision note (NAN-7428) (#7904) by @agusayerza

### Fixed

- *(linear-mcp)* Omit empty client_secret from token/refresh requests (#7769) by @hassan254-prog
- *(orchestrator)* Revert "fix: dequeue query tweaks (#7743)" (#7772) by @TBonnin
- *(release)* Fix managed manifest app version for 1.6.19 (#7775) by @agusayerza
- *(actions)* Opt out of logging action input (#7770) by @rossmcewan
- Vulns (#7790) by @rossmcewan
- *(server)* Fix Agent Playground search and connect gaps (#7766) by @macko911
- *(providers)* Widen atlassian-admin org id regex (#7799) by @rbwest
- Vulns (#7803) by @rossmcewan
- *(server)* Omit action input (#7804) by @rossmcewan
- Control logging function output (#7810) by @rossmcewan
- *(server)* Fix 500s on unhandled Orb webhook events (#7812) by @macko911
- *(providers)* Rename Google Sheet to Google Sheets in the catalog (#7811) by @macko911
- Vulnerabilities (#7828) by @rossmcewan
- *(webhooks)* Skip disabled syncs when dispatching webhooks (NAN-5774) (#7774) by @agusayerza
- *(integrations)* Loosen buildium regex pattern (#7832) by @hassan254-prog
- *(oauth2)* Interpolate connection_config in refresh/token params before refresh (#7807) by @hassan254-prog
- *(flows)* Scope flow disable to the caller's environment (#7715) by @hassan254-prog
- *(analytics)* Fix the signup event for Google and invite signups (#7788) by @macko911
- *(mcp)* Surface ActionError reason when payload has no error key (#7843) by @hassan254-prog
- *(webapp)* Fix the plan change dialog hanging on a webhook (#7819) by @macko911
- *(server)* Pass GraphQL error messages to the agent when an action fails (#7845) by @macko911
- Stale github action to process oldest PR first (#7862) by @TBonnin
- Upgrade node base image (#7863) by @rossmcewan
- *(server)* Remove open redirect in GitHub App install/OAuth callback (#7485) by @hassan254-prog
- *(webapp)* Fix the dashboard sign-in redirect loop (#7886) by @macko911
- *(agent-playground)* Fix the playground chat getting stuck after Stop (#7787) by @macko911
- *(webapp)* Stop noise in the dashboard's Sentry project (#7887) by @macko911

## [v0.71.12] - 2026-10-02

### Added

- *(webapp)* Show startup-deal accounts the new billing metrics (#7566) by @macko911
- *(kms)* Add Azure Key Vault as a DEK wrapping provider (#7717) by @pfreixes
- *(sanity-sync)* Add integration templates sync (#7554) by @hassan254-prog
- *(webhooks)* Add allow unverified webhooks integration option (NAN-7312) (#7726) by @agusayerza
- *(integrations)* Add support for Discord Bot (#7678) by @arctic-char
- *(integrations)* Add support for Slack app configuration tokens (#7669) by @arctic-char
- *(server)* Add the Agent Playground chat API (#7697) by @macko911
- *(integrations)* Add support for modmed-fhir (#7745) by @hassan254-prog
- *(integrations)* Add Discogs OAuth1 and personal token providers (#7340) by @arazorda
- *(integrations)* Add support for Mailtrap (#7150) by @mazu-rok
- *(runner-sdk)* Support redirect error in nango.uncontrolledfetch (#7758) by @rbwest

### Changed

- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/e1f139a2b33d2e976c811c95a38c2dd2a413fe47 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/6d0f6e4e575cdf9f2f89e16086d2e2069fefbb1c by Victor Lang'at by @github-actions[bot]
- Update version in manifest by @actions-user
- *(webapp)* Rename the remaining webapp events to the taxonomy (#7720) by @macko911
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/73b6621f698206dbb7561601f031ab3af02c10e5 by Victor Lang'at by @github-actions[bot]
- Update version in manifest by @actions-user
- *(docs)* Free self-hosted should be single tenant (#7751) by @rossmcewan
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/900eb400acae4023ff10903315905207bc3a5dc7 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/fec2851c5d727f250db62f8b275603cd65c96996 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/3fce1c855f03b768a4a256cb6bac745b8296c3b6 by Victor Lang'at by @github-actions[bot]
- Function invocation endpoint (#7724) by @TBonnin
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/5e38e8f0dfa1ea031ee2230f8d8d3204514667d4 by Victor Lang'at by @github-actions[bot]
- Rename the server and CLI events to the taxonomy (#7753) by @macko911
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/23df553a789b6e30ba1640d4605cf5bfa7ca7cae by Victor Lang'at by @github-actions[bot]

### Fixed

- Allow cronjob to enable growth add-on for scale-legacy (#7731) by @ErickRDev
- *(server)* Fix the dark OAuth success page in light mode (#7742) by @macko911
- Upgrade @grpc/grpc-js (#7747) by @rossmcewan
- *(plans)* Give Growth add-on customers the xl API rate limit (#7691) by @macko911
- *(file)* Copy templates remotely whenever remote storage is on (#7752) by @pfreixes
- *(server)* Fix tool search reporting a just-connected app as not connected (#7748) by @macko911
- *(proxy)* Time out stalled requests and abort them on cancel (#7709) by @agusayerza
- Dequeue query tweaks (#7743) by @TBonnin
- *(microsoft-admin)* Stop double-encoding the client_credentials scope (#7712) by @arhaikal
- *(mcp)* Protect credentials and confirm destructive actions (#7750) by @marcindobry
- *(posthog)* Fix duplicate persons and internal filters in PostHog (#7716) by @macko911

## [v0.71.11] - 2026-09-30

### Added

- Create/delete schedules if needed when connection is created/deleted (#7584) by @TBonnin
- Delete functions/schedules when integrations are deleted (#7589) by @TBonnin
- *(mcp)* Hook up OAuth to Management MCP (#7550) by @marcindobry
- *(server)* Ask for environment before OAuth MCP queries (#7601) by @marcindobry
- *(providers)* Add Anarlog MCP provider (#7303) by @ComputelessComputer
- *(integrations)* Support MCP_OAUTH2 across create/update/get for static, dynamic, and cimd (#7464) by @hassan254-prog
- *(webapp)* Redirect from sign in/up pages when user already authenticated (#7580) by @macko911
- *(agent-sessions)* Add the nango_create_connection meta tool (#7592) by @agusayerza
- *(mfa)* Allow a recovery code to disable 2FA (NAN-7154) (#7597) by @agusayerza
- *(integrations)* Add support for Simpplr (#7548) by @SvabhuG
- *(oauth2_cc)* Fall back to JWT exp for OAUTH2_CC token expiry (#7605) by @hassan254-prog
- Delete functions as part of the retention deletion logic (#7602) by @TBonnin
- *(mcp)* Add missing hints to Management MCP tools (#7608) by @marcindobry
- Add NANGO_ADMIN_KEY to env example (#7619) by @rossmcewan
- *(integrations)* Add pleo api key to the api key regex (#7623) by @hassan254-prog
- *(halo-psa)* Add authenticated webhook routing (#7615) by @neelS-hah
- *(authz)* Authorize public routes through grants (#7490) by @kaposke
- *(integrations)* Add support for mailerlite (#7618) by @alex-onepage
- *(webhooks)* Flag unverified webhooks in forwarded payloads (NAN-7212) (#7627) by @agusayerza
- *(posthog)* Tag events with account, environment and is-prod (NAN-7113) (#7572) by @agusayerza
- *(integrations)* Add support for clay mcp (#7617) by @hassan254-prog
- *(posthog)* Emit agent session lifecycle and tool call events (NAN-7114) (#7574) by @agusayerza
- *(integrations)* Add support for textus (#7620) by @hassan254-prog
- *(integrations)* Add support for beeline-vms (#7622) by @hassan254-prog
- *(integrations)* Add support for symplr-ctm (#7625) by @hassan254-prog
- *(integrations)* Add support for ukg-pro-wfm-cc (#7636) by @hassan254-prog
- *(integrations)* Add support for eway-crm (#7637) by @hassan254-prog
- *(integrations)* Add support for jobnimbus (#7638) by @hassan254-prog
- *(integrations)* Add support for posthog capture (#7645) by @hassan254-prog
- *(server)* Add MCP titles and type action input (#7640) by @marcindobry
- *(integrations)* Add MCP_OAUTH2_GENERIC integrations to the public API (#7529) by @hassan254-prog
- *(CLI)* Accept on-events trigger for functions (#7634) by @TBonnin
- *(webhooks)* Require a Nango webhook secret for unsigned providers (NAN-7213) (#7629) by @agusayerza
- *(catalog)* Add live catalog reader and runnable resolver (NAN-6903) (#7611) by @kaposke
- *(posthog)* Send tool search queries and results (NAN-6944) (#7585) by @agusayerza
- *(functions)* List live catalog actions (NAN-6903) (#7612) by @kaposke
- *(webhooks)* Verify salesforce webhooks with a Nango webhook secret (NAN-7214) (#7630) by @agusayerza
- *(posthog)* Show the account in Billing Bot plan-change alerts again (#7651) by @macko911
- *(integrations)* Add support for Tracify (#7507) by @murphy-con
- *(integrations)* Add support for Omnisend (#7515) by @murphy-con
- *(functions)* Run live catalog actions (NAN-6903) (#7613) by @kaposke
- Add partial index to functions config for http trigger with subscriptions (#7656) by @TBonnin
- *(integrations)* Add Billit Access Point (#7659) by @recepbayraktar
- Add function uuid (#7662) by @TBonnin
- *(logs)* Add support for Elastic Cloud Serverless (#7673) by @rossmcewan
- Add /functions/:uuid (#7674) by @TBonnin
- *(webhooks)* Validate Bot Framework JWTs on Microsoft Teams webhooks (NAN-6938) (#7661) by @agusayerza
- Add GET /functions API endpoint (#7679) by @TBonnin
- *(server)* Track Management MCP usage in PostHog (#7653) by @marcindobry
- *(webapp)* List catalog actions in the playground (#7682) by @kaposke
- *(integrations)* Add support for astro-mcp (#7695) by @hassan254-prog
- *(integrations)* Add support for eclinicalworks (#7694) by @hassan254-prog
- *(webapp)* Rotate the webhook signing key from the dashboard (NAN-6608) (#7680) by @agusayerza
- *(posthog)* Count server-side events in account-level PostHog insights (#7687) by @macko911
- *(integrations)* Add support for HitPay (#7684) by @kewcoder
- Add PATCH /functions/:uuid to enable/disable (#7703) by @TBonnin
- *(flags)* Gate catalog tools on the tools-catalog flag (#7699) by @kaposke
- *(integrations)* Add support for weflow (#7711) by @hassan254-prog
- *(webhooks)* Verify airtable webhook MAC signatures (NAN-7215) (#7628) by @agusayerza
- *(integrations)* Add support for openrouter (#7710) by @hassan254-prog

### Changed

- Update version in manifest by @actions-user
- September changelog entries and tighter dividers (#7591) by @sapnesh-nango
- Make the docs favicon the same size as everyone else's (#7599) by @macko911
- Remove E2B sandbox provider (#7600) by @marcindobry
- Recommend OAuth for Management MCP (#7603) by @marcindobry
- Retire old daily_function_executions CH table (#7595) by @ErickRDev
- Remove daily-fn-exec one-off data migration script (#7596) by @ErickRDev
- Loosen the changelog divider gap to 48px (#7609) by @sapnesh-nango
- *(posthog)* Remove the legacy backend events (NAN-7125) (#7573) by @agusayerza
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/809982d12aad67a359ac6e75a1adb59ad292dfde by Givi by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/957b65ee32ecbfe1d0761228986633825654b372 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/6ef2e92eb45d3cec792ee7d8d2eda97618b3bed7 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/3e8305e2383842cfc95ca2390e9859686911f790 by Victor Lang'at by @github-actions[bot]
- *(authz)* Replace withScope with can (#7492) by @kaposke
- *(github-app)* Explain how to add the webhook secret to an existing app (NAN-7210) (#7647) by @agusayerza
- Changelog entry for Management MCP OAuth and new tools (#7658) by @sapnesh-nango
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/fd0a116d2872bd8f8e9f2301f4855d72d949bb1d by Victor Lang'at by @github-actions[bot]
- Update version in manifest by @actions-user
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/98217a8f0256c58480fa197d95d51f7c12d4b340 by Rhys Balevicius by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/46dc5e6f2359e5bc42c1118c7e60b9c70f41a3ff by Rhys Balevicius by @github-actions[bot]
- Box the Management MCP OAuth screenshot (#7665) by @sapnesh-nango
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/1f51ebe9c3648515a3726a8195d12e1a2e280a41 by arctic-char by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/9d2a2311e455b2c3b35c916adeddfedeb44e0ed3 by arctic-char by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/83a1a4955f7466e89cae8cc2b0ba768485d91319 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/e52b81d237dcbd00e103da6050d5f5d140b8841b by Victor Lang'at by @github-actions[bot]
- Migrate webflow docs (#7686) by @hassan254-prog
- Update version in manifest by @actions-user
- *(all)* Bump zod versions (#7700) by @rbwest
- Update version in manifest by @actions-user
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/1f08afc49a27b9f22f80ae31f2b2679f0e1bda99 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/d70f170c0b429fb03681fc4dc63972cb783fa44b by Victor Lang'at by @github-actions[bot]
- Replace blue favicon with the website/app wolf favicon (light & dark mode) (#7714) by @macko911
- Point get connection and node sdk links to current paths (#7718) by @hassan254-prog
- *(webapp)* Remove webapp analytics events nobody uses (#7663) by @macko911
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/0a5ff5d9daf7e481dc14e5b8109e823c43430c86 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/ce75a75c9a8ffdbf9a6f6a484cf05fdf410e5f28 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/4866befe2e85d879f0ce0cad12a7ee12fa73727d by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/b8b5922290472952609ea17f505624b760b0ddc6 by Victor Lang'at by @github-actions[bot]

### Fixed

- *(retry)* Retry EPIPE as a network error (#7606) by @pfreixes
- *(auth)* Stop a link cancelling onboarding for Google signups (#7579) by @macko911
- *(oauth-server)* Support ChatGPT CIMD metadata choices (#7607) by @marcindobry
- *(connectwise-psa)* Support self-hosted webhook signing-key origins (#7616) by @neelS-hah
- *(webapp)* Sign users out when their session expires on any page (#7552) by @macko911
- *(webapp)* Make Getting Started code snippet readable in light mode (#7621) by @macko911
- *(webapp)* Remove SWR from the webapp (#7635) by @macko911
- *(cron)* Allow startup-deal growth add-on transitions (#7648) by @ErickRDev
- Support OpenAI plugin OAuth submission (#7633) by @marcindobry
- *(server)* Delete variant sync records on cleanup, not base (#7649) by @rbwest
- *(deploy)* Return a clean error when the previous sync version can't be auto-incremented (#7657) by @hassan254-prog
- *(webapp)* Stop sending autocapture events to PostHog (#7655) by @macko911
- *(webapp)* Solve issue with inaccessible Upgrade link in tooltips (#7467) by @macko911
- *(posthog)* Stop merging every CLI device on an account into one PostHog person (#7654) by @macko911
- *(docs)* Update self-hosting docs (#7689) by @rossmcewan
- *(plans)* Give Growth add-on customers the environments the add-on promises (#7690) by @macko911
- *(shared)* Get api url (#7704) by @rossmcewan
- *(webapp)* Move remaining hand-rolled fetches onto react-query (part 1) (#7652) by @macko911
- *(integrations)* Disable PKCE for eway-crm (#7723) by @hassan254-prog
- Vulns (#7725) by @rossmcewan
- *(agent-sessions)* Tell nango_tool_search what to do about a missing connection (NAN-7174) (#7705) by @agusayerza
- More vulns (#7729) by @rossmcewan

## [v0.71.10] - 2026-09-21

### Added

- *(auth)* Return to the requested page after login (#7520) by @macko911
- *(integrations)* Add Linkly (API key) (#7516) by @chrism2671
- Extend one-off PAYG migration script (#7553) by @ErickRDev
- *(oauth)* Add dashboard login and consent flow (NAN-6924) (#7481) by @marcindobry
- *(tracking)* Track plan_change:v2 (#7558) by @ErickRDev
- Scheduled functions can execute (#7563) by @TBonnin
- *(integrations)* Add Autumn (API key) (#7576) by @brf153
- *(providers)* Move stripe-app-sandbox appDomain to integration_config (#7227) by @hassan254-prog
- *(integrations)* Add support for hex mcp (#7578) by @hassan254-prog
- *(function)* Implement getVariant() (#7569) by @TBonnin
- *(integrations)* Add support for apple calendar (#7535) by @hassan254-prog

### Changed

- Update version in manifest by @actions-user
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/f78affc941f935241a71eb6911209cbb92f3ec20 by Hassan_Wari by @github-actions[bot]
- *(providers)* Update the Pleo logo to their new brand (#7565) by @macko911
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/261c9cb19d13c9bf1d664e66c3870e98477fd9ab by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/47dd7fd51835f9e9fcf7038573b67f5563d27856 by Victor Lang'at by @github-actions[bot]
- Clarify external contribution guidelines (#7577) by @hassan254-prog
- *(records)* Share one helper for composite model names (#7415) by @macko911
- Make BYOC the main self-hosting path (#7453) by @rguldener

### Fixed

- *(integrations)* Send netsapiens token request as JSON (#7559) by @vdeez1
- *(providers)* Fix pleo api key verification endpoint (#7564) by @hassan254-prog
- *(cron)* Allow growth cron to pre-enable growth flag (#7555) by @ErickRDev
- *(persist)* Restore per-tick limit on auto-deleting records (#7571) by @kaposke
- *(connect-ui)* Stop the theme flashing before the dialog loads (#7497) by @macko911
- *(webapp)* Land billing deep links on the right section (#7567) by @macko911

## [v0.71.9] - 2026-09-16

### Added

- *(agent-sessions)* Give MCP tool failures an agent-facing message and code (NAN-6604) (#7473) by @agusayerza
- *(integrations)* Add support for pleo-api-key (#7534) by @hassan254-prog

### Changed

- *(shared)* Coalesce customer key lookups (#7466) by @ErickRDev

### Fixed

- *(shared)* Propagate environment lookup failures (#7472) by @ErickRDev
- *(frontend)* Route TWO_STEP credentials before OAuth2 client creden… (#7556) by @vdeez1

## [v0.71.8] - 2026-09-16

### Added

- *(logs)* Stamp the session actor on action runs (NAN-6949) (#7443) by @agusayerza
- *(logs)* Add an agent session filter to the logs page (NAN-6606) (#7446) by @agusayerza
- *(integrations)* Add support for highq (#7487) by @hassan254-prog
- *(integrations)* Add support for pandadoc eu and mcp (#7500) by @hassan254-prog
- *(integrations)* Add support for infor (#7513) by @hassan254-prog
- *(integrations)* Add support for microsoft-dataverse (#7505) by @hassan254-prog
- *(integrations)* Add support for scavio (#7165) by @scavio-ai
- Add OAuth authorization server package (#7463) by @marcindobry
- *(mcp)* Support static server URL and configurable scopes for MCP_OAUTH2_GENERIC (#7465) by @hassan254-prog
- *(shared)* Add support for GCP and Azure buckets (#7519) by @rossmcewan
- *(agent-sessions)* Reap expired sessions and their tokens (NAN-6599) (#7511) by @agusayerza
- *(integrations)* Add SalesCaptain (#7149) by @yogii-sc
- *(audit)* Audit agent session creation and termination (NAN-6751) (#7508) by @agusayerza
- *(agent-sessions)* Log a tool search operation (NAN-6605) (#7509) by @agusayerza
- *(functions)* Support deployment of function with schedule trigger (#7512) by @TBonnin
- *(jobs)* Emit function execution health metric at the source (NAN-6988) (#7527) by @pfreixes
- Add one-off Orb pay-as-you-go migration scheduler (#7494) by @ErickRDev
- *(plans)* Growth add-on management cron (#7530) by @ErickRDev
- *(integrations)* Add Neon MCP support (#7545) by @arctic-char
- *(usage)* Cap free-plan data transfer (#7413) by @ErickRDev
- *(functions)* Upsert schedules if needed when deploying functions (#7525) by @TBonnin
- *(webhooks)* Add support for zoom webhooks (#7484) by @hassan254-prog

### Changed

- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/bb789a55bfcf744b3c83aa9132e4ffa562106aa3 by arctic-char by @github-actions[bot]
- *(agent)* Trim the agent session operation payloads (NAN-6950) (#7510) by @agusayerza
- *(google)* Document webhook auth as required (NAN-7030) (#7524) by @agusayerza
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/e4563fe2082cd44fc82df0857d3179bcaa3c2f32 by murphy-con by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/64a671aa2b83f449b3f29e94822bb62761902b51 by murphy-con by @github-actions[bot]
- *(skills)* Document migration mismatch and local feature flags (#7496) by @macko911
- *(functions)* Rename DeployedNangoFunction to ListedNangoFunction (#7531) by @kaposke

### Fixed

- *(runner)* Log when reporting a task result fails (#7523) by @pfreixes
- *(syncs)* Keep the variant badge beside the sync name (#7423) by @macko911
- *(webhooks)* Enforce signature validation on GitHub App webhooks (NAN-6934) (#7462) by @agusayerza
- *(billing)* Show the cent Orb rounds up on per-metric charges (#7495) by @macko911
- *(billing)* Stop dropping charges when prices change mid-month (#7470) by @macko911
- *(utils)* Flush buffered metrics before services exit (#7538) by @pfreixes
- *(plans)* Normalize pg bigint limits as number (#7448) by @ErickRDev
- *(integrations)* Switch lovable mcp client registration (#7546) by @hassan254-prog
- *(jobs)* Record interrupted sync segments in the health metric (#7549) by @pfreixes
- Fix ms dataverse sidebartitle (#7551) by @hassan254-prog
- *(deploy)* Reject nango.yaml deploys and remove dead legacy compile code (#7480) by @hassan254-prog

## [v0.71.7] - 2026-09-11

### Added

- *(mcp)* Add providers get tool (#7283) by @marcindobry
- *(server)* Tag internal callers instead of excluding them from deprecated endpoint metric (#7353) by @hassan254-prog
- *(audit)* Day-partitioned Postgres schema for the self-hosted audit trail (#7335) by @pfreixes
- *(audit)* Daily partition lifecycle for the self-hosted audit table (#7343) by @pfreixes
- Add deploy all workflow (#7380) by @rossmcewan
- *(audit)* Show how many events a read matches (#7365) by @macko911
- *(agent-sessions)* Add DELETE /sessions/{id} to terminate a session (NAN-6598) (#7336) by @agusayerza
- *(webhooks)* Back off throttled groups on jobs SQS consumer (NAN-6407) (#7328) by @agusayerza
- *(webhooks)* Defer saturated dispatch messages in SQS (NAN-6406) (#7334) by @agusayerza
- *(orch)* Add executeFunctionBatch (#7374) by @TBonnin
- *(audit)* Postgres writer and reader for the self-hosted audit trail (#7346) by @pfreixes
- *(plans)* Add the growth add-on for pay-as-you-go (#7301) by @ErickRDev
- *(audit)* Run the Postgres migration and partition daemon from the server (#7355) by @pfreixes
- *(webapp)* Rework the audit trail filter UI (#7397) by @macko911
- Add screenshot to the agent sessions changelog entry (#7411) by @sapnesh-nango
- *(providers)* Add outlook webhook support (#7389) by @rbwest
- *(webapp)* Let customers add and remove the Growth add-on (#7402) by @macko911
- *(syncs)* Paginate and virtualize the connection Syncs tab (NAN-6819) (#7369) by @macko911
- *(integrations)* Add support for netsapiens (#7361) by @mayankj
- *(webapp)* Show the Pay-as-you-go migration in-app (#7425) by @macko911
- *(integrations)* Add eu base url to typeform (#7407) by @hassan254-prog
- *(webapp)* Show spend and per-metric charges to all customers (#7364) by @macko911
- Add support for webhook functions (#7384) by @TBonnin
- Allow setting function http trigger subscriptions (#7428) by @TBonnin
- *(webhooks)* Add webhook support for granola (#7357) by @hassan254-prog
- *(webhooks)* Add gong webhooks (#7434) by @hassan254-prog
- *(integrations)* Add LiveSwitch provider (#7158) by @LevSky22
- *(agent-session)* Create proxy tool (#7414) by @agusayerza
- *(webhooks)* Improve fathom webhooks to use query as the connection id value (#7410) by @hassan254-prog
- *(integrations)* Add support for outline (#7440) by @hassan254-prog
- *(webapp)* Polish the audit event drawer and export dialog (#7417) by @macko911
- *(integrations)* Add support for amplemarket (#7442) by @hassan254-prog
- *(integrations)* Add support for airtable mcp (#7450) by @hassan254-prog
- *(docs)* Add log retention to docs (#7435) by @rossmcewan
- *(integrations)* Add support for Moneybird (#7433) by @recepbayraktar
- *(integrations)* Add bol.com OAuth2 client-credentials provider (#7436) by @recepbayraktar
- *(billing)* Show per-metric charges for past months on the billing page (#7457) by @macko911
- *(server)* Return a specific error for oversized request bodies (#7368) by @hassan254-prog
- *(api)* Add public environment list endpoint (#7342) by @ErickRDev
- *(api)* List environment API keys (#7350) by @ErickRDev
- *(api)* Get environment API keys by UUID (#7352) by @ErickRDev
- *(integrations)* Add Bandwidth OAuth2 client-credentials provider (#7359) by @mayankj
- *(integrations)* Add support for inteliquent (#7360) by @mayankj
- *(webapp)* Show existing customers what they'd pay on the new pricing (#7458) by @macko911
- *(github)* Add deployment for byoc-gcp-1 (#7461) by @rossmcewan
- *(orch)* Add support for scheduled functions (#7460) by @TBonnin
- *(cli)* Add --no-sourcemap flag to disable inline source maps (#7506) by @hassan254-prog

### Changed

- *(granola)* Correct plan requirement and desktop app flow (#7347) by @viictoo
- Alphabetize the APIs & Integrations nav list (#7345) by @viictoo
- Update version in manifest by @actions-user
- Draft the agent sessions guide (NAN-6832) (#7317) by @agusayerza
- Match the website favicon (#7367) by @macko911
- Audit trail (NAN-6487) (#7164) by @pfreixes
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/1efbe17acea944b505ac50b3453862788b5c4b5b by Marcin Dobrowolski by @github-actions[bot]
- Retire the permission vocabulary for scopes (#7341) by @kaposke
- Update version in manifest by @actions-user
- Document agent session termination (#7391) by @agusayerza
- *(mcp)* Upgrade TypeScript SDK to v2 (#7383) by @marcindobry
- Update AGENTS.md (#7406) by @marcindobry
- Changelog for audit trail, agent sessions beta, new pricing, and August roundup (#7409) by @sapnesh-nango
- Update for new pricing plans (#7390) by @rguldener
- *(billing)* Remove the s26-pricing flag (#7426) by @macko911
- *(audit)* Retire the audit-trail rollout flag (#7429) by @pfreixes
- *(proxy)* Remove the proxy-forward-all-response-headers flag (NAN-6922) (#7431) by @agusayerza
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/56c9369bd7c6878a7fce4fb05f7825a8a31a6d76 by Marcin Dobrowolski by @github-actions[bot]
- *(mfa)* Retire the mfa rollout flag (NAN-6921) (#7432) by @agusayerza
- *(billing)* Retire the HTTP billing events sent to Orb (NAN-6503) (#7427) by @pfreixes
- Restructure the security guide (#7437) by @rguldener
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/59fd4bfe9087379986552ee73b41209ea298d65e by Victor Lang'at by @github-actions[bot]
- Update version in manifest by @actions-user
- Update version in manifest by @actions-user
- Link self-hosting audit trail setup from changelog (#7471) by @mintlify[bot]
- *(agent-sessions)* Tone down beta messaging (#7475) by @rguldener

### Fixed

- *(sync)* Resolve variant-scoped model recordCount (#7270) by @hassan254-prog
- *(audit)* Let the auth type name the connect session, not the end user (#7348) by @pfreixes
- Npm audit fix (#7349) by @rossmcewan
- *(dockerfile)* Fix vulns in image (#7351) by @rossmcewan
- *(syncs)* Batch schedule search fan-out (#7318) by @macko911
- *(webapp)* Adapt favicons to the browser theme (#7366) by @macko911
- *(billing)* Read Orb subtotal for metric charges (#7371) by @macko911
- *(vulns)* Npm audit fix (#7376) by @rossmcewan
- *(docker)* Remove npm from docker images (#7381) by @rossmcewan
- *(docker)* Cleanup lambda npm (#7382) by @rossmcewan
- *(server)* Validate google incoming webhooks (#7373) by @rossmcewan
- *(persist)* Stream deleteHardAllRecords progress to avoid client timeout on large deletes (#7375) by @hassan254-prog
- *(design-system)* Attach tooltip arrow to chip (#7395) by @macko911
- *(connect)* Allow previews at the connection cap (#7379) by @marcindobry
- *(cli)* Stop compile test hanging on npm audit (#7396) by @macko911
- *(providers)* Disable PKCE for Digits OAuth2 (#7399) by @hassan254-prog
- *(webhooks)* Dedupe Attio record events (#7386) by @agusayerza
- *(syncs)* Render rows in production builds (NAN-6914) (#7418) by @macko911
- *(orchestrator)* Drain the processor queue after the loop exits (NAN-6896) (#7403) by @pfreixes
- *(jobs)* Decouple the consumer and server shutdowns (NAN-6896) (#7404) by @pfreixes
- *(server)* Block unverified gmail webhooks with env setting (#7424) by @rossmcewan
- *(server)* Prevent disabled MCP action execution (#7439) by @marcindobry
- *(connect-ui)* Keep base-path recovery out of the CDN build (#7401) by @macko911
- *(server)* Clamp proxy retry to maximum duration (#7264) by @rbwest
- *(webapp)* Keep dev tools while impersonating customers (#7444) by @macko911
- *(webhooks)* Enforce signature validation in webhook routing scripts (#7430) by @agusayerza
- *(server)* Return 500 when secret key auth hits an unexpected error (NAN-4668) (#7456) by @pfreixes
- *(proxy)* Stop getRawBody from crashing on stream request bodies (#7441) by @hassan254-prog
- *(webapp)* Stop showing usage months from before the account existed (#7438) by @macko911
- *(billing)* Show discounted metrics as billed (#7468) by @macko911
- *(proxy)* Don't crash on a bare '%' in the request body for providers that don't need canonical params (#7469) by @hassan254-prog
- *(webapp)* Hide the current-plan column when it has no charges (#7483) by @macko911
- *(provider)* Allow hyphen in pipelinecrm api key (#7489) by @rbwest
- *(billing)* Stop accounts from self-serve upgrading to a retired plan (#7451) by @macko911
- *(ci)* Stop Ubuntu mirror outages from failing the connect-ui tests (#7504) by @macko911
- *(providers)* Fix supabase regex key (#7491) by @hassan254-prog
- *(runner)* Allow node:-prefixed core module specifiers in sandboxed scripts (#7488) by @hassan254-prog
- *(server)* Surface a clear 400 for unsupported multipart Content-Type on /proxy (#7498) by @hassan254-prog
- *(webapp)* Stop the usage table cutting off figures and wrapping headers (#7499) by @macko911
- Vulnerability fixes (#7486) by @rossmcewan
- *(wrap-dek)* Changes to support gcp kms (#7445) by @rossmcewan

## [v0.71.6] - 2026-09-02

### Added

- *(usage)* Reconcile usage and billable data transfer (#7265) by @ErickRDev
- *(webapp)* Show customers the usage and limits they're billed on using new pricing (#7251) by @macko911
- *(authz)* Namespace decides the where, and drop the top-level wildcard (#7287) by @kaposke
- *(audit)* Check every event's metadata against the vocabulary (#7276) by @pfreixes
- *(mcp)* Add sync_set_state management tool (#7256) by @marcindobry
- *(providers)* Add GitLab (Group Access Token) provider (#7199) by @arctic-char
- *(audit)* Name the deprecated public-key flow as its own actor (#7302) by @pfreixes
- *(kms)* Add support for gcp kms (#7291) by @rossmcewan
- *(plans)* Add the pay-as-you-go plan (#7279) by @ErickRDev
- *(plans)* Add upgrade path from free to PAYG (#7281) by @ErickRDev
- *(metering)* Add daily function executions v2 backfill (#7188) by @ErickRDev
- *(usage)* Read all function metrics from v2 table (#7203) by @ErickRDev
- *(server)* Connection deleted webhook (#7235) by @rbwest
- *(server)* Add the nango_execute meta tool (NAN-6601) (#7261) by @agusayerza
- *(server)* Add the nango_tool_search meta tool (NAN-6603) (#7262) by @agusayerza
- *(webapp)* Show the new pricing's plans (#7306) by @macko911
- *(audit)* Record the policy scope on every event (NAN-6802) (#7310) by @pfreixes
- *(plans)* Block moves between Starter and Growth (#7320) by @macko911
- *(plans)* Cap free function runtime instead of legacy metrics (#7315) by @ErickRDev
- *(webapp)* Rework the billing overrides dev panel (#7314) by @macko911
- *(audit)* Name api keys and environments by their uuid (#7319) by @pfreixes
- *(integrations)* Add support for scrollstash-mcp (#7282) by @hassan254-prog
- *(providers)* Add sandbox env to factorial (#7228) by @hassan254-prog
- *(integrations)* Add support for meta-ads-mcp (#7321) by @hassan254-prog
- *(integrations)* Add support for finta (#7275) by @hassan254-prog
- *(integrations)* Add support for greenfield-meditech (#7326) by @hassan254-prog
- *(audit)* Attribute public-key OAuth callbacks (#7329) by @pfreixes
- *(audit)* Count events that could not name an actor (#7322) by @pfreixes
- *(integrations)* Add support for epic fhir (#7332) by @hassan254-prog
- *(server)* Add action trigger management MCP tool (#7284) by @marcindobry
- *(integrations)* Add support for nooks (#7337) by @hassan254-prog
- *(mcp)* Add sync trigger management tool (#7257) by @marcindobry
- *(cli)* Support mtls (#7325) by @rossmcewan
- *(server)* Track usage of deprecated public endpoints (#7280) by @hassan254-prog

### Changed

- *(audit)* Split the audit middleware into one file per resource (#7271) by @pfreixes
- *(audit)* Split the store contracts from their implementations (#7272) by @pfreixes
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/8c33aed0ede39e8b56989dffcbaf8e388ffe8f64 by Victor Lang'at by @github-actions[bot]
- Update version in manifest by @actions-user
- *(server)* Use grants and scopes instead of permissions in private API (#7293) by @kaposke
- *(kms)* Rename file (#7307) by @rossmcewan
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/7c51ba656fd0c2690d96bea0af938b2659cece09 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/02b840bafa26f2af89953c21c376eb6c5ed460ea by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/4f107b1670183cf485017912952decd0a2218186 by Victor Lang'at by @github-actions[bot]

### Fixed

- *(server)* Count every shadow comparison, not just the failures (#7263) by @kaposke
- *(server)* Datadog tag and record every authorization comparison (#7292) by @kaposke
- *(orchestrator)* Count rate limited and duplicate tasks as rejected (NAN-6809) (#7294) by @agusayerza
- *(functions)* Metadata and checkpoint is working. do not gate them (#7289) by @TBonnin
- *(persist)* Stream deleteOutdatedRecords progress to avoid client timeout on large deletes (#7192) by @hassan254-prog
- *(audit)* Name the integration when a bulk sync pause or start targets nothing (NAN-6791) (#7304) by @pfreixes
- *(integrations)* Support regional SaaS Backup hosts for NinjaOne (#7300) by @mayankj
- *(connections)* Include shared credentials when selecting connections for cron refresh (#7312) by @hassan254-prog
- *(docs)* Point nango.dev/demo links at /contact (#7305) by @macko911
- *(runner)* Auth runner start (#7288) by @rossmcewan
- *(webapp)* Show usage on the 1st of the month (#7323) by @macko911
- *(auth)* Raise API key credential max length to 4096 (#7327) by @mayankj
- Name the Growth add-on in upgrade prompts (#7316) by @macko911
- *(api)* Use UUIDs for public environment management  (#7309) by @ErickRDev
- *(webapp)* Align usage bars across metric rows (#7331) by @macko911

## [v0.71.5] - 2026-08-27

### Added

- *(integrations)* Add support for hibob-oauth (#7041) by @hassan254-prog
- Add account API key CRUD endpoints (#7024) by @kaposke
- *(integrations)* Add support for Garmin OAuth2 (#7037) by @jcseo3
- *(email)* Add generic HTTP API email provider (#7029) by @ksk-ktsr
- *(webapp)* Redesign billing plans section (#6907) by @macko911
- *(cli)* Deploy functions (#7068) by @TBonnin
- *(webapp)* Redesign team settings page (#6904) by @macko911
- *(providers)* Add luma-v2 targeting public-api.luma.com (#6922) by @grayashh
- *(integrations)* Add support for okta api key (#7073) by @hassan254-prog
- *(integrations)* Add support for yokoy (#7077) by @hassan254-prog
- *(environment)* Rotate webhook signing key (NAN-6550) (#7082) by @agusayerza
- *(integrations)* Add support for viewpoint-vista (#7048) by @hassan254-prog
- *(integrations)* Add support for revolut-business (#7075) by @hassan254-prog
- *(mcp)* Add connections list tool (#7057) by @marcindobry
- *(logs)* Add a log retention env var (#7045) by @hassan254-prog
- *(mcp)* Add integrations delete tool (#7032) by @marcindobry
- *(mcp)* Add missing schema and hints to management mcp tools (#7090) by @marcindobry
- Add account API key dashboard (#7025) by @kaposke
- *(webapp)* Redesign billing details section (#6908) by @macko911
- *(webapp)* Address post-merge Account API keys UI review (#7095) by @kaposke
- *(integrations)* Add support for chartboost (#6463) by @murphyalexandre
- *(integrations)* Add support for neon (#6823) by @sahilnyk
- *(integrations)* Add support for meilisearch (#6713) by @qdequele
- *(integrations)* Add support for livetennisapi (#6910) by @bensynapse
- *(server)* Add public environment management endpoints (#6973) by @ErickRDev
- *(integrations)* Add support for agentline (#7102) by @hassan254-prog
- *(integrations)* Add support for agency-zoom (#7105) by @hassan254-prog
- *(integrations)* Add support for chili-pipper (#7103) by @hassan254-prog
- *(integrations)* Add support for statsig (#7104) by @hassan254-prog
- *(integrations)* Add support for factorial api key (#7088) by @hassan254-prog
- *(feature-flags)* NAN-6476 serve flags from env vars (#7080) by @agusayerza
- *(webapp)* Add change password to user profile (#6931) by @kaposke
- *(ci)* Add Storybook PR preview deploys (#7084) by @macko911
- *(mcp)* Add Connect Session creation tool (#7108) by @marcindobry
- *(shared-credentials)* Allow for github-app to be added as a shared credential (#7069) by @hassan254-prog
- *(webapp)* Add a primary action to the billing page header (#7111) by @macko911
- *(server)* Cleanup endpoint (#7126) by @hassan254-prog
- Add POST /functions/invocations (#7106) by @TBonnin
- *(metrics)* Add provider config key to metrics - opt in only (#7120) by @rossmcewan
- *(design-system)* Add link variants to Button per Figma (#6887) by @macko911
- *(server)* Let the dashboard's API target be configured separately from NANGO_SERVER_URL (#7064) by @ksk-ktsr
- *(server)* Add public environment api-keys management endpoints (#7007) by @ErickRDev
- *(team)* Prefill invite form from join request (NAN-6564) (#7093) by @macko911
- *(integrations)* Add support for transporeon carrier (#7140) by @hassan254-prog
- Add changelog entry for dashboard password change (#7141) by @sapnesh-nango
- *(plans)* Add audit trail entitlement columns (NAN-6483) (#6966) by @pfreixes
- *(design-system)* Lift Alert into design system (#7122) by @macko911
- *(audit)* Gate the audit trail on plan entitlements (NAN-6484) (#6968) by @pfreixes
- *(mcp)* Add connections get tool (#7066) by @marcindobry
- *(audit)* Retain audit events for a year, not 90 days (NAN-6485) (#7162) by @pfreixes
- *(providers)* Add Hail (#6840) by @r13i
- Add shopify webhook docs (#7114) by @hassan254-prog
- *(integrations)* Add support for Pushpay ChMS V2 (#7011) by @chrisShick
- *(webapp)* Add a billing & usage summary strip (#7109) by @macko911
- *(billing)* Alert customers when an invoice is overdue (#6845) by @macko911
- *(integrations)* Add support for CDW (#7155) by @pr28416
- *(server)* Add agent session persistence (NAN-6593) (#7152) by @agusayerza
- *(runner)* Tighten runner egress networkpolicy (#7144) by @rossmcewan
- *(server)* Track usage of deprecated functions endpoint (#7153) by @hassan254-prog
- *(functions)* Add logging/tracking to POST /functions/invocations (#7160) by @TBonnin
- *(billing)* Show overdue alert to all members (#7177) by @macko911
- *(server)* Mint and validate agent session tokens (NAN-6596) (#7169) by @agusayerza
- *(mfa)* Require a second factor to change or reset a password (NAN-6586) (#7110) by @agusayerza
- *(webapp)* Show billed-this-month spend in the summary strip (#7145) by @macko911
- *(integrations)* Add support for sage-300-cre (#7163) by @hassan254-prog
- *(integrations)* Add support for stedi (#7185) by @hassan254-prog
- *(integrations)* Add support for omni analytics (#7186) by @hassan254-prog
- *(audit)* Record connection.created for every creation route (NAN-6470) (#7146) by @pfreixes
- *(mcp)* Add proxy request tool (#7135) by @marcindobry
- *(integrations)* Add support for athenahealth (#7187) by @hassan254-prog
- *(integrations)* Add RyderShip integration (#6651) by @VaiMatt
- *(integrations)* Add support for splunk (#6567) by @vigilance-roi
- *(integrations)* Add support for streamline-ai (#7161) by @hassan254-prog
- *(audit)* Export the audit trail as CSV from the dashboard (#7175) by @pfreixes
- *(integrations)* Add support for epost-klara (#7189) by @hassan254-prog
- *(logs)* Add an actor to operations (NAN-6592) (#7184) by @agusayerza
- *(kvstore)* Sliding window rate limiter (NAN-6609) (#7116) by @agusayerza
- *(orchestrator)* Add immediate task throttling (NAN-6404) (#7170) by @agusayerza
- *(scheduler)* Support per-group task cap overrides (#7154) by @agusayerza
- *(persist)* Enforce connection-to-environment ownership on all routes (#7198) by @hassan254-prog
- *(usage)* Add v2 function execution aggregates (#7172) by @ErickRDev
- *(design-system)* Lift Tooltip into design system (#7176) by @macko911
- *(webapp)* Align Billing & usage page with the latest designs (#7139) by @macko911
- *(server)* Track usage of the connections search param (#7179) by @hassan254-prog
- *(audit)* Mark events reached through an impersonation session (#7183) by @pfreixes
- *(audit)* Record the scopes an API key was granted, on every route (#7212) by @pfreixes
- *(mcp)* Add functions list tool (#7182) by @marcindobry
- *(server)* Add webhook for recovered oauth connection (#7202) by @rbwest
- *(billing)* Let customers set spend alerts (#7180) by @macko911
- *(audit)* Record sync.triggered on the public API, and unify sync audit events across public and private (NAN-6715) (#7210) by @pfreixes
- *(mcp)* Track tool call outcomes in Datadog (#7226) by @marcindobry
- *(audit)* Identify deployed functions by integration and name, and record the deploy source (#7224) by @pfreixes
- *(authz)* Add grant language and roles (NAN-6657) (#7218) by @kaposke
- Add documentation tools to management MCP (#7211) by @marcindobry
- *(agent-sessions)* Resolve tenant connection selectors (NAN-6594) (#7217) by @agusayerza
- *(usage)* Export and cap function runtime in started seconds (#7173) by @ErickRDev
- Add changelog entries for account API keys, team join at signup, and Japanese Connect UI (#7234) by @sapnesh-nango
- Add GET /functions/invocations/:id endpoint (#7229) by @TBonnin
- Add function_runtime in plan with default=lambda (#7230) by @TBonnin
- *(audit)* Add the missing details to failed connection and webhook events (#7242) by @pfreixes
- *(auth)* Internal service auth (#7167) by @rossmcewan
- *(integrations)* Add support for vincere (#7079) by @hilmia
- *(audit)* Let an impersonated session read a recorded account's trail (#7246) by @pfreixes
- *(audit)* Count recorded and dropped audit events per resource (#7247) by @pfreixes
- *(server)* Track account ID in management MCP metrics (#7248) by @marcindobry
- *(mfa)* Record why an MFA verification was rejected (NAN-6615) (#7216) by @agusayerza
- *(server)* Normalized principal and shadow evaluation (NAN-6657) (#7237) by @kaposke
- *(server)* Compile a toolset policy into a resolved tool list (NAN-6595) (#7231) by @agusayerza
- *(server)* Add POST /sessions to create an agent session (NAN-6597) (#7232) by @agusayerza
- *(server)* Serve a session-scoped MCP endpoint at /session/{id}/mcp (NAN-6600) (#7239) by @agusayerza
- *(mcp)* Add deploy function tool (#7213) by @marcindobry
- *(mcp)* Add deploy template tool (#7214) by @marcindobry
- *(mcp)* Add deployment status tool (#7215) by @marcindobry
- *(audit)* Stop auditing the public metadata and sync trigger endpoints (#7269) by @pfreixes
- Show per-metric charges for paid plans (#7208) by @macko911
- *(functions)* Support for http trigger (#7250) by @TBonnin
- *(runner)* Split persist_logs DT telemetry callsites (#7249) by @ErickRDev
- *(metering)* Export runner->persist data transfer to Orb (#7253) by @ErickRDev

### Changed

- Link self-hosting guide from Management MCP changelog entry (#7071) by @mintlify[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/532a3d96454bc35ff996a64f6f45125ba56d2f21 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/0cc2143233d4b3fd62ff86e368acdf6a3725ff95 by Victor Lang'at by @github-actions[bot]
- Update version in manifest by @actions-user
- *(webapp)* Move InputOTP out of components-v2 (#7089) by @macko911
- *(env)* Centralize environment creation validation (#6972) by @ErickRDev
- *(action)* Extract a non-HTTP action executor from runAction (NAN-6591) (#7115) by @agusayerza
- Replace mentions of secret key with API key (#7107) by @kaposke
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/ad1f47ff31378b945e1925b5d464608ec2c6edfb by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/172e3507fc38b648ef382135d8e9fd15679ea51e by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/78a950c69fab9ac98dc3546b4f1e092cd57ee6e5 by Steven Zhou by @github-actions[bot]
- *(webapp)* Migrate StyledLink to design-system Button (#7112) by @macko911
- Update version in manifest by @actions-user
- Link self-hosted 2FA setup from changelog entry (#7137) by @mintlify[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/7c3f0df6ece37b0175cf7009ce5ba0a7bf5f3150 by Victor Lang'at by @github-actions[bot]
- *(design-system)* Put Design System first in Storybook (#7138) by @macko911
- Document public environment management APIs (#7148) by @kaposke
- Start MDX body headings at H2 (#7194) by @sapnesh-nango
- Demote connect guide H1 headings to H2 (#7197) by @sapnesh-nango
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/91ecf3e04fb0523ec534d175e70c40244dc1bde3 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/59236082c6afed77259e4454611af1e521bf1729 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/32568c4f8c95e79117da63ea443e61e16cf4ee52 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/80803b3b93c962dc4f550cf5dd610a0a982a6fa7 by Quentin de Quelen by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/b521e55f70398e1bb519a1e9aef7e4a594936b6e by Victor Lang'at by @github-actions[bot]
- PostInvocation create a orchestrator task (#7195) by @TBonnin
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/965f2d99e8529286b8a7c6c0cd325311fd25667c by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/a15a14d386a12a4326634ddeb10fe64f59eb46e4 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/4afb9793b2f1ee919b1663a82aba217721b13ed8 by Victor Lang'at by @github-actions[bot]
- Changelog for Management MCP tools, connection recovery webhook, and 2FA on password changes (#7238) by @sapnesh-nango
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/b8bd9f83607f5e7154dfbbcf4895e9652603e2b8 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/80f9c8da4c24ef3d8d23fd7e2ec24384fc553fce by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/ffb3660049ff396b95ae64e48825f3001c9f6533 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/a16b84511c0f588e4a03472e84c8d336672ce1ef by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/5a61467f333264adb4b09162a67f24a204f29b5a by Victor Lang'at by @github-actions[bot]
- Execute simple function (#7219) by @TBonnin
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/ace291ffa324bebe0ff746cc3c2c7757065a5d9f by Victor Lang'at by @github-actions[bot]
- Link Management MCP reference to coding agent setup (#7259) by @mintlify[bot]
- Refresh coding agent MCP setup (#7252) by @marcindobry

### Fixed

- *(webapp)* Disallow crawling of app.nango.dev in robots.txt (#7074) by @macko911
- *(cli)* Derive integrationId from path root (#7072) by @TBonnin
- Keep auth tokens out of PostHog and Sentry (#7078) by @macko911
- *(webapp)* Align env settings panel border (#7091) by @macko911
- *(design-system)* Migrate border.interactive to border.input (#7086) by @macko911
- *(mfa)* Tolerate authenticator clock drift (NAN-6568) (#7097) by @agusayerza
- *(inputs)* Render placeholders with a dedicated token (#7113) by @macko911
- *(design-system)* Sync danger-family tokens from design/tokens (#7083) by @macko911
- Js-yaml upgrade (#7124) by @rossmcewan
- Upgrade postcss fix high transitive (#7125) by @rossmcewan
- *(webapp)* Improve usability of billing emails input field (#7134) by @macko911
- *(server)* Emit MCP schemas as JSON Schema 2020-12 (#7147) by @marcindobry
- *(mfa)* Reuse the session's recent MFA verification for impersonation (NAN-6614) (#7128) by @agusayerza
- *(webapp)* Properly handle oauth_scopes_override (#7034) by @hassan254-prog
- *(billing)* Filter overdue invoices by due date (#7168) by @macko911
- *(auth)* Bind invitation signup tokens to invited email (#7151) by @ErickRDev
- *(sync)* Don't resume manually paused syncs on connection reauth (#7136) by @hassan254-prog
- *(audit)* Stop one bad event from duplicating the ones batched with it (#7166) by @pfreixes
- *(providers)* Update instagram authorization url (#7190) by @hassan254-prog
- Fix heading hierarchy on core and integration pages (#7201) by @sapnesh-nango
- *(webapp)* Overdue alert sends you to the billing page (#7191) by @macko911
- *(webapp)* Correct the spend headline's reveal and tooltip (#7196) by @macko911
- *(connect-ui)* Pre-bundle react/jsx-runtime in vitest config (#7205) by @macko911
- *(server)* Harden pre/post connection proxy request (#7206) by @rossmcewan
- *(providers)* Accept any Auvik region instead of a fixed enum (#7223) by @mayankj
- *(audit)* Identify an accepted or declined invite by the user, not the email (#7225) by @pfreixes
- *(audit)* Align the field order and the target format across every read surface (#7241) by @pfreixes
- *(audit)* Record what a user update changed (#7240) by @pfreixes
- *(audit)* Record the integration's name and provider on its events (#7243) by @pfreixes
- *(audit)* Record which environment a public API key was created in (#7245) by @pfreixes
- *(onboarding)* Rank team suggestions by users on the matching domain (#7236) by @ErickRDev
- *(design-system)* Align toast and compact Alert with the Figma spec (#7244) by @macko911
- *(audit)* Record the login when SSO holds it for MFA (#7255) by @pfreixes

## [v0.71.4] - 2026-08-10

### Added

- *(audit)* Address review comments on the audit consumer (#6958) by @pfreixes
- *(scheduler)* Per-environment concurrency overrides (#6877) by @agusayerza
- *(audit)* Filter the audit log by resource, and by resource + action (#6979) by @pfreixes
- Add July 2026 changelog updates: (#7006) by @sapnesh-nango
- *(server)* Allow custom properties on integration import (#7008) by @rbwest
- *(auth)* Add account discovery during new-user onboarding (#6879) by @ErickRDev
- *(auth)* Add account invitation requests during onboarding (#6918) by @ErickRDev
- *(integrations)* Improve google ads to request for developer token (#7014) by @hassan254-prog
- *(integrations)* Add support for myob (#7018) by @hassan254-prog
- *(integrations)* Add support for trustpilot (#7009) by @hassan254-prog
- *(integrations)* Add support for ukg-pro-wfm-ropc (#7015) by @hassan254-prog
- *(integrations)* Add support for lovable-mcp (#7019) by @hassan254-prog
- *(integrations)* Add support for holded-v2 (#7020) by @hassan254-prog
- *(integrations)* Add support for back-market (#7021) by @hassan254-prog
- *(integrations)* Add support for threads (#7028) by @hassan254-prog
- *(byoc)* Add charm-sandbox environment (#7038) by @rossmcewan
- *(integrations)* Add support for judge.me (#7031) by @hassan254-prog
- *(mcp)* Add integrations get tool (#7001) by @marcindobry
- *(integrations)* Add support for onshape (#7022) by @hassan254-prog
- *(function)* Add /functions/deployments/bundle endpoint (#7005) by @TBonnin
- *(mcp)* Add integrations create tool (#7002) by @marcindobry
- *(integrations)* Add ServiceNow JWT bearer authentication (#7010) by @rjinturkar-oai
- Implement functions bundle deployment endpoint (#7035) by @TBonnin
- *(integrations)* Add regional instance support for NinjaOne RMM providers (#7039) by @gonzalde97
- Account-level api keys (#6991) by @kaposke
- Add integration-scoped functions deployment (#7055) by @TBonnin
- *(mcp)* Add integrations update tool (#7051) by @marcindobry
- *(integrations)* Support Devin v3 credentials (#7065) by @yujonglee
- *(integrations)* Add support for redo (#7049) by @hassan254-prog
- *(integrations)* Add support for facebook-system-user (#7040) by @hassan254-prog
- *(integrations)* Add support for shopline (#7047) by @hassan254-prog

### Changed

- *(shared)* Move functions/ to functions/legacy (#6982) by @TBonnin
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/6c77111c22306d9feb17ff561ba7b1ff9aacfb7c by Victor Lang'at by @github-actions[bot]
- *(audit)* Drop the unused usage.audit_trail_events table (NAN-6339) (#6975) by @pfreixes
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/c6a74f000da0a1625f510286b3ccef9233d9a5ac by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/35d1dc0a809b30faaf0189df8ee10620ace041f7 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/e56efb872d4a74a613f3d9bfca59577394befe18 by Victor Lang'at by @github-actions[bot]
- Move flow service to server (#7012) by @TBonnin
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/368202d36f41223ca651a0fb976827c94e95dc6d by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/ce404c60b6fa72e164d6097625b9dd75c510e039 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/b9a32621f1be73f457e161122a60eb660cc83ebd by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/29d132cb8959b325c7afe972219f257d5c7b778c by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/3b75b285cb609b197f6160ca5710ad97a1202849 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/2318910751f936093662bbe5567599ec5602c4dd by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/9dc258de80bab7c6799f787d395d8652095513aa by Victor Lang'at by @github-actions[bot]
- *(mcp)* Rename control plane server to management (#7013) by @marcindobry
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/f499bb42bb87451f2122b967d5f824d36cced994 by Victor Lang'at by @github-actions[bot]
- Update version in manifest by @actions-user
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/3196dff2ef40f31ac60e25413350b7ad8d698660 by Victor Lang'at by @github-actions[bot]
- *(authz)* Make environment optional on request locals (#6971) by @kaposke

### Fixed

- Upgrade packages (#6997) by @rossmcewan
- *(function)* Align types between types package and runner-sdk (#6964) by @TBonnin
- Ipv6 classification (#6998) by @rossmcewan
- *(scheduler)* Give each suite its own db schema and close its pool (NAN-6500) (#6988) by @agusayerza
- /connect/telemetry fails if timestamp is outside of allowed range (#6999) by @TBonnin
- *(webapp)* Don't prefill overrideAuthParams with integration defaults on connection create (#6990) by @hassan254-prog
- *(proxy)* Drop unresolved headers (#7027) by @hassan254-prog
- Upgrade dd-trace (#6905) by @rossmcewan
- Unidic upgrade for vulns (#7044) by @rossmcewan
- *(logs)* Upgrade otel packages (#7046) by @rossmcewan
- *(auth)* Surface underlying provider errors for JWT and TwoStep auth failures (#6803) by @hassan254-prog
- Vulns (#7050) by @rossmcewan
- Retain peer dependencies in docker images  (#7059) by @TBonnin
- Fix docs for zendesk (#7058) by @hassan254-prog
- *(webapp)* Keep PHI out of PostHog and Sentry (#6906) by @macko911

## [v0.71.3] - 2026-08-03

### Added

- *(auth)* Gate sign-in behind MFA (#6822) by @agusayerza
- *(auth)* Add MFA sign-in challenge (#6832) by @agusayerza
- *(audit)* RBAC-gated account-scoped audit trail read API (NAN-6343) (#6831) by @pfreixes
- *(design-system)* Validate removed tokens against webapp usages (#6816) by @macko911
- *(auth)* Shadow cache to measure auth cache hit ratio (#6858) by @pfreixes
- *(webapp)* Reach usage breakdown values and keep long legends readable (#6841) by @macko911
- *(integrations)* Add support for optum-real (#6852) by @hassan254-prog
- *(webapp)* Stack billing page sections, drop tabs (#6847) by @macko911
- *(webapp)* Bring collapsible usage table to paid plans (#6861) by @macko911
- *(integrations)* Add support for dentally (#6862) by @hassan254-prog
- *(design-system)* Lift Badge into design system (#6842) by @macko911
- *(auth)* Cache the persist auth context in-process (#6886) by @pfreixes
- *(integrations)* Add support for semble (#6860) by @hassan254-prog
- *(integrations)* Add support for ergo (#6863) by @hassan254-prog
- *(integrations)* Add support for dynamic-mockups (#6866) by @hassan254-prog
- *(account)* Add same-domain-account search (#6827) by @ErickRDev
- *(integrations)* Add support for hubstaff (#6865) by @hassan254-prog
- *(design-system)* Lift Dialog into design system NAN-6410 (#6869) by @macko911
- *(design-system)* Add AlertDialog, replace ConfirmDialog (#6892) by @macko911
- *(webapp)* Audit-log dashboard UI (NAN-6343) (#6859) by @pfreixes
- *(integrations)* Add support for youcanbook-me-public (#6895) by @hassan254-prog
- *(integrations)* Add support for resova (#6868) by @hassan254-prog
- *(integrations)* Add support for spendesk (#6890) by @hassan254-prog
- *(integrations)* Add support for glean (#6897) by @hassan254-prog
- *(auth)* Show per-member 2FA status on team settings (#6894) by @agusayerza
- *(integrations)* Add support for chatgpt-enterprise (#6896) by @hassan254-prog
- *(connect-ui)* Honor custom server websockets path (#6891) by @macko911
- *(webhooks)* Add GitLab webhook routing (#6683) by @nick-rui
- *(webapp)* Redesign 2FA setup screens (#6878) by @agusayerza
- *(types)* Enforce audit coverage via an endpoint opt-out policy (NAN-6269) (#6916) by @pfreixes
- *(integrations)* Add Agentcard (#6795) by @pipeabellos
- *(scheduler)* Add unique index to ensure one active task per schedule (#6925) by @TBonnin
- *(audit)* Record control-plane mutation events, type-locked to endpoint policy (NAN-6444) (#6917) by @pfreixes
- *(integrations)* Add support for adoxx-cc (#6936) by @hassan254-prog
- Add self-hosted Management MCP setup (#6937) by @marcindobry
- *(audit)* Publish audit events to pub/sub, consume in metering (NAN-6271) (#6783) by @pfreixes
- *(providers)* Allow servicenow to use hostname instead of subdomain (#6938) by @hassan254-prog
- Add changelog entry for two-factor authentication (CON-159) (#6949) by @sapnesh-nango
- *(audit)* Dedicated audit ClickHouse database + own migration (NAN-6339) (#6934) by @pfreixes
- Add function deployment status endpoint (#6729) by @marcindobry
- *(audit)* Batch the consumer's writes and stop dropping events on failure (#6954) by @pfreixes
- *(audit)* Record MFA events (enroll/enable/disable/recovery/verify) (#6947) by @pfreixes
- *(integrations)* Add support for syncore (#6939) by @hassan254-prog
- *(audit)* Record billing payment-method add/remove (#6948) by @pfreixes
- *(audit)* Read and write audit events from the dedicated audit database (NAN-6339) (#6962) by @pfreixes
- *(integrations)* Add support for transporeon-oauth2-cc (#6957) by @hassan254-prog
- *(audit)* Record sync command actions (pause/start/trigger/cancel) (#6945) by @pfreixes
- *(integrations)* Refractor apple-app-store and use JWT method instead (#6955) by @hassan254-prog
- *(integrations)* Add support for ingenious-build (#6969) by @hassan254-prog
- *(audit)* Record create/deploy/invite/pause-start lifecycle events (#6943) by @pfreixes
- *(integrations)* Add support for basin (#6940) by @hassan254-prog
- *(audit)* Record authentication events (login/logout/signup/reset + SSO) (#6946) by @pfreixes
- *(mtls)* Add mtls support to internal service-to-service calls (#6928) by @rossmcewan
- *(integrations)* Add support for zoom-cc (#6953) by @hassan254-prog
- *(mcp)* Add integrations list tool (#6977) by @marcindobry
- *(integrations)* Add support for pipelinecrm (#6981) by @hassan254-prog
- *(impersonation)* Require the admin's own MFA to impersonate (NAN-6481) (#6961) by @agusayerza

### Changed

- *(utils)* Remove Sentry integration from Node services (#6864) by @macko911
- *(scripts)* Move dependency to devDependency (#6875) by @rossmcewan
- *(auth)* Remove the persist-light-auth-context rollout flag (#6888) by @pfreixes
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/9b3060a68b605d7940d3352140d4c523234a05bf by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/995baa9a38663109844a497e5faee3c5ae27e35f by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/2ab623142ac23407437dfd3776e4bede3177990b by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/7f6526743a2f8332c4ce0cf9dff4a4c56854f548 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/02bcd91761dfb6682dc72d84bd0199e1f6e50f03 by Victor Lang'at by @github-actions[bot]
- Update version in manifest by @actions-user
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/3a6f60f05c332c72e22dcf038f09df4e241b77a9 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/a1dbfcff9c17557bc97dbbab4e41e4d2aefc615b by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/b44cd16977f438bfe630631626d042778ae8b02c by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/2dec270fdaea56dfb8efd17d6bff91124f1cf89e by Victor Lang'at by @github-actions[bot]
- *(scheduler)* Count queue sizes with count(*) so the index answers it alone (#6923) by @pfreixes
- *(orch)* Don't wait for locked schedule when scheduling immediate task (#6926) by @TBonnin
- *(mcp)* Rename management server env var (#6935) by @marcindobry
- Update version in manifest by @actions-user
- Update external contribution guidelines (#6944) by @marcindobry
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/ba00535c07b7f280eb875b6ef96f01a4cfdc48a2 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/970a26b1ab2803e7ebdb36e1278111ad674945eb by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/b5294dc1c7122280307eeefce3553bc784dd5eee by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/a590347c4411172566fe0e96b167b78df03cbdea by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/632189a4f732190f6d89f6e5a7ceee9164cfb036 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/dc394ae65eb9ca7b9a465fa821a22f64ecfe7fc1 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/8b302c3a8af5819009448c77032adfbc17376ce6 by Victor Lang'at by @github-actions[bot]
- *(ci)* Amortize module imports in integration tests (NAN-6488) (#6970) by @agusayerza
- Wrap long endpoint URLs in the API playground (#6986) by @sapnesh-nango
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/6d2fa6b9f2a74c9b8f6a6c9519e8ce47b481a621 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/5d6901b2138d64c3c233684dcd65f3dfb2472dfc by Victor Lang'at by @github-actions[bot]
- *(audit)* Derive the audit event vocabulary from one table (#6983) by @pfreixes
- Db migrations and types for functions configs (#6960) by @TBonnin
- Update version in manifest by @actions-user

### Fixed

- *(billing)* Log Orb ingest failure cause (#6856) by @agusayerza
- *(webhooks)* Skip HubSpot import events before dispatch (#6857) by @agusayerza
- *(connect-ui)* Show error instead of infinite loading spinner (#6777) by @macko911
- *(records)* Stop autoPruningCandidate test flaking in CI (#6848) by @macko911
- *(orchestrator)* Change NOTIFY to use parameterized pg_notify (#6867) by @rossmcewan
- *(in-app)* Fix the brand bg color to respect the app theme (#6837) by @hassan254-prog
- Vulns (#6874) by @rossmcewan
- *(scripts)* Fix package file (#6889) by @rossmcewan
- *(webapp)* Match paid usage header to free plan (#6885) by @macko911
- *(proxy)* Forward provider response headers on the buffered path (#6701) by @agusayerza
- Orb ingestion errors on duplicate idempotency keys (#6900) by @ErickRDev
- *(providers)* Cursor-admin api key description says Greenhouse (#6911) by @nick-rui
- *(mcp-generic)* Omit empty client_secret on token refresh (#6921) by @kaposke
- Js-yaml upgrade (#6903) by @rossmcewan
- *(providers)* Allow region interpolation in the Ironclad authorization url (#6930) by @hassan254-prog
- *(security)* Oauth token outbound validation (#6672) by @rossmcewan
- *(docs)* Stop changelog Update blocks clipping off the left edge (NAN-6464) (#6942) by @sapnesh-nango
- *(mfa)* Enforce MFA on managed auth logins (NAN-6463) (#6950) by @agusayerza
- *(providers)* Allow dots in contentstack api domain (#6913) by @sahilnyk
- *(audit)* Move audit middleware logic to unit tests, one integration suite for live-stack cases (#6952) by @pfreixes
- *(server)* Fix token refresh race condition (#6941) by @hassan254-prog
- *(webhooks)* Fix jira webhook routing (#6967) by @hassan254-prog
- *(auth)* Require explicit email confirmation before sign-in (#6899) by @ErickRDev
- *(server)* Remove credential scope from connect sessions (#6959) by @marcindobry
- *(audit)* Allow account 0 to record audit events (#6978) by @pfreixes

## [v0.71.2] - 2026-07-21

### Added

- *(webapp)* Free usage charts as progress toward the cap (#6790) by @macko911
- *(design-system)* Lift Card into design system (#6835) by @macko911
- *(webapp)* Alert Free accounts nearing or hitting plan limits (#6791) by @macko911
- *(webhooks)* Add jobber webhook support (#6836) by @hassan254-prog
- *(webapp)* Edit connection webhook URL override in Settings (#6740) by @kaposke

### Changed

- Flatten management mcp reference (#6843) by @bastienbeurier
- *(billing)* Retire the parity-phase getUsage source toggle (#6764) by @pfreixes
- *(jobs)* Log underlying cause of 'runner unable to execute' error (#6851) by @pfreixes
- *(scheduler)* Avoid unnecessary db roundtrip on task retirement (#6810) by @ErickRDev

### Fixed

- *(server)* Stop proxy integration test hitting real GitHub API (#6844) by @macko911
- *(providers/zendesk)* Request expires_in so tokens can be refreshed (#6763) by @jovinual
- *(server/node-sdk/runner-sdk)* Fix types at API boundary to account for dates in credentials being serialized to strings (#6820) by @rbwest

## [v0.71.1] - 2026-07-20

### Added

- *(integrations)* Add support for ahrefs (#6610) by @hassan254-prog
- *(in-app)* Change in app launcher icon (#6607) by @hassan254-prog
- *(integrations)* Add support for microsoft-oauth2-cc-cert (#6609) by @hassan254-prog
- *(integrations)* Add support for surecontact (#6623) by @hassan254-prog
- *(integrations)* Add suppport for jamie (#6620) by @hassan254-prog
- *(integrations)* Add support for dialpad-wfm (#6619) by @hassan254-prog
- *(integrations)* Add support for acumatica (#6617) by @hassan254-prog
- *(integrations)* Add support for sage-intacct-cc (#6616) by @hassan254-prog
- Add SAP Ariba Integration (#5749) by @arsalazarjr
- *(connect-ui)* Add a11y regression test suite (#6584) by @macko911
- *(egress)* Introduce egress package (#6615) by @rossmcewan
- Add new Orb plans (#6635) by @ErickRDev
- Drill into usage breakdowns by filtering to a single value (NAN-5874) (#6528) by @macko911
- Add changelog entry for usage breakdowns (#6658) by @sapnesh-nango
- *(server)* Meter GET /records egress bytes (#6648) by @ErickRDev
- *(docs)* Enhance integration configuration details for private API (#6656) by @agusayerza
- Add custom timeouts per service (#6667) by @rossmcewan
- *(design-system)* Align input and button sizing on one scale (#6645) by @macko911
- *(design-system)* Add Field and Label, migrate webapp form fields (#6657) by @macko911
- *(design-system)* Add interactive border token (#6655) by @macko911
- Add CreateFunction definition (#6664) by @TBonnin
- *(server/webapp)* Show function code (#6679) by @kaposke
- Connection-level webhook url override (#6639) by @kaposke
- *(providers)* Regenerate assertion for two_step only when the assertion expires (#6680) by @hassan254-prog
- *(providers)* Add subdomain connection config for youcanbook-me (#6684) by @hassan254-prog
- Add June 2026 changelog entries (#6685) by @sapnesh-nango
- *(ratelimit)* Add new rate limits (#6689) by @agusayerza
- *(integrations)* Add support for everflow (#6687) by @hassan254-prog
- *(integrations)* Add support for konnektive (#6688) by @hassan254-prog
- *(metering)* Cron to monitor billing-events S3 DLQ bucket (#6668) by @pfreixes
- *(analytics)* Implement tracking for playground interactions (#6682) by @agusayerza
- Integrate feature flags across services (#6677) by @agusayerza
- *(webhooks)* Gate webhook-triggered sync completion webhooks behind a flag (#6665) by @agusayerza
- *(providers)* Add Auvik us6 region (#6707) by @mayankj
- *(design-system)* Add focus ring to input fields (#6698) by @macko911
- *(design-system)* Reduce default form-control height to 32px (#6699) by @macko911
- *(mcp)* Register control-plane MCP server (#6659) by @marcindobry
- *(function)* Tweak function input and concurrency (#6697) by @TBonnin
- Add HTTP API reference pages for function endpoints (#6526) by @kaposke
- *(mcp)* Support client ID metadata documents (CIMD) (#6708) by @agusayerza
- *(cli)* Expose createFunction as an experimental feature (#6714) by @TBonnin
- Reach any value when filtering usage, not just top-N (NAN-6038) (#6674) by @macko911
- *(design-system)* Apply AA-safe primary button color (#6724) by @macko911
- *(webapp)* Token editor dev tool for live design token tweaking (#6442) by @macko911
- *(webapp)* Redesign profile settings with label-left layout (#6671) by @macko911
- Add proxy DTO metering (#6709) by @ErickRDev
- *(connect-ui)* Add Japanese (ja) language support (#6721) by @nithussrini
- *(integrations)* Add support for google-health (#6650) by @dliu99
- *(integrations)* Add support for aspire (#6712) by @hassan254-prog
- *(webhooks)* Add support for google-drive webhooks (#6719) by @hassan254-prog
- Enable `can_override_docs_connect_url` for Growth+ (#6730) by @kaposke
- *(node-client)* Add function and provider template methods (#6732) by @kaposke
- *(providers)* Add proxy base_url to notion-mcp (#6716) by @sahilnyk
- *(integrations)* Add support for ninety-io (#6718) by @hassan254-prog
- *(metering)* Track written row count per S3 export file (#6736) by @pfreixes
- *(integrations)* Add support for haileyhr (#6735) by @hassan254-prog
- *(mcp)* Add logs list operations tool (#6660) by @marcindobry
- *(integrations)* Add support for dope-security (#6731) by @hassan254-prog
- *(mcp)* Add logs get operation tool (#6661) by @marcindobry
- *(integrations)* Add support for microsoft-dynamics-365-finance-and-operations (#6726) by @hassan254-prog
- *(integrations)* Add support for humaans-io (#6727) by @hassan254-prog
- *(integrations)* Add support for google-calendar-mcp (#6728) by @hassan254-prog
- *(integrations)* Add support for veed (#6744) by @hassan254-prog
- *(connections)* Allow patching connection-level webhook_url (#6739) by @kaposke
- Ingest Data Transfer into Orb (#6758) by @ErickRDev
- *(webhooks)* Update google drive webhook script (#6759) by @hassan254-prog
- *(telemetry)* Implement CLI usage tracking (#6691) by @agusayerza
- *(integrations)* Add support for autosana (#6750) by @hassan254-prog
- *(integrations)* Add support for trading-economics (#6746) by @hassan254-prog
- *(integrations)* Add support for leapsome (#6747) by @hassan254-prog
- *(integrations)* Add support for workramp (#6749) by @hassan254-prog
- *(integrations)* Add support for sanity-mcp (#6748) by @hassan254-prog
- *(integrations)* Add support for timetastic (#6745) by @hassan254-prog
- *(integrations)* Add support for mandrill (#6743) by @hassan254-prog
- *(cli)* Minimal support for function compilation (#6738) by @TBonnin
- *(integrations)* Add support for ids-fulfillment (#6737) by @hassan254-prog
- *(billing)* Time-based cutover for HTTP↔S3 event-name suffix swap (#6705) by @pfreixes
- *(integrations)* Add support for phrase (#6766) by @hassan254-prog
- *(integrations)* Add support for zero (#6767) by @hassan254-prog
- *(integrarions)* Add support for embat (#6768) by @hassan254-prog
- *(integrations)* Add support for workato (#6771) by @hassan254-prog
- *(integrations)* Add support for n8n (#6772) by @hassan254-prog
- *(integrations)* Add support for millionverifier (#6769) by @hassan254-prog
- *(integrations)* Add support for ConnectSecure (#6720) by @rjinturkar-oai
- *(audit)* Audit-log emit boundary + route wiring (NAN-6214) (#6755) by @pfreixes
- *(webapp)* Add analytics events to the usage page (#6761) by @macko911
- *(integrations)* Add support for tripletex (#6300) by @aisstephane
- Add MCP Auth guide (#6785) by @rguldener
- *(integrations)* Add support for baserow (#6781) by @hassan254-prog
- *(providers)* Add an optional hostname to salesforce sandbox (#6797) by @hassan254-prog
- *(webapp)* Edit connection metadata and tags via UI (#6760) by @rbwest
- *(providers)* Add apple app store connect ui configurations (#6780) by @hassan254-prog
- *(audit)* Add audit_trail_events ClickHouse table (NAN-6272) (#6787) by @pfreixes
- *(integrations)* Add support for sage-member (#6717) by @hassan254-prog
- *(integrations)* Allow client credentials for sage intacct to be defined at integration level (#6751) by @hassan254-prog
- Add Control Plane MCP reference (#6757) by @marcindobry
- *(integrations)* Add support for odoo-api-key (#6807) by @hassan254-prog
- *(auth)* Add MFA factor storage (#6792) by @agusayerza
- *(integrations)* Add support for datadog oauth (#6796) by @hassan254-prog
- *(integrations)* Add support for postscript (#6804) by @hassan254-prog
- *(audit)* Write audit events directly to ClickHouse (fire-and-forget) (NAN-6272) (#6805) by @pfreixes
- *(integrations)* Add support for cerby (#6793) by @hassan254-prog
- *(integrations)* Add support for veeva-vault-oauth (#6806) by @hassan254-prog
- *(event-script)* Gate hubspot pre-connection-deletion script with metadata (#6817) by @hassan254-prog
- *(auth)* Add MFA enrollment settings (#6814) by @agusayerza
- *(webapp)* Show Free-plan usage against plan limits (#6789) by @macko911
- Add changelog entries for Management MCP, editable tags/metadata, CIMD (#6821) by @sapnesh-nango
- *(integrations)* Add support for pave (#6818) by @hassan254-prog
- *(integrations)* Add support for microsoft services using the client credentials flow (#6819) by @hassan254-prog
- *(ratelimit)* Add 10xl and 12xl rate limit tiers (#6824) by @agusayerza
- Move webhook_url override to top-level field. (#6778) by @kaposke
- *(integrations)* Add support for vantage-apparel (#6833) by @hassan254-prog
- *(connect-ui)* Non-root base path via relative base + runtime basepath (#6802) by @macko911

### Changed

- *(usage)* Remove dead code from the capping migration (#6624) by @pfreixes
- *(traces)* Increase retention priority for jobs start action if flag enabled (#6631) by @agusayerza
- Drop @tabler/icons-react from webapp and connect-ui (#6643) by @macko911
- *(webapp)* Migrate to design-system Input/InputGroup (#6636) by @macko911
- *(scripts)* Seed local ClickHouse usage data for local dev (#6642) by @macko911
- Default export_runner_telemetry to true (#6652) by @ErickRDev
- *(webapp)* Adopt design-system Field for ad-hoc form labels (#6663) by @macko911
- *(server)* Bump oauth2 access token length limit (#6675) by @rbwest
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/63357f08c2f2e852fab7ee76e4813cfbbe095516 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/1c779d9cb3140896c4952dae746a272142dab9bb by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/b68a648d92896fd7727e1742ee60c487e10c0db4 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/bd9cc270bad86e619255850409b10e535742b87b by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/a944f32eb84c2acc9bfdafdf7ff654fca1320792 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/9c9eb53b49bdadd8fbc9b9741ed45459b939fba2 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/4df475df0b1dcdffcd61469c28ab3e4494249b6f by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/4d77f2a022f3e3a3d76329a582ef4b6d9171f291 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/5d09872a4ef04a3f7ec8f694e12791f985426b9b by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/3d8319aa74f8ad0bbe47402878c97b1acabc0c87 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/03a6b7ac35c9350f804077373a1578d2fa89ae00 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/99b5a6fa95c72ccfb9b5103a90d073d70cab8f60 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/f6486c725c5a62803a2d63c82d2a2d7c3a10abe2 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/20fc4ccfd1c49c426ea4d859693b1092ddf01469 by Victor Lang'at by @github-actions[bot]
- Use checkpoints in sync webhooks to check for sync type (#6629) by @hassan254-prog
- Update version in manifest by @actions-user
- *(server)* Move shared function handlers to better file paths (#6681) by @kaposke
- Document connection-level webhook_url override (#6715) by @kaposke
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/3f2aa29f5d80b956341e40cde582082f85dad975 by Victor Lang'at by @github-actions[bot]
- Prefer shared-env collaboration for multiplayer DX (#6733) by @kaposke
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/96a64bc741e6d89be704fe77d1980b7835378806 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/8bcb3b5d785ccce13ad7ca758d333b374598d45e by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/f84d5741abf2a9764abd6e550dbf49bc31ca0d66 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/e286bd20c5795f9e8bfbc9053e65669941c08c89 by Victor Lang'at by @github-actions[bot]
- Improve google drive webhook docs (#6756) by @hassan254-prog
- *(webapp)* Remove unused usageBreakdown feature flag (#6752) by @macko911
- Speed up deploys (#6770) by @TBonnin
- *(scripts)* Realistic ClickHouse seed data and quieter output (#6676) by @macko911
- Monitor how many tasks are dequeued (#6774) by @TBonnin
- *(orch)* Skip dequeue query when group lock is contended (#6782) by @TBonnin
- *(webapp)* Route all analytics events through typed catalog (#6784) by @macko911
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/6bf416ff5f996743c3ea37417a13e2f73cddb8ff by Marcin Dobrowolski by @github-actions[bot]
- *(design-system)* Sync generated tokens (#6788) by @macko911
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/735d210f2cada157d547c91fb0148ce2f3337cb6 by Victor Lang'at by @github-actions[bot]
- *(persist)* Fetch a narrow internal auth context on the auth hot path (#6800) by @pfreixes
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/4af2d561b9a865c9dd54444ff26e716cb5c85bb4 by Tom Shani by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/340f5d4b7b000df98b5a6bb3bbf16342591c0c81 by Tom Shani by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/ab39aef4d18b793d39b23abdfb2ccf5f48c44fd1 by Tom Shani by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/84f3261851bbd0b79eedc7f4e3aa77e9a4bbec1e by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/50b570fb794db91b7da47aacf69c836064c0fdcb by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/1320cb5d64a30806a75a683f5c89fd072b9a7ae5 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/65022fdb88cc3c5062f890e7ee3f89afd8d2d055 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/b45c06cc663db0f874402211ab12e73d49f30f72 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/6e77382c74b911ab142aa8e8af87ea997b78ae8f by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/a7f2621ce4a1ed2e4a22936ffabfd1ed96fa4aeb by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/fddb32f77b2f08fe8fdccfe28b9c2089222e86db by Victor Lang'at by @github-actions[bot]
- Update API count from 800+ to 900+ (#6834) by @sapnesh-nango
- Update version in manifest by @actions-user

### Fixed

- *(webapp)* Coerce authorization params to strings on form reset (#6626) by @hassan254-prog
- *(connect-ui)* Resolve WCAG 2.2 AA violations (#6589) by @macko911
- *(ci)* Skip CLI publish/verify on fork PRs (#6627) by @macko911
- Fix microsoft-oauth2-cc-cert docs (#6634) by @hassan254-prog
- *(scripts)* Fix low vulnerability (#6625) by @rossmcewan
- Correct public function endpoint scopes (#6578) by @kaposke
- *(runner)* Move redis requirements to persist (#6566) by @rossmcewan
- *(webapp)* Align dashboard page layouts (#6637) by @macko911
- *(cli,dashboard)* Resolve symlinked integrations in pull and github links (#6632) by @kaposke
- *(webapp)* Connections integration column shows provider instead of integration unique_key (#6633) by @rbwest
- *(providers)* Fix Tanium verification URL and hostname (#6644) by @rbwest
- *(webapp)* Cap billing content width on wide screens (#6653) by @macko911
- *(providers)* Use case-sensitive /Login endpoint for sap-business-one (#6638) by @diegoleme
- *(egress)* Outbound url policy across all customer-controlled egress paths (#6646) by @rossmcewan
- Schedule plan change callout message (#6666) by @ErickRDev
- *(providers)* ModMed API Key incorrectly expects UUID formatting (#6678) by @rbwest
- *(providers)* Update RecruitCRM API base URL and endpoints (#6662) by @dccakes
- *(runner)* Harden function access (#6669) by @rossmcewan
- *(connect-ui)* Preserve apiURL base path in API and WebSocket requests (#6695) by @hassan254-prog
- *(csp)* Allow Plain widget and disable Zod JIT in Connect UI (#6696) by @macko911
- *(webapp)* Make usage chart legend series clearly toggleable (#6670) by @macko911
- *(providers)* Loosen acumatica instance url pattern (#6703) by @hassan254-prog
- *(webapp)* Preserve query string when switching hash-navigated tabs (#6686) by @kaposke
- *(webapp)* Fix focus rings in sidebar navigation (#6711) by @macko911
- *(webapp)* Enable auth submit buttons by default (#6722) by @macko911
- *(server)* Allow github raw templates in helmet CSP (#6725) by @macko911
- *(auth)* Surface provider error details for client credentials and microsoft admin token failures (#6723) by @hassan254-prog
- *(providers)* Loosen sap-business-1 service layer url pattern (#6734) by @hassan254-prog
- *(webapp)* Persist records docs banner dismissal (#6754) by @macko911
- *(server)* Allow data: fonts and blob: images in CSP (#6742) by @macko911
- *(webapp)* Size Logs table columns to fit their content (#6753) by @macko911
- *(server)* Bump OAuth2 CC token max length (#6798) by @rbwest
- *(providers)* Callrail apiKey pattern accepts ctrk_ prefix longer hex (#6776) by @sahilnyk
- Docs generation for functions (#6799) by @hassan254-prog
- *(auth)* Make user emails case-insensitive (#6762) by @kaposke
- *(server)* Route connectwise-psa webhooks by ProductInstanceId (#6808) by @rbwest
- *(docs)* Raise Ask AI panel above the navbar (#6838) by @macko911

## [v0.70.9] - 2026-06-23

### Added

- *(observability)* Add nango.usage.revalidate.work span for lock-acquired path (#6586) by @pfreixes
- *(metering)* Persist data_transfer events to CH (#6483) by @ErickRDev
- *(integrations)* Add a skip_encode config to attio-mcp (#6577) by @hassan254-prog
- *(feature-flags)* Implement OAuth state cookie enforcement flag (#6533) by @agusayerza
- Separate function catalog (#6465) by @kaposke
- *(integrations)* Add support for boondmanager (#6594) by @hassan254-prog
- *(sync_jobs)* Backfill id_big from id (NAN-5491 Phase 3b) (#6377) by @pfreixes
- *(integrations)* Add support for netsuite-client-credentials (#6583) by @hassan254-prog
- *(sync_jobs)* Build unique index on id_big (NAN-5491 Phase 3c) (#6378) by @pfreixes
- *(integrations)* Add support for workday-cc (#6588) by @hassan254-prog
- *(sync_jobs)* Validate id_big NOT NULL (NAN-5491 Phase 3d) (#6379) by @pfreixes
- *(sync_jobs)* Atomic PK swap from int4 id to bigint (NAN-5491 Phase 3e) (#6380) by @pfreixes
- *(sync_jobs)* Drop legacy id_old and lift sequence to bigint (NAN-5491 Phase 3f) (#6381) by @pfreixes
- Public endpoint to deploy function template (#6558) by @kaposke
- *(integrations)* Add support for ironclad-cc (#6585) by @hassan254-prog
- *(usage)* Compose filter with breakdown (NAN-5874) (#6545) by @macko911
- *(usage)* Drop the 6h CH inner cache from the capping path (#6605) by @pfreixes

### Changed

- Update version in manifest by @actions-user
- *(lint)* Move import sorting to Prettier (#6582) by @macko911
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/9b90d563da83c22abcd518d1f6f795e865995457 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/a25e1767d723dd55aa190e80a94e6a43523c8237 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/6e7f1bfa5ac51e442b459131ef28af99424204f4 by Victor Lang'at by @github-actions[bot]
- Make tsconfigs compatible with typescript-go (#6593) by @macko911
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/13b04626a556f4a2484e90b416b7c2f836bc5e23 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/5746cac87f06e2c80843c02258a0e75b1b0d4926 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/c33f8fe2f97083392dbdd599671e3ce8997ca7b2 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/60c8a54ffc81b42ae2d066cdfdbd7cbbf10d3b0b by Victor Lang'at by @github-actions[bot]
- *(lint)* Replace ESLint with oxlint (#6604) by @macko911
- Update egress-metering middleware (#6591) by @ErickRDev
- Update version in manifest by @actions-user

### Fixed

- *(in-app)* Fix the in-app chat support button location (#6590) by @hassan254-prog
- *(webapp)* Stop logs table bouncing on auto-refresh (#6592) by @macko911
- *(server)* Enforce RBAC on flow read routes (#6603) by @pfreixes
- *(vulns)* Fix high vulnerabilities (#6608) by @rossmcewan
- *(metrics)* Improve traces on startAction (#6612) by @agusayerza
- *(frontend)* Make ConnectUI.open() idempotent (#6611) by @nguyendangtrinh

## [v0.70.8] - 2026-06-19

### Added

- *(telemetry)* Wire data transfer through pubsub (#6530) by @ErickRDev
- *(integrations)* Add support for shopvox (#6532) by @hassan254-prog
- *(usage)* Flip capping source from Orb to ClickHouse via percentage rollout (#6509) by @pfreixes
- *(support)* In app chat support (#6455) by @hassan254-prog
- *(webapp)* Redesign app shell (#6543) by @macko911
- *(metering)* Add usage-events subscribe env var (#6572) by @ErickRDev
- *(webapp)* Records list page (#5862) by @agusayerza
- *(webhooks)* Add createFunction/createWebhook authoring primitive (NAN-5885) 1/n (#6447) by @agusayerza
- Prevent overriding design-system component styles (#6504) by @macko911
- *(observability)* Instrument usage-tracker call decisions and metering consumer (#6580) by @pfreixes
- *(sandbox)* Add AgentCore deployment step in GH Actions (#6534) by @marcindobry

### Changed

- Remove metrics section from self-hosted (#6550) by @rossmcewan
- *(runner)* Increase telemetry batching thresholds (#6551) by @ErickRDev
- *(runner)* Further increase telemetry batching thresholds (#6554) by @ErickRDev
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/947ce1196c9a663e7c7cf33bc3c663c0d80fe4f5 by Victor Lang'at by @github-actions[bot]
- *(webapp)* Migrate to design-system Button (#6503) by @macko911
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/044202db3f9d7b3a65bfa6799c00b154446a45a1 by Marcin Dobrowolski by @github-actions[bot]
- *(tests)* Shard integration tests across 4 runners (#6568) by @macko911
- *(server)* Move deletion logic out of cron folder (#6560) by @kaposke
- Reintroduce DT telemetry wiring over pubsub (#6557) by @ErickRDev

### Fixed

- Revert wire data transfer through pubsub (#6535) by @ErickRDev
- *(metering)* Fix incr errors due to float (#6523) by @pfreixes
- Vulns and upgrades (#6529) by @rossmcewan
- *(providers)* Fix sap-success-factors company id pattern (#6553) by @hassan254-prog
- *(read-ai)* Use correct OAuth2 authorization endpoint (#6541) by @raj-delightree
- *(sync)* Respect auto_start when reauthenticating a connection (#6544) by @hassan254-prog
- *(logger)* Fix the logger formatting (#6522) by @rossmcewan
- Disclosure of account existence in password reset (#6559) by @kaposke
- *(providers)* Fix attio-mcp scope separator (#6570) by @hassan254-prog
- *(providers)* Fix verification endpoint for reply.io (#6512) by @hassan254-prog
- *(webapp)* Replace virtualized records table with plain table (#6579) by @agusayerza
- *(vulns)* Resolve 2 highs (#6581) by @rossmcewan

## [v0.70.7] - 2026-06-16

### Added

- *(webapp)* Migrate v1 components to v2 callsites (#6295) by @macko911
- *(usage)* CH-backed /plans/billing-usage (dev-gated, foundations for shadowing) (#6286) by @pfreixes
- *(logs)* Add OpenSearch backend selectable via NANGO_LOGS_PROVIDER (#5873) by @rossmcewan
- *(usage)* Shadow ClickHouse against Orb for /plans/billing-usage (#6324) by @pfreixes
- *(ci)* Add composite setup-node action with npm cache (#6177) by @macko911
- *(connect-ui)* Add a dropdown to connect ui (#6180) by @hassan254-prog
- *(usage)* Top-N seen-values endpoint for billing-usage filters (#6326) by @pfreixes
- *(integrations)* Add N-able N-central support (#6333) by @Shanay123
- *(providers)* Add a token-response-headers for TWO_STEP (#6334) by @hassan254-prog
- *(usage)* Filter[<metric>]=<dim>:<value> on /plans/billing-usage (#6337) by @pfreixes
- *(records)* Add multi-store routing to RecordsRouter (#6314) by @TBonnin
- *(runner)* Meter uncontrolled fetch transfers (#6215) by @ErickRDev
- *(records_seen)* Add generation bigint column (NAN-5491 Phase 2a) (#6344) by @pfreixes
- *(records_seen)* Dual-write generation + create per-partition generation index (NAN-5491 Phase 2b) (#6345) by @pfreixes
- *(integrations)* Add support for dualentry mcp (#6339) by @hassan254-prog
- *(webapp)* Add vite proxy for multi-worktree dev (#6261) by @macko911
- *(webapp)* Migrate v1 Command to plain HTML, delete source (#6336) by @macko911
- Add v2 SecretTextArea and migrate callsite (#6341) by @macko911
- *(design-system)* Port PeriodSelector to v2 primitives (#6360) by @macko911
- *(usage)* Resolve environment_id to env name on top-dimension-values (#6389) by @pfreixes
- *(webapp)* Migrate v1 MultiSelect to v2 in Logs (#6361) by @macko911
- *(integrations)* Add support for chatarmin (#6374) by @hassan254-prog
- *(runner)* Track persist-bound records/logs calls (#6291) by @ErickRDev
- *(integrations)* Add Private API Key (Generic) integration support (#6386) by @agusayerza
- *(server)* Track API egress bytes (#6331) by @ErickRDev
- *(integrations)* Add support for walmart (#6392) by @hassan254-prog
- *(oauth)* Enrich missing-state-cookie metric to debug impacted users (#6395) by @agusayerza
- *(records_seen)* Backfill generation from sync_job_id (NAN-5491 Phase 2c) (#6346) by @pfreixes
- *(records_seen)* Switch deleteOutdatedRecords reads to generation (NAN-5491 Phase 2d) (#6347) by @pfreixes
- *(integrations)* Add support for swoogo (#6257) by @grayashh
- *(sync_jobs)* Shrink retention + add id_big shadow column (NAN-5491 Phase 3a) (#6376) by @pfreixes
- *(records)* Route to secondary store based on plan (#6363) by @TBonnin
- *(scheduler)* Add at() for one-shot deferred tasks (#6309) by @kaposke
- *(usage)* Server-side rollout flags for routing billing-usage to ClickHouse (#6405) by @pfreixes
- Make function deployments async (#6404) by @marcindobry
- *(webapp)* Show dev tools panel for Nango admins in production (#6418) by @macko911
- Add AWS SigV4 proxy integration (#5041) by @nickvelloff
- *(records_seen)* Drop NOT NULL on sync_job_id (NAN-5491 Phase 2e) (#6348) by @pfreixes
- *(records_seen)* Stop writing sync_job_id (NAN-5491 Phase 2f) (#6349) by @pfreixes
- *(records_seen)* Drop sync_job_id column (NAN-5491 Phase 2g) (#6350) by @pfreixes
- *(integrations)* Add support for thomson-reuters-legal-tracker (#6431) by @hassan254-prog
- Add generic task queue package wired into the server (#6312) by @kaposke
- *(webapp)* Break down billing usage by dimension (EXT-1144) (#6384) by @macko911
- *(webapp)* Enable dev tools panel on staging (#6454) by @macko911
- *(integrations)* Add support for a-leads (#6414) by @hassan254-prog
- *(integrations)* Add support for leadfeeder (#6417) by @hassan254-prog
- *(integrations)* Add support for adyntel (#6415) by @hassan254-prog
- *(integrations)* Add support for diffbot (#6421) by @hassan254-prog
- *(integrations)* Add support for discolike (#6422) by @hassan254-prog
- *(integrations)* Add support for mattermost (#6432) by @hassan254-prog
- *(integrations)* Add support for robinhood-mcp (#6439) by @hassan254-prog
- *(usage)* Clickhouse capping read primitive (#6460) by @pfreixes
- *(webapp)* Hide usage card for paid accounts (#6469) by @macko911
- *(integrations)* Add support for cloudflare-mcp (#6437) by @hassan254-prog
- *(webapp)* Adopt DS semantic tokens, theme-awareness and visual fixes (#6468) by @macko911
- *(integrations)* Add support for tempo (#6435) by @hassan254-prog
- *(webapp)* Add light mode (#6445) by @macko911
- *(integration)* Add support for raindrop-mcp (#6438) by @hassan254-prog
- Add @nangohq/kms package (#6471) by @TBonnin
- *(feature-flags)* Add unleash openfeature client (#5910) by @agusayerza
- *(usage)* Dual-write Orb + ClickHouse on the capping path with divergence telemetry (#6482) by @pfreixes
- *(kvstore)* Support rotating IAM tokens for Redis via node-redis v… (#6441) by @rossmcewan
- *(functions)* Add delete endpoint with async teardown pipeline (#6358) by @kaposke
- *(integrations)* Add support for youcanbook-me (#6511) by @hassan254-prog
- *(webhook)* Add url deny list to webhook (#6507) by @rossmcewan
- *(integrations)* Add support for agiloft (#6506) by @hassan254-prog
- *(integrations)* Add support for attio-mcp (#6510) by @hassan254-prog
- *(webapp)* Add "Delete function" button (#6457) by @kaposke
- *(server)* Public endpoints for function management (#6472) by @kaposke
- Add Read.ai OAuth2 provider (#6476) by @raj-delightree
- *(utils)* Hoist webhook utils (#6450) by @ErickRDev
- *(pubsub)* Add publishBatch to transports (#6451) by @ErickRDev
- *(telemetry)* Wire data transfer through pubsub (#6452) by @ErickRDev
- Wrapped and plaintext key are mutually exclusive (#6488) by @TBonnin
- *(design-system)* Component foundations (#6246) by @macko911
- *(webapp)* Reset playground on logout (#6461) by @macko911
- *(sandbox)* Add AgentCore sandbox provider (#6502) by @marcindobry
- *(server)* Mark connections as refresh failed if validate-connection fails on reconnect (#6467) by @rbwest

### Changed

- Update version in manifest by @actions-user
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/1c09156b2b26d30d0d31ce23539eeb9031e82f3f by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/cfa631a0e262d973fce64e0503c5f903a3825682 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/c2133954cc54ad67499cdb545834b5b522793cc1 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/3a8d398c33213da93e57325747c8ba3cde81024c by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/450bee7fe4ee9376189b879ad3dfdfcefb558aed by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/2583beddda94ad6649fc453fbfe1118c27b76457 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/b51ecb75d2cdc54158080b9427678d6bcf9222eb by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/40b3b22fc790ab63efae50ceb6526e4675af3635 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/fbf962861f88773422b1ef1694c11eb663b30eec by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/f7d1ebfac4dffa564418a8d9bd22d0968e86137b by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/3f46f7b322d593884f478c6bba25c5416776cbca by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/a4e2b4075b68a751a927ac5233ee5440e08df1ad by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/e62766772c12c994678723bf6853931bd1609ab8 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/7bc150ab26710bee1e85ad065e9bbf7f8b6a6907 by Victor Lang'at by @github-actions[bot]
- Changelog for agent-led onboarding, JIT APIs (#6313) by @sapnesh-nango
- Serialize deploys per service and stage (#6320) by @macko911
- Update version in manifest by @actions-user
- *(server)* Upload js and ts file to S3 in parallel during function deploy (#6329) by @rbwest
- Self-hosted docs update (#6328) by @rossmcewan
- Automate Slack deploy notifications to #deploys (#6316) by @macko911
- Report e2b running sandboxes (#6317) by @marcindobry
- *(webapp)* Migrate v1 components with API-different v2 counterparts (#6322) by @macko911
- *(test)* Mock httpCall to fix flaky request tests (#6351) by @macko911
- *(test)* Mock fetch in loggedFetch unit tests to eliminate flakiness (#6311) by @macko911
- *(webapp)* Replace v1 Info pattern with v2 Alert (#6362) by @macko911
- *(server)* Skip unchanged function upload during deployment (#6330) by @rbwest
- *(webapp)* Move GoogleButton to components-v2/patterns (#6342) by @macko911
- *(webapp)* Migrate v1 TagsInput to v2 ScopesInput (#6338) by @macko911
- *(webapp)* Migrate v1 Drawer (vaul) to v2 Sheet (#6340) by @macko911
- *(webapp)* Replace v1 SimpleTooltip with v2 ConditionalTooltip (#6357) by @macko911
- Remove experimental /remote-function endpoints (#6390) by @marcindobry
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/019b38242ea5aeb460ffd521803de3a5be5a07fb by Victor Lang'at by @github-actions[bot]
- *(webapp)* Delete unused v1 source files and Storybook stories (NAN-5846) (#6373) by @macko911
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/f4c2756a54def06da0125208df33802d51faafce by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/de84a228849ae165e23d735553e6ef04231badcd by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/b06c1368cb3f2e23d482f0e0f1edcb1e5e089115 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/7e09dda896536c3f8e9d33d5e8dba30f672974d5 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/0c60f7541c1e553d2effa2205b797da72587983b by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/5aae537fef342a311c8ebc648df91d18443efcaa by Victor Lang'at by @github-actions[bot]
- *(webapp)* Remove redundant UI library dependencies (#6399) by @macko911
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/e88a651c9ff39dc50602e8cfd6042c106c4560da by Victor Lang'at by @github-actions[bot]
- *(scheduler)* Move backpressure monitoring to orchestrator (#6297) by @kaposke
- *(records)* Decrypt records with bounded concurrency in getRecords (#6407) by @blasrodri
- Update version in manifest by @actions-user
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/5d9b20de4879e0764639f67930439338ebdd0bb6 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/aadc62f465512f17413d339d6617692516d702a8 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/a142bcbec0ed54c892004907fc6eabd1df388ccc by Victor Lang'at by @github-actions[bot]
- Raise eslint heap limit to 8GB (#6480) by @macko911
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/8219bca5fcdc7e55c696f0d2e2fa90a517b87272 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/347c40f847ea423c0b5ad77732fc4f4115c02302 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/fc5990660e19c0cda938fa2772ddc5dfb98a6070 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/3a06586d9c98f065cef26580a3742a370e58e602 by Marcin Dobrowolski by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/12b5c61cf97d453dd818d0c9438faf1cf8bd1009 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/4e43bce8ffeb974d534397804ff075f384b9cc9d by Marcin Dobrowolski by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/39e98e9805f344b16382dbb0310c50bfd31313c3 by Victor Lang'at by @github-actions[bot]
- *(sandbox)* Refactor the sandbox code to abstract away the provider better (#6440) by @marcindobry
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/921a3f0e15bebe3ca7a711de214d42d8b12a40d6 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/e13d876d33241316aa6673214fc868d7c232862f by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/ced999a9aee150f80bce36ebb3a39bf0f94fbf3c by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/d7e9f43d1939a8d9a0d8416c322881de0a9b9811 by Victor Lang'at by @github-actions[bot]
- Changelog for light mode (#6505) by @sapnesh-nango
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/f7887dff786f62644a5ce6266a7d45fd8e17bf59 by Victor Lang'at by @github-actions[bot]
- Update version in manifest by @actions-user
- "fix(redis): harden redis usage to tolerate connection issues" (#6514) by @TBonnin
- Remove kvstore FeatureFlags (#6513) by @TBonnin
- *(webapp)* Multi-worktree dev via dev CORS (alt to #6473) (#6477) by @macko911
- *(metering)* Remove kms dependency (#6520) by @TBonnin
- Revert pubsub wiring for data transfer (#6525) by @ErickRDev
- "revert: "fix(redis): harden redis usage to tolerate connection issues"" (#6521) by @rossmcewan

### Fixed

- Vitest upgrade (#6315) by @rossmcewan
- *(webhook)* Bypass integration level webhook signing for Folk (#6343) by @rbwest
- *(tests)* Set hookTimeout to match testTimeout in integration config (#6366) by @macko911
- *(server)* Preserve `token_response_metadata` fields when processing connection config overrides (#6359) by @hassan254-prog
- *(server)* Fix token refresh for slack (#6293) by @hassan254-prog
- *(providers)* Deprecate okta-cc subdomain in favor of hostname (#6385) by @hassan254-prog
- Add missing index on api_secrets (hashed) (#6387) by @TBonnin
- *(deploy)* Always upload files for new functions regardless of checkIfChanged result (#6398) by @hassan254-prog
- End user deletion timeouts (#6409) by @TBonnin
- *(runner)* Retry httpFetch on UND_ERR_SOCKET and HTTP 5xx/429 (#6410) by @ErickRDev
- *(invite)* Send login link to existing users instead of signup link (#6406) by @hassan254-prog
- *(usage)* Resolve environment_id to env name in /plans/billing-usage breakdown (#6413) by @pfreixes
- *(runner)* UND_ERR_SOCKET retries skipped (#6424) by @ErickRDev
- *(server)* Function deploy skips for changed dependencies (#6411) by @rbwest
- *(providers)* Fix followupboss token request (#6403) by @hassan254-prog
- *(vulns)* Removed webflow-api and npm audit fix (#6430) by @rossmcewan
- *(sandbox)* Disable e2b background command timeout (#6436) by @marcindobry
- *(vulns)* Update vitest version in tasks (#6453) by @rossmcewan
- *(server)* Bind Slack admin connection id to the caller (#6434) by @pfreixes
- *(server)* Gate Slack alert admin routes with RBAC (#6433) by @pfreixes
- *(webapp)* Prevent horizontal scroll and fix scrollbar color in logs (#6443) by @macko911
- *(webapp)* De-conflict breakdown chart colors (#6459) by @macko911
- Fix webhook docs (#6470) by @hassan254-prog
- *(webapp)* Preserve theme and flags on logout (#6456) by @macko911
- *(scheduler)* Run cancel task transition inside the transaction (#6428) by @blasrodri
- *(providers)* Update the authorization url for twitter-v2 (#6479) by @hassan254-prog
- *(orchestrator/jobs)* Surface real error on processor task span (#6474) by @kaposke
- *(sync_jobs)* Restore CRON_DELETE_OLD_JOBS_MAX_DAYS default to 31 (NAN-5491) (#6496) by @pfreixes
- *(server)* Increase min password length to 12 (#6464) by @rossmcewan
- *(vulns)* Fix critical (#6498) by @rossmcewan
- *(proxy)* Harden proxy base url override config (#6458) by @rossmcewan
- *(kms)* Resolve DEK from wrapped key by default  (#6487) by @TBonnin
- *(records)* Split records_seen entries to limit size of ids array (#6485) by @TBonnin
- *(auth)* Invalidate other sessions on password change and reset (#6490) by @kaposke
- *(redis)* Harden redis usage to tolerate connection issues (#6423) by @rossmcewan
- *(node-client)* Accept webhookSigningKey, add apiKey (NAN-5980) (#6493) by @agusayerza
- *(server)* Proxy splat url does not match query only routes (#6508) by @rbwest
- *(ci)* Isolate npm publish setup for trusted publishing (#6531) by @agusayerza

## [v0.70.6] - 2026-06-01

### Added

- *(design-system)* Extend token pipeline with @theme utilities (#6258) by @macko911
- *(metering)* Emit per-run S3 export metric for monitoring (#6272) by @pfreixes
- *(functions)* Production versions of JIT function endpoints (#6214) by @marcindobry
- *(records)* Add RecordsStore interface (#6263) by @TBonnin
- *(orchestrator)* NAN-5727 add batched immediate route (#6249) by @agusayerza
- *(server)* Meter bytes transferred on forward deliveries (#6240) by @ErickRDev
- *(integrations)* Allow mercury to also connect to sandbox environments (#6270) by @hassan254-prog
- *(integrations)* Add support for theirstack (#6269) by @hassan254-prog
- *(webapp)* Restructure component directories by taxonomy (#6274) by @macko911
- *(integrations)* Add support for altrata (#6266) by @hassan254-prog
- *(integrations)* Add support for pverify (#6265) by @hassan254-prog
- *(integrations)* Add support for toast (#6237) by @hassan254-prog
- *(ci)* Deploy design system Storybook to storybook.nango.dev (#6284) by @macko911
- *(records)* Add records router (#6285) by @TBonnin
- *(storybook)* Catalog v1 and v2 components (#6292) by @macko911
- *(sync_jobs)* Prep sync_job_id for int4 → bigint widening (NAN-5491 Phase 0) (#6260) by @pfreixes
- Add Cursor Cloud specific instructions to AGENTS.md (#6245) by @rossmcewan
- *(records)* Stop populating records.sync_job_id (NAN-5491 Phase 1) (#6262) by @pfreixes
- *(runner)* Send runner telemetry to persist (#6209) by @ErickRDev
- Add non-technical links to llms.txt (#6310) by @sapnesh-nango
- *(webapp)* Allow local dashboard dev server to connect to remote API (#6303) by @macko911

### Changed

- Update version in manifest by @actions-user
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/545e9efc7e737663aea76f6868c3c34084ab7e94 by Victor Lang'at by @github-actions[bot]
- Improve AI related docs (#6220) by @marcindobry
- *(scheduler)* Decouple from orchestrator (#6276) by @kaposke

### Fixed

- *(shared)* Honor NANGO_SECRET_KEY_<ENV> for default API secret on self-hosted (#5979) by @kishenpateldotwork
- *(docker)* Deduplicate dd-trace in package-lock.json (#6273) by @macko911
- *(records)* Stop re-exporting test helper from package barrel by @agusayerza
- *(scheduler)* Test(scheduler): close integration coverage gaps (#6275) by @kaposke
- *(bigchange)* Remove token_request_auth_method — endpoint rejects Basic, requires body (#6267) by @ettanbazil1
- *(proxy)* Restore header forwarding through redirects when byte-metering transport is active (#6282) by @hassan254-prog
- *(webapp)* Resolve CASA DAST findings (#6294) by @rossmcewan
- *(vulns)* Fix vulnerabilities (#6302) by @rossmcewan
- *(webapp)* Update enterprise contact link to /demo (#6308) by @macko911

## [v0.70.5] - 2026-05-27

### Added

- *(proxy)* Meter transferred bytes via transport (#6078) by @ErickRDev
- *(server)* Add search query to function list endpoint (#6154) by @kaposke
- *(server)* New endpoint to get single function (#6155) by @kaposke
- *(ci)* Split TypeScript build and type-checking (#6104) by @macko911
- *(nan-5088)* Scopes remap — accept legacy and new scopes, expand existing keys (#6088) by @pfreixes
- *(nan-5088)* Drop legacy scopes from public route mappings (#6099) by @pfreixes
- *(scopes)* Improve agent to also work with oauth2_cc providers (#6036) by @hassan254-prog
- *(records)* Add size_bytes column to records table (#6164) by @TBonnin
- Add custom llms indexes (#6074) by @bastienbeurier
- *(integrations)* Add support for sap concur password grant (#6182) by @hassan254-prog
- *(webhooks)* Add support for videoask webhooks (#6192) by @hassan254-prog
- *(integrations)* Add support for the swarm (#6183) by @hassan254-prog
- *(integrations)* Add support for store-census (#6185) by @hassan254-prog
- *(integrations)* Add support for wappalyzer (#6188) by @hassan254-prog
- *(integrations)* Add support for followupboss (#6194) by @hassan254-prog
- Use stateless sandbox tokens for remote functions (#6161) by @marcindobry
- *(records)* Bound getRecords response by byte budget (NAN-5409) (#6187) by @pfreixes
- *(nan-5088)* Strip legacy scopes from DB + remove dead code (#6179) by @pfreixes
- *(integrations)* Add support for planning center online (#6123) by @chrisShick
- *(integrations)* Improve smartsheet to accept a different app host (#6211) by @hassan254-prog
- *(records)* Add budgetTotalBytes span tag for dry-run overshoot (#6212) by @pfreixes
- *(webapp)* Add design system tokens sync (#6201) by @macko911
- *(metering)* Observability + 60s CH timeout for S3 export cron (#6217) by @pfreixes
- *(webhooks)* Add support for folk webhook (#6218) by @hassan254-prog
- *(integrations)* Add support for superhuman-mcp (#6219) by @hassan254-prog
- *(integrations)* Add support for nexthink (#6203) by @hassan254-prog
- *(integrations)* Add support for dynatrace (#6205) by @hassan254-prog
- *(integrations)* Add support for tanium (#6202) by @hassan254-prog
- *(integrations)* Add support for microsoft-intune (#6206) by @hassan254-prog
- *(integrations)* Add support for Pushpay ChMS V1 (#6128) by @chrisShick
- *(integrations)* Add support for ImmyBot (#6127) by @rjinturkar-oai
- *(providers)* Add NinjaOne SaaS Backup integration (#6113) by @rjinturkar-oai
- *(ci)* Add webapp PR preview deploy workflow (#6191) by @macko911
- *(design-system)* Add basic Storybook setup with a11y and MCP addons (#6204) by @macko911
- Add repo agent guidance and skills (#6235) by @marcindobry
- *(integrations)* Add support for sage-200 (#6233) by @hassan254-prog
- *(integrations)* Add BigChange OAuth2 Client Credentials provider (#6224) by @ettanbazil1
- *(server)* Endpoint to list templates from and integration with deployed metadata (#6199) by @kaposke
- *(security)* Add SECURITY.md (#6255) by @rossmcewan
- *(webapp)* Lightweight feature flag system with dark/light mode toggle (#6223) by @macko911
- *(metering)* Deterministic S3 keys + skip-if-exists for billing export (#6242) by @pfreixes
- *(integrations)* Add support for lightfield (#5994) by @aadi-lightfield

### Changed

- Update version in manifest by @actions-user
- *(records)* Cache imported CryptoKey across decryptAsync calls (#6167) by @pfreixes
- Migration to drop unused columns replaced by `source` (#6110) by @kaposke
- *(usage)* Replace BATCHER_DROPPED with ingest result + latency (#6176) by @pfreixes
- Lambda timeout developer update  (#5958) by @rbwest
- Update API count from 700+ to 800+ (#6184) by @sapnesh-nango
- Note Claude Code workaround for skills install regression (#6197) by @mintlify[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/360191fbf244869e05418b0e67cc5977721c514a by Victor Lang'at by @github-actions[bot]
- *(ci)* Move LLM index generation from PR validation to post-merge (#6195) by @hassan254-prog
- Update version in manifest by @actions-user
- Extract Function abstraction and split domain/api types (#6196) by @kaposke
- Update Google OAuth review guide with YC office hour insights (#6165) by @sapnesh-nango
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/3de84647fe31300d903cb6ecc328fa0bce442fc9 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/83d64bfe895863c533c12abae2c1beab3ad6183d by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/d5fb95721f508685b134e70b13186ad74f6153be by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/b77b57484633dce7e3cf70eadb833a1a8744421d by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/788a7d15ac8359781b47e054e859a30746b19abd by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/dc40b608db61117d110ee10c6aa7fcc3c55a861f by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/768dbf01e0046d8aa7e09569f325d19d8ae2af2c by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/e1a4bda58d2ab641e4421d62de08f11f6571d0c6 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/7c50289d4162a2df1b06ac88a062f4e46845632c by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/3fe9b9cddea46f112844b302671e4a6379810096 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/668d3caa5527efe932dd75382da433821750bd3d by Victor Lang'at by @github-actions[bot]
- Harden npm installs (#6226) by @marcindobry
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/7d6c3e2e93ac5ebc3a9330bb914f4969e7737f1e by Marcin Dobrowolski by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/a1edcd554837e5d7b241eef6f3e4be9db1abf659 by Victor Lang'at by @github-actions[bot]
- *(webapp)* Extract app bootstrap into src/app/, clean up src root (#6247) by @macko911
- *(cli)* Bump node version (#6253) by @rbwest

### Fixed

- *(dd-trace)* Revert dd-trace version (#6173) by @rossmcewan
- *(husky)* Skip prepare-commit-msg during rebase (#6168) by @macko911
- *(integrations)* Correct Simpro brand casing (was simPRO) (#6166) by @ettanbazil1
- Clarify OTel feature gating error message (#6181) by @rguldener
- *(server)* Restart trial when downgrading to free plan (#6170) by @rossmcewan
- *(proxy)* Treat image uploads as binary (#6093) by @LevSky22
- *(lambda)* Change tenant key to be per account not account/environment (#6189) by @rossmcewan
- *(records)* Fix deleteOutdatedRecords slow query under large seen sets (#6198) by @TBonnin
- *(records)* Materialized page and seen cte (#6200) by @TBonnin
- *(webapp)* Remove env from non-env-specific page URLs (#6098) by @macko911
- *(metering)* Emit S3 export timestamp at end-of-day to satisfy Orb grace period (#6210) by @pfreixes
- *(server)* Return credentials for get integration for gh oauth app (#6221) by @hassan254-prog
- *(integration)* Fix prospeo api key regex pattern (#6222) by @hassan254-prog
- Fix mcp provider docs (#6230) by @hassan254-prog
- *(ci)* Shorten preview deploy comment URL and timestamp (#6236) by @macko911
- *(eslint)* Eliminate IDE false positives in browser packages (#6251) by @macko911
- *(security)* Vulns and new pattern (#6254) by @rossmcewan
- *(webapp)* Fix KeyValueInput inconsistent empty row and rename tabs (#6241) by @kaposke
- *(managed-release)* Publish release to new repo (#6227) by @rossmcewan

## [v0.70.4] - 2026-05-18

### Added

- *(integrations)* Add support for anvil (#6159) by @hassan254-prog
- *(integrations)* Add support for zendesk-api-key (#6163) by @hassan254-prog

### Changed

- *(records)* Ensure records_seen partition before insert (#6133) by @TBonnin
- *(records)* Use cursor in records delete functions loop avoid dead tuple traversal (#6156) by @TBonnin
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/d475db2192b6fdb26ed3d11181b155a9a0be8a5a by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/99d3ce34d6b8e8d91b31d50ab2240eea99c5db19 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/9e5859862df584537d47644ea1bdbd4a651b2f4c by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/a73e95005814649c03567097ffc9f28bb8942e76 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/c48bc66a7077e982a22df405ff57077353757770 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/b17c74c0e3fc96812d2ab8407edd7362fa17c6a5 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/d9e1719135ef271819ffad2941eddef1117e3b21 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/fb16a7b8f6426d5f2a7c36b968740ddb760c6b6d by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/633ab9da00422f8616a4333bab2e4486b1315765 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/d560cbbed858a65b8d0d4802a9604c7c322fe6bf by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/7d9e477fabe82e4aa155b8124e442d2f3e8f2783 by Max Mayhew by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/409cb3ade9c45996d0eb844999828401e199139a by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/21a7016c1a8756727ed458ddbea6244818f2d123 by Victor Lang'at by @github-actions[bot]

### Fixed

- *(lambda)* All plans should have tenant isolation enabled (#6162) by @rossmcewan
- *(server)* Use zod to validate jwt.decode result in sellsy post-connection hook (#6139) by @calebcgates
- *(vulns)* High-severity vuln fixes (#6171) by @rossmcewan

## [v0.70.3] - 2026-05-15

### Added

- *(usage)* Enable MV dedup propagation on ClickHouse inserts (#6122) by @pfreixes
- *(records)* Add records_seen partitioned table 1/3 (#6124) by @TBonnin
- *(integrations)* Add support for buffer (#6120) by @hassan254-prog
- *(proxy)* Add a header allow list to forward proxy headers (#6131) by @hassan254-prog
- *(integrations)* Add support for render mcp (#6117) by @hassan254-prog
- *(integrations)* Add support for wordpress mcp (#6118) by @hassan254-prog
- Add env var to control how many old syncs to delete (#6138) by @TBonnin
- *(records)* Add trace instrumentation for GET /records phases (#6114) by @pfreixes
- *(connections)* Add id as secondary sort key in listConnections (#6132) by @macko911
- *(metering)* Add ClickHouse -> S3 -> Orb billing events export cron (#6070) by @pfreixes
- *(server)* New (private) function listing endpoints (deployed & templates) (#6091) by @kaposke
- *(integrations)* Add support for shippo (#6142) by @hassan254-prog
- *(integrations)* Add support for easypost (#6143) by @hassan254-prog
- *(integrations)* Add support for zigpoll (#6144) by @hassan254-prog
- *(integrations)* Add support for podscribe (#6145) by @hassan254-prog
- *(integrations)* Add support for revivn (#6147) by @hassan254-prog
- *(integrations)* Add support for microsoft-people (#6148) by @hassan254-prog
- *(integrations)* Add support for canva mcp (#6149) by @hassan254-prog
- Return CLI exit codes for remote functions (#6025) by @marcindobry

### Changed

- *(ci)* Switch workflows to Blacksmith 4-core runners (#6106) by @macko911
- *(ci)* Parallelize unit and integration tests (#6141) by @macko911
- *(records)* Faster autodelete candidate query (#6150) by @TBonnin
- Explain Nango developer apps vs. your own OAuth app (#6153) by @rguldener
- Cleanup fields replaced by function source (#6109) by @kaposke
- *(records)* Use records_seen instead of records_batch  2/3 (#6125) by @TBonnin
- *(records)* Optimize records size calculation (#6134) by @TBonnin
- *(records)* Drop records_batch table 3/3 (#6126) by @TBonnin
- Clean up mcp provider docs (#6097) by @hassan254-prog
- Surface API setup guides and reorder Slack tip in auth guide (#6160) by @rguldener

### Fixed

- *(runner)* Use fake timers in lock expiry tests (#6140) by @macko911
- *(proxy)* Strip stale content-length for decompressed responses (#6121) by @ErickRDev
- *(jira-data-center)* Update domain pattern for Jira Data Center  (#6135) by @kishenpateldotwork
- CancellableDaemon tick shouldn't be fire and forget (#6151) by @TBonnin
- Validate jwt.decode() tenant ID before using in URL construction (#6018) by @calebcgates

## [v0.70.2] - 2026-05-13

### Added

- *(integrations)* Add support for ringover (#5880) by @hassan254-prog
- *(integrations)* Add support for supabase (mcp) (#5870) by @hassan254-prog
- *(integrations)* Add support for looker oauth (#5856) by @hassan254-prog
- *(webhooks)* Add support for cal.com(v2) webhook support (#5866) by @hassan254-prog
- *(integrations)* Add support for paligo (#5891) by @hassan254-prog
- *(webapp)* Gate auto-idling banner with PermissionGate (#5832) by @kaposke
- *(nan-5088)* API key permissions with scoped customer keys (#5822) by @pfreixes
- *(nan-5088)* API key permissions with scoped customer keys (#5904) by @pfreixes
- Add cache hit rate metric for secret key hash cache (#5906) by @pfreixes
- *(integrations)* Add support for lokalise (#5892) by @hassan254-prog
- *(webhooks)* Add support for cal.com oauth webhooks (#5907) by @hassan254-prog
- *(nan-5088)* API key permissions with scoped customer keys (#5911) by @pfreixes
- *(webhooks)* Add SQS env vars (#5908) by @agusayerza
- *(webapp)* Connection list view refresh (#5806) by @agusayerza
- *(webapp)* Playground contextual buttons (#5882) by @agusayerza
- Add product changelog update for API keys (CON-60) (#5932) by @sapnesh-nango
- *(nan-5088)* Sign webhooks with customer_keys webhook signing key (#5927) by @pfreixes
- *(integrations)* Add support for kno-commerce (#5912) by @hassan254-prog
- *(integrations)* Add simPRO OAuth2 provider (#5915) by @ettanbazil1
- *(integrations)* Add support for quipteams (#5926) by @hassan254-prog
- *(integrations)* Add support for maxio (#5917) by @hassan254-prog
- *(integrations)* Add support for northbeam (#5913) by @hassan254-prog
- *(integrations)* Add support for hex (#5929) by @hassan254-prog
- *(integrations)* Add support for wejam ai (#5936) by @hassan254-prog
- *(integrations)* Add support for stitch-mcp (#5895) by @hassan254-prog
- *(nan-5088)* Decouple customer keys from api_secrets (#5930) by @pfreixes
- *(integrations)* Build correct authorization headers for aws-iam (#5924) by @hassan254-prog
- Add Support tab linking to Slack community (#5947) by @bastienbeurier
- Add account dimension to getRecords.size metric (#5781) by @TBonnin
- *(integrations)* Add support for aws-inspector2 (#5950) by @hassan254-prog
- Add integrations quickstart endpoint (#5933) by @marcindobry
- *(webhook)* Add calcom connection-id to query param (#5960) by @hassan254-prog
- Add slack webhook docs (#5964) by @hassan254-prog
- Gate RBAC behind feature flag (#5864) by @kaposke
- *(clickhouse)* Add support for connections and records metrics (#5886) by @TBonnin
- *(lambda)* Isolation (#5961) by @rossmcewan
- Add architecture, terminology, and style guidance to CLAUDE.md and AGENTS.md (#5983) by @bastienbeurier
- *(providers)* Add webhook support for Autotask provider (#5750) by @neelS-hah
- *(integrations)* Add support for crunchbase (#5988) by @hassan254-prog
- *(integrations)* Add support for rocketreach (#5987) by @hassan254-prog
- *(integrations)* Add support for ocean-io (#5986) by @hassan254-prog
- *(integrations)* Add support for store-leads (#5985) by @hassan254-prog
- *(integrations)* Add support for aws-multi-service provider (#5984) by @hassan254-prog
- *(integrations)* Add support for vtex (#5981) by @hassan254-prog
- *(webhooks)* Rate limit webhook ingress in shadow mode (#5978) by @agusayerza
- Add and use `source` for tracking function source (#5899) by @kaposke
- *(webapp)* Change function source terminology in ui (#5902) by @kaposke
- Classify `standalone` deploys (#5903) by @kaposke
- *(integrations)* Add support for epc-gov-uk (#5925) by @inmanpaul
- *(webhooks)* Add dispatch queue publisher (NAN-5339) 1/5 (#5955) by @agusayerza
- *(webhooks)* Add jobs dispatch queue consumer (NAN-5341) 2/5 (#5959) by @agusayerza
- *(integrations)* Add support for modjo-ai (#6006) by @hassan254-prog
- *(integrations)* Add support for talentlms (#5999) by @hassan254-prog
- *(integrations)* Add support for rydoo (#5997) by @hassan254-prog
- *(integrations)* Add support for gettyimages (#5996) by @hassan254-prog
- *(integrations)* Add support for posthog-oauth (#5995) by @hassan254-prog
- *(webhooks)* Switch internal-nango to publish via dispatch queue (NAN-5340) 3/5 (#5970) by @agusayerza
- *(integrations)* Add support for etsy (#5980) by @hassan254-prog
- *(webhook)* Discard webhook messages from the queue if they are old 5/5 (#5991) by @agusayerza
- *(billing)* Instrument UsageBillingClient.getUsage for Orb perf observability (#6001) by @pfreixes
- Add copywriting guidelines (#6038) by @bastienbeurier
- *(persist)* Add endpoint to hard delete records cache 2/4 (#6017) by @TBonnin
- Add April 2026 changelog entry (#6041) by @sapnesh-nango
- *(integrations)* Add support for absorb-lms (#5998) by @hassan254-prog
- Add Jiminny provider (#5944) by @adamjramirez
- *(providers)* Use a different pattern for salesforce hostname (#6044) by @hassan254-prog
- *(lambda)* Keep warm cron (#6004) by @rossmcewan
- *(webapp)* Add copy button for API keys in list view (#6030) by @macko911
- Add records_batch table (#6046) by @TBonnin
- *(provider)* Add a new category for iam providers (#6054) by @hassan254-prog
- *(integrations)* Add support for freshworks (#6053) by @hassan254-prog
- Add semantic step anchors (#6065) by @bastienbeurier
- *(persist)* Upsert and track_deletes logic refactor (#6049) by @TBonnin
- *(integrations)* Add support for paddle (#6068) by @hassan254-prog
- *(integrations)* Add support for videoask (#6072) by @hassan254-prog
- *(integrations)* Add support for trigger-dev (#6075) by @hassan254-prog
- *(integrations)* Add support for 1password events and users api (#6071) by @hassan254-prog
- *(integrations)* Add support for digits (#6069) by @hassan254-prog
- *(providers)* Update popular category list (#6079) by @rguldener
- Add description to update the post connection endpoint (#6080) by @hassan254-prog
- *(integrations)* Add support for shopware (#6082) by @hassan254-prog
- *(integrations)* Add support for fern (#6084) by @hassan254-prog
- *(integrations)* Add support for customer-io (#6087) by @hassan254-prog
- *(integrations)* Add support for statamic (#6083) by @hassan254-prog
- *(utils)* Add additional retry network error codes from env vars (#6077) by @rossmcewan
- *(metering)* Emit batchId on records and connections cron events (#6100) by @pfreixes
- *(records)* Per-request response size telemetry on GET /records (#6102) by @pfreixes
- *(providers)* Add query as a new body format (#6076) by @hassan254-prog
- *(usage)* Replace daily_records / daily_connections with typed projection MVs (#6101) by @pfreixes
- `nango pull` command (#6015) by @kaposke
- *(logs)* Add log type for sync variant creation/deletion (#6012) by @rbwest
- *(providers)* Add Huntress integration (#6112) by @rjinturkar-oai

### Changed

- Update version in manifest by @actions-user
- *(providers)* Replace scope validation gate with post-merge auto-sync (#5889) by @hassan254-prog
- Update install snippet for AI actions builder (#5897) by @rguldener
- Document scopes suggestions (#5896) by @hassan254-prog
- Migrate google docs (#5845) by @hassan254-prog
- *(nan-5088)* Remove dual lookup, unify auth paths (#5922) by @pfreixes
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/0aa35aa46e8dacc7c9568e2642dad1231c5c6ab8 by Victor Lang'at by @github-actions[bot]
- Revamp navigation structure (#5937) by @bastienbeurier
- Restore contextual copy button (#5939) by @bastienbeurier
- Expand CI/CD guide with no-staging and Vercel preview patterns (#5938) by @bastienbeurier
- *(nan-5088)* Remove legacy key rotation code (#5934) by @pfreixes
- Revamp APIs & integrations tab and contribute/request API page (#5948) by @bastienbeurier
- *(nan-5088)* Use customer API key in dashboard, support managed env var keys (#5935) by @pfreixes
- Merge auth overview, configure, and implement guides (#5951) by @bastienbeurier
- Revamp Functions guide and align with Auth structure (#5957) by @bastienbeurier
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/ab9f3d208f9dcb70374f8a25e27aca37aa7bfa3e by Victor Lang'at by @github-actions[bot]
- Remove slack webhook docs from navbar (#5966) by @hassan254-prog
- *(functions)* Shorten pre-built functions callout (#5968) by @bastienbeurier
- Normalize page titles to sentence case (#5969) by @bastienbeurier
- Update version in manifest by @actions-user
- Tidy Guides nav — remove Auth contribute link, move Sample app to Use cases (#5975) by @bastienbeurier
- Restructure Use Cases — Functions guide as canonical builder (#5982) by @bastienbeurier
- Restructure docs navigation (#6002) by @bastienbeurier
- Restructure docs IA (#6007) by @bastienbeurier
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/e77c09b6b1d2706a7a48f66f96f1cdaa8f9dd36a by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/b2c2223fd4f24280dded67d8f8f16fc5fb23778e by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/5b1862f2ef2deea83d3d5ff4abc5bf6a6f15f04b by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/b1c478d73f0fa2da2dcba497ece12f1c1e5f6963 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/152d1835e5291c5969c2819a46787848b9d8d472 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/6abbafc3bd055d364e93319c889e92a62e1d5c41 by Victor Lang'at by @github-actions[bot]
- Hard delete syncs and associated data after 1 day (#5993) by @TBonnin
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/3ce9b9bbc480eadec135f63441252174ec3b2d4d by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/b7a8cb0b9369aebaf4d0b8240f7422971f16ec72 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/931927415b4c3294437e19437ef199ddb4ca7eab by Victor Lang'at by @github-actions[bot]
- Update docs structure and verify links (#6013) by @bastienbeurier
- Merge product and dev updates into a unified changelog (#6020) by @sapnesh-nango
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/37080453e4e5cc743537e9afc4e31753361e27a5 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/850b376bf89a6a3e8f14f081b9204bbfa8a5968d by Victor Lang'at by @github-actions[bot]
- Update changelog subtitle (#6031) by @mintlify[bot]
- Pass emptyCache to runner when triggering full sync with emptyCache 1/4 (#6014) by @TBonnin
- *(runner)* Clear records before sync execution cache 3/4 (#6032) by @TBonnin
- Pass emptyCache to runner when triggering full sync with empty cache 4/4 (#6033) by @TBonnin
- Small docs improvements (#6051) by @rguldener
- Clarify minimal connection scope for nango dryrun (#6050) by @pfreixes
- Reference dashboard tabs by name (#6052) by @bastienbeurier
- Sync dark/light mode with website (#6043) by @macko911
- Refine getting started docs (#6056) by @bastienbeurier
- Normalize agent accordion titles (#6062) by @bastienbeurier
- Remove redundant related guide self-links (#6063) by @bastienbeurier
- Update auth guide setup flow (#6064) by @bastienbeurier
- Install specific Nango function skill (#6067) by @bastienbeurier
- Clarify docs PR title prefix (#6066) by @bastienbeurier
- *(docs)* Remove theme sync code from custom.js (#6058) by @macko911
- Clarify Connect UI customization (#6073) by @bastienbeurier
- Update providers.yaml URL to providers-yaml (#6081) by @rguldener
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/2eb546ed6bccec325fbcb335d4a2c00df88ca196 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/a3f417745d8fb26d9013370e0d164d4a0d6be2b0 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/71b45937f9a2868594278e9f551df6a1d23ba446 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/3bb1bc3d8ed2b7fc5a51a840d5b7a96954510c06 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/d179f7a68248629c21c98e8a2c29cd67148b1001 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/9637e4e70bc4301bbf3d2fc5c266e7e80da9adf8 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/ce3ca600854b2c1ff02fb225fe528ec76cf03efc by Victor Lang'at by @github-actions[bot]
- Update version in manifest by @actions-user
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/bb62736bb4811bf213f0d31937d50d5b56a1a887 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/db0d18740608c588f685e45402876eed8f113d38 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/2ee7f36e753799223ca334ed55f96c89ba13de42 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/3a849a062fca69eae3b142f228f47341225a2157 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/9352a71dfebf35f9080fa2721577b4b0bddbb0ec by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/d0f5c272bd4c7d76e83d502b7050137be14691b5 by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/9778b39955ba1fdf5c29f6592c84b1ab182122fd by Victor Lang'at by @github-actions[bot]
- *(records)* Pre-classify records before upsert to skip unchanged rows (#6108) by @TBonnin

### Fixed

- *(local)* Fix file reference for local functions (#5869) by @rossmcewan
- *(vulns)* Upgrade ajv in scripts (#5893) by @rossmcewan
- *(server)* Fix remote function sandbox host and diagnostics (#5890) by @marcindobry
- Hide floating "Ask a question" bar in docs (#5900) by @mintlify[bot]
- Gate auto-idling trial behavior on auto_idle (#5833) by @kaposke
- *(webapp)* Fix eventbrite logo (#5905) by @grayashh
- Clipped cURL panel header on API reference pages (#5914) by @mintlify[bot]
- Fix outdated import limitation and MCP URL (NAN-5358) (#5928) by @bastienbeurier
- Mark upgrade invoices as paid instead of always crediting balance (#5883) by @ErickRDev
- *(providers)* Sign Duo Admin requests with resolved host (#5918) by @justonf
- Cache decrypted webhook signing key per environment (#5953) by @pfreixes
- *(nan-5324)* Make logger reject invalid level method names (#5952) by @pfreixes
- *(auth)* Sign up with Google from invite creates new account (#5943) by @rbwest
- *(api)* Import a connection endpoint doesnt set metadata (#5941) by @rbwest
- *(providers)* Allow for shopify to generate offline tokens (#5940) by @hassan254-prog
- *(server)* Use customer key in quickstart auth test (#5965) by @marcindobry
- *(sync)* Initiate syncs for OAuth1 (#5974) by @hassan254-prog
- GET /records to refuse last_modified or delta older than 1 year (#5963) by @TBonnin
- Show mintlify broken-links output when error (#5962) by @TBonnin
- *(records)* Remove `id` from index used to delete outdated records (#5971) by @TBonnin
- Do not chunk autodelete deletion (#5977) by @TBonnin
- *(providers)* Remove verification script from aws-multi-service (#5990) by @hassan254-prog
- Don't html-encode team name in invite email subject (#6005) by @hassan254-prog
- *(test)* Use isError type guard in apiKeys integration tests (#6011) by @hassan254-prog
- *(providers)* Deprecate domain in favor of hostname for metabase (#5909) by @hassan254-prog
- *(webapp)* Show error message for suspended users (#5863) by @hassan254-prog
- Soft delete syncs when disabled (#5989) by @TBonnin
- *(webhooks)* Bypass SQS for oversize dispatch payloads 4/5 (#5976) by @agusayerza
- Emergency fix to disable sync hard deletion by @TBonnin
- *(server)* Stabilize getFlows tests against integration-templates churn (#6021) by @pfreixes
- Fix TOC active item padding and hide bottom chat assistant (#6026) by @mintlify[bot]
- *(providers)* Remove verification endpoint for knowbe4 (#6023) by @hassan254-prog
- *(server)* Stabilize postDeploy test against airtable tables churn (#6039) by @macko911
- *(northbeam)* Use validation endpoint that does not have required params (#6040) by @patrikdevlin
- *(providers)* Bump shopify-partner verification to 2026-04 (#6034) by @kmclaugh
- *(webhooks)* Fix slack interactivity webhook content-type (#6037) by @hassan254-prog
- *(vulns)* Fix vulns (#6045) by @rossmcewan
- Fix TOC active state on changelog for tall sections (#6042) by @macko911
- *(runner-sdk)* Stop retry on 401 for invalid credentials with provider retry.error_code (#5992) by @rbwest
- *(server)* Webhook url to use unique_key, not provider name (#6061) by @rbwest
- *(server)* Stop treating application/x-www-form-urlencoded as binary (#6060) by @hassan254-prog
- Don't skip uploading function code in local dev mode (#6059) by @TBonnin
- *(runner-sdk)* Url deny list in uncontrolledFetch (#6055) by @rossmcewan
- *(tests)* Bump expected airtable tables template version to 2.0.1 (#6086) by @pfreixes
- *(records)* Release encrypted blob refs as records are consumed (#6085) by @pfreixes
- *(webhooks)* Fix slack webhook to handle view_submission events (#6090) by @hassan254-prog
- Fix Sign Up button color, normalize TOC, add H3 indentation, unify corner radius (#6095) by @mintlify[bot]
- *(docs)* Link logo and website to nango.dev not www (#6094) by @macko911
- *(docs)* Fix Ask AI sidebar panel broken by overly broad CSS rule NAN-5519 (#6103) by @macko911
- Fix Nango logo size in navbar (#6107) by @mintlify[bot]
- *(records)* Avoid lock contention in batch cleanup (#6111) by @TBonnin
- *(lambda)* Select environments to keep warm (#6105) by @rossmcewan
- *(deploy)* Prevent duplicate active sync configs from concurrent deploys (#6027) by @hassan254-prog
- *(lambda)* Limit keep-warm multiplier to prod environments (#6119) by @rossmcewan

## [v0.70.1] - 2026-04-17

### Added

- *(orchestrator)* Add dropped task metric for capped groups (#5865) by @pfreixes

### Fixed

- *(vulns)* Fix vulns (#5888) by @rossmcewan

## [v0.70.0] - 2026-04-16

### Added

- *(server)* Add client IP tags to Datadog traces (#5860) by @marcindobry
- *(proxy)* Resolve `accessToken` in custom headers for OAUTH2_CC (#5881) by @hassan254-prog
- Add `has_rbac` feature flag (#5847) by @kaposke
- *(server)* Add remote function public API (#5836) by @marcindobry
- Stop generating schema.ts / schema.json and stop accepting top-level json-schema (#5874) by @kaposke

### Fixed

- *(clickhouse)* Compute_gbms to be calculated in mv (#5872) by @TBonnin
- *(lambda)* New plan flag to control lambda rollout (#5858) by @rossmcewan
- *(lambda)* Track memory and duration correctly (#5875) by @rossmcewan
- *(security)* Security fixes (#5876) by @rossmcewan
- *(shared)* Missing types (#5884) by @rossmcewan
- *(shared)* Fix metrics call (#5885) by @rossmcewan

## [v0.69.50] - 2026-04-16

### Added

- *(playground)* NAN-4846: Create playground (#5581) by @agusayerza
- *(orchestrator)* Serialize webhooks admision (#5855) by @pfreixes
- *(providers)* Agent-powered oauth2 scope discovery (#5701) by @hassan254-prog
- *(integrations)* Add support for cisco duo admin (#5820) by @hassan254-prog
- Add more data for function template observability (#5698) by @marcindobry
- Allow customers to update invoicing details (#5834) by @ErickRDev
- *(integrations)* Add support for lob (#5853) by @hassan254-prog
- *(webhooks)* Add webhook support for streak (#5859) by @hassan254-prog
- *(usage)* Add usage metric querying from clickhouse (#5861) by @TBonnin
- *(integrations)* Add support for qualia (#5854) by @hassan254-prog

### Changed

- Product chnagelog update for Playground (#5868) by @sapnesh-nango

### Fixed

- Fix not being able to see some templates (#5705) by @marcindobry
- *(providers)* Fix salesforce jwt to use authorization_url in connection config (#5846) by @hassan254-prog
- *(providers)* Update datadog application key regex pattern (#5852) by @hassan254-prog
- *(cli)* Remove --ai variant from nango init command (#5867) by @rguldener

## [v0.69.49] - 2026-04-14

### Added

- *(providers)* Add Halo PSA integration (#5805) by @justonf
- Ingest usage events to clickhouse (#5798) by @TBonnin
- *(usage)* Add clickhouse materialized views for metrics (#5804) by @TBonnin
- *(integrations)* Add support for freepik (#5808) by @hassan254-prog
- *(integrations)* Add support for clickhouse (#5802) by @hassan254-prog
- *(integrations)* Add support for perk (#5803) by @hassan254-prog
- *(proxy)* Add deny list for base url override in proxy (#5775) by @rossmcewan
- *(clickhouse)* Add missing connection_id column in some materialized views (#5816) by @TBonnin
- *(providers)* Add Zorus integration (#5818) by @praneeth-oai
- *(integrations)* Add support for workday adaptive planning (#5823) by @hassan254-prog
- *(providers)* Add pendo-oauth (OAuth2 client credentials) (#5811) by @omar-inkeep
- *(integrations)* Add support for listrak (#5824) by @hassan254-prog
- *(integrations)* Add support for stay-ai (#5825) by @hassan254-prog
- *(integrations)* Add support for bing-webmasters (#5817) by @naorhaziz
- *(integrations)* Add support for shopify client credentials (#5830) by @hassan254-prog
- Update claude code skill to run and test nango (#5851) by @pfreixes

### Changed

- New docs design (#5819) by @mintlify[bot]
- Fix type in google security review guide (#5826) by @rguldener
- Fix latex escapes (#5827) by @rguldener
- Update version in manifest by @actions-user
- Align docs on minimum sync frequency (30 seconds) (#5844) by @mintlify[bot]

### Fixed

- *(locks)* Fix kv locks (#5760) by @rossmcewan
- *(webapp)* Allow clearing webhook urls in settings (#5800) by @hassan254-prog
- *(webapp)* Correct RBAC docs link anchor fragment (#5813) by @kaposke
- Fix microsoft teams bot docs (#5807) by @hassan254-prog
- *(vulns)* Nodemailer (#5821) by @rossmcewan
- *(webapp)* Don't allow toggling `prod` environment production status (#5812) by @kaposke
- *(docs)* Restore search and Ask AI functionality by fixing z-index stacking (#5828) by @mintlify[bot]
- *(vulns)* Upgrade axios (#5829) by @rossmcewan
- *(orch)* Paginate query that expires tasks (#5840) by @TBonnin
- *(orchestrator)* Disable max concurrency backpressure query (#5841) by @pfreixes
- *(logger)* Replace logger.warn with logger.warning for syslog (#5843) by @hassan254-prog
- Handle WorkOS email verification during managed sign-in (#5814) by @marcindobry
- *(orchestrator)* Enable max concurrency backpressure query (#5850) by @pfreixes

## [v0.69.48] - 2026-04-08

### Added

- *(lambda)* Add types for test event type (#5737) by @rossmcewan
- *(proxy)* Add a flag in the proxyConfig to enable forwarding header on redirect (#5668) by @hassan254-prog
- *(pubsub)* Adding sns-sqs transport (#5695) by @rossmcewan
- *(lambda)* Add integrationConfig to nangoPropsSchema (#5747) by @hassan254-prog
- *(integrations)* Add support for shipbob (pat) (#5748) by @hassan254-prog
- Remove api down watch (#5744) by @kaposke
- *(webapp)* RBAC UI feedback (low hanging) (#5734) by @kaposke
- *(website)* Replace webflow provider sync with sanity cms sync (#5730) by @hassan254-prog
- *(sanity-sync)* Add env targeting to sanity providers sync (#5756) by @hassan254-prog
- *(integrations)* Add support for cin7-core (#5758) by @hassan254-prog
- *(integrations)* Add support for orange logic (#5755) by @hassan254-prog
- *(integrations)* Add support for google maps (#5754) by @hassan254-prog
- *(integrations)* Add support for workpath (#5753) by @hassan254-prog
- *(integrations)* Add support for clover (#5757) by @hassan254-prog
- *(sanity-sync)* Add categories to providers missing categories (#5763) by @hassan254-prog
- Add March 2026 product changelog: RBAC, 34 new APIs, blog posts (#5768) by @SapneshNaik
- *(server)* Track missing OAuth state cookies to assess CSRF fix re-enablement impact (#5733) by @agusayerza
- *(sanity-sync)* Add more logs to sanity sync (#5777) by @hassan254-prog
- Add rbac docs links (#5735) by @kaposke
- *(integrations)* Add support for apple business manager (#5743) by @hassan254-prog
- Env settings badge redesign (#5762) by @kaposke
- *(connectwise-psa)* Support custom ConnectWise PSA hostnames (#5745) by @justonf
- *(providers)* Add SentinelOne (#5769) by @justonf
- *(auto-approve)* Add trusted author (#5786) by @TBonnin
- *(webhooks)* Add support for webhooks from multiple calendars (#5787) by @rbwest
- Add running-and-testing-locally skill with browser testing workflow (#5731) by @pfreixes
- Redact connection credentials instead of deleting them (#5796) by @kaposke
- Add `isDowngrade` to `plan_changed` event (#5782) by @kaposke
- *(providers)* Add PRTG Classic integration (#5788) by @justonf
- *(integrations)* Add support for workday adaptive planning (#5801) by @hassan254-prog
- *(connections)* Add   pausedSyncs to connection list API (#5699) by @agusayerza

### Changed

- Bump max string length in checkpoint (#5740) by @rbwest
- RBAC docs (#5752) by @bastienbeurier
- Auto-approve gh action for docs only PRs (#5751) by @TBonnin
- *(records)* Create records_data table (#5741) by @TBonnin
- Read records payload from new table (#5761) by @TBonnin
- *(records)* Writing records payload to dedicated table (#5742) by @TBonnin
- Update docs on overriding connect UI docs url (#5764) by @SapneshNaik
- Rename function builder skill references (#5767) by @marcindobry
- Add SSO documentation to security page (#5785) by @mintlify[bot]
- Rename account-usage to usage (#5792) by @TBonnin

### Fixed

- *(webapp)* Narrow provider search to name fields only (#5739) by @hassan254-prog
- *(vulns)* Npm audit fix (#5738) by @rossmcewan
- *(webapp)* Allow for scopes to be defined when creating an oauth2_cc integration (#5732) by @hassan254-prog
- Revert wrongly committed TODO in docs by @TBonnin
- *(sanity-sync)* Fix envs vars always evaluating to true (#5771) by @hassan254-prog
- Docs only PR should skip code related gh actions (#5765) by @TBonnin
- *(vulns)* Fix vulnerabilities (#5770) by @rossmcewan
- Improve error message on records lock timeout (#5789) by @TBonnin
- *(webapp)* Delete integrations button not working (#5794) by @kaposke
- *(webapp)* Improve error feedback on plan upgrade flows (#5780) by @ErickRDev
- *(vulns)* Fix vulns (#5809) by @rossmcewan

## [v0.69.47] - 2026-03-30

### Added

- *(permissions)* NAN-2184 expose authRoles feature flag to frontend (#5666) by @pfreixes
- *(permissions)* NAN-2184 implements team/invite role managment (#5663) by @pfreixes
- *(webapp)* Add "Connections" link in integration page (#5673) by @kaposke
- Only run checkpointed syncs on lambda (#5674) by @TBonnin
- *(webflow-sync)* Add force update flag and monthly scheduled run (#5636) by @hassan254-prog
- *(integrations)* Add support for lightspeed retail (#5670) by @hassan254-prog
- *(integrations)* Add support for heymarket (#5683) by @hassan254-prog
- *(integrations)* Add support for clay (#5684) by @hassan254-prog
- Add ability to download deployed functions in debug mode (#5657) by @kaposke
- Add Claude Code skills for running tests and building (#5681) by @pfreixes
- *(providers)* Add Clio OAuth2 integration (#5642) by @ianedwards
- *(scheduler)* Add queue backpressure monitoring (#5692) by @pfreixes
- *(integrations)* Add Conta Azul integration (#5691) by @diegoleme
- *(webapp)* Migrate environment requests to tanstack query (#5687) by @kaposke
- *(providers)* Interpolate the subdomain in the proxy base URL for aws selling partner (#5697) by @hassan254-prog
- *(runner)* Add Redis-based abort polling for multi-replica runners (#5703) by @pfreixes
- *(integrations)* Add support for google contacts (#5704) by @hassan254-prog
- *(webapp)* Migrate env settings inputs to v2 (#5689) by @kaposke
- *(syncs)* Expose listRecords for use in syncs (#5676) by @rbwest
- Expose checkpoints in sync completion webhooks (#5710) by @TBonnin
- *(auth)* Introspect refresh token JWT expiry for TWO_STEP providers (#5702) by @hassan254-prog
- *(integrations)* Add support for toggl (#5714) by @hassan254-prog
- *(integrations)* Add support for reply.io (#5715) by @hassan254-prog
- *(integrations)* Add support for front api key (#5717) by @hassan254-prog
- *(integrations)* Add support for bliro (#5718) by @hassan254-prog
- *(webapp)* RBAC UI (#5722) by @kaposke
- *(webapp)* Redesign team page with rbac (#5726) by @kaposke
- *(webapp)* Add environment toggle to production (#5727) by @kaposke
- *(lambda)* Added test-invocation schema (#5720) by @rossmcewan
- *(integrations)* Add support for salesforce client credentials (#5594) by @aadhitemp

### Changed

- Replace full links with relative links in docs (#5686) by @hassan254-prog
- Batch insert tasks (#5688) by @TBonnin
- *(records)* Use ctid-based CTE to delete outdated records (#5694) by @TBonnin
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/033f030f63b6137334bb6c8af42a80f82d578142 by Hassan_Wari by @github-actions[bot]
- *(records)* Avoid pg_column_size on unchanged records during upsert (#5708) by @TBonnin
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/03af56e67f8813f6b96e33972e50bdff16a619b7 by Marcin Dobrowolski by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/a3af1e0869dd18aa1015ffa81358d55fca513594 by Marcin Dobrowolski by @github-actions[bot]
- Add free vs. paid self-hosted table (#5721) by @rguldener
- Move authz types to shared package (#5711) by @kaposke
- Update version in manifest by @actions-user
- *(records)* Revert pg_column_size optimization (#5725) by @TBonnin

### Fixed

- *(lambda)* Retrieve providers on invocation (#5671) by @rossmcewan
- *(lambda)* Catch error when loading providers (#5672) by @rossmcewan
- *(lambda)* Use node.provisionedConcurrency as the max for the auto-scaling (#5669) by @rossmcewan
- *(webapp)* NAN-4720: prevent spaces on connection tags (#5679) by @agusayerza
- *(connect-ui)* Restore client secret field for providers that use OAUTH2_CC and define custom credentials (#5685) by @hassan254-prog
- *(webapp)* Incorrect error message for incorrect login credentials (#5664) by @kaposke
- *(webapp)* Embed auth link in getting started (#5675) by @kaposke
- *(orch)* Enforce max amount of queued tasks (#5677) by @TBonnin
- *(oauth)* Resolve flat dot-notation keys in token url interpolation (#5693) by @hassan254-prog
- *(sync)* Improve error handling and operation logging for sync commands (#5678) by @hassan254-prog
- *(vulns)* Package upgrades and audit fixes (#5696) by @rossmcewan
- *(records)* Do not overwrite json if hash is identical (#5700) by @TBonnin
- *(providers)* Correct Conta Azul scope separator (#5707) by @diegoleme
- *(utils)* Extract provider error fields from response data directly (#5634) by @hassan254-prog
- *(tests)* Only pass --dir flag when npm_config_dir is set (#5709) by @TBonnin
- *(webhooks)* Use headers instead of the request body for webhookscript executions in g-calendar (#5724) by @hassan254-prog
- *(auth)* Handle expired OAuth code in SSO callback gracefully (#5719) by @pfreixes
- *(auth)* Attach WorkOS error details to DD span in SSO callback (#5729) by @pfreixes
- *(vulns)* Npm audit fix (#5716) by @rossmcewan

## [v0.69.46] - 2026-03-18

### Added

- *(runner-sdk)* Deprecate `endpoints` in functions (#5647) by @kaposke
- *(server)* NAN-2184 role-based authorization system (#5644) by @pfreixes
- *(integrations)* Add support for slack mcp (#5655) by @hassan254-prog
- *(integrations)* Add support for vercel mcp (#5660) by @hassan254-prog
- *(integrations)* Add support for ms word and powerpoint (#5661) by @hassan254-prog
- *(integrations)* Add support for pleo (#5662) by @hassan254-prog
- *(integrations)* Add support for shopworks (#5665) by @hassan254-prog
- Add features to sync config table (#5652) by @TBonnin
- Detect features in CLI and pass to /deploy endpoint   (#5653) by @TBonnin

### Changed

- Dev update - deprecation notice for `schema.ts` and `schema.json` (#5650) by @SapneshNaik
- Update data validation guide for `schema.ts`/`schema.json` deprecation (#5651) by @SapneshNaik
- Document function concurrency and sync variant limits (#5613) by @bastienbeurier
- Increase max concurrency limits (#5667) by @TBonnin

### Fixed

- *(autodelete)* Don't filter out entries with count=0 (#5635) by @TBonnin
- Revert function concurrency metric (#5638) by @TBonnin
- *(lambda)* Node routing overrides (#5649) by @rossmcewan
- *(lambda)* Set log group retention (#5659) by @rossmcewan
- *(query)* `deleteOutdatedRecords` transaction handling (#5656) by @agusayerza

## [v0.69.45] - 2026-03-17

### Added

- *(server)* Run credentials verification on the connection import endpoint (#5538) by @hassan254-prog
- *(database)* Add role column to users/invitations and is_production to environments (#5629) by @pfreixes
- *(shared)* Set is_production flag when creating prod environments (#5631) by @pfreixes
- *(database)* Backfill is_production for existing prod environments (#5632) by @pfreixes
- Add stop listening on connection deletion and real-time sync concept for gmail and google calendar webhooks (#5624) by @agusayerza
- *(integrations)* Add support for triple whale (#5643) by @hassan254-prog
- *(integrations)* Add support for typefully v2 (#5646) by @hassan254-prog

### Changed

- Iterate on the docs navigation (#5628) by @bastienbeurier
- Track functions concurrency in metrics (#5623) by @TBonnin
- Clarify checkpoint docs for incremental and full syncs (#5621) by @TBonnin
- Document implementation on microsoft client credentials webhooks (#5619) by @hassan254-prog
- *(cli)* Light refac on build and deploy  (#5627) by @kaposke
- Remove AGENTS.md (#5617) by @TBonnin
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/4c31ea1df4bcb1c0a4a6c9b32dfdd2cd6cb720f1 by Marcin Dobrowolski by @github-actions[bot]
- *(server)* Remove nango yaml logic from `POST /flows/pre-built/deploy` (#5637) by @kaposke

### Fixed

- *(providers)* Fix vercel api key pattern (#5645) by @hassan254-prog
- *(vulns)* Npm audit fix (#5633) by @rossmcewan
- *(fleet)* Fix node config override checks (#5630) by @rossmcewan
- *(deploy)* Detect deleted syncs when deploying (#5614) by @hassan254-prog
- *(connect-ui)* Pass authorization params during reconnect (#5654) by @hassan254-prog

## [v0.69.44] - 2026-03-13

### Added

- *(cli)* Build and send json-schema per function (#5572) by @kaposke
- *(lambda)* Add lifecycle to zod schema (#5596) by @TBonnin
- Add variants_per_sync_max to plan (#5607) by @TBonnin
- *(webhooks)* Store emailAddress on Gmail/Calendar connection config for webhook routing (#5600) by @agusayerza
- *(integrations)* Add support for google tasks (#5611) by @hassan254-prog
- *(integrations)* Add support for avanan (#5553) by @hassan254-prog
- *(cli)* Drop `nango.yaml` support in CLI commands (#5604) by @kaposke
- *(cli)* Clear mocks in generated sync tests (#5605) by @marcindobry
- *(integrations)* Add support for telegram (#5606) by @hassan254-prog
- *(integrations)* Add support for trigify io mcp (#5612) by @hassan254-prog
- New free accounts default to lambda runtime for syncs (#5599) by @TBonnin
- *(integrations)* Add support for provenexpert (#5545) by @alex-onepage
- *(integrations)* Add support for webinarjam (#5514) by @alex-onepage
- *(webhooks)* Add webhook support for ms client credentials (#5602) by @hassan254-prog

### Changed

- Add gmail webhooks documentation (#5610) by @agusayerza
- Enable records autodelete (#5616) by @TBonnin
- *(plans)* Nan 4966 enable sync variants and fast syncing for all accounts (#5608) by @rbwest
- Drop plan has_sync_variants (#5609) by @TBonnin
- Google Calendar webhook setup (#5620) by @rbwest

### Fixed

- *(auth)* Restore self-close fallback in OAuth callback popup (#5452 regression) (#5618) by @agusayerza
- Hash emails on connection config for gmail and google calendar (#5622) by @agusayerza
- *(lambda)* Support large payloads in Lambda (#5601) by @rossmcewan

## [v0.69.43] - 2026-03-11

### Fixed

- *(webapp)* Long wait time after Sign in (#5592) by @kaposke
- *(webapp)* SignIn autoComplete (#5598) by @kaposke
- Build lambda on arm64 github runner (#5597) by @TBonnin
- *(sdk)* Add checkpoint methods to mock classes (#5603) by @marcindobry

## [v0.69.42] - 2026-03-10

### Added

- Resume sync immediately when interrupted gracefully (#5591) by @TBonnin

### Fixed

- *(docs)* Replace while loop with nango.paginate in checkpoints doc (#5587) by @TBonnin
- *(runner)* Correct env var name for conflict resolution mode (#5593) by @rossmcewan
- *(runner)* Pass redis url (#5595) by @rossmcewan
- *(runner-lambda)* Return checkpoints (#5589) by @TBonnin
- *(cli)* Ignore axios default urlencoded Content-Type in unified mocks (#5590) by @marcindobry

## [v0.69.41] - 2026-03-09

### Added

- *(integrations)* Migrate asana-mcp to v2 (#5547) by @hassan254-prog
- *(webhooks)* Add na, eu, au to trusted ConnectWise PSA subdomains (#5557) by @mayankj
- *(integrations)* Add support for axiom (#5558) by @hassan254-prog
- *(webhooks)* Add support for ms teams bot webhooks (#5560) by @hassan254-prog
- *(runner-sdk)* Add execution lifecycle with interrupt and kill timeouts (#5555) by @TBonnin
- *(server)* Support flow-level json-schema (#5561) by @kaposke
- *(integrations)* Add support for supabase mcp (#5569) by @hassan254-prog
- *(integrations)* Add support for circleback mcp (#5571) by @hassan254-prog
- *(integrations)* Add support for amplitude mcp (#5568) by @hassan254-prog
- Expose function checkpoints (from/to) in Nango logs (#5565) by @TBonnin
- *(orch)* Allow overriding next execution when completing a task (#5566) by @TBonnin
- *(integrations)* Add support for quentn (#5470) by @alex-onepage
- *(migrations)* Increase `oauth_client_id` size limit (#5573) by @hassan254-prog
- *(providers)* Allow for interpolation of hostnames for dayforce (#5539) by @hassan254-prog
- *(integrations)* Add support for klicktipp (#5473) by @alex-onepage
- *(db)* Migrate Slack connection IDs from env name to env id (#5564) by @pfreixes
- *(webapp)* Redesign auth pages (#5518) by @kaposke
- *(integrations)* Add support for cleverreach (#5480) by @alex-onepage
- *(integrations)* Add support for mailjet (#5583) by @alex-onepage
- *(fleet)* Add support for runner replicas (#5579) by @TBonnin

### Changed

- Reposition intro + update API count to 700+ (#5562) by @bastienbeurier
- Changelog and Dev update for February 2026 (#5556) by @SapneshNaik
- Update README.md (#5574) by @bastienbeurier
- *(slack)* Remove legacy name-based connection ID fallback (#5586) by @pfreixes

### Fixed

- *(proxy)* Properly send error responses (#5551) by @hassan254-prog
- *(vulns)* Npm audit fix and some upgrades (#5563) by @rossmcewan
- *(deps)* Upgrades and vuln fixes (#5570) by @rossmcewan
- *(providers)* Fix supabase apikey interpolation (#5575) by @hassan254-prog
- *(orchestrator)* Enforce group max concurrency when dequeuing with wildcard pattern (#5578) by @TBonnin
- *(slack)* Use environment id for slack connection id with legacy fallback (#5559) by @pfreixes
- *(runner)* Distributed conflict tracking (#5580) by @rossmcewan
- *(cli)* Restore pagination logging after dryrun (#5588) by @agusayerza

## [v0.69.40] - 2026-03-03

### Added

- *(lambda)* Add lambda destination for failures (#5503) by @rossmcewan
- Make track deletes work across execution (#5517) by @TBonnin

### Changed

- Add Share Connect link docs (#5549) by @agusayerza

### Fixed

- *(runner-sdk)* TriggerSync to support new opts param (#5550) by @TBonnin

## [v0.69.39] - 2026-03-02

### Added

- *(integrations)* Add support for granola-mcp (#5511) by @hassan254-prog
- *(integrations)* Add support for ukg pro hcm client credentials (#5523) by @hassan254-prog
- *(webapp)* Redesign connection page (#5438) by @kaposke
- *(webapp)* Redesign toasts (#5498) by @kaposke
- *(integrations)* Add support for google forms (#5528) by @hassan254-prog
- *(integrations)* Add support for Google BigQuery (#5529) by @hassan254-prog
- *(integrations)* Add support for gamma (#5530) by @hassan254-prog
- *(integrations)* Add support for mercury (#5532) by @hassan254-prog
- *(integrations)* Add support for heygen (#5533) by @hassan254-prog

### Changed

- *(runner)* Expose error.cause in http client (#5513) by @TBonnin
- Migrate builder-io docs (#5501) by @hassan254-prog
- Update version in manifest by @actions-user
- Migrate salesforce docs to use eca instead of connected apps (#5507) by @hassan254-prog
- Move slack user tokens docs to a separate docs section (#5534) by @hassan254-prog
- Update version in manifest by @actions-user
- Improve CLI dependency management guidance for CI and monorepos (#5524) by @agusayerza
- Removed unused docs pages (#5548) by @bastienbeurier
- CON-6/backfill-product-updates - October, November, December 25 and January 26 (#5520) by @SapneshNaik

### Fixed

- *(server)* Early exit on failing refresh token connections (#5505) by @agusayerza
- *(docker)* Upgrade npm version and fix vulns (#5522) by @rossmcewan
- *(webapp)* Integrations cache invalidation (#5496) by @kaposke
- *(lambda)* Better logging and error message (#5525) by @rossmcewan
- *(integrations)* Okta-cc connect guide, hide client_secret in Connect UI (#5526) by @agusayerza
- *(webapp)* Support JWT privateKey as pem string on connection page (#5537) by @hassan254-prog
- *(runner)* Use undici default agent in http client (#5515) by @TBonnin
- *(server)* Set qs array limit to 100 (#5543) by @hassan254-prog
- *(webapp)* Overflowing models cause sync table to be scrollable (#5542) by @kaposke
- *(webapp)* Invalidate flows when toggling function (#5541) by @kaposke
- *(cli)* Smart filtering in dryrun interactive mode (#5519) by @agusayerza

## [v0.69.38] - 2026-02-24

### Added

- *(metrics)* Add function runtime to function executions metric (#5466) by @rossmcewan
- *(integrations)* Add support for ms teams bot (#5463) by @hassan254-prog
- *(integrations)* Add support for tally (#5486) by @hassan254-prog
- *(OAuth)* Add more context to errors during exchange code for token (#5485) by @hassan254-prog
- *(integrations)* Add support for hubspot mcp (#5477) by @hassan254-prog
- *(integrations)* Add subdomain interpolation for timify (#5492) by @hassan254-prog
- *(webapp)* Change font to geist (#5497) by @kaposke
- *(integrations)* Add support for salesmsg (#5490) by @hassan254-prog
- *(integrations)* Okta-cc support (#5482) by @agusayerza
- *(cli)* Add --checkpoint option to dryrun command (#5440) by @TBonnin

### Changed

- *(deps)* Upgrade deps (#5484) by @rossmcewan
- Oauth callback session validation (#5493) by @hassan254-prog

### Fixed

- Pro-rated charging of base fee (#5479) by @kaposke
- *(oauth)* Validate state session ID in Oauth2 callback (#5366) by @thw-nango
- *(webapp)* Env-agnostic routes (#5481) by @kaposke
- Set cookies to custom and mcp_oauth2 redirect (#5488) by @hassan254-prog
- *(server)* Set state cookie sameSite for cross-site redirects callbacks to nango (#5491) by @hassan254-prog
- *(validations)* Fix api key validations (#5495) by @hassan254-prog
- *(errors)* Error parsing was broken (#5499) by @rossmcewan
- *(lambda)* Enable lambda for webhooks for new accounts (#5502) by @rossmcewan
- *(cli)* NAN-4702: improve package manager support (#5504) by @agusayerza
- *(providers)* Fix timify refresh token (#5508) by @hassan254-prog
- *(timify)* Use the correct param for refreshing tokens (#5509) by @hassan254-prog
- *(github)* Race condition in npm publish action (#5510) by @agusayerza

## [v0.69.36] - 2026-02-18

### Added

- Add checkpoints guide and migration guide (#5458) by @bastienbeurier
- *(integrations)* Add support for fullenrich (#5464) by @hassan254-prog
- *(integrations)* Add support for printful (#5465) by @hassan254-prog
- *(webapp)* Add more context to error messages during OAuth (#5452) by @hassan254-prog
- *(integrations)* Add support for timify (#5471) by @hassan254-prog

### Changed

- Document new agent skills (#5468) by @marcindobry

### Fixed

- *(deploy)* Set cache-control for index.html for replit (#5459) by @rossmcewan
- *(kubernetes)* Request is set to node values, limit is multiplied (#5269) by @rossmcewan
- *(webapp)* Fix 404 after login when default env is missing (#5469) by @hassan254-prog
- *(onboarding)* Only redirect to onboarding page if user is new (#5474) by @hassan254-prog
- *(cli)* Fix hash calculation in unified mocks when pagination took place (#5467) by @marcindobry

## [v0.69.35] - 2026-02-16

### Added

- *(webapp)* New referral screen (#5426) by @agusayerza

### Fixed

- Bump axios to 1.13.5 (#5462) by @agusayerza

## [v0.69.34] - 2026-02-16

### Added

- *(integrations)* Add support for attention (#5442) by @hassan254-prog
- *(integrations)* Add support for ordinal (#5444) by @hassan254-prog
- Add ninjaone-rmm-oauth2 provider for Authorization Code flow (#5429) by @kmalkan
- *(integrations)* Add support for glyphic (#5456) by @hassan254-prog
- Add partial index (pruned_at IS NULL) to records table (#5457) by @TBonnin
- *(webapp)* Move env-agnostic routes (#5371) by @kaposke
- *(cli)* Add --no-dependency-update flag to skip automatic dependency management (#5460) by @agusayerza

### Changed

- Records Cache implementation guide (#5433) by @bastienbeurier
- Deprecate sync type (#5312) by @TBonnin
- Documentation update (#5453) by @agusayerza

### Fixed

- Replace TRPCClientError with more user-friendly msg (#5347) by @TBonnin
- *(autodelete)* Non-existing sync should be considered stale (#5446) by @TBonnin
- *(autoprune)* Records for deleted connections were not pruned (#5445) by @TBonnin
- Upgrade body-parser package (#5451) by @TBonnin
- Upgrade undici package (#5450) by @TBonnin
- Upgrade lodash (#5449) by @TBonnin
- Upgrade @modelcontextprotocol/sdk package (#5448) by @TBonnin
- *(cli)* Fix nango generate:tests to work with the unified mocks (#5443) by @marcindobry
- Update axios to v1.13.5 (#5447) by @TBonnin
- *(cli)* Migration not generating request and hash (#5461) by @agusayerza

## [v0.69.33] - 2026-02-12

### Added

- *(share-link)* Create shareable Connect UI links (#5344) by @agusayerza
- Add checkpoint to sync status response (#5439) by @TBonnin

### Changed

- Update version in manifest by @actions-user
- Add deprecation warning to nango.yaml ref (#5441) by @bastienbeurier
- Replace incremental/full sync concepts with checkpoints (#5431) by @TBonnin

### Fixed

- *(providers)* Allow 10-19 digit QuickBooks realmId (#5428) by @kaigritun

## [v0.69.32] - 2026-02-11

### Added

- *(provider)* Add support for cloudflare (#5253) by @flyck
- *(integrations)* Add support for maximizer (#5402) by @hassan254-prog
- *(integrations)* Add support for nyne ai (#5417) by @hassan254-prog
- *(integrations)* Add support for fiber ai (#5418) by @hassan254-prog
- *(integrations)* Add support for candis (#5420) by @hassan254-prog
- *(integrations)* Add support for cloudtalk (#5419) by @hassan254-prog
- Add checkpoint support to functions-sdk (#5398) by @TBonnin
- *(webapp)* Trigger sync UI tweaks (#5425) by @TBonnin
- Update trigger sync to support new opts {reset, emptyCache} param (#5427) by @TBonnin
- *(integrations)* Add support for resend (#5422) by @hassan254-prog

### Changed

- Fix package-lock.json (#5421) by @agusayerza
- Update docs with connection tags feature (#5397) by @marcindobry
- Remove records autopruning dryrun (#5413) by @TBonnin
- Add MCP server URL to docs (#5424) by @bastienbeurier
- Migrate zapier docs (#5423) by @hassan254-prog
- Fix release github action breaking package-lock.json (#5435) by @agusayerza

### Fixed

- *(reconnection)* Clear auth error on connection creation (#5430) by @hassan254-prog

## [v0.69.31] - 2026-02-10

### Added

- *(tags)* Add backfill script/migration for end user tags -> connection tags (#5342) by @marcindobry
- Add has_records_autopruning to plans table (#5388) by @TBonnin
- Do not autoprune records if plan.has_records_autopruning is false (#5390) by @TBonnin
- *(integrations)* Add support for cal.com OAuth (#5394) by @hassan254-prog
- *(integrations)* Add support for researchdesk (#5395) by @hassan254-prog
- *(pre-provisioned)* Pick the latest credential for shared providers with multiple entries (#5389) by @hassan254-prog
- Migration to remove the unique name constraint from `providers_shared` (#5387) by @hassan254-prog
- *(integrations)* Add support for granola (#5401) by @hassan254-prog
- *(integrations)* Add support for salesforce(jwt) (#5383) by @hassan254-prog
- *(integrations)* Add support for ConnectWise RMM (#5406) by @mayankj
- *(node-sdk)* Fix connections tag filtering in node sdk to work with new tags (#5396) by @marcindobry
- *(connection tags)* Make end_user optional when tags are present (#5393) by @marcindobry

### Changed

- Migrate squareup docs (#5368) by @hassan254-prog
- Fix rate limit number in docs (#5405) by @marcindobry
- Fix env settings responsiveness (#5403) by @marcindobry
- Fix env settings responsiveness (#5403) by @marcindobry

### Fixed

- Fix master (#5386) by @agusayerza
- *(providers)* Fix ironclad authorization url (#5392) by @hassan254-prog
- Fix create shared credentials (#5404) by @hassan254-prog
- *(persist)* Set qs array limit to 100 (#5412) by @TBonnin
- *(providers)* Fix posthog `subdomain` pattern (#5409) by @hassan254-prog

## [v0.69.30] - 2026-02-04

### Changed

- *(5369)* Unpin npm version again, because our merge checks depend on a recent npm version (#5378) by @thw-nango
- *(webhooks)* Stop using env.secret_key in webhooks/syncs/actions (#5361) by @thw-nango
- Fix secretService imports (#5381) by @agusayerza

### Fixed

- *(server)* Filter connections with errors before paginating (#5373) by @kaposke
- Fix `getConnection` parameters (#5374) by @kaposke
- *(cli)* Disable ora spinner in non-interactive environments (#5376) by @agusayerza

## [v0.69.29] - 2026-02-03

### Added

- *(runner)* Add checkpoints function to persist client (#5363) by @TBonnin
- *(jobs)* Broadcast task cancellation to all active runners (#5322) by @agusayerza

### Changed

- Update package-lock (#5367) by @hassan254-prog
- *(runner)* Consolidate persist client logic (#5362) by @TBonnin

### Fixed

- *(webapp)* Fix crash on integrations functions tab when flows have empty endpoints (#5359) by @hassan254-prog
- *(server)* Handle attempts to change to the same plan (#5370) by @kaposke
- *(package.json)* Pin npm version to 10.9.4 (#5369) by @thw-nango
- *(webapp)* Filtering connections by integrations (#5372) by @kaposke
- *(cli)* NAN-4700: Pipe the getConnection parameters on the CLI SDK (#5375) by @agusayerza

## [v0.69.28] - 2026-02-03

### Added

- *(integrations)* Add support for demodesk (#5327) by @hassan254-prog
- *(integrations)* Add support for nocrm (#5325) by @hassan254-prog
- *(server)* Increase `listConnections` limit (#5334) by @kaposke
- *(integrations)* Add support for workos (#5324) by @hassan254-prog
- *(server)* Increase the max value length of tags (#5333) by @marcindobry
- *(multi-api-secret)* [BIG] Deprecate environment's secret_key. (#5314) by @thw-nango
- *(integrations)* Add support for bird (#5328) by @hassan254-prog
- *(integrations)* Add support for domo (#5345) by @hassan254-prog
- *(multi-api-secret)* [BIG] Deprecate environment's secret_key. (#5350) by @thw-nango
- *(integrations)* Add support for microsoft planner (#5289) by @digggy
- *(integrations)* Add support for sellercloud (#5242) by @hassan254-prog
- *(ui)* Use tags for email and display_name in AvatarOrganization (#5343) by @marcindobry
- *(integrations)* Add Upsales API integration (#5112)
- *(persist)* Adds checkpoint endpoints to the persist (#5335) by @TBonnin
- *(tags)* Match the validation of end_user tags to new tags (#5341) by @marcindobry
- *(docs)* Add docs for records retention policies (#5217) by @TBonnin
- Add test for `POST /connection` oauth2 with `config_override` (#5346) by @kaposke
- *(webapp)* Redesign connections list (#5336) by @kaposke

### Changed

- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/1b4cf22490f36551a932c65b8a3f4e524280f50c by Kellen Bolger by @github-actions[bot]
- Feat(multi-api-secret): [BIG] Deprecate environment's secret_key. (#5339) by @thw-nango
- *(deps)* Bump lodash from 4.17.21 to 4.17.23 in /scripts/one-off/backfill-orb-subscription-dates (#5304) by @dependabot[bot]
- *(deps)* Bump lodash from 4.17.21 to 4.17.23 in /scripts/one-off/records-migration (#5287) by @dependabot[bot]
- *(deps)* Bump fast-xml-parser from 4.5.0 to 5.3.4 in /packages/shared (#5348) by @dependabot[bot]
- *(api-secrets)* Stop using env.secret_key in tests, use secret instead (#5354) by @thw-nango
- Imrpove the security docs page (#5352) by @bastienbeurier
- Update react-router versions to address vulnerability (#5353) by @marcindobry
- Update README.md (#5364) by @bastienbeurier
- Update demo link (#5365) by @rguldener

### Fixed

- *(main)* Npm i (#5330) by @thw-nango
- *(tokenrefresh)* Fix token refresh for 3cx (#5332) by @hassan254-prog
- *(tokenRefresh)* Fix token refresh for microsoft admin (#5329) by @hassan254-prog
- *(records)* Flaky integration test. (#5340) by @thw-nango
- Npm audit and install with node22/npm10 (#5337) by @TBonnin
- Revalidate usage on get (#5116) by @kaposke
- *(webhooks)* Decode email address from resource URI (#5358) by @thw-nango
- *(cli)* Accept user args when running the dryrun command (#5356) by @hassan254-prog

## [v0.69.27] - 2026-01-29

### Added

- *(integrations)* Add support for Workday (Refresh Token Auth) (#5313) by @hassan254-prog
- *(checkpoint)* Add checkpoint data model (#5316) by @TBonnin
- *(github-app-oauth)* GitHub app when adding a repo doesnt return correctly (#5283) by @khaliqgant
- Connection and connect session tags (#5274) by @marcindobry

### Changed

- Update version in manifest by @actions-user

### Fixed

- *(plans)* Free plans default to lambda for action runtime (#5319) by @rossmcewan
- *(webapp)* Change nango cli docs link near clone snippet (#5320) by @kaposke

## [v0.69.26] - 2026-01-28

### Added

- *(integrations)* Add support for crisp plugin install (#5083) by @hassan254-prog
- *(cli)* Add interactive prompts for commands (#5170) by @agusayerza
- Add top level model description to mcp json schema (#5236) by @kaposke
- *(providers)* Add Wise API Key integration (#5142) by @arsalazarjr
- *(providers)* Allow `hostname` interpolation for salesforce (#5238) by @hassan254-prog
- *(integrations)* Add support for atlassian service account (#5237) by @hassan254-prog
- *(providers)* Add correct authorization_params for monday (#5222) by @hassan254-prog
- *(docs)* Add allowlist documentation (#5256) by @rossmcewan
- *(integrations)* Add support for modmed (#5251) by @hassan254-prog
- *(integrations)* Add support for greenhouse harvest v3 (#5257) by @hassan254-prog
- *(server)* Accept auth settings in postIntegrations (#5199) by @kaposke
- *(cli)* Fetch environments dynamically from server (#5250) by @agusayerza
- *(cli)* Add nango clone command (#5240) by @marcindobry
- *(integrations)* Add support for oomnitza (#5266) by @hassan254-prog
- *(lambda)* Lambda runtime for function execution (#4998) by @rossmcewan
- *(npm)* Trusted publishing (#5160) by @khaliqgant
- *(integrations)* Add support for perdoo (#5255) by @digggy
- *(webapp)* Add breadcrumbs (#5278) by @kaposke
- *(multi-api-secret)* Create api_secrets table with 1:N relation to environments. (#5271) by @thw-nango
- *(webapp)* Add searchbar to integrations list (#5265) by @kaposke
- *(integrations)* Add support for juniper mist (#5288) by @hassan254-prog
- *(integrations)* Add support for reapit (#5244) by @hassan254-prog
- *(integrations)* Add support for google-meet (#5246) by @hassan254-prog
- *(integrations)* Add support for schwab (#5249) by @hassan254-prog
- *(interations)* Add support for meta marketing api (#5248) by @hassan254-prog
- *(integrations)* Add support for procore (#5245) by @hassan254-prog
- *(integrations)* Add support for mollie (#5247) by @hassan254-prog
- *(webapp)* Create integration forms (#5263) by @kaposke
- *(docs)* Action generation documentation (#5107) by @khaliqgant
- *(integrations)* Allow for refresh_token override for workday (#5295) by @hassan254-prog
- Add new tags columns to connect and connect sessions (#5297) by @marcindobry
- *(cli)* Unified mock format and migration support (#5183) by @agusayerza
- *(webapp)* Add hash navigation to env settings (#5302) by @kaposke
- *(connect-ui)* Mobile friendly (#5300) by @kaposke
- *(webapp)* Add `nango clone` snippet to template funcitons (#5311) by @kaposke
- *(webapp)* Hide breadcrumb when single (#5310) by @kaposke
- *(integrations)* Add support for Canvas LMS (#5307) by @hassan254-prog
- *(integrations)* Deprecate subdomain in favor of bundleAlias for freshsales (#5299) by @hassan254-prog
- *(integrations)* Add support for ecu360 (production) (#5309) by @hassan254-prog
- *(webapp)* Advanced settings for Create Connection screen (#5284) by @agusayerza
- *(npm-publish)* Add missing repo info (#5317) by @khaliqgant

### Changed

- Update nvmrc to 22.21.1 to match what we deploy with (#5185) by @rossmcewan
- Add CI/CD implementation guide (#5184) by @agusayerza
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/204e7e7c0a378d3d4d0df27ecd7eb35dbcb59fbc by Khaliq by @github-actions[bot]
- Update version in manifest by @actions-user
- Update docs to note that `NANGO_ENCRYPTION_KEY`  is required for connect ui (#5223) by @hassan254-prog
- Replace xmldom with @xmldom/xmldom (#5279) by @hassan254-prog
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/6f4108730f457153270aaca30cbb04322d9927aa by Khaliq by @github-actions[bot]
- Migrate highlevel docs (#5262) by @hassan254-prog
- Migrate brex docs (#5273) by @hassan254-prog
- Update 500+ APIs to 600+ in Readme (#5292) by @rguldener
- Update the docs around integration templates (#5280) by @marcindobry
- Update version in manifest by @actions-user
- Migrate workday oauth docs (#5298) by @hassan254-prog
- Revamp docs (#5308) by @bastienbeurier

### Fixed

- *(providers)* Use correct header for rootly verification (#5239) by @hassan254-prog
- Attempt at fixing privatekeys flacky test (#5215) by @TBonnin
- *(webflow)* More careful handling (#5210) by @khaliqgant
- *(managed-release)* Manually fix managed manifest (#5260) by @rossmcewan
- *(managed-release)* Tag commit with image tag (#5258) by @rossmcewan
- *(server)* Fix constraints around large environment variables (#5259) by @marcindobry
- *(env-service)* Remove duplicate pending_secret_key update. (#5261) by @thw-nango
- *(providers)* Allow for generation of SAML assertions (#5216) by @hassan254-prog
- Bump modelcontextprotocol to 1.25.2 (#5219) by @TBonnin
- *(action-payloads)* Remove allow listed variable (#5268) by @khaliqgant
- *(managed-release)* Fix commit tagging (#5267) by @rossmcewan
- *(providers)* Use correct key names for sap successFactors (#5270) by @hassan254-prog
- *(webapp)* Functions tab loading state (#5275) by @kaposke
- Unknown bearer token should return a 401 (#5276) by @TBonnin
- *(webapp)* Integrations screens feedback (#5281) by @kaposke
- *(audit)* Ran `npm audit fix` (#5290) by @thw-nango
- *(webflow)* Webflow not in draft (#5294) by @khaliqgant
- *(deps)* Undepend from vulnerable `qs` lib version (#5296) by @thw-nango
- Don't allow empty value edits in integration settings (#5293) by @kaposke
- *(webhook)* Fix webhook verification for github-app (#5291) by @hassan254-prog
- *(publish)* Update providers package meta info for trusted publishing (#5315) by @khaliqgant

## [v0.69.22] - 2026-01-13

### Fixed

- Page param for listConnections (#5234) by @TBonnin

## [v0.69.21] - 2026-01-13

### Added

- *(environment settings)* First version of Environment Settings revamp (#5145) by @marcindobry
- *(connect-ui)* Allow override for client id and client secret for OAUTH2 (#5164) by @khaliqgant
- *(microsoft-business-central)* Add .default scope configuration ex… (#5102) by @r13i
- *(webhooks)* Add support for fathom webhook (#5151) by @hassan254-prog
- *(integrations)* Add support for google search console (#5158) by @hassan254-prog
- *(integrations)* Add support for fanvue (#5157) by @hassan254-prog
- *(integrations)* Add support for veeva vault (#5156) by @hassan254-prog
- *(providers)* Add amazon selling partner `redirect_uri_metadata` config (#5172) by @hassan254-prog
- *(integrations)* Add support for oracle cloud identity (#5155) by @hassan254-prog
- *(security)* Security docs (#5179) by @khaliqgant
- *(webapp)* New components & pre-requisites for integration page redesign (#5177) by @kaposke
- *(integrations)* Add support for slab (#5165) by @hassan254-prog
- *(docs-migration)* Second iteration of docs migration (#5056) by @khaliqgant
- *(webapp)* Redesign integrations page (#5176) by @kaposke
- *(providers)* Add support for wiseagent (#5180) by @hassan254-prog
- *(providers)* Add support for cloudbeds (#5181) by @hassan254-prog
- *(integration)* Add nerdio support (#5189) by @gonzalde97
- *(webapp)* Integrations screen feedback (#5196) by @kaposke
- *(integration)* Add support for 8x8 (#5195) by @gonzalde97
- Pipe zod descriptions to json-schema (#5208) by @kaposke
- *(persist)* Add records auto-pruning (#5198) by @TBonnin
- *(persist)* Automatic deletion of records when sync hasn't run recently (#5209) by @TBonnin
- *(integrations)* Add support for looker (#5211) by @hassan254-prog
- *(integrations)* Add support for stripe api key (#5202) by @hassan254-prog
- *(integration)* Add support for 3cx (#5197) by @gonzalde97
- *(integrations)* Add ServiceNow OAuth2 Client Credentials (#5193) by @0x4rm4nd
- *(provider)* Add support for pylon (#5224) by @hassan254-prog
- *(integrations)* Add support for constant-contact (#5221) by @hassan254-prog
- *(integrations)* Add support for adobe commerce (#5230) by @hassan254-prog
- *(integrations)* Add support for freeagent (#5212) by @hassan254-prog
- *(integrations)* Add support for ecu360 (#5232) by @hassan254-prog
- Add limit optional parameter to list connection endpoint/function (#5233) by @TBonnin

### Changed

- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/839857b259b33ccd6534aaffc947cfc770d15b85 by Agustin Ayerza by @github-actions[bot]
- *(environment settings)* Rename and reorganize environment settings pages and components (#5147) by @marcindobry
- Improve pipedrive docs (#5148) by @hassan254-prog
- *(webapp)* Fix no hover pointer over buttons (#5171) by @marcindobry
- *(client-id)* Update docs (#5182) by @khaliqgant
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/752d208fbf22967295a9c907a14d079e3d221f17 by Khaliq by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/68a4c1134b198c9e2ecc93bff1aad193dffb67fd by Khaliq by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/8e53b9e25b46a01401469d2f140e0255bb7ad0f2 by Khaliq by @github-actions[bot]
- *(environment settings)* Environment settings revamp - minor adjustments (#5173) by @marcindobry
- Announcement sync data retention policies (#5194) by @bastienbeurier
- Improve confluence docs  (#5049) by @hassan254-prog
- *(deps-dev)* Bump zx from 8.7.1 to 8.8.5 in /scripts (#5050) by @dependabot[bot]
- *(deps)* Bump qs from 6.11.2 to 6.14.1 in /packages/shared (#5186) by @dependabot[bot]
- Update version in manifest by @actions-user
- *(listConnextion)* Optimize query early filtering/limiting + index (#5229) by @TBonnin

### Fixed

- *(docs)* Clarify Nango doesn't export otlp logs (#5166) by @TBonnin
- *(runner)* Upgrade trpc version to resolve vulnerability (#5167) by @rossmcewan
- *(mcp)* Filter disabled actions (#5168) by @kaposke
- *(webhooks)* Use local server in tests (#5163) by @TBonnin
- FixedSizedMap utilt (#5162) by @TBonnin
- *(proxy)* Preserve BigInt precision in JSON responses (#5169) by @TBonnin
- *(webapp)* Fix slack logo (#5174) by @hassan254-prog
- *(scopes)* Allow spaces in scopes (#5178) by @khaliqgant
- Do not await slack when handling function success (#5175) by @TBonnin
- *(docs)* Correct typo in action implementation guide (#5183) (#5191) by @ptrtht
- *(providers)* Allow dynamic interpolation of `base_url` for amplitude (#5187) by @hassan254-prog
- *(webflow)* Fix check on webhflow sync (#5192) by @khaliqgant
- *(proxy)* Proxy JSON validation from remote (#5188) by @thw-nango
- Scopes deletion logic (#5190) by @kaposke
- *(docs-snippet)* Fix docs snippet to look at both locations (#5204) by @khaliqgant
- *(logs)* Allow year to be set as well (#5206) by @khaliqgant
- *(webflow)* Fix docs paths to recognized migrated ones (#5201) by @khaliqgant
- *(proxy)* Disable JSON validation entirely (#5200) by @thw-nango
- *(webapp)* Fix missing Save button in Connect UI (#5213) by @marcindobry
- Remove always null this.win.modal.window check in auth flows. (#5025) by @ej-sanmartin
- *(persist)* Trace tag (#5214) by @TBonnin
- *(auth)* Correct token refresh for providers using providerClient (#5205) by @hassan254-prog
- *(listConnections)* Don't return connection metadata unless requested (#5218) by @TBonnin
- *(trace)* Fix wrongly copy-pasted trace span name. (#5226) by @thw-nango
- Revert "fix(listConnections): don't return connection metadata unless requested (#5218)" (#5228) by @TBonnin
- Only create index if not exists (#5231) by @TBonnin
- *(providers)* Fix token refresh for instagram (#5220) by @hassan254-prog

## [v0.69.19] - 2025-12-16

### Added

- *(providers-logo)* Add logo_url (#5154) by @khaliqgant
- *(records)* Add pruned_at column to records table (#5152) by @TBonnin
- Add docs for records pruning feature (#5159) by @TBonnin

### Changed

- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/bad174fa1f79a614b3c992b6551abb1f23d3c6e3 by Khaliq by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/abbf6b3a7a1b889df8dd45153445533f88188134 by Khaliq by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/f0b7ef33849d967fb6e224d698f8e8bb98900911 by Khaliq by @github-actions[bot]

## [v0.69.18] - 2025-12-15

### Added

- *(deploy)* Add deploy for replit (#5137) by @rossmcewan
- *(integrations)* Add support for sophos-central (#5111) by @hassan254-prog
- *(integrations)* Add support for fathom oauth (#5140) by @hassan254-prog
- *(integrations)* Add support for conductorone (#5136) by @hassan254-prog
- *(webhooks)* Add webhook verification for calendly webhooks (#5138) by @hassan254-prog
- *(integrations)* Add support for firstbase (#5135) by @hassan254-prog
- *(integrations)* Add support for onlogist (#5125) by @hassan254-prog
- *(integrations)* Add support for lumos (#5131) by @hassan254-prog
- *(integrations)* Add support for torii (#5132) by @hassan254-prog
- *(integrations)* Add support for justworks (#5133) by @hassan254-prog

### Changed

- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/3c264c5cb838145a92f3a80fd71d98602b87a74a by Khaliq by @github-actions[bot]

### Fixed

- *(records)* Remove sync_id from mark_previous_generation_as_deleted index (#5144) by @TBonnin
- Cache zod schema when possible (#5143) by @TBonnin
- *(auth)* Allow/disallow regular signup based on environment variable (#5149) by @rossmcewan
- *(cli)* Don't generate for sync if an action is passed in (#5150) by @khaliqgant

## [v0.69.17] - 2025-12-12

### Added

- Add /DELETE records endpoint (#5128) by @TBonnin

### Fixed

- *(mcp-generic)* Metadata discovery (#5129) by @omar-inkeep
- *(cli-generate-tests)* Filtering follow up (#5141) by @khaliqgant

## [v0.69.16] - 2025-12-11

### Added

- *(records)* Add support for hard/soft delete to deleteRecords (#5123) by @TBonnin
- *(generate:tests)* By sync or action name and output tests that were updated (#5126) by @khaliqgant

### Changed

- Manually fixing the managed-manifest - commit failed in workflow (#5127) by @rossmcewan
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/0c9611de5d0964e5d9c748ef688f3e3720c9e00a by Khaliq by @github-actions[bot]
- Update version in manifest by @actions-user
- Clarify CLI auth env variables (#5121) by @mintlify[bot]

### Fixed

- Override of glob package to not use vulnerable versions (#5130) by @rossmcewan
- Npm also carries the vulnerable glob version (#5134) by @rossmcewan

## [v0.69.15] - 2025-12-10

### Added

- Usage charts (#5040) by @kaposke
- *(integrations)* Add support for rocketlane (#5048) by @hassan254-prog
- *(webapp)* Minor transition polish (#5053) by @kaposke
- *(webhooks)* Add support for sellsy webhooks (#5054) by @hassan254-prog
- *(webapp)* Warning for legacy plans in usage (#5060) by @kaposke
- *(integrations)* Add Zendesk Sell provider (#5039) by @nickmaxwell10
- *(integrations)* Add support for practicefusion (#5057) by @hassan254-prog
- *(integrations)* Add support for fellow (#5063) by @hassan254-prog
- *(connect-session)* Add in end user for mcp generic (#5073) by @khaliqgant
- *(webhooks)* Add circuit breaker (#5061) by @TBonnin
- *(webapp)* Redesign integrations list (#5067) by @kaposke
- *(webapp)* Redesign integrations catalog (#5075) by @kaposke
- *(webapp)* (proposal) improve fuzzy search in integrations catalog (#5076) by @kaposke
- *(providers)* Add correct refresh params for bamboohr OAuth (#5072) by @hassan254-prog
- *(integrations)* Add support for paylocity-nextgen (#5069) by @hassan254-prog
- *(integrations)* Add support for bettercontact (#5086) by @hassan254-prog
- *(integrations)* Add support for availity (#5070) by @hassan254-prog
- *(webhooks)* Add X-Nango-Hmac-Sha256 header to webhook requests (#5093) by @marcindobry
- *(integrations)* Add support for grist (#5087) by @hassan254-prog
- *(integrations)* Add support for drata (#5091) by @hassan254-prog
- *(integrations)* Add support for vanta (#5092) by @hassan254-prog
- *(integrations)* Add support for recall.ai (#5095) by @hassan254-prog
- *(webhooks)* Add new webhook verification utility based on the new secure header X-Nango-Hmac-Sha256 (#5097) by @marcindobry
- *(webhooks)* Update docs around the new webhook verification header (#5101) by @marcindobry
- *(post-connection)* Add zoho post connection script (#5068) by @hassan254-prog
- *(server)* Single provider endpoint (#5099) by @kaposke
- *(proxy)* Add authentication header for `OAuth1.0` (#5109) by @hassan254-prog
- *(runners)* Add `OAuth1` auth headers to runners (#5118) by @hassan254-prog
- *(runners)* Pass OAuth credentials via NangoProps instead of making an API call (#5120) by @hassan254-prog
- *(webhook)* Add endUserEmail (#5085) by @khaliqgant
- *(integrations)* Add support for sap s/4hana (#4943) by @hassan254-prog
- *(records)* Add cursor-based deletion to deleteRecords (#5117) by @TBonnin

### Changed

- Add tool calling implementation guides for 4 providers (#5046) by @bastienbeurier
- Document Nango webhook retries and timeouts (#5066) by @bastienbeurier
- *(api)* Retrieve DEFAULT_RATE_LIMIT_PER_MIN using zod (#5077) by @marcindobry
- Combine getPlan with getAccountContext (#5079) by @TBonnin
- *(records)* Use tuple comparisons for cursor pagination (#5098) by @TBonnin
- *(runner-sdk)* Remove records validation (#5082) by @TBonnin
- Upgrade dependencies that use jws to patch security vulnerability (#5106) by @marcindobry
- Records partition tracing (#5096) by @TBonnin
- *(records)* SyncId not necessary to delete records (#5103) by @TBonnin
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/6c9d3e5215dcd0259b1b4f0675b3379e5ab47753 by Khaliq by @github-actions[bot]
- Update version in manifest by @actions-user
- *(records)* Centralize count management with incrCount helper (#5114) by @TBonnin

### Fixed

- *(docs)* Doc restructure batch 10 (#5037) by @khaliqgant
- *(webapp)* ProfileDropdown font (#5051) by @kaposke
- *(webapp)* Chart improvements (#5052) by @kaposke
- *(providers)* Remove scope param in `drchrono` if its empty (#5055) by @hassan254-prog
- Getting Started typo (#5058) by @mintlify[bot]
- *(metering)* Type mismatch concatenating strings instead of adding numbers (#5062) by @rossmcewan
- *(docker)* Upgrade nodejs to 22.21 from 22.17 (#5021) by @rossmcewan
- *(connect-ui)* Pass oauth2 connection config defaults (#5064) by @hassan254-prog
- *(webapp)* Force UTC timezone in usage page (#5065) by @kaposke
- Nango watermark can't be turned off in self hosted (#5042) by @ej-sanmartin
- *(runners)* Keep track of pending actions (#5038) by @TBonnin
- *(webhook)* Fix sellsy webhook eventType mapping (#5074) by @hassan254-prog
- Account activation toasts (#5078) by @kaposke
- *(webapp)* Profile dropdown alignment and open state (#5088) by @kaposke
- *(server)* Coalesce concurrent token refresh requests (#5090) by @TBonnin
- Stop rate limiting orb webhooks (#5108) by @marcindobry
- Remove mention of runtime records validation in prod (#5113) by @TBonnin
- *(cli)* Ensure dynamic imports work across all platforms (#5089) by @hassan254-prog
- NAN-4493: Wrap create account DB write with transaction (#5115) by @agusayerza
- Upgrade mcp sdk (#5104) by @rossmcewan
- *(runners)* Use https call instead of a direct db call (#5119) by @hassan254-prog
- Upgrade js-yaml in nango-yaml (#5084) by @radko93
- *(two_step)* Enrich logs with provider specific error logs (#5105) by @hassan254-prog
- *(connectUI)* Allow integrations_config_defaults to flow through (#5124) by @khaliqgant

## [v0.69.14] - 2025-11-21

### Added

- *(webhooks)* Add support for google calendar webhooks (#4994) by @hassan254-prog
- *(integrations)* Add support for crisp (#5002) by @hassan254-prog
- *(webhooks)* Add support for pagerduty webhooks (#4940) by @hassan254-prog
- *(docs)* Add diagnostics info (#5003) by @khaliqgant
- *(integrations)* Add support for valley (#4995) by @hassan254-prog
- *(server)* Cumulative usage metrics (#5020) by @kaposke
- *(integration)* Add mimecast support (#5019) by @gonzalde97
- *(providers)* Add pennylane rate limit header to check (#5024) by @hassan254-prog
- *(integrations)* Add support for wiza (#5022) by @hassan254-prog
- *(integrations)* Add support for cursor admin (#5014) by @hassan254-prog
- *(integrations)* Add support for contactout (#5023) by @hassan254-prog
- *(integrations)* Add support for drchrono (#5035) by @hassan254-prog
- *(nango-cli)* Command updates (#5034) by @khaliqgant
- *(docs)* Add initial restructure integrations (#4982) by @khaliqgant
- Map orb usage to local metrics (#5032) by @kaposke

### Changed

- *(webapp)* Use text utilities from figma (#5010) by @kaposke
- Add dimensions to billing events (#5012) by @TBonnin
- Use crypto md5 hashing (#5015) by @TBonnin
- Add Vercel AI SDK implementation guide (#5017) by @bastienbeurier
- Pubsub.publish metrics on failure (#5016) by @TBonnin

### Fixed

- *(proxy)* Resolve issue where authorization headers are getting dropped during redirects (#5009) by @hassan254-prog
- Remove dimensions for records/conn billing events (#5018) by @TBonnin
- Avoid excessive locking when updating connection last_fetched_at (#5026) by @TBonnin
- *(runner)* Reset last idle tracking date whenever track is called (#5036) by @rossmcewan
- *(persist)* Caching zod schemas (#5030) by @TBonnin
- Upgrade glob (#5029) by @TBonnin
- Upgrade vite (#5028) by @TBonnin
- Upgrade js-yaml (#5027) by @TBonnin
- *(webhook)* Use event-type header and minor clean up (#5043) by @khaliqgant

## [v0.69.13] - 2025-11-13

### Added

- *(integrations)* Add support for crowdstrike (#5004) by @hassan254-prog
- *(integrations)* Add support for tiktok personal (#4999) by @hassan254-prog

### Changed

- Add Anthropic SDK implementation guide (#5000) by @bastienbeurier
- Add Mastra example and improve other examples (#5006) by @bastienbeurier

### Fixed

- *(zero-yaml)* Allow type imports (#5008) by @khaliqgant
- Allow webhooks for free plans (#5007) by @kaposke
- *(records)* Smaller batch size for records deletion (#5001) by @TBonnin
- *(cli)* Make showLoggerLevelWarning accessible in NangoSyncCLI (#5013) by @hassan254-prog

## [v0.69.12] - 2025-11-12

### Added

- *(integrations)* Add support for breezy-hr (#4981) by @hassan254-prog
- *(integrations)* Add support for semrush (#4980) by @hassan254-prog
- *(webapp)* Improve number formatting in usage card (#4988) by @kaposke
- Switch getting started to Github (#4983) by @kaposke
- *(dryrun-diagnostics)* Add diagnostics service for dryrun (#4987) by @khaliqgant
- Add missing NANGO_SERVER_URL in env variables for nango-jobs co… (#4966) by @mesaugat

### Changed

- *(billing)* Refactor getUsage (#4973) by @TBonnin
- *(usage)* Cache and throttle all calls to Orb usage endpoint (#4985) by @TBonnin
- *(usage)* Replace rate limiter by queue when throttling (#4989) by @TBonnin

### Fixed

- *(server)* /ready endpoint checks for db connectivity at startup (#4977) by @TBonnin
- *(providers)* Update shopify docs to mention the recommended flow after custom apps deprecation (#4968) by @hassan254-prog
- *(integrations)* Add NinjaOne RMM (#4957) by @jeremydhoon
- *(jobs)* Set correct env vars for dd (#4986) by @rossmcewan
- Remove close button from popup (#4984) by @kaposke
- *(records)* Retrying the entire transaction when deadlock detected in upsert (#4991) by @TBonnin
- *(metering)* Cleanup (#4990) by @TBonnin
- *(listConnections)* Fix param (#4997) by @khaliqgant

## [v0.69.10] - 2025-11-10

### Added

- *(integrations)* Add support for shipstation webhooks and support for v2 (#4956) by @hassan254-prog
- *(integrations)* Add support for Connectwise PSA webhooks (#4950) by @jeremydhoon
- *(integrations)* Add support for leadmagic (#4974) by @hassan254-prog
- *(integrations)* Add support for icypeas (#4971) by @hassan254-prog
- *(integrations)* Add support for prospeo (#4970) by @hassan254-prog
- *(cli)* Add normalized hash fallback for mock file lookup (#4962) by @hassan254-prog
- *(integrations)* Add support for gitlab pat (#4976) by @hassan254-prog

### Changed

- Improve the OpenAI SDK implementation guide + add guide for any LLM provider (#4969) by @bastienbeurier

### Fixed

- *(server)* Include _MS in shutdown delay env var name (#4963) by @rossmcewan
- *(providers)* Fix momentum-io verification by adding mandatory parameters (#4960) by @hassan254-prog
- *(logs)* Allow configurable timeouts for elasticsearch query (#4967) by @rossmcewan
- Create an billing subscription when signup via Google (#4955) by @TBonnin
- Remove DEPRECATED functionLogs runner flag (#4961) by @TBonnin
- *(self-hosted)* Allow env variable to change the deprecation date (#4965) by @khaliqgant
- *(logs)* Global search bar not working consistently (#4972) by @rossmcewan
- *(providers)* Fix zoho recruit domain extension (#4978) by @hassan254-prog
- *(cli)* Make `NangoActionMock` and `NangoSyncMock` implement their base classes (#4945) by @hassan254-prog
- *(runner)* Only label pods when trace or profiling enabled (#4975) by @rossmcewan

## [v0.69.8] - 2025-11-05

### Added

- *(integrations)* Add support for atlassian-government-cloud (#4935) by @hassan254-prog
- *(integrations)* Add statista provider (#4860) by @Diginut-GmbH
- *(providers)* Add a default value for medallia gatewayUrl (#4947) by @hassan254-prog
- *(server)* Add ready endpoint (#4931) by @rossmcewan
- *(fleet)* Add metering and profiling controls to node and overrides (#4948) by @rossmcewan
- *(node-sdk)* Node sdk connection creation detection for agentic flow (#4923) by @khaliqgant
- *(fleet)* Add idle timeout to node config and overrides (#4952) by @rossmcewan
- *(integrations)* Add support for zoho-recruit (#4958) by @hassan254-prog
- *(integrations)* Add support for heyreach (#4951) by @hassan254-prog
- *(runner-sdk)* Add logger level concept (default to warn in cloud) (#4954) by @TBonnin
- *(connect-ui)* Add error event emission to notify parent on auth failures (#4953) by @hassan254-prog
- *(integrations)* Add support for apify (#4930) by @hassan254-prog
- *(agentic-sdk)* WaitForConnection (#4939) by @khaliqgant

### Changed

- Update screenshots to use new connect ui (#4839) by @hassan254-prog

### Fixed

- *(plan)* Xl api_rate_limit_size for growth plan (#4944) by @TBonnin
- *(runner)* Error handling and retry in jobs client (#4927) by @TBonnin
- Remove legacy usage table (#4949) by @TBonnin
- *(integrations)* Add support for Auvik Networks (#4941) by @jeremydhoon
- *(integrations)* Add Passportal integration (#4942) by @jeremydhoon

## [v0.69.7] - 2025-10-31

### Added

- *(integrations)* Add support for onelogin (#4932) by @hassan254-prog

### Changed

- Sample app (#4920) by @hassan254-prog

### Fixed

- *(usage)* Account for deleted connections when revalidating records (#4928) by @TBonnin
- *(deploy)* Ensure we filter on the type (#4937) by @khaliqgant
- Keep feature flag overrides when upgrading (#4934) by @TBonnin
- Record schema compilation caching (#4902) by @TBonnin
- *(deploy-versions)* Dont force version (#4938) by @khaliqgant

## [v0.69.6] - 2025-10-30

### Added

- *(oauth2)* Allow tokenurl interpolation from redirect url metadata (#4804) by @hassan254-prog
- *(webapp)* Redesign UsageCard (#4884) by @kaposke
- *(webhooks)* Add support for shopify-api-key webhooks (#4903) by @hassan254-prog
- *(integrations)* Add support for pennylane-company-api (#4848) by @hassan254-prog
- Add docs about retrieval of sharepoint specific access token (#4835) by @hassan254-prog
- *(integrations)* Add support for aimfox oauth (#4888) by @hassan254-prog
- *(integrations)* Add support for microsoft admin (#4904) by @hassan254-prog
- *(server)* V2 plan definitions (#4906) by @kaposke
- Hide usage for old plans (#4917) by @kaposke
- *(cli-create-command)* New create command for zeroyaml in the cli (#4892) by @khaliqgant
- *(integrations)* Add support for sap fieldglass (#4907) by @hassan254-prog
- *(integrations)* Add support for sap business one (#4911) by @hassan254-prog
- *(integrations)* Add support for momentum-io (#4914) by @hassan254-prog
- *(ui-copy)* Add copy button and allow pasting (#4916) by @khaliqgant
- Add breaking changelog entry about log ingestion (#4933) by @bastienbeurier

### Changed

- *(usage)* Revalidate connections and records usage metrics in cache (#4898) by @TBonnin
- *(usage)* Revalidate billing metrics from orb (#4910) by @TBonnin
- Delete old usage tracking / capping (#4918) by @kaposke
- Slack api gotchas (#4921) by @hassan254-prog
- Update version in manifest by @actions-user
- Add AI tool calling use case (#4909) by @bastienbeurier
- Address OpenAI SDK implement guide PR comments + standardize page capitalization (#4936) by @bastienbeurier

### Fixed

- *(docs)* Status not status_code (#4899) by @khaliqgant
- *(deploy)* Concurrency issue (#4894) by @khaliqgant
- *(runner)* Optionally set datadog profiling for runners (#4900) by @rossmcewan
- *(providers)* Use api_domain as zoho base_url fallback (#4901) by @hassan254-prog
- *(runner)* Be more explicit with the runner sizing (#4905) by @rossmcewan
- *(providers)* Fix intercom url (#4908) by @hassan254-prog
- When a sync expires, webhook says type = INITIAL (#4912) by @TBonnin
- *(record count)* Do not count records from deleted connections (#4919) by @TBonnin
- *(usage)* Don't overwrite records/connections with orb metrics (#4924) by @TBonnin
- *(server)* Set keep-alive and header timeouts (#4925) by @rossmcewan
- Records count reporting logic to account for all models/variants (#4926) by @TBonnin
- *(providers)* Use dynamic value for base_url in Medallia (#4922) by @hassan254-prog
- Do not push self-hosted image on PR build (#4929) by @TBonnin

## [v0.69.5] - 2025-10-22

### Added

- Add plan.webhook_forwards_max column (#4871) by @TBonnin
- *(integrations)* Add support for ironclad (#4818) by @hassan254-prog
- *(webhooks)* Add support for notion webhooks (#4864) by @hassan254-prog
- *(integrations)* Add support for teamleader focus (#4819) by @hassan254-prog
- *(integrations)* Add support for loop returns (#4849) by @hassan254-prog
- *(integrations)* Add support for affinity v2 and webhooks (#4854) by @hassan254-prog
- *(integrations)* Add support for pingone (#4845) by @hassan254-prog
- *(auth-links)* Add in logic for a magic auth link and adjust styling appropriately (#4879) by @khaliqgant
- *(runner)* Add node selector and toleration (#4889) by @rossmcewan
- *(webapp)* Redesign billing & usage (#4873) by @kaposke
- *(integrations)* Add support for streak (#4887) by @hassan254-prog

### Changed

- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/bd49103166eca4e9b9d7f80811a1e6d505c68280 by Hassan_Wari by @github-actions[bot]
- Dd metric when usage is capped (#4875) by @TBonnin

### Fixed

- Rename webhook_forwards usage metric (#4872) by @TBonnin
- *(runner)* Annotate pods to prevent disruption (#4874) by @rossmcewan
- *(providers)* Fix jira post connection script (#4883) by @hassan254-prog
- *(webapp)* Spacing in verify email screen (#4878) by @kaposke
- *(docs)* Docs typo (#4867) by @khaliqgant
- *(cli)* Default to nango-integrations if no path provided (#4880) by @khaliqgant
- *(connect-ui)* Close button alignment on single integration (#4876) by @kaposke
- *(webapp)* Nav bar links should open in new tab (#4877) by @kaposke
- Orb_subcribed_at backfill (#4890) by @kaposke
- *(cli)* Fix autoconfirm flag (#4896) by @hassan254-prog
- *(providers)* Support region interpolation from connection config for intercom (#4861) by @hassan254-prog
- *(mcp-dynamic)* Allow custom for mcp generic to patch (#4893) by @khaliqgant

## [v0.69.4] - 2025-10-16

### Added

- *(kvstore)* Add more commands (#4838) by @TBonnin
- *(integrations)* Add support for aimfox (#4842) by @hassan254-prog
- Usage/cache logic to store usage metric (#4846) by @TBonnin
- *(mcp-generic)* Nango mcp generic (#4852) by @khaliqgant
- *(integrations)* Add support for onedrive personal (#4858) by @hassan254-prog
- *(validation)* Add validation script to other types (#4859) by @khaliqgant
- Add usage max columns to plans table (#4857) by @TBonnin

### Changed

- Rename docs-v2 to docs (#4855) by @rguldener
- Track usageV2 (#4856) by @TBonnin
- Update version in manifest by @actions-user
- Update links to docs everywhere (#4862) by @rguldener
- *(webapp)* Upgrade react (#4868) by @kaposke
- Add capping logic for usage v2 (#4863) by @TBonnin
- Usage widget in dashboard to support usagev2 metrics (#4870) by @TBonnin

### Fixed

- Api url configuration via env var (#4833) by @TBonnin
- Batch schedules.setLastScheduledTask db query (#4841) by @TBonnin
- *(webhook)* Fix return statement for sentry-oauth (#4836) by @hassan254-prog
- *(webapp-envs)* Small env fixes (#4844) by @khaliqgant
- *(mcp-action)* Throw the entire object to get the stack trace included (#4840) by @khaliqgant
- Update sync job result on deleteRecordsFromPreviousExecutions (#4847) by @TBonnin
- *(deploy)* Remove render deployment steps (#4850) by @rossmcewan
- *(providers)* Allow for host:port baseurl pattern for jira data center (#4851) by @hassan254-prog
- *(providers)* Use `automated: true` for pipedrive api_domain (#4853) by @hassan254-prog
- *(docker-build)* Fix import (#4865) by @khaliqgant
- *(providers)* Use a different endpoint for verification endpoint within recruitee (#4866) by @hassan254-prog
- *(webhook-errors)* Expose more granular errors on errors from functions (#4843) by @khaliqgant
- Revert "chore(webapp): upgrade react" (#4869) by @kaposke

## [v0.69.3] - 2025-10-10

### Added

- *(integrations)* Add support for adobe workfront (#4806) by @hassan254-prog
- *(integrations)* Generate fingerprint instead of requiring one to be supplied for snowflake(JWT) (#4793) by @hassan254-prog
- *(stack-trace-for-functions)* Output stack trace (#4821) by @khaliqgant
- *(ux)* Warn about console.log in functions (#4822) by @khaliqgant
- Add dd metrics for orb billing event ingestion (#4826) by @TBonnin
- *(webapp)* Redesign Getting Started  (#4802) by @kaposke
- *(internal)* Add api to retrieve users by account id (#4828) by @rossmcewan
- *(integrations)* Allow `sharepoint-online-v2` and `one-drive` to store sharepoint access tokens in connectionConfig (#4823) by @hassan254-prog
- *(docs)* Add note about .nango directory (#4834) by @khaliqgant

### Changed

- More logging cleaning (#4824) by @TBonnin
- Update version in manifest by @actions-user

### Fixed

- Remove update of sync last_fetched_at. it is not being used (#4820) by @TBonnin
- Remove color-scheme declaration (#4816) by @kaposke
- *(npm-audit)* Audit fixes (#4808) by @khaliqgant
- *(docs)* Spec issues (#4825) by @khaliqgant
- Otlp export of actions (#4827) by @TBonnin
- *(managed-release)* Bitnami has deprecated support for many public … (#4831) by @rossmcewan
- *(docs)* Add tighter validation (#4830) by @khaliqgant

## [v0.69.2] - 2025-10-06

### Added

- *(integrations)* Add support for folk (#4801) by @hassan254-prog

### Changed

- Clean logs (#4812) by @TBonnin

### Fixed

- *(kvstore)* Set defaults on getRedisClient (#4811) by @rossmcewan
- Modify task processor tests to use wildcard groupKeyPattern (#4800) by @TBonnin
- Reverting recent redis change (#4815) by @TBonnin
- *(connect-ui)* Pass oauth2-cc connection config defaults (#4813) by @hassan254-prog
- *(cli-tests)* Update path with changed api (#4817) by @khaliqgant

## [v0.69.1] - 2025-10-03

### Added

- *(server)* Allow free self-hosted to toggle watermark (#4750) by @kaposke

### Changed

- Migrate instantly  docs (#4776) by @hassan254-prog

### Fixed

- *(ci)* Disabling windows tests + wrong docs only condition (#4799) by @TBonnin
- *(action-output)* Throw if > 2MB (#4784) by @khaliqgant
- *(docs)* Sample app instruction improvements (#4797) by @khaliqgant
- *(account)* Increment account created metric (#4807) by @rossmcewan
- *(functions)* Fix track deletes and scripts -> functions (#4805) by @khaliqgant
- *(account)* Change dimension attribute name (#4809) by @rossmcewan
- ConnectUI origin check to use baseURL.origin (#4792) by @kishenpateldotwork
- Disable console in sandboxed code (#4803) by @TBonnin
- *(kvstore)* Use kvstore across the board and allow use of ioredis (#4796) by @rossmcewan
- *(connect-ui)* Overflow-auto to fix scrollbar (#4810) by @kaposke

## [v0.69.0] - 2025-10-02

### Added

- *(integrations)* Add support for kintone (#4641) by @hassan254-prog
- Add frequency to usage.function_execution metering event (#4685) by @TBonnin
- Migration to backfill connect-ui settings and flags (#4696) by @kaposke
- *(credentials)* Keep credentials until they are hard deleted at 30 days (#4692) by @khaliqgant
- *(server)* Add usage.proxy events (#4694) by @TBonnin
- *(integrations)* Add Webex integration documentation and logo (#4649) by @hilmia
- *(integrations)* Add support for google service account (#4657) by @hassan254-prog
- *(integrations)* Add support for bullhorn (#4656) by @hassan254-prog
- *(webhooks)* Add support for fillout webhooks (#4713) by @hassan254-prog
- Add ConnectUI settings to environment settings page (#4708) by @kaposke
- *(webapp)* Add Connect UI customization to feature list (#4719) by @kaposke
- *(mcp-usage)* Add mcp usage metric (#4714) by @khaliqgant
- *(billing)* Allow billing batcher to group/aggregate similar events (#4718) by @TBonnin
- Ingest proxy billing events (#4720) by @TBonnin
- Add webhook_forwards event and ingest it as a billing event (#4721) by @TBonnin
- *(integrations)* Add support for addepar (#4690) by @hassan254-prog
- *(integrations)* Add support for snapchat ads api (#4682) by @hassan254-prog
- *(integrations)* Add support for sellsy (#4686) by @hassan254-prog
- *(integrations)* Add support for datacandy (#4705) by @frank184
- *(integrations)* Add support for cursor (#4716) by @hassan254-prog
- *(proxy)* Allow multiple query parameters to be defined for the proxy in provider configs (#4729) by @hassan254-prog
- *(integrations)* Add support for jobber (#4681) by @hassan254-prog
- *(api-status)* API status indicator via apidownwatch.com (#4709) by @khaliqgant
- More billing events (#4743) by @TBonnin
- *(integrations)* Add support for recruitee (#4737) by @hassan254-prog
- *(integrations)* Add support for adp workforce now (#4736) by @hassan254-prog
- *(integrations)* Add support for adp lyric (#4751) by @hassan254-prog
- *(integrations)* Add support for trailscale (#4754) by @hassan254-prog
- *(generate-tests)* Generate tests from the cli (#4137) by @hassan254-prog
- *(deploy)* Add deploy to development environment (#4762) by @rossmcewan
- *(kubernetes)* Add datadog logging annotation to runner pods (#4770) by @rossmcewan
- *(webapp)* Sidebar and layout redesign (#4744) by @kaposke
- Don't run all gh actions on docs update (#4748) by @TBonnin
- *(webhooks)* Add support for highlevel (#4759) by @hassan254-prog
- *(kvstore)* Add more options to config for kvstore to prevent socke… (#4780) by @rossmcewan
- Add subscription date to plan table (#4778) by @kaposke
- Retry on orb 429s + limit usage cron to once per cron interval (#4779) by @TBonnin
- *(webhooks)* Add support for jobdiva (#4760) by @hassan254-prog
- Add changelog entry for September 2025 (#4769) by @bastienbeurier
- *(integrations)* Add snipe-it (#4418) by @gonzalde97
- *(integrations)* Add support for excel (#4761) by @hassan254-prog
- *(api-status)* Add more status widgets (#4795) by @khaliqgant
- *(webapp)* Log version and commit hash to console (#4790) by @kaposke

### Changed

- Add content for missing section in API Auth (#4693) by @rguldener
- Add new APIs to changelog (#4700) by @bastienbeurier
- *(metrics)* Remove some account breakdown, add for auth type (#4724) by @bodinsamuel
- Migrate from public key (#4723) by @bodinsamuel
- Update Readme & other fixes (#4738) by @rguldener
- Mark free self-hosted as whitelabel (#4746) by @rguldener
- *(billing)* Billable_connections_v2 and records event tweak (#4756) by @TBonnin
- Remove active connections billing event (#4758) by @TBonnin
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/3d4aac976b6a8366420a7d9197dcbe0a002ea425 by Khaliq by @github-actions[bot]
- Fix link in changelog (#4783) by @rguldener
- Function executions metrics (#4777) by @TBonnin
- Outlook documentation migration (#4697) by @hassan254-prog
- Migrate google docs (#4698) by @hassan254-prog
- Migrate asana docs (#4734) by @hassan254-prog
- Migrate clickup docs (#4740) by @hassan254-prog
- Migrate box docs (#4741) by @hassan254-prog
- Migrate docs for greenhouse (#4771) by @hassan254-prog
- Migrate atlassian docs (#4775) by @hassan254-prog
- Migrate bamboohr basic docs (#4735) by @hassan254-prog
- Skip github workflows on master (if not direct push)  (#4798) by @TBonnin
- Script to backfill subscription dates from orb (#4789) by @kaposke

### Fixed

- *(webapp)* Wait for ConnectUI preview to be ready to receive events (#4687) by @kaposke
- *(connect)* Document tags, always send tags in webhooks (#4689) by @bodinsamuel
- *(jobs)* Only start processors if max concurrency > 0 (#4691) by @rossmcewan
- *(jobs)* Configurable job processors (#4695) by @rossmcewan
- *(cli)* Support optional and undefined for nango.yaml (#4699) by @bodinsamuel
- *(debug)* Logging to capture the error (#4701) by @khaliqgant
- *(fleet)* Race condition when node being created (#4704) by @TBonnin
- *(integrations)* Fix smartsheet refresh token params (#4702) by @hassan254-prog
- *(slack)* Handle Slack returning 200 when posting message (#4706) by @TBonnin
- *(plain)* Fix verification url and endpoints (#4710) by @omar-inkeep
- *(providers)* Fix snowflake username validation (#4715) by @hassan254-prog
- ConnectUI self hosted permissions (#4707) by @kaposke
- *(billing)* Track executions duration (#4688) by @bodinsamuel
- *(webhook)* Correctly send auth override webhook (#4711) by @bodinsamuel
- *(runner)* Telemetry is optional until full deploy (#4725) by @bodinsamuel
- *(jobs)* Accept undefined telemetry durationMs and memoryGb (#4727) by @TBonnin
- *(billing)* Replace card, prevent double downgrade (#4717) by @bodinsamuel
- *(webapp)* Env settings scroll (#4726) by @kaposke
- Sync max concurrency per environment (#4722) by @TBonnin
- *(docs)* Fix docs on on-event scripts (#4731) by @khaliqgant
- *(orch)* Simplify dequeue query (#4739) by @TBonnin
- Rename groupPrefix to groupPrefixPattern (#4730) by @TBonnin
- Cleanup after dequeue groupKeyPattern param rename (#4732) by @TBonnin
- Set default frequency of usage export cron to 60mins (#4733) by @TBonnin
- *(hooks)* Remove slack pre_connection_deletion script (#4745) by @khaliqgant
- *(docs)* Docs clean and add apidownwatch status (#4747) by @khaliqgant
- *(deploy)* Remove connect ui deploy to render (#4752) by @rossmcewan
- *(endUsers)* Duplicate all relationships (#4712) by @bodinsamuel
- *(connect-ui)* Show display name in success screen (#4749) by @kaposke
- Allow redis url to be passed in as separate components (#4755) by @rossmcewan
- *(tests)* Fix tests (#4763) by @khaliqgant
- *(kubernetes)* Smallest pod request size fix (#4768) by @rossmcewan
- *(kubernetes)* Annotation name must match container not pod (#4772) by @rossmcewan
- *(server)* Apply permission overrides to CUI settings in connect-session (#4764) by @kaposke
- *(mcp)* Don't ignore actions with `type: null` inputs (#4757) by @kaposke
- *(connect-ui)* Potential scrollbar for some users (#4765) by @kaposke
- Clean up auth types (#4773) by @bodinsamuel
- Clean up proxy types (#4774) by @bodinsamuel
- *(billing)* Aggregate records billing events per account (#4786) by @TBonnin
- *(redis)* Attempt at fixing redis connectivity issues (#4788) by @rossmcewan
- *(metering)* Logging error in exportUsage cron by @TBonnin
- Correct check for windows (#4787) by @bodinsamuel
- *(ci)* Do not push image and publish package from merge queue (#4791) by @TBonnin
- *(custom-verification-script)* Grab the custom message correctly (#4785) by @khaliqgant
- *(response-saver-tests)* Strip header (#4794) by @khaliqgant
- Cleanup more types (#4781) by @bodinsamuel
- *(http)* Handle empty string in redact (#4782) by @bodinsamuel

## [v0.68.0] - 2025-09-18

### Added

- ConnectUI settings rework (#4662) by @kaposke
- *(mcp-auth)* Add remote mcp server authorization flow (#4660) by @khaliqgant
- Records size and count to DD with account dimension (#4669) by @TBonnin
- *(github-app-oauth)* Add more context to error logs (#4666) by @hassan254-prog
- *(billing)* Send runner telemetry to orb (#4670) by @bodinsamuel
- Adding provider dimensions to auth and connection creation/deletion metrics  (#4674) by @TBonnin
- Migration to add `default_theme` (dark/light/system) to `connect_ui_settings` (#4672) by @kaposke
- ConnectUI dark theme support (#4673) by @kaposke

### Changed

- *(webapp)* Setup modern shadcn (#4671) by @kaposke

### Fixed

- Do not join Slack channel on every message (#4652) by @TBonnin
- *(mcp)* Restrict mcp (#4678) by @khaliqgant
- *(otlp-exporter)* Include /v1 prefix automitically (#4675) by @TBonnin
- *(otlp-exporter)* Remove temporary url fix (#4676) by @TBonnin
- *(deploy)* Deploy to new production environment (#4679) by @rossmcewan
- *(import)* Allow github-app-oauth (#4680) by @khaliqgant
- *(zero)* Prevent multiple exports (#4683) by @bodinsamuel

## [v0.67.8] - 2025-09-16

### Changed

- Change url to platform functions, api spec (#4663) by @bodinsamuel

### Fixed

- *(providers)* Fix regex pattern for endpointURL (#4667) by @hassan254-prog
- *(deps)* Upgrade axios (#4664) by @bodinsamuel
- *(api)* Finish end user migration (#4665) by @bodinsamuel
- *(runner-sdk)* Types of deleteRecordsFromPreviousExecutions function (#4668) by @TBonnin

## [v0.67.7] - 2025-09-16

### Added

- Store records size in bytes (#4639) by @TBonnin
- *(connect-ui)* Full redesign (#4622) by @kaposke
- *(integrations)* Add support for fillout (#4636) by @hassan254-prog
- Add slack notification success/failure metrics (#4651) by @TBonnin
- Max concurrency per environment for function executions (#4650) by @TBonnin

### Changed

- Rework docs (#4631) by @rguldener
- Update docs links in app (#4643) by @rguldener
- Clarify Actions intro (#4647) by @mintlify[bot]
- Update Linear docs to include refresh token functionality (#4645) by @hassan254-prog
- Update version in manifest by @actions-user
- ConnectUI tailwind v4 upgrade (#4653) by @kaposke

### Fixed

- *(slack)* Disable pkce (#4640) by @hassan254-prog
- *(reconnect-flow)* Attach end user id on reconnect flow (#4648) by @khaliqgant
- Set helm chart version to 1.1.5 (#4659) by @rossmcewan
- Skip render deployment for staging (#4646) by @rossmcewan
- Allow longer oauth tokens when importing connection (#4661) by @TBonnin
- *(zero)* Nullable is not optional (#4638) by @bodinsamuel

## [v0.67.6] - 2025-09-10

### Added

- *(persist)* Add endpoint to delete outdated records (#4620) by @TBonnin
- *(custom-validation-script)* Spec custom verification endpoints as a on events script (#4609) by @khaliqgant
- *(integrations)* Add support for google workspace admin (#4628) by @hassan254-prog
- *(runner-sdk)* Add deleteRecordsFromPreviousExecution function (#4626) by @TBonnin
- *(webhook)* Add proper user agent (#4629) by @bodinsamuel
- *(sdk)* Telemetry (#4627) by @bodinsamuel
- DeleteRecordsFromPreviousExecution docs  and deprecate trackDeletes (#4633) by @TBonnin

### Changed

- Zoho documentations migration (#4623) by @hassan254-prog
- *(deps-dev)* Bump vite from 7.0.6 to 7.0.7 in /packages/webapp (#4635) by @dependabot[bot]
- *(webapp)* Upgrade to tailwind v4 (#4634) by @kaposke

### Fixed

- *(paginate)* Throw error if `response_path` isn't present on the first page (#4587) by @hassan254-prog
- *(plan)* Prevent deleting payment method if they have an active sub (#4630) by @bodinsamuel
- Deploy runners to k8s fleet (#4632) by @rossmcewan
- Revert "fix(paginate): throw error if `response_path` isn't present on the first page" (#4637) by @hassan254-prog

## [v0.67.5] - 2025-09-08

### Fixed

- *(types)* Update sdk types with updated getConnection signature (#4624) by @khaliqgant

## [v0.67.4] - 2025-09-08

### Added

- *(integrations)* Add support for skio (#4613) by @hassan254-prog
- Add more metrics (#4618) by @bodinsamuel
- *(connect)* Stop normalizing endUser (#4564) by @bodinsamuel
- *(secondary-token-refresh)* Allow tokenName to be specified in getConnection (#4611) by @khaliqgant

### Changed

- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/2a8c5d05e6e4adc6856dfdada0851d49a33d3490 by Hassan_Wari by @github-actions[bot]

### Fixed

- Don't emit task completion events for syncs/webhooks (#4615) by @TBonnin
- *(server)* Fix base url validation (#4616) by @hassan254-prog
- *(jobs)* Fail quicker when runner is not available (#4614) by @TBonnin
- *(post-connection-script)* Check for correct provider name (gusto-demo) (#4619) by @hassan254-prog
- *(tracking)* Move to on consumer and log events (#4617) by @khaliqgant

## [v0.67.3] - 2025-09-05

### Added

- *(server)* Restrict ConnectUI customization with flags (#4590) by @kaposke
- ConnectUI customization frontend (#4591) by @kaposke
- Add RUNNER_FLEET_ID (#4604) by @TBonnin
- *(api)* Proxy new format (#4610) by @bodinsamuel

### Changed

- Improve setup guide for various providers (#4601) by @hassan254-prog
- Change number of APIs supported to 500+ (#4602) by @rguldener

### Fixed

- *(docs)* Documentation fixes (#4603) by @khaliqgant
- Use server-side apply to create or patch resources and annotate deployment to rollout restart (#4605) by @rossmcewan
- Connections count metric (#4606) by @TBonnin
- *(zero)* Support more zod primitives (#4607) by @bodinsamuel
- Per-fleet lock key and fix kubernetes runner management (#4608) by @rossmcewan
- *(cli)* Deploy by integration should filter integration (#4612) by @bodinsamuel

## [v0.67.2] - 2025-09-03

### Added

- *(integrations)* Add pax8 integration (#4419) by @gonzalde97
- Add fallback support to connection config interpolation (#4592) by @hassan254-prog
- *(zero)* Add support for z.unknown (#4596) by @bodinsamuel

### Changed

- Add changelog illustrations (#4599) by @bastienbeurier
- *(jobs)* No worker threads for task processors (#4593) by @TBonnin
- Improve docs on oauth setup (#4581) by @hassan254-prog

### Fixed

- *(managed-email)* Use authorized email (#4598) by @khaliqgant
- *(email)* Update sending domain (#4595) by @khaliqgant
- *(providers)* Remove validation from pax8 (#4597) by @hassan254-prog
- Append k8s to runner id if runner type is KUBERNETES (#4600) by @rossmcewan

## [v0.67.1] - 2025-09-02

### Added

- Add docs on how to setup permissions setting for ukg ready (#4510) by @hassan254-prog
- *(integrations)* Add support for zoho calendar (#4515) by @hassan254-prog
- *(integrations)* Add support for float (#4520) by @hassan254-prog
- *(integrations)* Add support for pipedream (#4518) by @hassan254-prog
- *(webapp)* New getting started (#4504) by @kaposke
- *(integrations)* Add support for avoma (#4522) by @hassan254-prog
- *(action-payload)* Add limits and allow list (#4512) by @khaliqgant
- *(integrations)* Add support for jobdiva (#4514) by @hassan254-prog
- Getting started closed state (#4525) by @kaposke
- *(server)* Add more security headers (#4516) by @bodinsamuel
- *(api)* Allow end_user in POST /connections (#4513) by @bodinsamuel
- Decouple getting started closed state from progress (#4535) by @kaposke
- Add circuitbreaker mechanism for ES (#4537) by @TBonnin
- *(integrations)* Add support for adp run and workforce now next gen (#4539) by @hassan254-prog
- *(connect-ui)* Simplify color scheme (#4545) by @kaposke
- *(deploy)* Deploy connect ui to S3 with CloudFront (#4550) by @rossmcewan
- *(integrations)* Add support for Roller (#4560) by @TBonnin
- *(api)* PATCH /connections/:id (#4549) by @bodinsamuel
- *(zero-yaml-migration)* Add a few gotchas as faced when migrating public template (#4557) by @khaliqgant
- *(integrations)* Add itglue integration (#4420) by @gonzalde97
- ConnectUI embedded and preview modes (#4562) by @kaposke
- *(integrations)* Add support for clerk (#4509) by @hendriknielaender
- *(emails)* Change from email for transactional emails (#4582) by @khaliqgant
- *(integrations)* Add support for hover (#4578) by @CharlesWithC
- *(tracking)* Track prod usage threshold (#4589) by @khaliqgant
- Connect ui settings migration (#4574) by @kaposke
- ConnectUI settings backend (#4575) by @kaposke
- *(api)* /v1 and /action/trigger (#4583) by @bodinsamuel

### Changed

- Rename product changelog section (#4511) by @mintlify[bot]
- Track auth type usage (#4533) by @bodinsamuel
- Datadog metrics name conflict (#4540) by @bodinsamuel
- Remove `onboarding_demo_progress` and it's references (#4526) by @kaposke
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/67c5612f0d5dbda19df597e73822ce18431d598a by Khaliq by @github-actions[bot]
- More dev-updates, scripts faq (#4553) by @bodinsamuel
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/4bb55ea91c17a0c1e54ffc0c3433e4b45b3fe4b7 by Hassan_Wari by @github-actions[bot]
- Standardize dev update docs (#4563) by @mintlify[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/bb30930c1410329eaab914558e6587fb749754b3 by Hassan_Wari by @github-actions[bot]
- Dev update wording change (#4570) by @mintlify[bot]
- Change date for end user release (#4580) by @bodinsamuel
- Backfill product updates (#4588) by @bastienbeurier
- *(orchestrator)* Simplify and reduce task events (#4573) by @TBonnin

### Fixed

- *(link-pagination)* Validate both possible pagination sources before returning (#4478) by @hassan254-prog
- *(fe)* Remove koala (#4524) by @khaliqgant
- *(db)* Drop deleted columns (#4519) by @bodinsamuel
- *(api)* GET /environment-variables new format (#4521) by @bodinsamuel
- *(api)* POST /sync/start, POST /sync/pause new format  (#4523) by @bodinsamuel
- Revert "fix(api): POST /sync/start, POST /sync/pause new format  (#4523) (#4527) by @TBonnin
- *(api)* POST /sync/start, POST /sync/pause new format  (#4528) by @bodinsamuel
- Revert security headers (#4531) by @bodinsamuel
- *(billing)* Sync data with orb and stripe (#4517) by @bodinsamuel
- *(zero)* Handle deep symlink (#4530) by @bodinsamuel
- *(api)* Always send team update event (#4532) by @bodinsamuel
- *(deploy)* Deploy to AWS for staging environments (#4541) by @rossmcewan
- *(api)* Block public key usage for new accounts  (#4534) by @bodinsamuel
- *(api)* Allow passing of webhook secret for integrations (#4529) by @hassan254-prog
- *(jobs)* Set max concurrency for webhook processor to 200 (#4543) by @TBonnin
- `patchUser` zod schema (#4546) by @kaposke
- *(api)* POST /connections types issues, apiKey prop (#4548) by @bodinsamuel
- Incorrect migration name (#4551) by @kaposke
- *(api)* Start/pause connection_id is optional (#4552) by @bodinsamuel
- *(github)* Refresh a jwt for github app and github app oauth (#4538) by @khaliqgant
- Remove dynamic environment variables (#4556) by @rossmcewan
- Allow server to startup when ES isn't responding (#4547) by @TBonnin
- *(webapp)* Use `isLoading`  instead of disabled prop (#4559) by @hassan254-prog
- Revert "fix(github): refresh a jwt for github app and github app… (#4561) by @TBonnin
- *(flows.yaml removal)* Remove usage of flowsyaml in the nango repo (#4555) by @khaliqgant
- Deploy webapp to s3 with cloudfront (#4565) by @rossmcewan
- Ignore the app_ui for aws deployment (#4567) by @rossmcewan
- *(webapp)* Use correct template logos for private apis (#4566) by @hassan254-prog
- *(action-output)* Documentation updates for restricting action output (#4554) by @khaliqgant
- *(webhooks)* Deduplicate webhook forwards for hubspot (#4558) by @hassan254-prog
- *(api)* GET /sync/status new format  (#4568) by @bodinsamuel
- *(impersonate)* Handle impersonating account with dev env (#4571) by @bodinsamuel
- *(webhook-sync-failure)* Fix false report (#4579) by @khaliqgant
- *(webhooks)* Stabilize signature (#4572) by @bodinsamuel
- Fix typo in changelog (#4584) by @sgrodzicki
- *(api)* Incorrect tba validation (#4585) by @bodinsamuel

## [v0.67.0] - 2025-08-20

### Added

- *(integrations)* Add support for dayforce (#4448) by @hassan254-prog
- Error message when 429s from nango API in scripts (#4499) by @TBonnin
- *(api)* /connections endpoints (#4500) by @bodinsamuel

### Fixed

- *(invitation)* FoundUs is not required (#4507) by @bodinsamuel
- *(billing)* Downgrading to free should not require a card (#4508) by @bodinsamuel
- *(fleet)* Always idle node when finishing timeout (#4506) by @TBonnin

## [v0.66.2] - 2025-08-20

### Added

- *(proxy)* Handle minutely rate limit (#4428) by @hassan254-prog
- *(providers)* Provisioned apps endpoints (#4472) by @hassan254-prog
- *(team-name)* Add email parsing for team name (#4490) by @khaliqgant
- *(endUser)* Add free-form tagging (#4395) by @bodinsamuel
- *(webhooks)* Add feature flags, revamp method signature (#4469) by @bodinsamuel
- *(github-app)* Expose jwt token (#4493) by @khaliqgant
- *(rate-limit)* Separate rate limit buckets for scripts and direct calls (#4496) by @TBonnin
- *(integrations)* Add support for datto rmm password grant (#4501) by @hassan254-prog
- *(UI-scopes)* Add copy button for scopes to be comma delimited (#4502) by @khaliqgant
- Getting started table migration (#4487) by @kaposke
- *(server)* New getting started backend (#4491) by @kaposke

### Changed

- Improve salesforce docs (#4481) by @hassan254-prog
- Move usage export cron to metering (#4485) by @TBonnin
- *(records)* Better index for track delete query (#4484) by @TBonnin
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/8a3df491283cec84eccc5f3bb92f2a779dc954c2 by Khaliq by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/25923bbed10f9c8827be315cdc2e75370e586af6 by Hassan_Wari by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/ac9ff8cd942e3440a4dbc38e4aefab467cd0e318 by Khaliq by @github-actions[bot]

### Fixed

- Move usage tracking to metering (#4471) by @TBonnin
- Better index for scheduler scheduling query (#4492) by @TBonnin
- *(ui)* Fix button text logic when creating integrations with provisioned apps (#4494) by @hassan254-prog
- *(docs)* Fix symlinks for docs if the scripts are an alias (#4497) by @khaliqgant
- *(docs)* Actually write docupdates (#4498) by @khaliqgant
- Sync status after runner crash (#4495) by @TBonnin
- *(zero)* Various feedback (#4503) by @bodinsamuel

## [v0.66.1] - 2025-08-14

### Added

- *(integrations)* Add support for paycor (#4446) by @hassan254-prog
- *(integrations)* Add support for heap (#4455) by @hassan254-prog
- *(providers)* Few tweaks based on feedback (#4453) by @hassan254-prog
- *(integrations)* Add jumpcloud integration (#4416) by @gonzalde97
- *(integrations)* Add autotask psa (#4415) by @gonzalde97
- *(logs)* Add success dimension to metric (#4452) by @TBonnin
- *(integrations)* Add support for fairing (#4450) by @hassan254-prog
- *(integrations)* Add support for yotpo (#4456) by @hassan254-prog
- *(providers)* Add post connection script for snowflake (#4463) by @hassan254-prog
- *(integrations)* Add support for datto rmm (#4459) by @gonzalde97
- Add more context to the prompt authorization parameter for Microsoft (#4488) by @hassan254-prog
- *(signup)* Add found us string to an account (#4475) by @khaliqgant

### Changed

- Add Google review guide (#4454) by @rguldener
- Small Google review improvements (#4457) by @rguldener
- Fix APIs nav (#4460) by @rguldener
- *(deps)* Bump tmp from 0.2.3 to 0.2.4 (#4442) by @dependabot[bot]
- Update version in manifest by @actions-user
- Add common issues page (#4461) by @rguldener
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/13eb2c88fdc232afa09e3c29fef2a723eae73a3a by Khaliq by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/55dba247cc3809931e9a1278effc3b4fe4725c48 by Khaliq by @github-actions[bot]
- Update version in manifest by @actions-user
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/b0e2b01c8bb3b0eac2f39355de4098b381e8618b by Khaliq by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/ebea1712324b0f473d7d0a1572227cafecf62e76 by Hassan_Wari by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/6282a5fce11b072d9377fcf2e599eee4c2b37076 by Khaliq by @github-actions[bot]

### Fixed

- *(billing)* Send the total connections count to Orb (#4458) by @TBonnin
- Managed release logic (#4464) by @rossmcewan
- *(cli)* Support multiple package managers (#4462) by @bodinsamuel
- *(providers)* Fix autotask credentials verification (#4467) by @hassan254-prog
- *(cli-generate-docs)* Handle optional props (#4465) by @khaliqgant
- Lower records batch size (#4473) by @rossmcewan
- *(records)* Poll min and max, statement timeout moved to env vars (#4476) by @rossmcewan
- *(jwt)* Migrate zod body validation (#4474) by @hassan254-prog
- *(integrations)* Loosen restrictions on jumpcloud api key pattern (#4470) by @gonzalde97
- *(docs-for-zero-yaml)* Fix docs generation for zero yaml produced JSON file (#4477) by @khaliqgant
- Update test with zero yaml template (#4482) by @bodinsamuel
- *(server)* Allow other domains for webhook urls (#4480) by @kaposke
- `can_override_docs_connect_url` true if not present (#4479) by @kaposke
- *(zero)* Allow default export outside script files (#4466) by @bodinsamuel
- *(server)* Testing setup for session auth (#4468) by @kaposke
- *(integrations)* Use proper auth mode for jazzhr (#4486) by @hassan254-prog
- *(zero)* Various feedback (#4489) by @bodinsamuel

## [v0.66.0] - 2025-08-07

### Added

- Usage notification emails (#4413) by @kaposke
- *(action-usage)* [nan-3644] log action size (#4422) by @khaliqgant
- Actually send usage emails (#4421) by @kaposke
- *(integrations)* Add support for sage people (#4423) by @hassan254-prog
- Add metering app (#4424) by @TBonnin
- *(db)* Connect_sessions overrides (#4426) by @kaposke
- Ability to override docs_connect in connect_sessions (#4427) by @kaposke
- Mar for usage should be aligned with billing (#4432) by @kaposke
- Add info to sync records usage (#4433) by @kaposke
- Add env var for server public routes body limit (#4436) by @TBonnin
- *(providers)* Allow for pre-provisioning of providers credentials (#4380) by @hassan254-prog
- *(cli)* Add zod nullable method to zeroyaml definitions (#4440) by @hassan254-prog
- *(integrations)* Add support for generic api providers (#4438) by @hassan254-prog
- Ingest billing events from metering (#4435) by @TBonnin

### Changed

- Use decryptAsync for decrypting records (#4410) by @TBonnin
- Improve workday docs (#4412) by @hassan254-prog
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/f11ccca90f9f483844885e7f0d0abff40d6231d3 by Khaliq by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/921e3f573401afdb3ebf2202861207a993416b2f by Hassan_Wari by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/91e2ce80a1b127b1d02a88b0fe0f8598aef6fb50 by Khaliq by @github-actions[bot]
- Change to new API docs layout (#4429) by @hassan254-prog
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/86292a88b8375cc9a5bfe063c03c7fdd0210f5f8 by Hassan_Wari by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/01ba37b8e243586fa8b8f314617982972be86802 by Khaliq by @github-actions[bot]
- Upgrade config + enable LLM integrations (#4437) by @rguldener

### Fixed

- *(integrations)* Fix ukg ready auth mode (#4414) by @hassan254-prog
- *(deploy-version)* If a version is passed in, don't attempt to bump (#4425) by @khaliqgant
- Activemq should be optional if not cloud/local (#4439) by @TBonnin
- *(integrations)* Change hibob logo (#4444) by @hassan254-prog
- *(tests)* Fix failing integration test (#4447) by @khaliqgant
- *(cron.exportUsage)* Prevent concurrent executions (#4441) by @TBonnin
- Activermq subscriptions don't persist across reconnect (#4445) by @TBonnin
- Move ES index to warm storage after 48h (instead of 24) (#4449) by @TBonnin

## [v0.65.0] - 2025-07-31

### Added

- *(orchestrator)* Add next execution date and task state to schedules (#4383) by @TBonnin
- *(webapp)* Refresh usage on connection deleted (#4403) by @kaposke
- *(providers)* Add example of workday username to use in docs (#4405) by @hassan254-prog
- *(providers)* Add migrations for pre-provisioning provider credentials (#4389) by @hassan254-prog

### Changed

- Use last_scheduled_task_state/next_execution_at in scheduling query (#4398) by @TBonnin
- Change to new API docs layout  (#4396) by @hassan254-prog
- Change to new API docs layout (#4401) by @hassan254-prog
- Remove Koala tracking (#4400) by @rguldener
- TrackDeletes clarifications (#4382) by @mintlify[bot]

### Fixed

- Cap from getting connect session (#4390) by @kaposke
- *(connect-ui)* Use custom integration display name (#4399) by @kaposke
- *(server)* Don't cap a connection from finishing (#4404) by @kaposke
- *(cli)* Fix global override (#4409) by @khaliqgant
- Introduce asynchronous encrypt/decrypt functions (#4407) by @TBonnin
- Use special render instances for runners (#4402) by @TBonnin
- Improve cap messages (#4406) by @kaposke

## [v0.64.4] - 2025-07-29

### Added

- Cap syncs based on active records (#4366) by @kaposke
- *(webapp)* Show usage on sidebar for free plans (#4369) by @kaposke
- *(integrations)* Add support for paycom (#4386) by @hassan254-prog
- Cap max connections globally (with UI work) (#4381) by @kaposke
- Track action and active records being capped in posthog (#4384) by @kaposke
- Update trial messaging to Auto Idling (#4385) by @kaposke
- *(es)* Add warm tier (#4387) by @bodinsamuel

### Changed

- Change to new API docs layout (#4364) by @hassan254-prog
- *(ashby)* Change to new API docs layout (#4392) by @hassan254-prog

### Fixed

- *(logs)* Split operations and messages index (#4371) by @bodinsamuel
- *(deps)* Upgrade axios to 1.11.0 (#4379) by @bodinsamuel
- *(two_step)* Migrate zod body validation (#4388) by @hassan254-prog
- *(api)* Rollback /config/uniqueKey (#4391) by @bodinsamuel
- *(es)* Change warm tier settings (#4394) by @bodinsamuel
- Upgrade dependencies (#4393) by @bodinsamuel

## [v0.64.3] - 2025-07-25

### Added

- Cap action usage (#4350) by @kaposke
- *(integrations)* Add support for setmore (#4337) by @hassan254-prog
- *(refresh)* Implement refresh logic for GitHub OAuth app user credentials (#4341) by @hassan254-prog
- *(plans)* Add webhooks flags (#4374) by @bodinsamuel

### Changed

- Add deletion detection guide for syncs (#4367) by @rguldener
- Update Salesforce documentation for recent transition from Connected Apps to External Client Apps (#4300) by @hassan254-prog
- Track delete callout clarification (#4375) by @mintlify[bot]
- *(docs)* Update webhooks-from-nango.mdx to describe working with `modifiedAfter` (#4165) by @CharlieDigital

### Fixed

- Allow orchestrator db to support ssl (#4365) by @rossmcewan
- *(webapp)* Ignore sync input in snippets (#4361) by @kaposke
- *(runner)* Untrack usage when aborting (#4362) by @bodinsamuel
- Allow SSL for records database (#4370) by @rossmcewan
- Temporarily add model_schema back to /scripts/config (#4373) by @kaposke
- *(github-app-oauth)* Clean up docs and clarify (#4372) by @khaliqgant
- *(logs)* Fine tune http sampling (#4368) by @bodinsamuel
- *(refresh)* Fix github app refresh (#4377) by @hassan254-prog
- *(sync)* Disallow incremental and trackDeletes (#4376) by @bodinsamuel
- *(script)* Support array of objects in exports (#4378) by @bodinsamuel

## [v0.64.2] - 2025-07-23

### Added

- *(post-connection-script)* Add mailchimp post connection script to get dc connection config value (#4348) by @hassan254-prog
- *(webhook > metric)* Add breakdown per customer (#4355) by @bodinsamuel
- *(gmail-webhook)* Add gmail webhook routing script with validation (#4347) by @khaliqgant
- *(usage)* Create usage tracker (#4345) by @kaposke
- *(integrations)* Add support for knowbe4 (#4363) by @hassan254-prog
- *(integrations)* Add support for azure blob storage (#4358) by @hassan254-prog

### Changed

- *(deps)* Bump form-data from 4.0.0 to 4.0.4 in /packages/shared (#4353) by @dependabot[bot]
- Remove service (#4322) by @mintlify[bot]

### Fixed

- *(plans)* Update flags (#4354) by @bodinsamuel
- Upgrade node to 22.17.1 (#4356) by @bodinsamuel
- *(deps)* Upgrade various (#4357) by @bodinsamuel
- *(cli)* Correctly support optional in zod->json (#4359) by @bodinsamuel
- *(sdk)* Sample successful http logs (#4360) by @bodinsamuel

## [v0.64.1] - 2025-07-21

### Added

- Usage table migration (#4342) by @kaposke
- Add more docs for zero yaml config (#4331) by @bodinsamuel

### Changed

- Specify the tenant type users should select when registering an Azure app (#4349) by @hassan254-prog

### Fixed

- *(api)* Remove deprecated /flow routes (#4307) by @bodinsamuel
- *(api)* Remove deprecated endpoints  (#4319) by @bodinsamuel
- *(billing)* Feedback (#4346) by @bodinsamuel
- *(cli)* Replace depreciated endpoint (#4351) by @hassan254-prog
- *(cli)* Correctly fix deprecated endpoint, remove leftover docs (#4352) by @bodinsamuel

## [v0.64.0] - 2025-07-21

### Added

- *(integrations)* Add support for google chat (#4343) by @hassan254-prog

### Fixed

- *(billing)* Correctly compute initial base fee (#4340) by @bodinsamuel
- *(proxy)* Retry only on specific error codes for some providers (#4305) by @hassan254-prog
- Upgrade to zod v4 (#4328) by @bodinsamuel

## [v0.63.1] - 2025-07-18

### Added

- *(pubsub)* Add pubsub package (#4313) by @TBonnin
- *(webhooks)* Add support for attio webhooks (#4312) by @hassan254-prog
- Replace NangoModel with json schema (#4177) by @kaposke
- *(integrations)* Add support for google cloud storage (#4324) by @hassan254-prog
- Add detailed usage button in billing (#4321) by @kaposke
- Remove connection_with_scripts_max cap (#4329) by @kaposke
- *(jobs)* Network policies for kubernetes runners (#4330) by @rossmcewan
- Create new free-plan caps (#4334) by @kaposke
- *(kvstore)* Add incr methods  (#4336) by @bodinsamuel
- *(billing)* Self serve (#4220) by @bodinsamuel

### Changed

- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/11febd739d4d2d839cf8c3b31dbb1d7b2a00fda1 by Khaliq by @github-actions[bot]
- *(orch)* Clean schedules and tasks older than 5 days (#4318) by @TBonnin
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/9ee5e21f8497e8b3c72441353d6d38f3040787da by Khaliq by @github-actions[bot]
- New API docs pages (#4316) by @hassan254-prog
- *(deps)* Bump multer from 2.0.1 to 2.0.2 in /packages/server (#4338) by @dependabot[bot]
- *(plans)* Update growth default flags (#4335) by @bodinsamuel

### Fixed

- *(billing)* Do not backfill sub for non-free plan (#4317) by @bodinsamuel
- Migration to fix json schema in public flows (#4268) by @kaposke
- *(github-app)* Handle update without auth code (#4320) by @khaliqgant
- *(providers)* Move Figma SCIM tenantId from endpoint to base URL for proper SCIM API calls (#4277) by @yksolanki9
- *(runner)* Prevent parallel run and zombie tasks (#4325) by @bodinsamuel
- Heartbeat ms -> sec, set last_heartbeat_at on started (#4326) by @bodinsamuel
- *(runner)* Allow webhooks and syncs to run in parallel (#4327) by @bodinsamuel
- *(orb)* Do not override flags if same plan (#4332) by @bodinsamuel
- *(zero)* Correctly support on-event execution (#4333) by @bodinsamuel
- *(types)* Do not leak deprecate state for providerConfigKey (#4339) by @bodinsamuel

## [v0.63.0] - 2025-07-11

### Added

- *(runner)* Create Kubernetes NodeProvider (#4295) by @rossmcewan
- Show in-app usage for free plans (#4270) by @kaposke
- Add resource request and limits as well as better error handling… (#4311) by @rossmcewan

### Changed

- Zero yaml (#4292) by @bodinsamuel
- Eslint pass on import order 3 (#4296) by @bodinsamuel
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/1d1d12dae0221dbab67615a003af2b4cc677860d by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/48c5e68d77961e372d784798de96e852c08a1384 by Khaliq by @github-actions[bot]

### Fixed

- *(github-app-docs)* [nan-3564] update docs (#4302) by @khaliqgant
- *(auth)* Various feedback (#4290) by @bodinsamuel
- *(atlassian-admin-api)* [nan-3578] add in organization id as a connection config param (#4306) by @khaliqgant
- *(api)* Import or reconnect sending incorrect webhooks (#4299) by @bodinsamuel
- *(api)* POST /admin/impersonate new format (#4298) by @bodinsamuel
- *(docs)* Update image and docs section link (#4309) by @khaliqgant
- *(cli)* Init default to zero yaml (#4303) by @bodinsamuel
- *(node)* Remove deprecated methods (#4310) by @bodinsamuel
- *(jira-post-connection)* [nan-3592] wrap potential failing call in a try catch (#4315) by @khaliqgant

## [v0.62.1] - 2025-07-08

### Added

- *(integrations)* Add support for fathom (#4276) by @aniruddhb
- *(provider)* Added AWS scim integration (#4272) by @yksolanki9
- *(integrations)* Improve sap successfactors and other documentation pages (#4279) by @hassan254-prog
- Add index to sync_jobs (#4280) by @TBonnin
- *(integrations)* Add support for atlassian cloud admin (#4287) by @hassan254-prog
- *(api)* Unify auth response types (#4283) by @bodinsamuel
- *(pre-connection-deletion)* Add linear token revocation (#4293) by @hassan254-prog

### Changed

- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/94d3e6ca338a44c4f885d80021362210713d77a6 by Khaliq by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/0f09aa12f862674f16c51254ad339c9c8c3e0ad7 by Khaliq by @github-actions[bot]
- Eslint pass on import order (#4286) by @bodinsamuel
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/ac898ed546cb0f2b98a7be7d7e8c4a2a2507842a by Samuel Bodin by @github-actions[bot]

### Fixed

- *(ramp)* Update ramp docs (#4278) by @khaliqgant
- *(ci)* Mintlify broken links (#4285) by @bodinsamuel
- *(frontend-sdk)* Encode connectionConfig params to preserve special characters in URL (#4288) by @hassan254-prog
- *(endUser)* Missing forUpdate in transaction (#4281) by @bodinsamuel
- *(zeroYaml)* Support zero yaml templates (#4274) by @bodinsamuel
- *(api)* Migrate PUT /password to new format (#4297) by @bodinsamuel

## [v0.62.0] - 2025-07-01

### Added

- Legacy model to json schema conversion (#4217) by @kaposke
- *(node-client)* Add PUT method support for API consistency (#4232) by @yksolanki9
- *(db)* Add fields in plans for self-serve billing (#4227) by @bodinsamuel
- *(plans)* Add auto_idle flag (#4234) by @bodinsamuel
- *(webapp)* Show year in connection dates (#4240) by @kaposke
- *(api)* Add endpoints for stripe (#4244) by @bodinsamuel
- *(integrations)* Remove tableau as an auth mode replace with two_step (#4233) by @hassan254-prog
- *(jira-provider)* Add offline_access as a default scope (#4253) by @khaliqgant
- *(provider)* Added Roam scim integration (#4250) by @yksolanki9
- *(integrations)* Remove validation endpoint for ukg pro (#4263) by @hassan254-prog
- Add guide about how to best use AI to create custom integrations (#4163) by @TBonnin
- Add last_execution_at column to connection table (#4266) by @TBonnin
- Add 'count of active connections' billing metric (#4267) by @TBonnin
- *(integrations)* Add support for sentry public integration (#4225) by @hassan254-prog
- Add primary key to _nango_oauth_sessions (#4273) by @rossmcewan
- Add primary key to oauth_sessions without unique index (#4275) by @rossmcewan
- *(integrations)* Support mTLS for secure API requests with certificate/key pair (#4258) by @hassan254-prog
- *(frontend)* Match sdk error types casing (#4057) by @hassan254-prog

### Changed

- Move json-schema converters to utils (#4229) by @kaposke
- Update version in manifest by @actions-user
- Rename stripe to stripe connect adding setup guide (#4241) by @hassan254-prog
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/a2c16668f471d3c1ddcd036f264ba0312878bd14 by Hassan_Wari by @github-actions[bot]
- *(docs)* Update enterprise self-hosting docs to match announcement (#4256) by @rossmcewan
- Clarify how to edit user/org data on connect session (#4215) by @mintlify[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/2a4cef859bcdc41de1318f526a88f5995aa5d9cc by Victor Lang'at by @github-actions[bot]
- Focus getting starter on auth & proxy (#4251) by @bastienbeurier
- Add MCP demo video to docs (#4261) by @bastienbeurier
- Use modern tsconfig, node16 and nodenext (#4271) by @bodinsamuel
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/6568c2893369d35ed79329bc8b263bd4e139d87e by Hassan_Wari by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/9e7ba791c3762bc725c5951ea0b09b71b8b4ecba by Khaliq by @github-actions[bot]
- Remove nango auth reference (#4269) by @hassan254-prog
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/3165515ca221d72a4c44dd3fe68b88af5114cdee by Victor Lang'at by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/7919a3f9f5b835d7f183443fabae7d62fd9d47c3 by Hassan_Wari by @github-actions[bot]

### Fixed

- Commit hash added to success path tag (#4224) by @rossmcewan
- GH_TOKEN required to interact with  CLI tool (#4226) by @rossmcewan
- *(records)* Paginate markPreviousGenerationRecordsAsDeleted (#4230) by @TBonnin
- Always filter partitioned records table by connection/model by @TBonnin
- *(plans)* New types, store customer_id at creation (#4228) by @bodinsamuel
- *(release)* Git push to master instead of PR (#4235) by @rossmcewan
- *(db)* Remove some schema leftover (#4236) by @bodinsamuel
- *(auth)* Handle csp in auth callback html (#4219) by @bodinsamuel
- *(runner)* Implement MaxLifetimeAgent for persist client socket management (#4239) by @TBonnin
- Handle nested inline models in nangoModelToJsonSchema (#4238) by @kaposke
- Handle dynamic models in NangoModel to json-schema converter (#4245) by @kaposke
- Do not send external facing connection id inside billing events (#4243) by @TBonnin
- *(billing)* Listen to orb webhooks (#4242) by @bodinsamuel
- *(webapp)* Only show first unit of time in grid (#4249) by @rossmcewan
- Handle special types in json schema converter (#4246) by @kaposke
- *(docs)* Fix netsuite link (#4255) by @khaliqgant
- *(plan)* Use auto_idle flag (#4248) by @bodinsamuel
- *(plan)* Modify free plan (#4260) by @bodinsamuel
- More json schema cases (#4257) by @kaposke
- *(es)* Disable refresh on operation creation (#4262) by @bodinsamuel
- Improve LegacyModel to Json Schema conversion (#4265) by @kaposke
- *(figma)* Fix Figma SCIM integration credential verification failure (#4252) by @yksolanki9

## [v0.61.3] - 2025-06-20

### Added

- Add token revocation script for pre connection deletion (#4059) by @viictoo
- *(integrations)* Add Trafft integration with documentation (#4190) by @viictoo
- *(integrations)* Update Instantly documentation and add connection guide (#4194) by @viictoo
- *(billing)* Don't bill first month of MAR for connection (#4192) by @kaposke
- *(docs)* Add securityScheme to OpenAPI spec (#4200) by @kaposke
- *(ukg-pro)* Ext-758 Updated auth and documentation for ukg-pro (#4205) by @ChoqueCastroLD
- *(persist)* Add tracing in auth middleware (#4206) by @TBonnin
- *(logs)* Add more error logs during oauth2 flow (#4195) by @hassan254-prog
- *(release)* Managed release process for self-hosted images (#4210) by @rossmcewan
- Added max width to ukg-pro form and fixed mint json sage-hr (#4213) by @ChoqueCastroLD
- Add upload/download actions to share data across jobs (#4222) by @rossmcewan

### Changed

- Zero yaml migration (#4191) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/27cfef157c734920b68b341f225ddf4037702573 by Hassan_Wari. Commit message: feat(gong): improve gong scripts  (#347) by @github-actions[bot]
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/61945f659fdfa0f4aaacbfaf494b0016839d25c8 by Victor Lang'at by @github-actions[bot]
- Clean up clickup, zoho and freshbook setup docs (#4182) by @viictoo
- *(scheduler)* Migrate from workers to in-process execution (#4193) by @TBonnin
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/7b57d93425d7d968ddfcfccaf5c34b8b87dd9cc4 by Victor Lang'at by @github-actions[bot]
- *(orchestrator)* Move abort task logic to scheduler (#4196) by @TBonnin
- Zeroyaml feedback, scripts credentials feedback (#4198) by @bodinsamuel
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/ad38b1ee64f7ae3487f61fd3a23574c87617dcdf by Samuel Bodin by @github-actions[bot]
- *(orchestrator)* Tasks events via pg LISTEN/NOTIFY (#4201) by @TBonnin
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/ffdb7379ea98fd8c54689aabb037212863324d4d by Hassan_Wari by @github-actions[bot]
- Setup guide for stripe app and stripe app sandbox (#4204) by @hassan254-prog
- Clarify refresh webhook docs (#4208) by @mintlify[bot]
- *(orch)* More tracing and prevent cleaning/expiring race condition (#4207) by @TBonnin
- *(runner)* Remove input/output validation (#4216) by @TBonnin
- *(integration-templates)* Automatic update from https://github.com/NangoHQ/integration-templates/commit/966f69623fd232a5212b0d2b441816b2b03a9390 by Hassan_Wari by @github-actions[bot]

### Fixed

- Use nango.dev domain to send email (#4144) by @TBonnin
- *(file)* Correctly zip from s3 (#4188) by @bodinsamuel
- *(shared)* Remove explicit setting of AWS credentials (#4189) by @rossmcewan
- *(proxy)* Fix build proxy headers (#4187) by @hassan254-prog
- *(pagination)* Fix link pagination type (#4199) by @hassan254-prog
- *(api)* Create billing customer on account creation (#4203) by @bodinsamuel
- *(cli)* Tsconfig correct options, dev mode parallel error display (#4211) by @bodinsamuel
- Helm command was failing (#4214) by @rossmcewan
- Docker credentials secret names were incorrect (#4218) by @rossmcewan
- *(cli)* Catch bad import earlier  (#4223) by @bodinsamuel

## [v0.61.2] - 2025-06-12

### Fixed

- *(cli)* Missing export for zeroyaml (#4186) by @bodinsamuel
- *(webhook-url)* Prevent updating webhook url to match server url (#4174) by @hassan254-prog

## [v0.61.1] - 2025-06-12

### Added

- *(cli)* Zeroyaml single script deploy  (#4183) by @bodinsamuel
- *(utils)* Add NangoModel to json-schema mapping (#4181) by @kaposke
- *(sage-hr)* Ext-731 Add Sage HR configuration and documentation (#4180) by @ChoqueCastroLD
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/5bd5a3b1b59fd02efdf945eaf14f5365c1f710ba by Victor Lang'at. Commit message: chore(slack): add removeBlockIds function to clean message data (#344) by @github-actions[bot]

### Fixed

- *(cli)* Zeroyaml feedback and test (#4184) by @bodinsamuel
- *(deps)* Pin everything (#4185) by @bodinsamuel

## [v0.61.0] - 2025-06-11

### Added

- *(node)* Upgrade backend to >=22, drop node 18 for cli and node sdk (#4160) by @bodinsamuel

### Changed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/f30e504347af1420ec68ce5bacc4341d1e6493e5 by Hassan_Wari. Commit message: feat(gong): handle no users error gracefully (#343) by @github-actions[bot]

### Fixed

- *(retry-logic)* Handle both seconds and milliseconds in retry-at logic (#4175) by @hassan254-prog

## [v0.60.5] - 2025-06-10

### Added

- *(cli)* Add --ai options to nango init (#4178) by @TBonnin

## [v0.60.4] - 2025-06-10

### Added

- *(cli)* ZeroYaml definitions validation (#4173) by @bodinsamuel

### Changed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/bd6ae92e24d1bb4bcc2b03b895583dd028f1d18b by Victor Lang'at. Commit message: feat: conditionally add currency code to accounts (#341) by @github-actions[bot]
- *(frontend)* Update en.ts (#4179) by @wub

### Fixed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/98f5ce93bd350b32ebec09c23068fb115bd0c587 by Hassan_Wari. Commit message: fix(gong): fix gong integrations (#342) by @github-actions[bot]
- *(file)* Support zip for zeroyaml (#4176) by @bodinsamuel

## [v0.60.3] - 2025-06-06

### Added

- *(integrations)* Add Jobvite integration documentation and configuration (#4169) by @viictoo
- *(webapp)* Add snapshot tests to snippets (#4162) by @kaposke
- Database changes for webhook forwarding enabled (#4171) by @rossmcewan
- Option to deactivate forwarding webhooks by integration (#4161) by @rossmcewan

### Fixed

- *(deploy)* Refactor template deploy (#4159) by @bodinsamuel

## [v0.60.2] - 2025-06-05

### Added

- *(cli)* ZeroYaml generate:docs  (#4152) by @bodinsamuel

### Changed

- *(deps)* Bump multer from 2.0.0 to 2.0.1 in /packages/server (#4166) by @dependabot[bot]

### Fixed

- *(webhook)* Decode private key before hashing in validation (#4151) by @priyesh2609
- *(cli)* Use old syntax for dirname (#4168) by @bodinsamuel

## [v0.60.1] - 2025-06-04

### Added

- Add section about handling invalid connections (#4132) by @TBonnin
- *(webapp)* Add duration to logs and sub-logs (#4155) by @rossmcewan
- *(providers)* Localize oracle-hcm (#4158) by @kaposke
- *(webapp)* Add second-level precision to period log search (#4154) by @rossmcewan

### Fixed

- *(server)* Mistake on getting json_schema models (#4157) by @kaposke
- *(zeroyaml)* Various bug fixes (#4156) by @bodinsamuel
- *(cli)* Dryrun with --integration-id flag has incorrect check (#4164) by @kaposke

## [v0.60.0] - 2025-06-04

### Added

- *(integrations)* Add support for PreciseFP (#3975) by @h55nick
- *(cli)* Zero deploy (#4129) by @bodinsamuel
- *(exec)* Support zero yaml script in runner and dryrun (#4115) by @bodinsamuel
- *(cli)* Zeroyaml nango dev (#4148) by @bodinsamuel
- *(cli)* Migrate to zero (#4138) by @bodinsamuel
- *(integrations)* Add support for ukg pro and ukg ready (#4143) by @ChoqueCastroLD

### Changed

- *(deps)* Bump tar-fs (#4145) by @dependabot[bot]
- Improved pg pooler docs and fixed formatting of env variables (#4139) by @paradoxloop

### Fixed

- *(webapp)* Show logs from connection page (#4140) by @kaposke
- Failed starting supervisor error when remote runner (#4141) by @TBonnin
- *(deploy)* Use same logic for models_json_schema in custom and prebuilt (#4142) by @kaposke
- *(deps)* Upgrade soap, tsup (#4149) by @bodinsamuel
- *(deps)* Upgrade tooling (#4150) by @bodinsamuel
- More descriptive errors for disabled sync configs (#4146) by @rossmcewan
- Adjustable log payload height (#4147) by @rossmcewan
- *(frontend-sdk)* Fix two-step credentials types (#4153) by @hassan254-prog

## [v0.59.13] - 2025-05-30

### Added

- *(canva)* Add support for Canva API via OAuth (#4114) by @lordsarcastic
- *(integrations)* Add support for JobAdder (#4120) by @lordsarcastic
- *(integrations)* Add support for paychex (#4126) by @hassan254-prog
- Download scripts from UI (#4113) by @kaposke
- *(cli)* Add init --zero  (#4112) by @bodinsamuel
- *(authorization)* Skip undefined/empty query parameter (#4124) by @hassan254-prog
- *(cli)* Zero yaml compile (#4116) by @bodinsamuel
- *(integrations)* Add support for Recruit CRM (#4131) by @lordsarcastic
- Add missing index for sync endpoint table (#4135) by @TBonnin
- *(terraform)* Ext-713 Add Terraform configuration and documentation (#4117) by @ChoqueCastroLD
- *(integerations)* Add support for confluence data center (#4136) by @hassan254-prog
- *(integrations)* Add support for Dropbox sign (#4019) by @lordsarcastic

### Changed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/2a2f80670459722b3b5ac3f1396a665c4a145818 by Victor Lang'at. Commit message: feat(workday): Update employee syncs to support incremental updates (#340) by @github-actions[bot]

### Fixed

- *(deps)* Upgrade cookie-parser (#4130) by @bodinsamuel
- *(slack)* Ts is not always present (#4128) by @bodinsamuel
- GET /connection/id consistent response when invalid credentials (#4122) by @TBonnin
- Sync status shouldn't return finishedAt when RUNNING (#4133) by @TBonnin

## [v0.59.12] - 2025-05-28

### Fixed

- *(cli)* Detect nango folder correctly (#4125) by @bodinsamuel

## [v0.59.11] - 2025-05-27

### Added

- Add lang param to connect-ui docs (#4121) by @kaposke

### Changed

- Release script to use short live github token by @TBonnin

### Fixed

- *(cli)* Send sdkVersion (#4111) by @bodinsamuel

## [v0.59.8] - 2025-05-27

### Added

- Add comprehensive Microsoft OAuth setup guide (#3706) by @devin-ai-integration[bot]
- *(syncConfig)* Store sdk version along syncConfigs, onevents (#4106) by @bodinsamuel
- *(connect-ui)* Spanish and german translations (#4109) by @kaposke
- Localize providers.yaml for connect-ui (#4105) by @kaposke
- Add async tag to trigger action span (#4119) by @TBonnin
- New scripts types, expose in cli  (#4108) by @bodinsamuel

### Changed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/2b7780e2e3e58e807a204d643632d2066b46ba82 by Khaliq. Commit message: feat(google-calendar-events): Update google calendar events sync (#339) by @github-actions[bot]
- *(docs)* Improve microsoft client credential and business central documentation pages (#4110) by @hassan254-prog

### Fixed

- *(docs)* More specific docs on 1password SCIM Bridge (#4107) by @khaliqgant
- *(cli)* Prepare zero yaml  (#4118) by @bodinsamuel

## [v0.59.7] - 2025-05-23

### Added

- Do not await webhook forwarding (#4098) by @TBonnin

### Changed

- Use github app to push release commit by @TBonnin

### Fixed

- *(sdk)* Better handle 401 false positive (#4081) by @bodinsamuel
- *(response-saver)* Filter out undefined as well (#4102) by @khaliqgant
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/01b3b69a7006a15ffbf8f6428d14c8830d3b9570 by Khaliq. Commit message: fix(tests): Add back in recruiterflow tests (#338) by @github-actions[bot]
- *(express)* Correct querystring parsing in persist, support querystring in v1 (#4101) by @bodinsamuel
- Actually send billing events additional properties (#4099) by @TBonnin
- Race condition in processor tests (#4103) by @TBonnin

## [v0.59.3] - 2025-05-23

### Added

- *(billing)* Add dimensions to billing events  (#4087) by @TBonnin
- Add group max concurrency to tasks table (#4093) by @TBonnin
- *(connect-ui)* Localize frontend (#4089) by @kaposke
- Add warning about getMetadata caching in sync (#4097) by @TBonnin

### Changed

- *(docs)* Mention the action output 10mb limit (#4096) by @TBonnin
- *(scheduler)* Remove groups (#4094) by @TBonnin
- *(scheduler)* Remove unused groups table (#4095) by @TBonnin
- Update Facebook API endpoint from v15 (deprecated) to v22 (latest) (#4053) by @wub

### Fixed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/d8cbb291e1fbf8dd19b76726e5cb9e29cd842743 by lordsarcastic. Commit message: fix(recruiterflow): Add syncs for Recruiterflow (#336) by @github-actions[bot]
- *(save-responses)* Don't remove content type if not the default application/json & remove dupes (#4085) by @khaliqgant
- *(scheduler)* Max concurrency race condition (#4092) by @TBonnin
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/bc352a87848ac99c75164f24120275f40004aa77 by Hassan_Wari. Commit message: fix(jira): throw error instead of logging when metadata is not found (#337) by @github-actions[bot]

## [v0.59.1] - 2025-05-22

### Added

- *(proxy)* Dynamically parse retry response from body (#4056) by @hassan254-prog
- Add Zoho integration setup guide (ext-357) (#3748) by @devin-ai-integration[bot]
- *(recruiterflow)* Add support Recruiterflow (#4080) by @lordsarcastic
- Add ClickUp integration setup guide (ext-393) (#3746) by @devin-ai-integration[bot]
- Add Jira Data Center integration setup guide (ext-377) (#3744) by @devin-ai-integration[bot]

### Changed

- *(google-drive)* Further edits to the google drive file syncing (#4075) by @lordsarcastic
- Async actions (#4071) by @TBonnin
- Clean package-lock.json (#4082) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/43e42f3cff89fbdd40df7959403fcf010dd2b973 by lordsarcastic. Commit message: feat(recruiterflow): Add syncs for Recruiterflow (#333) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/2d7bf112d08ad9ed20b315e1822ca5fe7499ecaf by Victor Lang'at. Commit message: feat(linear): Add fetch teams action and related models (#334) by @github-actions[bot]
- Batch billing events (#4086) by @TBonnin

### Fixed

- *(proxy)* Do not append querystring on top of url (#4084) by @bodinsamuel
- *(server)* Fix nested query params parsing (#4088) by @hassan254-prog
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/67f3427392250f9aaa64544e33262ac5931a7b62 by Khaliq. Commit message: fix(groups): Fix recruiter groups (#335) by @github-actions[bot]
- *(api)* Tmp fix for rewriting express query (#4091) by @bodinsamuel

## [v0.59.0] - 2025-05-21

### Added

- *(scheduler)* Add retry_key and owner_key to the tasks table (#4030) by @TBonnin
- Set task ownerKey and retryKey (#4033) by @TBonnin
- *(docs)* Add link to jazzhr (#4039) by @khaliqgant
- *(integrations)* Add support for `Codegen` integration. (#4035) by @homanp
- Add comprehensive Linear OAuth setup guide (#3700) by @devin-ai-integration[bot]
- *(grammarly-scim)* Add support for Grammarly SCIM (#4038) by @lordsarcastic
- Adding GET /action/:id endpoint (#4044) by @TBonnin
- Add AWS integration setup guide (ext-398) (#3740) by @devin-ai-integration[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/6cec21b3abf07fd735a112400f333bc82fa1cade by Hassan_Wari. Commit message: feat(integrations): add gem syncs and actions (#326) by @github-actions[bot]
- *(integrations)* Handle hubspot rate limiting (#4046) by @hassan254-prog
- *(docs)* Add mention of smtp for self-hosted and remove Mailgun (#4047) by @TBonnin
- Trigger async actions (#4048) by @TBonnin
- Add FreshBooks integration setup guide (ext-388) (#3747) by @devin-ai-integration[bot]
- Add Attio integration setup guide (ext-399) (#3743) by @devin-ai-integration[bot]
- *(webapp/server)* Add time period filtering to sublogs (#4042) by @kaposke
- Add comprehensive Notion OAuth setup guide (#3698) by @devin-ai-integration[bot]
- *(server)* MCP server with actions as tools (#4012) by @kaposke
- Add on_async_action_completion column to webhook table (#4062) by @TBonnin
- Run async action sequentially per environment (#4054) by @TBonnin
- Send webhook when async actions complete (#4063) by @TBonnin
- Add async actions function to node-client (#4052) by @TBonnin
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/a6f435c297e9b05cfd56ccbf789937998e252587 by Hassan_Wari. Commit message: feat(gong): add call transcript sync (#331) by @github-actions[bot]
- Add comprehensive Airtable OAuth setup guide (#3703) by @devin-ai-integration[bot]
- Add comprehensive Gong setup guide (#3699) by @devin-ai-integration[bot]
- Add comprehensive GitHub App setup guide (#3707) by @devin-ai-integration[bot]
- Upgrade express, dd-trace, body-parser (#4078) by @bodinsamuel

### Changed

- Removing scheduler flags (#4017) by @TBonnin
- *(google-drive)* Update Google Drive integration documentation on downloading content (#4032) by @lordsarcastic
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/d260a955d0b011b3ae48ce1fb694803b5263c350 by Stylianos Mavrokoukoulakis. Commit message: feat(integrations): Add ClickSend integration provider (#316) by @github-actions[bot]
- Remove instance id in logger (#4031) by @bodinsamuel
- Document frontend sdk errors (#4034) by @hassan254-prog
- *(docs)* Missing mint.json entries (#4045) by @lordsarcastic
- Update netsuite tba docs for Non-admin role setup (#4055) by @viictoo
- Improve google docs with the rest of google aliases docs as well (#4058) by @hassan254-prog
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/0dd127a5ca14d79cf45de50510ad92f1fbcae47b by lordsarcastic. Commit message: feat(attio): Add in Attio templates (#327) by @github-actions[bot]
- *(deps)* Bump undici from 6.21.1 to 6.21.2 (#4050) by @dependabot[bot]
- Remove json pretty print pipe from header (#4077) by @viictoo
- *(deps)* Bump multer from 1.4.5-lts.1 to 2.0.0 in /packages/server (#4076) by @dependabot[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/5d88a77c2c4235155d396a038008a5a16dfb02db by Victor Lang'at. Commit message: feat(oracle-hcm): Implement unified employees sync and data mapping (#329) by @github-actions[bot]
- Nango MCP server (#4074) by @kaposke

### Fixed

- *(scheduler)* Decrease tasks table autovacuum factor settings (#4021) by @TBonnin
- *(cli)* FinishedAt type in SyncStatus (#4013) by @kaposke
- *(connect)* Support empty string in default (#4029) by @bodinsamuel
- *(orchestrator)* Fix dequeue long polling (#4023) by @TBonnin
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/b6912d841b36a04d0c43236bd80eb167e8b003e7 by Khaliq. Commit message: fix(docs & linear): Bump linear and update docs (#325) by @github-actions[bot]
- *(microsoft)* Remove prompt=consent (#4040) by @khaliqgant
- *(connect)* Wrong condition on preconfigured field (#4041) by @bodinsamuel
- Unrecognized key 'async' when triggering on-events script (#4043) by @TBonnin
- *(providers)* Fix lever authorization params (#4051) by @hassan254-prog
- Processor flacky test (#4049) by @TBonnin
- *(dryrun save-responses)* Fix check (#4064) by @khaliqgant
- *(github-app)* Trigger connect ui oauth flow (#4061) by @hassan254-prog
- Wrong diff for oneventscripts when deploying single integration (#4037) by @viictoo
- Mcp sdk installation (#4068) by @kaposke
- *(save-responses)* Fix metadata and header parsing (#4067) by @khaliqgant
- Mcp imports (#4069) by @kaposke
- *(webapp)* Delete button not working (#4060) by @kaposke
- *(email)* Sanitize html (#4066) by @bodinsamuel
- *(proxy)* Retry on token error, correctly clear cache (#4065) by @bodinsamuel
- *(webapp)* Sublogs scrolling (#4070) by @kaposke
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/bc9a471c483243fb43ad769d9d157ed9c6f88f62 by Khaliq. Commit message: fix(oracle-hcm-incremental): Oracle hcm incremental (#332) by @github-actions[bot]
- *(persist)* Format of errors in auth middleware (#4073) by @TBonnin
- *(deps)* Upgrade ws, jsdom (#4079) by @bodinsamuel

## [v0.58.7] - 2025-05-12

### Added

- *(integrations)* Add support for workday oauth (#3938) by @hassan254-prog
- *(logs)* Global search (#3906) by @bodinsamuel
- Delete old environments (and refactor delete old data) (#3928) by @kaposke
- *(integrations)* Add Confluence Basic Auth integration (#3961) by @viictoo
- *(integrations)* Make app secret hidden (#3967) by @hassan254-prog
- *(integrations)* Add support for adp (#3968) by @hassan254-prog
- *(integrations)* Add support for namely (#3962) by @hassan254-prog
- *(integrations)* Add support for ukg pro wfm (#3969) by @hassan254-prog
- *(docs)* Added documentation for Google drive support in sample app documentation (#3973) by @lordsarcastic
- *(integrations)* Add support for `Vercel` (#3974) by @homanp
- *(docs)* Add documentation around microsoft approval flow (#3964) by @lordsarcastic
- *(grammarly)* Added Grammarly to integrations (#3965) by @lordsarcastic
- *(integrations)* Add support for auth0 client credentials (#3978) by @hassan254-prog
- *(integrations)* Add support for ClickSend provider (#3959) by @steliosmavro
- *(api)* POST/PATCH/DELETE /integrations/:unique_key by @bodinsamuel
- *(jira)* Update Jira integration with multiple domain support (#3963) by @viictoo
- *(integrations)* Add support for cyberimpact (#3954) by @matthewbelair
- *(integrations)* Improve apollo and apollo auth (#3985) by @hassan254-prog
- *(docs)* Monday.com documentation (#3981) by @lordsarcastic
- *(webhooks)* Add in webhook support for Xero within Nango (#3934) by @viictoo
- *(jamf)* Add support for Jamf in Nango (#3988) by @lordsarcastic
- *(scheduler)* Dequeue on group key pattern (#3987) by @TBonnin
- *(web)* Add info box for CLI environment variable names (#3952) by @kaposke
- *(webapp)* Jump to specific time in logs (#3990) by @kaposke
- *(ui)* Billing page (#3989) by @bodinsamuel
- *(scheduler)* Add groups table (#3986) by @TBonnin
- *(ui)* Billing show usage (#3992) by @bodinsamuel
- *(api)* POST/PATCH/DELETE /integrations/:unique_key (#3982) by @bodinsamuel
- Add ServiceNow integration setup guide (ext-364) (#3742) by @devin-ai-integration[bot]
- Add Intuit integration setup guide (ext-379) (#3741) by @devin-ai-integration[bot]
- Add GitHub integration setup guide (ext-387) (#3745) by @devin-ai-integration[bot]
- Add Xero webhooks guide and update integration documentation (#3999) by @viictoo
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/dade55c80497f60d65612c9c15aec6f4ed8bb673 by Khaliq. Commit message: feat(github-app-oauth): add symlink (#320) by @github-actions[bot]
- *(supabase)* Add Supabase support to integrations (#3991) by @lordsarcastic
- Add comprehensive Salesforce OAuth setup guide (#3696) by @devin-ai-integration[bot]
- Send email via any smtp server (#4009) by @TBonnin
- *(integrations)* Add support for kandji (#4010) by @hassan254-prog
- *(scheduler)* Max concurrency aware dequeue query (#4002) by @TBonnin
- *(refresh-token)* Add offline_access scope (#4020) by @khaliqgant
- Add scheduler indexes for expired tasks query (#4016) by @TBonnin
- Add docs on figma rate limit per authenticated user (#4011) by @hassan254-prog
- *(google-drive)* Added support for Google Slides (#3996) by @lordsarcastic
- *(docs)* Enhance general information output with model details (#4000) by @viictoo
- *(integrations)* Add support for open-hands coding agent (#4018) by @homanp
- *(jazzhr)* Add support for JazzHR (#4014) by @lordsarcastic
- *(slack)* Add an alternate path for access_token if undefined (#4025) by @hassan254-prog
- *(microsoft-teams)* Microsoft: Obtain tenantId by decoding the access token instead of calling the /organizations endpoint (#4024) by @lordsarcastic

### Changed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/72842769cf8c5d3c0eb35a138411a924ad88f41a by Victor Lang'at. Commit message: feat(calendly): check calendly api v1 to v2 migration (#315) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/c69d76a5c47d0b6cbbbd30e73cba32d79d6ad8fb by Hassan_Wari. Commit message: feat(xero): update general ledger pagination logic (#318) by @github-actions[bot]
- April changelog (#3977) by @bastienbeurier
- *(eslint)* Manual pass over some folders (#3979) by @bodinsamuel
- *(fleet)* Expose a overrideNodeConfig function (#3984) by @TBonnin
- Update rate limit code snippet (#3966) by @kndwin
- *(deps-dev)* Bump vite from 6.3.3 to 6.3.4 (#3983) by @dependabot[bot]
- Document credentials validation errors (#4003) by @hassan254-prog
- *(scheduler)* Update groups max concurrency (#3997) by @TBonnin
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/7eb6ed09f2170198ebd5634ed47fe993d4fc85a9 by lordsarcastic. Commit message: feat(grammarly): Grammarly User provisioning (#319) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/2b43009ae28e2834c699a9856b0acb2b973aad78 by Guilherme Bassa. Commit message: feat(gusto): update employee actions (#322) by @github-actions[bot]
- New integrations method (#4004) by @bodinsamuel
- *(scheduler)* Decrease frequency of monitor worker (#4022) by @TBonnin

### Fixed

- *(plan)* Wrong condition on connection_with_scripts_max (#3953) by @bodinsamuel
- *(auth)* Github app custom token, copy buttons (#3956) by @bodinsamuel
- Wrong webhook duration in logs (#3955) by @kaposke
- Upgrade dependencies (#3957) by @bodinsamuel
- *(persist)* Adapt wording for batchDelete, log missing error (#3958) by @bodinsamuel
- *(webapp)* Apply default scopes for oauth2 (#3919) by @hassan254-prog
- *(billing)* Use orb (#3970) by @bodinsamuel
- *(api)* Only count enabled scripts (#3976) by @bodinsamuel
- *(billing)* Send events for all users (#3980) by @bodinsamuel
- *(ci)* Windows (#3971) by @bodinsamuel
- *(orb)* Batch events (#3993) by @bodinsamuel
- *(github-app-oauth)* Refresh user credentials when refreshing github app oauth connection (#3995) by @hassan254-prog
- *(microsoft)* Fix scope location in docs (#3998) by @khaliqgant
- *(api)* Accept empty scopes (#4008) by @bodinsamuel
- *(scheduler)* Allow skipping group update if locked (#4015) by @TBonnin
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/899da5a75bc1c949da81dd6e820c4b4c271c8b76 by Khaliq. Commit message: fix(linear): Linear users sync (#323) by @github-actions[bot]
- *(ui)* Billing page feedback (#4005) by @bodinsamuel
- Refresh connections (#4006) by @bodinsamuel
- *(github-app-oauth)* Don't exit early on an update setup_action (#4027) by @khaliqgant
- *(auth)* Can't detect popup with security headers (#4028) by @bodinsamuel

## [v0.58.6] - 2025-04-24

### Added

- *(integrations)* Add support for devin (#3889) by @hassan254-prog
- *(integrations)* Add support for gem (#3892) by @hassan254-prog
- *(integrations)* Add support for companycam (#3894) by @CharlesWithC
- *(integrations)* Add support for rootly (#3903) by @hassan254-prog
- *(integrations)* Add support for jira data center basic auth (#3902) by @hassan254-prog
- Calculate billable connections metric (#3900) by @TBonnin
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/7b9a44b3fbf9af77448779df5c41c67d825f9e1b by Victor Lang'at. Commit message: feat(xero): add bank transactions sync (#311) by @github-actions[bot]
- *(logs)* Always append accountId to msg (#3907) by @bodinsamuel
- *(ui)* Improve operation search, perf, caching (#3901) by @bodinsamuel
- Add github actions to close inactive issues/PRs (#3913) by @TBonnin
- Delete environments (#3899) by @kaposke
- *(providers)* Add support for incident.io (#3917) by @viictoo
- Add support for Sentry (#3925) by @viictoo
- *(integrations)* Add suport for redtail crm sandbox (#3918) by @hassan254-prog
- *(plans)* Add connections_max flag (#3931) by @bodinsamuel
- *(persist)* Log unchanged records (#3929) by @bodinsamuel
- Event tracking v2 (#3922) by @bodinsamuel
- *(ui, api, db)* Allow editing integration name via new field (#3882) by @steliosmavro
- *(api)* Enforce max cli version with flag (#2957) by @bodinsamuel
- *(cli)* Version command shorthand (#3942) by @kaposke
- *(api)* Enforce max connections (#3935) by @bodinsamuel
- Billing with Lago (#3927) by @TBonnin
- *(integrations)* Add support for docuware (#3941) by @hassan254-prog
- *(api)* Enforce max connections (again)  (#3949) by @bodinsamuel
- *(api)* GET /plans (#3950) by @bodinsamuel
- *(cli)* Add message when all files compile successfully in `nango dev` (#3908) by @kaposke

### Changed

- *(deps-dev)* Bump vite from 6.2.5 to 6.2.6 in /packages/webapp (#3893) by @dependabot[bot]
- Rename plans, fix add-on info (#3897) by @bastienbeurier
- *(scheduler)* Restart worker when exiting (#3909) by @TBonnin
- Fix Qualtrics API reference link (#3923) by @rguldener
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/ca76842e66fcedcf1e92465801c69c3dbe86d164 by lordsarcastic. Commit message: feat(microsoft-teams): Messages sync (#310) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/d3572f77463c8689ca6844336f4298c189e19560 by Khaliq. Commit message: feat(workday): Workday improvements (#314) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/900799a12446be9a45d10b6d6e72949b1663c1d8 by lordsarcastic. Commit message: feat(xero): Add credit notes support (#313) by @github-actions[bot]

### Fixed

- Fix typos across the docs (#3895) by @steliosmavro
- *(ui)* Logs fix history, virtualization, data loading and caching (#3888) by @bodinsamuel
- *(docker)* Incorrect providers path (#3896) by @bodinsamuel
- *(gong-oauth)* Make api_base_url_for_customer field not required (#3898) by @hassan254-prog
- *(cli)* Compile one file and symlink (#3905) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/8be22ff82e59b167081c83fa831d8352492fee26 by Hassan_Wari. Commit message: fix(g-calendar): events sync (#312) by @github-actions[bot]
- *(api)* Typo in file name (#3912) by @bodinsamuel
- *(cli)* Ignore symlink test for windows  (#3911) by @bodinsamuel
- *(persist)* Express error handler didn't use correct error response schema (#3915) by @TBonnin
- *(integrations)* Use the correct base url (#3904) by @hassan254-prog
- *(ui)* Disable cache when live (#3921) by @bodinsamuel
- *(auth)* Split Tableau from connection (#3926) by @bodinsamuel
- *(persist)* Fix lock id generation (#3932) by @TBonnin
- *(cli)* Correctly resolve file with fake extension (#3924) by @bodinsamuel
- *(auth)* Split Bill from connection (#3930) by @bodinsamuel
- *(jira)* Use endpoint that requires no scopes (#3937) by @khaliqgant
- *(cron)* Invalid lock ttl (#3936) by @bodinsamuel
- *(api)* PUT /sync/update-connection-frequency new format (#3940) by @bodinsamuel
- *(auth)* Split Signature from connection  (#3939) by @bodinsamuel
- *(integrations)* Fix integrations categories (#3944) by @hassan254-prog
- *(plans)* Store definitions, fix trial api path  (#3943) by @bodinsamuel
- *(jira-basic)* Update verification endpoint (#3947) by @khaliqgant
- *(deploy)* Cli should not pass empty string for actions' run (#3948) by @bodinsamuel
- *(auth)* Split Apple App Store from connection (#3945) by @bodinsamuel
- *(gem)* Fix gem integration (#3951) by @hassan254-prog
- *(auth)* Split Github App from connection  (#3946) by @bodinsamuel

## [v0.58.5] - 2025-04-11

### Added

- *(jwt)* Use dynamic credentials to build the jwt (#3862) by @hassan254-prog
- Add comprehensive Google OAuth setup guide (#3702) by @devin-ai-integration[bot]
- *(integrations)* Add support for shopify partner (#3869) by @kmclaugh
- *(logs)* Search in global field, index batchSave (#3877) by @bodinsamuel
- *(webapp)* Revamp error circles (#3873) by @kaposke
- *(integrations)* Enforce regex pattern matching for snowflake jwt (#3878) by @hassan254-prog
- *(integrations)* Add support for smartlead ai (#3879) by @hassan254-prog
- *(docs)* Add xero note about offline_access scope (#3880) by @khaliqgant
- *(db)* Add soft delete columns to environment (#3891) by @kaposke

### Fixed

- *(rateLimit)* Use dynamic size (#3868) by @bodinsamuel
- *(es)* Do not index meta (#3870) by @bodinsamuel
- *(rateLimit)* Correctly store limiter (#3872) by @bodinsamuel
- *(frontend)* Better modal handling (#3867) by @bodinsamuel
- *(integration-deploy)* Fix install of a public integration to install the latest version (#3871) by @hassan254-prog
- *(rateLimit)* Increase limit for providers.json (#3876) by @bodinsamuel
- Runner-sdk triggerSync signature (#3874) by @TBonnin
- Expose reason a task was expired (#3875) by @TBonnin
- Clearing cache of variant syncs deletes records of the base sync (#3883) by @TBonnin
- *(runner-sdk)* No need for a mutex (#3884) by @TBonnin
- *(integrations)* Workday require user to add tenant and hostname as connectionConfigs (#3887) by @hassan254-prog
- Do not increment/decrement DD metric if value = 0 (#3885) by @TBonnin
- *(logs)* Wrong es schema (#3886) by @bodinsamuel
- *(ui)* Switch size and alignement (#3890) by @bodinsamuel

## [v0.58.4] - 2025-04-08

### Added

- *(webapp)* Remember last environment (#3814) by @hassan254-prog
- *(integrations)* Add Support for Rock Gym Pro (#3857) by @matoviale
- *(fleet)* Add more Render server definition (#3860) by @bodinsamuel
- *(plan)* Trial  (#3803) by @bodinsamuel
- Rename environments (#3864) by @kaposke
- *(es)* Meta search (#3835) by @bodinsamuel
- Nango locks in scripts (#3863) by @TBonnin

### Changed

- Details about free trial (#3861) by @bastienbeurier
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/f4eaea1a0d7f791c11a1bb14be60c441e04d1ea2 by Khaliq. Commit message: feat(pagination-tests): Pagination & Fix groups (#305) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/e3fdb00a5adcdcff55a4aa13c72d81f5649c610e by Hassan_Wari. Commit message: feat(gong): calls sync and fetch transcript action (#306) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/0d8f99ec7a4a837e6bc447d7ad9d5af1cf0407c4 by Khaliq. Commit message: feat(xero): Add source for xero (#308) by @github-actions[bot]

### Fixed

- *(ui)* Create connection missing integration (#3859) by @bodinsamuel
- *(plan)* Typo in flag (#3856) by @bodinsamuel
- *(plan)* Use plan for tracer (#3848) by @bodinsamuel
- *(integrations)* Missing retry header for Slack (#3865) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/e80f61bb4fd37591e2c4c4a10932df038a50fd2d by Khaliq. Commit message: fix(cursor): Fix cursor and document (#307) by @github-actions[bot]
- *(plans)* Follow-up (#3866) by @bodinsamuel

## [v0.58.3] - 2025-04-04

### Added

- *(plan)* Replace is_capped (#3825) by @bodinsamuel
- *(azure-devops)* Implement support for Azure Devops (#3785) by @lordsarcastic

### Changed

- *(deps-dev)* Bump vite from 6.0.11 to 6.0.13 (#3818) by @dependabot[bot]
- Update .env.example (#3826) by @steliosmavro
- *(deps)* Bump tar-fs and testcontainers (#3812) by @dependabot[bot]
- Webhook can execute for 1 hour (15mins previously) (#3815) by @TBonnin
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/fa13e02ca460a0d35b94ba868ecaad94df542b88 by Khaliq. Commit message: feat(unification): HRIS employees unification (#301) by @github-actions[bot]
- Xero oauth step guide (#3844) by @hassan254-prog
- Edit limits (#3845) by @bastienbeurier
- Nango on AWS ECS guide (#3830) by @TBonnin
- When there is a connect ui document, link to that for the setup guide (#3751) by @lordsarcastic
- *(deps-dev)* Bump vite from 6.2.4 to 6.2.5 in /packages/webapp (#3851) by @dependabot[bot]

### Fixed

- Update nango-runner package to utilize soap package 1.1.10 (#3840) by @colinbjohnson
- *(docs)* Docs update openai format (#3842) by @khaliqgant
- *(deps)* Upgrade vitest, axios, zod (#3841) by @bodinsamuel
- *(docker)* Cleanup (#3838) by @bodinsamuel
- Display git hash in api and UI (#3843) by @bodinsamuel
- *(connect-ui)* Show unique_key suffix when integration names are du… (#3846) by @steliosmavro
- *(integrations)* Remove the pattern in Avalara for the client. (#3852) by @hassan254-prog
- *(docs)* Doc improvements (#3855) by @khaliqgant
- *(cli)* Remove global store to allow tests to reuse code (#3850) by @bodinsamuel

## [v0.58.2] - 2025-04-03

### Added

- *(integrations)* Add support for employment hero (#3817) by @hassan254-prog
- *(plans)* Table migration (#3807) by @bodinsamuel
- *(docs)* Update trigger sync docs (#3816) by @kaposke
- Add billed records metrics (#3819) by @TBonnin
- *(plan)* Create free plan for new account (#3822) by @bodinsamuel
- *(ui)* Webpack -> vite (#3780) by @bodinsamuel

### Changed

- March changelog + improvements (#3824) by @bastienbeurier
- *(test)* Provide more seeder for unit test (#3823) by @bodinsamuel
- Reference pagination callback within  docs (#3827) by @hassan254-prog
- Remove some metrics dimensions (#3829) by @TBonnin
- *(deploy)* Use docker image for prod server (#3836) by @bodinsamuel

### Fixed

- Webhook response (#3832) by @TBonnin
- *(cli)* Compile only scripts in the nango yaml config (#3811) by @hassan254-prog
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/4cbeb70d391664de869f961664f7fc49fb95f510 by Hassan_Wari. Commit message: fix(outloook): properly fetch email attachments (#302) by @github-actions[bot]
- *(api)* GET /api/v1/integrations new format (#3833) by @bodinsamuel
- *(test)* Fix failing tests for windows (#3834) by @hassan254-prog
- *(scriptConfig)* Don't use disallowed character for the function name (#3837) by @khaliqgant

## [v0.58.1] - 2025-04-01

### Added

- *(attio)* Add retry parsing (#3791) by @khaliqgant
- Add AI demo (#3793) by @bastienbeurier
- *(integrations)* Add support for xero client credentials (#3798) by @hassan254-prog
- *(integrations)* Add sipport for rippling shop app (#3799) by @hassan254-prog
- Add Outreach integration setup guide (ext-368) (#3749) by @devin-ai-integration[bot]
- *(api)* Add sync_mode param to /sync/trigger (#3795) by @kaposke
- Nango to respond/forward webhook immediately (#3801) by @TBonnin
- *(node-client)* Support sync_mode in triggerSync (#3805) by @kaposke
- *(ai-toolkit)* Openai scripts format (#3796) by @khaliqgant
- *(integrations)* Add support for github pat (#3800) by @hassan254-prog
- *(pagination)* Add pagination callback function  (#3810) by @hassan254-prog

### Changed

- *(api)* Refactor POST /sync/trigger (#3782) by @kaposke

### Fixed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/0e151ef434f0216827ff9efd05f1edc445554889 by Khaliq. Commit message: fix(action-retries): Action default (#291) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/7a609effae7837d0a6e022fb7f603c0acb54b57e by Khaliq. Commit message: fix(hibob): Fix hibob employees sync (#292) by @github-actions[bot]
- *(refresh)* Missing last_fetched_at (#3789) by @bodinsamuel
- *(ui)* Use correct API hostname (#3777) by @bodinsamuel
- *(providers.yaml)* Retry for 403 for google cal and hibob connect UI (#3788) by @khaliqgant
- *(docs)* Reported documentation issues (#3786) by @lordsarcastic
- Cors issue (#3790) by @bodinsamuel
- Fleet fallback db url (#3787) by @TBonnin
- *(api)* POST /logout new format (#3794) by @bodinsamuel
- Abort all scripts when timing out (#3797) by @TBonnin
- *(env)* Missing NANGO_PUBLIC_SERVER_URL (#3804) by @bodinsamuel
- *(auth)* Oauth2_cc support authorization_params (#3792) by @bodinsamuel
- *(docs)* Fix bad imports (#3808) by @khaliqgant
- *(api)* Make sync_mode optional in /sync/trigger (#3813) by @kaposke
- Do not block request if rate limit cannot be computed (#3806) by @TBonnin
- *(email)* Upgrade client, missing async/await (#3809) by @bodinsamuel
- *(docs)* Fix endpoint usage (#3820) by @khaliqgant

## [v0.57.6] - 2025-03-26

### Added

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/81232fa2f7ba4437afce3783fe2e67496bd8d865 by devin-ai-integration[bot]. Commit message: feat(bitdefender): add get-company-details action (#288) by @github-actions[bot]
- *(integrations)* Add support for active campaign (#3773) by @hassan254-prog
- *(ring-central)* Add retry-after parsing (#3778) by @khaliqgant

### Changed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/79f8071b446e46a65352fc2c7c6a942719e1c1f4 by lordsarcastic. Commit message: feat(github): push github sync to public templates (#260) by @github-actions[bot]
- *(docs)* Clean up miro instructions (#3774) by @khaliqgant
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/2e48c6b3be900666e113cd74f1af78de17fbfb54 by Khaliq. Commit message: feat(ring-central): Ring central operations (#290) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/f4678ca5ae168739b821ecb520fda00e3b84e6ff by devin-ai-integration[bot]. Commit message: feat: Add One Drive integration provider (#270) by @github-actions[bot]
- 2 metrics about ingested records (#3781) by @TBonnin

### Fixed

- *(logging)* Remove log (#3775) by @khaliqgant
- Connection is already deleted when executing pre-connection-deletion (#3772) by @TBonnin
- Make Slack notifications aware of sync variants (#3771) by @TBonnin
- *(cli)* Reup validation error message (#3779) by @bodinsamuel
- *(api)* Split routes (#3776) by @bodinsamuel
- *(runner-sdk)* Forward props in uncontrolledFetch (#3783) by @kaposke

## [v0.57.5] - 2025-03-25

### Added

- Add comprehensive Quickbooks OAuth setup guide (#3693) by @devin-ai-integration[bot]

### Changed

- *(deploy)* Staging use unified image (#3767) by @bodinsamuel

### Fixed

- *(logs)* Buffer context, log oauth2 http calls (#3765) by @bodinsamuel
- *(persist)* Only report the size and count of modified records (#3764) by @TBonnin
- *(connection)* Decryption without a secret key would void credentials (#3769) by @bodinsamuel
- *(api)* GET /api/v1/environment new format (#3766) by @bodinsamuel

## [v0.57.4] - 2025-03-25

### Added

- *(credentials-check)* Add bitdefender verification script (#3760) by @khaliqgant
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/f2d2c6b9565c9fe84d72ae1503949d6fd3b8cd59 by Hassan_Wari. Commit message: feat(quickbooks): add write actions for journal entry (#285) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/d2fd05d76c0c409bb37dddd8c451118a0d6e20e5 by Khaliq. Commit message: feat(databricks): add list warehouses action (#287) by @github-actions[bot]

### Changed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/ae0732ad718ce5910ef0e3890e4f304b62220870 by Khaliq. Commit message: feat(cursor+google-car): More cursor tweaks + settings action (#284) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/37bbc8985fa36d0ab6368fd2c117cce780a638b2 by lordsarcastic. Commit message: feat(netsuite-tba): Add a fetch-fields action for netsuite-tba (#283) by @github-actions[bot]

### Fixed

- ShouldRefreshCredentials to return false if credentials_expires_at is set (#3754) by @TBonnin
- *(runner)* Do not exit on unhandledRejection (#3756) by @TBonnin
- *(guru-scim)* Update guru scim (#3757) by @khaliqgant
- *(types)* Use nango standard config from types (#3759) by @khaliqgant
- *(cron)* Unify error reporting, envs, logging (#3731) by @bodinsamuel
- *(cron)* Delete all old data (#3712) by @bodinsamuel
- *(cli)* Deduplicate records when using batchSave in CLI (#3761) by @hassan254-prog
- Check record is not null in removeMetadata (#3758) by @TBonnin
- *(ui)* Show correct message for credentials error (#3762) by @bodinsamuel
- *(logs)* Do not fallback on unknown operation id (#3738) by @bodinsamuel
- *(refresh)* Only update attempts once per day (#3736) by @bodinsamuel
- *(refresh)* Short-circuit if exhausted, trycatch hooks (#3734) by @bodinsamuel
- *(credentials)* Split JWT from connection (#3729) by @bodinsamuel
- *(connection)* Merge issue (#3763) by @bodinsamuel
- *(connect-ui)* Do not detect closed auth-window (#3755) by @hassan254-prog

## [v0.57.3] - 2025-03-21

### Added

- *(integrations)* Add support for trakstar hire (#3752) by @hassan254-prog
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/bee0032882d7169ec818a79b56bb0c18a470c86c by devin-ai-integration[bot]. Commit message: feat(dropbox): add folder-content action (#267) by @github-actions[bot]

### Changed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/40232a42fa89e73045ce320640d3212dd1b340b3 by devin-ai-integration[bot]. Commit message: feat(google-drive): update schema for folder-content action (#268) by @github-actions[bot]
- Credentials refresh & validity (#3739) by @bastienbeurier

### Fixed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/50a138a00917f508e60c929e2197ad7fc2f9c474 by Khaliq. Commit message: fix(google-drive): support all drives (#272) by @github-actions[bot]
- *(CLI)* Nango.proxy should throw if request fails (#3753) by @TBonnin
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/4082e738d90d3501418d3c697e877f713157c6d4 by Khaliq. Commit message: fix(google-cal): minor cleanup and add whoami (#274) by @github-actions[bot]

## [v0.57.2] - 2025-03-20

### Added

- Add comprehensive Zendesk OAuth setup guide (#3701) by @devin-ai-integration[bot]
- Add comprehensive Intercom OAuth setup guide (#3695) by @devin-ai-integration[bot]
- Add accountId dimension to execution duration metrics (#3711) by @TBonnin
- *(hooks)* Reorder provider specific code under the provider instead of the type  (#3717) by @hassan254-prog
- *(integrations)* Add support for Callrail (#3728) by @thomask
- *(connect)* Allow authorization_params (#3726) by @bodinsamuel
- *(connect)* Accept param detectClosedAuthWindow (#3732) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/f27ad9f14703a95af2af01868b718ace1a2c5b49 by Victor Lang'at. Commit message: feat: add Linkedin messages sync. (#263) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/0c343e6a682f3807f56736dab1982267bb7d5a52 by devin-ai-integration[bot]. Commit message: feat(box): add folder-content action (#265) by @github-actions[bot]
- Add comprehensive Jira OAuth setup guide (#3704) by @devin-ai-integration[bot]
- Add comprehensive Confluence OAuth setup guide (#3705) by @devin-ai-integration[bot]
- *(verification)* Add verification method for ghost admin (#3737) by @hassan254-prog
- *(integrations)* Add support for figma scim (#3733) by @hassan254-prog
- *(verification)* Add verification script for aws-iam (#3735) by @hassan254-prog

### Changed

- *(eslint)* Import order as warning (#3721) by @bodinsamuel
- Slack notification sent via proxy instead of using an action (#3722) by @TBonnin

### Fixed

- *(logs)* Compute index name from operation id (#3719) by @bodinsamuel
- *(verification)* Not all providers have a valid method or script (#3723) by @hassan254-prog
- *(logs)* Catch parsing error (#3724) by @bodinsamuel
- *(logs)* Remove usage of kvstore (#3725) by @bodinsamuel
- *(connections)* Fill refresh columns, fix row_to_json types (#3718) by @bodinsamuel
- *(refresh)* Incorrect condition for stale connections, missing expires_at for api_key (#3727) by @bodinsamuel
- *(refresh)* Missing last_fetched_at update (#3730) by @bodinsamuel

## [v0.57.1] - 2025-03-17

### Added

- *(persist)* Add accountId dimension to records metrics (#3676) by @TBonnin
- Add accountId dimension to secretKey auth (#3678) by @TBonnin
- Add GET /records metrics (#3677) by @TBonnin
- *(providers)* Normalize credentials interpolation within providers (#3679) by @hassan254-prog
- *(logs)* Add http duration and context (#3680) by @bodinsamuel
- *(connect)* Telemetry (#3684) by @bodinsamuel
- Add comprehensive Shopify OAuth setup guide (#3683) by @devin-ai-integration[bot]
- *(integrations)* Add support for oracle fusion cloud hcm (#3694) by @hassan254-prog
- Add metric for records total count per account (#3709) by @TBonnin
- *(verification)* Make verification check more robust  (#3666) by @hassan254-prog
- *(integrations)* Add support for microsoft client credentials (#3715) by @hassan254-prog
- *(integrations)* Add support for pandadoc api key (#3716) by @hassan254-prog

### Changed

- Enterprise self-hosted improvements (#3670) by @bastienbeurier
- Update architecture diagram (#3685) by @bastienbeurier
- Cron job to export connection count metric to dd (#3686) by @TBonnin
- Move AI use-cases to getting started section (#3689) by @rguldener
- *(metrics)* We also want connections with syncs/actions/webhooks count (#3688) by @TBonnin
- Disable Slack notification by @TBonnin
- Pass accountId to log context to use it in metrics (#3710) by @TBonnin

### Fixed

- Fix real-time sync docs info (#3673) by @bastienbeurier
- *(ui)* Logs duration format, timestamp format (#3675) by @bodinsamuel
- *(verification)* Fix verification for unipile (#3682) by @hassan254-prog
- *(logs)* Put date in operation id (#3687) by @bodinsamuel
- Remove withSchema in query by @TBonnin
- *(jobs)* Drop where deleted index (#3681) by @bodinsamuel
- *(cron)* Delete old data (#3690) by @bodinsamuel
- *(logs)* Set auth operation as cancelled when expired (#3691) by @bodinsamuel
- *(db)* Drop unused table schedules  (#3692) by @bodinsamuel
- Use knex Transaction for all queries within a transaction (#3714) by @TBonnin
- *(connection)* Split refresh function (#3674) by @bodinsamuel
- *(node)* Remove leftover console.log (#3720) by @bodinsamuel

## [v0.57.0] - 2025-03-12

### Added

- *(integrations)* Add support for razorpay (#3650) by @hassan254-prog
- *(jobs)* Add index without deleted (#3651) by @bodinsamuel
- *(integrations)* Add anthropic admin (#3645) by @viictoo
- *(connect)* Store operation_id in DB (#3661) by @bodinsamuel
- *(integrations)* Add support for tldv (#3659) by @hassan254-prog
- *(link-pagination)* Add in baseUrlOverride (#3665) by @khaliqgant
- *(insights)* Add auth graph, show all states (#3663) by @bodinsamuel
- *(integration)* Add missive support (#3664) by @miles-kt-inkeep
- *(providers)* Add verification endpoints (untested) (#3643) by @viictoo
- *(providers)* Add api verification endpoint (3 of 6) (#3642) by @viictoo
- *(providers)* Connect ui documentation (1 of 10) (#3648) by @lordsarcastic
- Add AI use-cases link, improve services page, avoid duplicating real-time sync pages (#3668) by @bastienbeurier
- *(sdk)* Allow a sync to be started from the sdk (#3671) by @khaliqgant
- *(cli-deploy)* Deploy scripts for a specific api (#3660) by @viictoo
- *(integrations)* Add support for readwise and readwise reader (#3669) by @hassan254-prog

### Changed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/7a63ea86f4ec62b2370f93ca1acf894204554b30 by lordsarcastic. Commit message: feat(linear): GraphQL introspection (#254) by @github-actions[bot]
- *(deps)* Bump axios from 1.7.9 to 1.8.2 (#3646) by @dependabot[bot]
- Differentate runner database url (#3644) by @TBonnin

### Fixed

- *(otlp)* Manual span by @bodinsamuel
- Show model in sync webhook log operation (#3641) by @TBonnin
- *(logs)* Do not await more logs  (#3649) by @bodinsamuel
- *(ui)* Tag padding, and SyncRow alignment (#3657) by @bodinsamuel
- *(auth)* Log endUser (#3656) by @bodinsamuel
- Set missing application_name in knex connection config (#3658) by @TBonnin
- *(es)* Prepare fields for duration and context (#3655) by @bodinsamuel
- *(connection)* Store metadata for refresh  (#3653) by @bodinsamuel
- *(logs)* Stop awaiting logs (#3654) by @bodinsamuel
- *(jobs)* Remove usage of deleted (#3652) by @bodinsamuel
- *(otlp)* Manual span (#3647) by @bodinsamuel
- *(webhooks)* Use same retry and logging as proxy (#3662) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/31bf1d42bcb17db1818e84163da38595dfc9a333 by Khaliq. Commit message: fix(compilation-test): resolve all aliases before compiling (#259) by @github-actions[bot]

## [v0.56.4] - 2025-03-07

### Fixed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/7d8ef4a445a02c6f8c4da217952cc0cb488e94f9 by Khaliq. Commit message: fix(schema): Schema should always be updated (#255) by @github-actions[bot]
- *(cli)* Add metadata section for docs (#3640) by @khaliqgant

## [v0.56.3] - 2025-03-07

### Fixed

- *(cli-deploy)* Concurrent deployment throws an error and ruins future (#3639) by @khaliqgant

## [v0.56.2] - 2025-03-07

### Added

- *(docs)* Document sync variant in docs reference (#3607) by @TBonnin
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/0172dcf2019baf9c98b7c5f59f224d6fb444350f by Victor Lang'at. Commit message: feat(google-drive): add fetch-folders and upload-document actions; en… (#248) by @github-actions[bot]
- Add sigint and sigterm support for all services (#3620) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/31eacd0661a1cbbd151accef42b41632d5ba0b53 by Khaliq. Commit message: feat(gorgias): add symlink (#243) by @github-actions[bot]
- *(veriifcation)* [nan-2856] additional scim verification checks (#3627) by @khaliqgant
- *(http)* Add env to change agent (#3597) by @bodinsamuel
- Add sentry again (#3623) by @bodinsamuel
- *(integrations)* Add support for sharepoint online v2 oauth2_cc (#3633) by @hassan254-prog
- *(generate:docs)* Add specific option for integration templates (#3638) by @khaliqgant

### Changed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/c0b1166087c87bc71acd6a477c9ea2450a7b4980 by devin-ai-integration[bot]. Commit message: refactor: replace zod validation pattern with nango.zodValidateInput() (#240) by @github-actions[bot]
- 300+ to 400+ APIs (#3637) by @bastienbeurier

### Fixed

- Refactor script result handler (#3621) by @TBonnin
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/a53b152611212714834516f56c78fc8737154403 by Khaliq. Commit message: fix(microsoft-teams): fix pagination and org unit (#250) by @github-actions[bot]
- *(provider)* Fix mip (#3624) by @hassan254-prog
- Fixing typographical errors (#3612) by @clarencepenz
- *(es)* Make nullable fields undefinable, dissociate Message and Operation (#3548) by @bodinsamuel
- *(oauth2)* Fix authorization params miss interpolation logic (#3628) by @hassan254-prog
- *(oauth)* Improve callback html response  (#3626) by @bodinsamuel
- *(kvstore)* Move feature flags to dedicated package  (#3625) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/914da07de9a9ceded03d5db81183901b39ff4bd0 by Khaliq. Commit message: fix(hubspot): clean up typing (#252) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/5c6b4c01169363dd0b49da58f830772e116bfc91 by Khaliq. Commit message: fix(schema): bump the version (#253) by @github-actions[bot]
- *(mip)* Update token response interpolation (#3630) by @hassan254-prog
- *(kvstore)* Move Locking (#3631) by @bodinsamuel
- Fail action when output is >10mb (#3629) by @TBonnin
- *(agent)* Better default for axios (#3632) by @bodinsamuel
- *(telemetry)* Remove logs (#3635) by @bodinsamuel
- *(es)* Do not wait some calls, change sharding (#3634) by @bodinsamuel
- *(syncConfig)* Runs is nullable, not models  (#3636) by @bodinsamuel

## [v0.56.1] - 2025-03-04

### Added

- *(integrations)* Add support for blackbaud basic (#3616) by @hassan254-prog

### Fixed

- *(db)* Clean up models, use read-only for more calls (#3613) by @bodinsamuel
- *(zod-validation)* Return the parsed zod (#3622) by @khaliqgant

## [v0.56.0] - 2025-03-04

### Added

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/71af92e2df493bcaada30310cb1de04f17252315 by Victor Lang'at. Commit message: feat(outlook): add calendars and events sync (#241) by @github-actions[bot]
- *(cli)* Dynamically load extraneous dependency (#3601) by @bodinsamuel
- *(cli-docs)* Cli command to generate integration readme files (#3614) by @khaliqgant
- *(cron)* Delete old jobs data  (#3619) by @bodinsamuel

### Changed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/8d6f366ac10909f31486123e808403e935884bb8 by Khaliq. Commit message: feat(paylocity): Add paylocity (#244) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/2001c1fd1c40ed7ec49f76ee0fccbe527a3d7891 by Daniel Roy Lwetabe. Commit message: feat(box): file sync (#235) by @github-actions[bot]
- Add Feb changelog + update popular APIs (#3610) by @bastienbeurier

### Fixed

- Remove usage of getEndUserByConnectionId (#3609) by @TBonnin
- *(db)* Allow using read-only replica (#3605) by @bodinsamuel
- *(db)* Use read-only for getProviderConfig (#3611) by @bodinsamuel
- *(telemetry)* Remove unused logs (#3599) by @bodinsamuel
- *(api)* GET /scripts/config (#3598) by @bodinsamuel
- Temporary disabling actions slack and bigquery reporting (#3615) by @TBonnin
- *(runner-sdk)* Support variant in getRecordsByIds (#3608) by @TBonnin
- *(gorgias-api)* Remove api so can have parity (#3603) by @khaliqgant
- *(figma)* Update token requests method and endpoints (#3618) by @hassan254-prog

## [v0.55.0] - 2025-02-28

### Added

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/49a5924e33dfbd90019b0ee4889267611cd03b42 by Hassan_Wari. Commit message: feat(sage-intacct): add accounts sync (#230) by @github-actions[bot]
- Add support for mip (#3556) by @viictoo
- *(integrations)* Add support for quickbase (#3570) by @viictoo
- *(integrations)* Add support for openai admin keys (#3573) by @viictoo
- Modify /sync/ API endpoints to support variant (#3567) by @TBonnin
- Add support for variant when fetching records (#3569) by @TBonnin
- *(node-client)* Add support for sync variants (#3568) by @TBonnin
- Add redirect url instruction to quickstart (#3574) by @kaposke
- *(docs)* Google drive documentation improvements (#3571) by @viictoo
- *(integrations)* Improvements and fixes - openai administration docs (#3583) by @viictoo
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/cc191be294b00835509cd3b084c52413fdf1e201 by Khaliq. Commit message: feat(updated-at): add updatedAt to the drive sync (#236) by @github-actions[bot]
- *(cli)* Log http calls (#3581) by @bodinsamuel
- Add support for sync variant in runner-sdk/cli (#3582) by @TBonnin
- *(integrations)* Add support for check (#3553) by @dannylwe
- Expore variant in nango sync webhook (#3589) by @TBonnin
- *(oauth)* Add a configurable code parameter for oauth2 in the callback url (#3593) by @hassan254-prog
- *(ui)* Show sync variant on connections page (#3588) by @TBonnin
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/2c9acd0392d5cec68e7c6e2ecc7f221a15c5b8fd by Victor Lang'at. Commit message: feat(integrations): add folders  & labels sync (#237) by @github-actions[bot]
- *(integrations)* Add support for lemlist (#3591) by @hassan254-prog
- *(integrations)* Fixes for mip: add separate on prem and cloud provider (#3585) by @viictoo
- Add API endpoints and functions to create/delete sync variants (#3600) by @TBonnin

### Changed

- Create popular category for APIs (#3584) by @bastienbeurier
- Update popular APIs (#3592) by @bastienbeurier
- Update retry strategy (#3596) by @bodinsamuel
- Clarify the difference between sharepoint v1 and v2 (#3602) by @hassan254-prog
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/6c11a188e1033fa81643ac561da82dea7324f530 by Victor Lang'at. Commit message: chore: update gorgias types (#238) by @github-actions[bot]

### Fixed

- *(connection)* Import should reset auth errors (#3558) by @bodinsamuel
- *(orchestrator)* Return 408 on timeout (#3537) by @bodinsamuel
- *(proxy)* Remove token from payload, rewrite headers building (#3557) by @bodinsamuel
- *(compile-error)* Remove unneeded conditions (#3572) by @khaliqgant
- *(integrations)* Fix authorization url for amazon selling partner (#3575) by @hassan254-prog
- *(ui)* Change switch color, scroll to settings (#3577) by @bodinsamuel
- *(ui)* Display script name on template page (#3576) by @bodinsamuel
- *(proxy)* Upload file as binary (#3551) by @hassan254-prog
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/65024747895e5b17dd87cdfaef28dfaaf19e184b by Khaliq. Commit message: fix(basecamp-types): type fixes (#234) by @github-actions[bot]
- *(proxy)* Refresh connection between retries  (#3566) by @bodinsamuel
- *(proxy)* Refresh connection between retries (again) (#3587) by @bodinsamuel
- *(api)* Reup otlp check (#3586) by @bodinsamuel
- *(ui)* Use singular for operation type (#3579) by @bodinsamuel
- *(ui)* Show endpoint types (#3578) by @bodinsamuel
- *(api)* Redac logged headers when calling v1/ (#3580) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/90e3f5fccc4e484aace20a89b4d16347a1da8918 by Khaliq. Commit message: fix(g-cal): tighten up types (#239) by @github-actions[bot]
- *(logs)* Make drawer selectable (#3595) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/49885316fc606079fd36f2d19a9e267c0921a662 by Khaliq. Commit message: fix(gorgias): Fix endpoint (#242) by @github-actions[bot]
- *(db)* Parametrize pool size  (#3604) by @bodinsamuel
- *(fleet)* Do not fetch next page if no more nodes (#3606) by @TBonnin

## [v0.54.0] - 2025-02-24

### Added

- *(zod-validation)* Add built in zod validation helper (#3423) by @khaliqgant
- *(integrations)* Add support for airtable pat (#3545) by @hassan254-prog
- *(records)* Use read replicas when possible (#3546) by @bodinsamuel
- *(es)* Add indexed retry object for http logs (#3543) by @bodinsamuel
- *(proxy)* Full rewrite, controlled backoff, better logging, shared logic, etc. (#3540) by @bodinsamuel
- Add categories to Netsuite TBA API (#3552) by @bastienbeurier
- *(guru-scim)* Add missing headers (#3549) by @dannylwe
- *(integrations)* Add support for sage-intacct-oauth-support (#3547) by @hassan254-prog
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/5f29fa5fc99c08095484475335272fad17b98ed9 by Victor Lang'at. Commit message: feat(netsuite-tba): add netsuite actions (#226) by @github-actions[bot]
- *(gorgias-basic)* Add support for gorgias auth (#3554) by @dannylwe
- *(integrations)* Add support for amazon selling partner api (#3538) by @hassan254-prog
- *(integrations)* Add support for appstle-subscriptions (#3559) by @hassan254-prog
- *(sdk)* Add uncontrolledFetch (#3564) by @bodinsamuel

### Changed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/8a200cf137b88e4ff1cea948b24122548cabbe5c by Hassan_Wari. Commit message: feat(netsuite): update syncs to incremental (#225) by @github-actions[bot]
- *(deps-dev)* Bump vitest from 2.1.8 to 2.1.9 (#3544) by @dependabot[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/9a101f7434dd1ed4a80fb2ccc358db5897fe19bf by Hassan_Wari. Commit message: feat(shopify): orders sync (#227) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/38595e571ef708d7057c2bd674d6cc2cb4967efb by Daniel Roy Lwetabe. Commit message: feat(dropbox): document sync should have modified date (#228) by @github-actions[bot]

### Fixed

- Fix python snippet in webhook verification docs (#3541) by @bastienbeurier
- Fix frontend docs (#3539) by @bastienbeurier
- *(types)* Move proxy to pkg  (#3542) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/3fc19d74a8d80c9241765feb77824c5499d2f795 by Khaliq. Commit message: fix(confluence): confluence type issue (#231) by @github-actions[bot]
- *(basecamp)* Assign accountId if only one (#3555) by @khaliqgant
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/3930f76c4f104c09eb8d696568ab9d00abea8fb7 by Khaliq. Commit message: fix(basecamp): bump versions (#233) by @github-actions[bot]
- *(metadata-stub)* Override metadata if coming from getConnection (#3565) by @khaliqgant

## [v0.53.2] - 2025-02-19

### Added

- *(sdk)* Ignore _nango_metadata field in batchSave, batchUpdate, batchDelete (#3513) by @nalanj
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/120d94fee1f01ecb7dcbfc62d69d5b5093008821 by Khaliq. Commit message: fix(scopes): add more explicit scopes (#216) by @github-actions[bot]
- *(integrations)* Whitelist unzipper package (#3445) by @hassan254-prog
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/430b033a09eaaa10852e517a39513abb4d29454f by Victor Lang'at. Commit message: feat(brightcrowd): add sync  for books and pages (#214) by @github-actions[bot]
- Add guide to document setMergingStrategy (#3426) by @TBonnin
- Introduce sync variant (#3521) by @TBonnin
- *(runner)* GetObjectsById (#3475) by @nalanj
- *(sync variant)* Add sync variant to schedule and nangoProps (#3522) by @TBonnin
- *(docs)* Started on docs for getRecordsById (#3525) by @nalanj
- *(integrations)* Add support for jira data center api key (#3524) by @hassan254-prog
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/63f5660d9ea0daaf0eb172cb45a671730c15616d by Khaliq. Commit message: feat(.nango): add .nango directory (#221) by @github-actions[bot]
- *(pagination)* Add support for dot notation in the body (#3533) by @khaliqgant
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/15f347fc31e313187510eacf64776de1bee25b6a by Victor Lang'at. Commit message: feat(quickbooks): add create bill and create purchase order actions (#223) by @github-actions[bot]
- *(guru-scim)* Add provider support (#3534) by @dannylwe

### Changed

- Add integration counts to webflow sync (#3506) by @nalanj
- Add script to automate changelog generation for providers (#3517) by @nalanj
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/faf3fb9c6a79231c7907524dbe13ca724c99423c by Khaliq. Commit message: feat(google-drive): output the mimeType (#218) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/100844ca03f7615d11f115c743294599a7dcdd6a by Khaliq. Commit message: feat(google-drive): Add root level sync (#219) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/be37b30de5b50a93196ab51de9b369c2727d3031 by Khaliq. Commit message: feat(google-docs): update actions (#220) by @github-actions[bot]
- A patch to fix typographical and grammatical errors (#3527) by @clarencepenz
- *(dd)* Try to change some spampling (#3518) by @bodinsamuel
- Integrations changelog (#3526) by @nalanj
- Update basic auth configuration field names 1 of 3 (#3532) by @viictoo

### Fixed

- *(records)* Wrong nextMerging cursor when last record was not updated (#3499) by @TBonnin
- *(persist)* Filter external ids to remove 0x00 (#3498) by @nalanj
- *(logs)* Ignore irrelevant headers in HTTP message (#3504) by @bodinsamuel
- Set orchestrator and jobs request size limit to 10mb (#3484) by @TBonnin
- *(logs)* Unify HTTP logs and retry (#3503) by @bodinsamuel
- Authenticate memory warning logs from runner to persist (#3507) by @TBonnin
- Wait for 10 successes to consider a runner healthy (#3505) by @TBonnin
- *(sdk)* Lower sample for validation error (#3508) by @bodinsamuel
- *(unauthenticated)* Allow connection config to be created (#3512) by @khaliqgant
- 10 successful reqs to runner /healthy for cloud only (#3510) by @TBonnin
- *(tracing)* Tag usr across the infra (#3511) by @bodinsamuel
- *(webapp)* Log operation tooltips (#3514) by @nalanj
- *(shortcut)* Fix verification link (#3520) by @khaliqgant
- Pause schedules when disabling integration (#3519) by @TBonnin
- *(webapp)* Fix mistake where I mixed up icons (#3523) by @nalanj
- *(rateLimit)* Improve compute strategy (#3516) by @bodinsamuel
- *(logs)* Correctly identify internal logs (#3515) by @bodinsamuel
- *(ui)* Env settings design feedback (#3509) by @bodinsamuel
- *(ui)* Table row hover (#3528) by @bodinsamuel
- *(ui)* Inline script configuration (#3529) by @bodinsamuel
- *(logs)* Missing created_at in sdk logs (#3531) by @bodinsamuel
- *(connectionRefresh)* Force salesforce refresh on error, add metrics (#3530) by @bodinsamuel
- *(dd)* Track webhook with metrics (#3535) by @bodinsamuel
- *(logs)* Ignore more headers in http logs (#3536) by @bodinsamuel

## [v0.53.1] - 2025-02-11

### Added

- *(persist)* Add endpoint to get records (#3463) by @nalanj
- Runner use new image (#3468) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/5ccdb8a0cfc1f9d972bd25aee1dbb4a1efa97dc2 by Andrew Karanja. Commit message: feat(basecamp): added fetch-todolists action (#213) by @github-actions[bot]
- *(server)* Separate auth related webhooks into their own log context (#3427) by @nalanj
- *(persist)* Add support for activityLogId to get records endpoint (#3476) by @nalanj
- *(connection)* Add span on refresh credentials (#3482) by @bodinsamuel
- *(web)* Refine logs display in UI (#3481) by @nalanj
- *(loom-scim)* Provider support (#3488) by @AndrewKaranja
- *(paylocity)* Paylocity support (#3492) by @AndrewKaranja
- *(integrations)* Add support for rippling (#3501) by @hassan254-prog
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/7fa2654b348debd340494149baab849011692b00 by Khaliq. Commit message: feat(recharge): add email (#215) by @github-actions[bot]
- *(integrations)* Add support for salesforce cdp (#3363) by @hassan254-prog
- *(1password-scim)* Support for 1password-scim (#3486) by @AndrewKaranja

### Changed

- New Slack channel to request new APIs (#3477) by @bastienbeurier
- Standardize providers.yaml display names (#3478) by @bastienbeurier
- Document how to show list of integrations in the Connect UI (#3480) by @bastienbeurier
- Document HTTP request retry behavior (#3489) by @bastienbeurier
- *(zapier)* Broken image link (#3495) by @viictoo
- Document re-authorization flow (#3491) by @bastienbeurier
- *(deps-dev)* Bump esbuild from 0.17.19 to 0.25.0 (#3500) by @dependabot[bot]
- Typographical error (#3502) by @clarencepenz

### Fixed

- *(runner-sdk)* Catch void this.log (#3474) by @TBonnin
- *(ui)* Connection create, re-up integration list (#3479) by @bodinsamuel
- Decrypt provider config in refreshConnections (#3485) by @TBonnin
- Fix typographical error (#3487) by @clarencepenz
- *(types)* Connection -> DBConnection (#3470) by @bodinsamuel
- *(connection)* Incorrect connection id (#3497) by @bodinsamuel
- Fix typo in frontend.mdx (#3494) by @spookyuser
- *(docker)* Stop building runner (#3490) by @bodinsamuel
- *(persist)* Correct validation and types (#3483) by @TBonnin
- *(jobs)* Logs track_deletes results (#3493) by @bodinsamuel

## [v0.53.0] - 2025-02-06

### Added

- *(persist)* Enable filtering records by external id (#3458) by @nalanj
- *(sap-concur)* SAP Concur provider support (#3453) by @AndrewKaranja
- *(support)* Add support for Gemini integration (#3336) by @Maina-Francis
- *(api)* Get records by IDs (#3466) by @bodinsamuel

### Changed

- *(fleet)* Simplify node config overrides (#3450) by @TBonnin
- *(fleet)* Remove deployment commit_id column (#3451) by @TBonnin
- *(plain)* Connect ui docs for plain (#3465) by @hassan254-prog
- *(minimax)* Updated minimax provider yaml. (#3464) by @AndrewKaranja
- Node client get records by ids (#3471) by @bodinsamuel

### Fixed

- *(shared)* Keep agents from cloning in simple-oauth2 (#3447) by @nalanj
- *(ui)* Display correct sync type  (#3454) by @bodinsamuel
- *(db)* Sync_type casing (#3456) by @bodinsamuel
- *(shared)* Clean up agent config stuff (#3457) by @nalanj
- *(api)* GET /records new format (#3448) by @bodinsamuel
- *(api)* Get records filter should accept uppercase and combined (#3460) by @bodinsamuel
- *(webhooks)* Remove webhook response body from webhook logging (#3462) by @nalanj
- *(ui)* Correct field when updating webhooks secondary url (#3461) by @bodinsamuel
- *(types)* SyncConfig -> DBSyncConfig (#3459) by @bodinsamuel
- *(integration-template-tests)* Remove output and content length header (#3467) by @khaliqgant
- *(docs)* Warn on docs mismatch, and update providers to remove all warnings (#3469) by @nalanj
- *(npm)* Put types pkg as prod dependency (#3473) by @bodinsamuel
- *(cron)* Automatic refresh token was not passing decrypted connection (#3472) by @bodinsamuel

## [v0.52.5] - 2025-02-05

### Added

- *(ui)* Environment settings revamp (#3432) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/184791e39a290d706aaf92b04042f0bc7feb9d31 by Khaliq. Commit message: fix(recharge): add subscription id (#211) by @github-actions[bot]
- *(docs)* Backfill missing docs due to multiple providers for same API (#3403) by @nalanj
- *(minimax)* Added minimax support (#3364) by @AndrewKaranja
- *(basecamp)* Store basecamp response in the connection config (#3455) by @khaliqgant
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/08cd7cb0ea8fb6a1908fe8b645f67abf27a0af67 by Khaliq. Commit message: feat(basecamp): add action to do a user lookup (#212) by @github-actions[bot]

### Changed

- Cleanup legacy runner management (#3425) by @TBonnin
- Clarify integration steps (#3435) by @bastienbeurier
- Show connect UI gif (#3436) by @bastienbeurier
- Be more explicit about callback URL redirect safeguards (#3439) by @bastienbeurier
- Fleet improvements (#3438) by @TBonnin
- Bump vitest to 2.1.9 (#3449) by @nalanj

### Fixed

- Fleet to fetch all nodes at once (#3429) by @TBonnin
- Deel provider (#3434) by @TBonnin
- *(server)* Log instance id from render instead of random id and catch unhandled (#3433) by @nalanj
- *(tests)* Test forwardWebhook (#3424) by @nalanj
- *(server)* Only log last part of instance id for render (#3437) by @nalanj
- *(server)* Put whitespace in front of instance id, if it's there (#3440) by @nalanj
- *(server)* Override agent toJSON (#3441) by @nalanj
- *(ui)* Env settings should reset on switching env (#3442) by @bodinsamuel
- *(docs)* PauseSync fix (#3443) by @khaliqgant
- Set Slack scope_separator to comma (#3430) by @mpotter
- Always update logo when updating apis in webflow (#3446) by @nalanj
- *(ui)* Feedback env settings page (#3444) by @bodinsamuel
- *(cli)* Fix dryrun bug after shared removal (#3452) by @nalanj

## [v0.52.4] - 2025-02-03

### Added

- *(persist)* Deep merge records in batchUpdate (#3386) by @nalanj
- Add support for merging strategy into the runner sdk (#3420) by @TBonnin
- *(support)* Adds support for xAI Integration (#3345) by @Maina-Francis
- *(integrations)* Added provider support for commercetools (#3347) by @AndrewKaranja
- *(retell-ai)* Added retell ai support (#3365) by @AndrewKaranja
- *(integrations)* Add support for drupal (#3378) by @hassan254-prog

### Changed

- Improve diagrams + add one for auth (#3431) by @bastienbeurier

### Fixed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/7fec650269eb82e8cf775a7dcb010b715a8a0e06 by nalanj. Commit message: fix: Update basecamp docs to fix mintlify error (#209) by @github-actions[bot]
- *(api)* Better check for json content-type  (#3428) by @bodinsamuel
- *(api)* Req.is is not as reliable as expected by @bodinsamuel
- *(dependencies)* Upgrade frontend dependencies (#3418) by @bodinsamuel

## [v0.52.3] - 2025-01-31

### Added

- *(pagination)* Add flag to optionally add params to body (#3404) by @hassan254-prog
- *(integrations)* Split greenhouse apis into seperate providers (#3331) by @hassan254-prog
- *(integrations)* Add support for grafana (#3422) by @hassan254-prog

### Changed

- Revamp design of older changelog assets (#3416) by @bastienbeurier
- Public key deprecation guide (#3421) by @bastienbeurier

### Fixed

- *(docs)* Fix link for zapier connect (#3414) by @khaliqgant
- *(api)* Enforce content-type when possible (#3410) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/58c8dad986716d17821d17a7b452ea9d28f2d007 by Khaliq. Commit message: fix(optionals): chaining (#208) by @github-actions[bot]
- *(webapp)* Fix code generation for two_step (#3415) by @hassan254-prog

## [v0.52.2] - 2025-01-30

### Fixed

- *(auth)* Reup connectionId check (#3413) by @bodinsamuel
- *(ui)* Properly debounce/abort logs search (#3412) by @bodinsamuel
- Eslint pass (#3406) by @bodinsamuel
- *(cli)* Remove directory requirement in verification service (#3417) by @nalanj

## [v0.52.1] - 2025-01-30

### Added

- *(integrations)* Add support for document360  (#3340) by @miles-kt-inkeep
- *(integration)* Set scope separator for instagram (#3390) by @jape-dev
- *(runner)* Use new SDK (#3297) by @bodinsamuel
- *(calendly)* Add  webhook routing scripts and update latest providers.yaml (#3381) by @viictoo
- Adds documents access requirements and setup guide for Slack integration (#3327) by @Maina-Francis
- *(integrations)* Add support for Twilio (#3393) by @bodinsamuel
- *(integrations)* Add support for Zuora (#3388) by @hassan254-prog
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/02abedc52f79adfeddab977a1aaff45aaaa92fe0 by Khaliq. Commit message: feat(whoami): add whoami endpoint for intercom (#206) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/d5fb82cc3d8f080ac157ac0b783f979358b3ec40 by Khaliq. Commit message: feat(recharge): add next_charge_scheduled_at (#207) by @github-actions[bot]
- Add changelog assets (#3398) by @bastienbeurier
- *(persist)* Add support for merging strategy (#3389) by @TBonnin
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/5f6b7afb40a161e3c7b09bdb17764c0a099744cd by Francis Maina. Commit message: feat(google): adds fetch-documents actions for Google Docs and Google Sheets (#204) by @github-actions[bot]
- *(zapier-scim)* Add integration guide and configuration for Zapier SCIM (#3400) by @viictoo
- *(cli)* Allow init to create any directory name (#3338) by @nalanj

### Changed

- Remove Kapa from docs (#3391) by @bastienbeurier
- Move changelog to Mintlify (#3392) by @bastienbeurier
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/bbb59c9daf078b41c0f6c37dc19f1d2c108ba496 by Victor Lang'at. Commit message: feat(gorgias):  implement gorgias user provisioning using only the necessary User fields and add corresponding tests: (#199) by @github-actions[bot]
- Document simpler way to retrieve connection ID in dev (#3395) by @bastienbeurier
- Default to dark theme (#3396) by @bastienbeurier
- Nango webhook ref (#3394) by @bastienbeurier
- Pagination reference (#3405) by @bastienbeurier
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/f922ae99610d196540aa0790465d507567e22c82 by Andrew Karanja. Commit message: feat(basecamp): todos sync (#205) by @github-actions[bot]
- Compress changelog images + update changelog format (#3408) by @bastienbeurier
- *(logs)* Bump elasticsearch to 8.17.0 (#3399) by @nalanj

### Fixed

- *(jobs)* Wait until runner is reachable before registering (#3397) by @TBonnin
- *(persist)* Fix express.json limit (#3401) by @TBonnin
- *(webhooks)* Regression where body wasn't logged after webhook log enrichment (#3402) by @nalanj
- *(proxy)* Apply query params outside axios (#3361) by @bodinsamuel
- *(cli)* Update dry run to exclude nango prop on output.json files (#3411) by @nalanj
- *(ui)* Change copy for connection create (#3407) by @bodinsamuel
- *(ui)* Copy snippets with secrets (#3409) by @bodinsamuel

## [v0.51.0] - 2025-01-28

### Added

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/ef41e344c36cc7f3252d6e9b10734175d143e9d7 by Hassan_Wari. Commit message: feat(recharge): add upsert and customers sync (#203) by @github-actions[bot]
- *(records)* Add upserting/updating records merging strategy (#3379) by @TBonnin

### Changed

- Improve publish script (#3383) by @bodinsamuel

### Fixed

- Package.json by @bodinsamuel
- *(node-client)* UpdateSyncConnectionFrequency parameters (#3380) by @TBonnin
- *(docs)* Make webflow sync more graceful (#3382) by @nalanj
- *(docs)* Fix provider line parsing in webflow sync. (#3384) by @nalanj
- Fix list connections params in Node SDK (#3372) by @bastienbeurier
- *(tests)* Fix a few flaky tests (#3385) by @nalanj

## [v0.50.0] - 2025-01-28

### Added

- *(server, orchestrator, jobs, runner)* More descriptive action errors (#3279) by @nalanj
- *(integrations)* Add support for prive (#3359) by @hassan254-prog
- *(server)* Log webhooks from syncs separate from the sync (#3312) by @nalanj
- *(server)* Enrich webhook errors (#3319) by @nalanj
- *(cli)* Use runner sdk (#3375) by @bodinsamuel

### Changed

- Update package.json by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/afbb2c9d02de716d997f348d5e514adbc7c91651 by Victor Lang'at. Commit message: feat(quickbooks): Quickbooks CDC for incremental sync (#202) by @github-actions[bot]

### Fixed

- Use netsuite-tba for docs (#3362) by @nalanj
- *(slack)* Fix input/output, env, verbosity (#3368) by @bodinsamuel
- *(jobs)* Fix small bug in wehbook code that never closed log (#3377) by @nalanj

## [v0.49.0] - 2025-01-27

### Changed

- Clarify unification docs (#3367) by @bastienbeurier

### Fixed

- *(npm)* Correct publish command (#3371) by @bodinsamuel

## [v0.48.4] - 2025-01-27

### Added

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/ea5ecf44c4030313fea953267b5d7a10cdbc54c3 by Khaliq. Commit message: feat(linear): add users sync (#196) by @github-actions[bot]
- *(integrations)* Add support for Microsoft business central (#3309) by @hassan254-prog
- Providers package  (#3308) by @bodinsamuel
- *(render)* Add throttling so fleet never reaches render api limit (#3311) by @TBonnin
- *(api)* Track request content length (#3316) by @bodinsamuel
- Package runner-sdk (#3317) by @bodinsamuel
- *(docs)* Connection ui documentation (#3315) by @AndrewKaranja
- *(integrations)* Add support for odoo cc (#3348) by @hassan254-prog
- *(gw)* Gebrüder weiss provider support (#3341) by @AndrewKaranja
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/5b096d2ad50f9b93ddb341b0c25684d0afa948aa by Andrew Karanja. Commit message: feat(notion): added notion create database row action (#195) by @github-actions[bot]
- *(integrations)* Add support for basecamp (#3339) by @hassan254-prog
- *(lucid-scim)* Provider support docs (#3326) by @AndrewKaranja
- *(integrations)* Add support for recharge (#3357) by @hassan254-prog
- *(emarsys)* Add permissions to connect ui page (#3355) by @hassan254-prog
- *(providers)* Use new package (#3322) by @bodinsamuel

### Changed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/0231344d5821810c541337c541cb4d5098ad6945 by Khaliq. Commit message: feat(quickbooks): Quickbooks more syncs (#197) by @github-actions[bot]
- Move shared/utils/http.ts to utils package (#3321) by @nalanj
- Bring back sample app instructions (#3332) by @bastienbeurier
- Allow console.log in the cli package (#3334) by @nalanj
- *(deps)* Bump undici from 6.12.0 to 6.21.1 (#3342) by @dependabot[bot]
- Rename custom integration builder to custom integrations (#3356) by @bastienbeurier
- *(deps-dev)* Bump vite from 5.4.6 to 5.4.12 (#3369) by @dependabot[bot]

### Fixed

- Publish failed (#3307) by @bodinsamuel
- *(jobs)* Closing logic (#3310) by @TBonnin
- *(jobs)* Try to use a check loop to make that one supervisor test not fail (#3313) by @nalanj
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/1fcbee8c7de13e545e95ba49dd77c50f823de10d by Khaliq. Commit message: fix(google-drive): id should be an object (#198) by @github-actions[bot]
- *(fleet)* Set correct image for noopNodeProvider (#3320) by @TBonnin
- *(fleet)* RUNNING to IDLE is a valid state transition (#3323) by @TBonnin
- *(proxy)* Fix proxy header construction for two_step (#3314) by @hassan254-prog
- *(http)* Use keepAlive and agent (almost) everywhere (#3318) by @bodinsamuel
- *(jobs)* Sync_type validation (#3325) by @bodinsamuel
- *(runner)* Tweak runner idling retry logic (#3324) by @TBonnin
- *(integrations)* Fix emarsys-oauth typo (#3329) by @hassan254-prog
- *(webapp)* Handle null sync_type to stop ui error (#3330) by @nalanj
- *(github-app)* Public links are set in the integration (#3335) by @khaliqgant
- *(ui)* Environment picker arrow placement (#3328) by @bodinsamuel
- *(ui)* Correctly clear cache, prevent renaming integration with active connections (#3333) by @bodinsamuel
- *(fleet)* If no running runner fallback to outdated (#3352) by @TBonnin
- *(fleet)* Wait  (#3349) by @TBonnin
- Delete aws IAM verification (#3353) by @TBonnin
- *(webapp)* Limit json display on connections to 250kb (#3350) by @nalanj
- *(server)* Fix errors on CUSTOM auth integrations (#3346) by @nalanj
- *(connect)* Open oauth popen up for github app oauth (#3344) by @bodinsamuel
- First requests to runner fails when new runner comes online (#3354) by @TBonnin
- *(webapp)* Crash when env switching on teams page (#3360) by @nalanj
- *(docs)* Updates Mailgun connect-ui guide with missing image and improved steps  (#3358) by @Maina-Francis

## [v0.48.3] - 2025-01-15

### Changed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/d9e724026f9b2d353f889358e8adba6d862576b6 by Andrew Karanja. Commit message: feat(metabase): Implement Metabase user provisioning with create, delete, and list functionality (#184) by @github-actions[bot]

### Fixed

- *(build)* Missing version upgrade and types (#3305) by @bodinsamuel
- *(fleet)* Render error cause is swallowed by the logger  (#3303) by @TBonnin
- *(types)* NangoProps use DBSyncConfig (#3304) by @bodinsamuel
- *(cli)* Fix order of cleaning up headers (#3306) by @nalanj

## [v0.48.2] - 2025-01-14

### Added

- *(docs)* Add lattice connect ui docs (#3197) by @Maina-Francis
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/7ef0f492acada858cfb5bbb6552d79547e0b08b5 by Francis Maina. Commit message: feat(integration): adds user provision for both lattice and lattice-scim (#164) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/0b7c69e5020d6d1df470650c07f7cce17b84f53f by Khaliq. Commit message: feat(xero-general-ledger): add xero general ledger sync (#168) by @github-actions[bot]
- *(stack-trace)* [nan-2433] script execution add stack trace (#3211) by @khaliqgant
- *(integrations)* Add support for SAP successfactors (#3199) by @hassan254-prog
- *(verification)* Adds api verification endpoint priority integrations (#3208) by @Maina-Francis
- *(verification)* Adds verification endpoint to 1st batch of providers (#3216) by @Maina-Francis
- *(docs)* Basic auth configuration field names (#3217) by @dannylwe
- *(docs)* Add verification endpoints (5 of 6) (#3218) by @dannylwe
- *(docs)* Connect ui (#3223) by @dannylwe
- *(integrations)* Add support for BuiltWith (#3220) by @gkhngyk
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/180367b088002d6c8037f914e2bcf2845e49bbc6 by Khaliq. Commit message: fix(linear): add project milestone and mapping logic (#177) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/221856865ce8dbbda7d792d91e0d2b4e030f4fc8 by Khaliq. Commit message: feat(workday): add workday syncs (#178) by @github-actions[bot]
- *(frontend)* Add sourcemaps to frontend package (#3212) by @izakfr
- *(integrations)* Add gong scim support (#3230) by @dannylwe
- *(integrations)* Add support for Scrape.do (#3228) by @gkhngyk
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/b6b69765c5586a896224958b09ab297359babbc7 by Francis Maina. Commit message: feat: adds Smartsheet user provisioning (#179) by @github-actions[bot]
- *(integrations)* Add support for La Growth Machine (#3232) by @gkhngyk
- *(integrations)* Add support for FindyMail (#3233) by @gkhngyk
- *(api)* POST /environments (#3273) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/6892edd2087195670ad8a23c3570337098d339f4 by Daniel Roy Lwetabe. Commit message: feat(gong): add user sync (#182) by @github-actions[bot]
- *(integrations)* Add support for sharepoint online v1 (#3274) by @hassan254-prog
- *(integrations)* Add airtable scim support (#3271) by @viictoo
- *(integrations)* Add support for shopify api key (#3288) by @hassan254-prog
- *(ui)* Create environment UI (#3280) by @bodinsamuel
- Add application_name to fleet db url + db pool max (#3295) by @TBonnin
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/72ee577834f0b8a2e58b928ef78d6898c27d4029 by Victor Lang'at. Commit message: feat(netsuite): add journal-entry sync and mapping functionality (#193) by @github-actions[bot]
- *(integrations-shopify-scim)* Shopify SCIM provider (#3278) by @AndrewKaranja

### Changed

- Polish on-event script docs (#3206) by @bastienbeurier
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/4d5a887fab31f57da73e11754007fbec495a2e6b by Khaliq. Commit message: feat(linear): Add create linear issue action (#166) by @github-actions[bot]
- Broken link (#3207) by @bastienbeurier
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/393f41ce3cec827b3bd5e64ca5d0f21c1f16a2af by Khaliq. Commit message: feat(stripe): Stripe subscriptions sync (#170) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/b677108466794784f6fae162367d6b6d3c2561df by Khaliq. Commit message: feat(whoami): whoami for hubspot and airtable (#173) by @github-actions[bot]
- Reapply reverted prior commit from Docker upgrade (#3229) by @nalanj
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/c07b3945787e86004f3da1ac0f3e187d8402eb50 by Khaliq. Commit message: feat(whoami): Add whoami endpoints (#174) by @github-actions[bot]
- *(connect-ui)* Chorus connect ui docs (#3243) by @hassan254-prog
- *(connect-ui)* Sendgrid connect ui docs (#3244) by @hassan254-prog
- *(connect-ui)* Gainsight-cc connect ui docs (#3245) by @hassan254-prog
- *(connect-ui)* Freshsales connect ui docs (#3249) by @hassan254-prog
- Use singleFork in vitest (#3241) by @nalanj
- Only truncate records table once for those tests (#3239) by @nalanj
- Upgrade vitest (#3238) by @nalanj
- Add option to skip creating an env for account seeder (#3240) by @nalanj
- *(server)* Add application name to db config (#3214) by @nalanj
- Upgrade to typescript 5.7.2 (#3255) by @bodinsamuel
- *(webapp)* Update scrapedo logo to 62x62 (#3257) by @nalanj
- Update koala snippet (#3253) by @nalanj
- Remove sentry (#3259) by @bodinsamuel
- *(connect-ui)* Freshservice connect ui docs (#3254) by @hassan254-prog
- Upgrade eslint (+ plugins) (#3262) by @bodinsamuel
- *(ci)* Re-up docker image build (#3269) by @bodinsamuel
- *(connect-ui)* Guru connect ui docs (#3251) by @hassan254-prog
- Upgrade dependencies (#3267) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/8dbe98d7243d724b03a9ba61c68c5942082a6c4a by Victor Lang'at. Commit message: feat(jira-basic): victor-langat/ext 348 fetch list of teams from jira basic (#187) by @github-actions[bot]
- Fix up handler type (#3282) by @nalanj
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/67ff2090bed55553baa29e7086ef6f4811c2b677 by Victor Lang'at. Commit message: feat(quickbooks): victor-langat/ext 448/quickbooks general ledger sync (#191) by @github-actions[bot]
- Use computed matrix for clients tests (#3289) by @nalanj
- Unit test env fix (#3294) by @nalanj
- Restructure docs (#3301) by @bastienbeurier

### Fixed

- *(docs)* Use logos from github rather than our app (#3209) by @nalanj
- *(docs)* Add ability to run webflow sync by workflow displatch (#3210) by @nalanj
- *(jobs)* Do not exit on unhandledRejection (#3213) by @TBonnin
- Move triggering actions out of transations (#3215) by @TBonnin
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/ca6b1621897f940b5a1fbc5aa884099a5ef928e8 by Khaliq. Commit message: fix(xero): Add xero tests and update group for General Ledger (#169) by @github-actions[bot]
- *(webapp)* [nan-2439] add connection to filter so the page is filtered once the popover is closed (#3221) by @khaliqgant
- *(build)* Bump docker image versions to 20.18 (#3201) by @nalanj
- *(sync-status)* [nan-2207] add connection_id to response (#3224) by @khaliqgant
- *(json-schema)* [nan-1680] parse the json schema to push to the configs table (#3226) by @khaliqgant
- *(active-logs)* [nan-2448] remove active logs for disabled syncs (#3227) by @khaliqgant
- *(datadog-api-key)* [nan-2459] prefix with api (#3250) by @khaliqgant
- *(sync status)* [nan-2141] also only grab enabled syncs (#3222) by @khaliqgant
- *(all)* Fix deprecated tsconfig error (#3234) by @nalanj
- *(server)* Clean up createConnectionSeed signature (#3235) by @nalanj
- *(api)* Unify end user shape (#3246) by @bodinsamuel
- Sync API clarify response, remove operation name in UI (#3247) by @bodinsamuel
- *(insights)* Clarify UTC (#3252) by @bodinsamuel
- *(server)* Handle missing connection id and provider config (#3256) by @nalanj
- *(webapp)* Fix unquoted string for Koala (#3258) by @nalanj
- *(webapp)* Add new koala endpoints to CSP (#3260) by @nalanj
- *(aircall)* Aircall alias doesn't work for nested objects (#3266) by @khaliqgant
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/8603fb34fc5331f014ed83b753782b8c0e2337eb by Khaliq. Commit message: fix(smartsheet): Add scopes (#185) by @github-actions[bot]
- *(ui)* Environment picker v2 (#3261) by @bodinsamuel
- Track_deletes only deletes records from previous jobs (#3268) by @TBonnin
- *(docker)* Fix up docker-compose in root of repo to handle empty vars correctly (#3270) by @nalanj
- *(cors)* Allow sentry headers (#3272) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/5484ff7d906f68df8abe6153c801d5b8ab293c15 by Khaliq. Commit message: fix(smartsheet): small model tweaks (#186) by @github-actions[bot]
- *(webapp)* Remove the need for env (#3275) by @bodinsamuel
- *(server)* Oauth callback crash due to query (#3277) by @nalanj
- *(server)* Roll back ddtrace (#3283) by @nalanj
- *(cli)* Remove deprecated docker compose (#3276) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/045c631624c6cb3c089e1053f8f44bd1a4455886 by Samuel Bodin. Commit message: fix(github): remove demo scripts (#190) by @github-actions[bot]
- *(connect)* Remove overflow on unmount (#3285) by @bodinsamuel
- *(insights)* Syncs were counted multiple times (#3287) by @bodinsamuel
- *(connect)* Safari content disappearing bug  (#3286) by @bodinsamuel
- *(docker)* Stop building staging, prod, enterprise in favor of unified (#3281) by @bodinsamuel
- *(fleet)* Image override might contain the commitId tag (#3292) by @TBonnin
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/f50953a098da66d8fb087267464e571db91d8576 by Victor Lang'at. Commit message: fix(netsuite-tba): handle optional timeZone reference in location sync (#194) by @github-actions[bot]
- *(cli)* Remove header prefix on dry-run (#3298) by @nalanj
- Determine nango yaml version (#3300) by @TBonnin
- Fix log copy when setting frequency on script deployment (#3299) by @TBonnin
- *(types)* Copy SDK types to @types (#3302) by @bodinsamuel

## [v0.48.1] - 2024-12-19

### Added

- *(docs)* Generate pre-built tooling table (#3191) by @nalanj

### Fixed

- *(server)* Fix case of duplicate connectionId with different providers for /connections/:id (#3198) by @nalanj
- *(server)* /connections/:connectionId New Format (#3200) by @nalanj
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/7eda6278e02e663067843ec98b9fd5ee830aa175 by nalanj. Commit message: fix(linkedin): Fix endpoint for linkedin (#167) by @github-actions[bot]
- *(logs)* Correctly truncate logs based on bytes size (#3203) by @TBonnin
- *(environment-id)* EnvironmentId not required for getEnvironmentVariables call (#3204) by @khaliqgant
- *(aircall)* Aircall basic extends aircall (#3202) by @khaliqgant

## [v0.48.0] - 2024-12-18

### Added

- *(cli)* Support saving error responses in dryrun (#3138) by @nalanj
- *(integration)* Back fill missing base url (#3155) by @hassan254-prog
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/652ac8560ed492acc840d5337ef53450aa8b12d6 by Francis Maina. Commit message: feat(integration): adds ramp user-provision integration (#152) by @github-actions[bot]
- *(api)* GET /connection returns end_user (#3169) by @bodinsamuel
- *(api)* GET /connection search in end user (#3170) by @bodinsamuel
- *(fleet)* Add tracing around supervisor plan/execute (#3163) by @TBonnin
- *(docs)* Webflow sync (#3156) by @nalanj
- *(integrations)* Add support for lastpass (#3171) by @hassan254-prog
- *(exact-online)* Add reset headers for exact online (#3185) by @khaliqgant
- *(website)* Add webflow sync action (#3178) by @nalanj
- *(integration)* Adds support for Canva SCIM (#3184) by @Maina-Francis
- *(webhooks)* Enable all types by default (#3189) by @bodinsamuel
- *(integrations)* Update basic auth configuration field names (#3190) by @hassan254-prog
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/f7a51d95fb67185db9bfb016979802196dca9c53 by Hassan_Wari. Commit message: feat(lastpass): add integrations for lastpass (#159) by @github-actions[bot]
- *(integrations)* Add support for emarsys oauth (#3192) by @hassan254-prog

### Changed

- Remove old templates + polish (#3175) by @bastienbeurier
- *(eslint)* Restrict-template-expressions (#3186) by @bodinsamuel
- Api unification (#3188) by @bastienbeurier
- *(ci)* Generate docs dynamically in pre-commit hook (#3183) by @nalanj
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/70080800c8ad09181a643f4f20f85c4e5634dbbe by Khaliq. Commit message: feat(gorgias): [ext-251] gorgias ticket (#162) by @github-actions[bot]

### Fixed

- *(docs)* Update 'Build your own' link in use cases in docs (#3168) by @nalanj
- *(server)* Drastically reduce memory usage in proxy (#3172) by @nalanj
- Fix broken links (#3176) by @khaliqgant
- *(base-url)* Fix lastpass base url (#3181) by @hassan254-prog
- *(docs)* Update lastpass to new doc structure (#3182) by @nalanj
- *(api)* POST /webhook new format (#3179) by @bodinsamuel
- *(config)* Various bug fixes (#3187) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/cfeeae65e2a95eda24c3bf6a8d444a07debe57f9 by Khaliq. Commit message: fix(pagination): rename and update action param (#161) by @github-actions[bot]
- *(docs)* Fix up use case urls (#3194) by @nalanj
- *(ui)* Remove sync ui Learn More link under empty cache (#3195) by @nalanj
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/a4b5439d8a74f2d28a0c63e0958de8838b46de4f by Khaliq. Commit message: fix(notion): tweak yaml (#165) by @github-actions[bot]
- *(integrations)* Fix emarsys wsse auth (#3193) by @hassan254-prog
- *(docs)* Update read-from-an-api.mdx (#3196) by @nalanj
- *(api)* GET /connection/:id new format (#3177) by @bodinsamuel

## [v0.47.1] - 2024-12-13

### Added

- *(ui)* Connection trigger sync, new components (#3145) by @bodinsamuel
- *(fleet)* Add Render NodeProvider (#3149) by @TBonnin
- *(integrations)* Add support for Fortnox (#3136) by @bodinsamuel
- *(fleet)* Add node config overrides (#3158) by @TBonnin
- *(integrations)* Add harvest connect ui docs and a post connection script (#3148) by @hassan254-prog
- *(docs)* New docs format (#3118) by @nalanj
- *(integrations)* Add Atlas API support (#3157) by @omar-inkeep
- *(server)* Add instance identifier when logging in cloud (#3166) by @nalanj

### Changed

- More reconnect details (#3152) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/a575338d191e8abb5e24f7e39d422b028028a649 by nalanj. Commit message: chore: Fix up google drive sync description (#151) by @github-actions[bot]
- *(eslint)* Enforce err name, upgrade eslint plugins (#3153) by @bodinsamuel
- Call /rollout endpoint in deploy github action (#3161) by @TBonnin
- Keep only 10 days of deleted/terminated schedules/tasks (#3167) by @TBonnin

### Fixed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/eaf81019dc3531323b24e90d21896532dd423a2f by Khaliq. Commit message: fix(dialpad): minor cleanup (#149) by @github-actions[bot]
- Temporarly revert connection id safety (#3154) by @bodinsamuel
- *(endUser)* Make email optional (#3159) by @bodinsamuel
- *(docs)* Fix undefined in endpoint description (#3162) by @nalanj
- *(runner)* Set render PORT (#3165) by @TBonnin
- *(docs)* Fix some edit links (#3164) by @nalanj

## [v0.47.0] - 2024-12-11

### Added

- *(docs)* Add connect-ui docs (#3106) by @hassan254-prog
- *(integrations)* Add rate limting to intercom (#3122) by @hassan254-prog
- *(integrations)* Add support for braze (#3121) by @hassan254-prog
- *(integrations)* Add support for freshteam (#3124) by @hassan254-prog
- *(integrations)* Add support for Zappier (#3126) by @dannylwe
- *(docs)* Add zendesk connect-ui docs (#3127) by @hassan254-prog
- *(docs)* Malwarebytes connect-ui docs (#3131) by @hassan254-prog
- *(docs)* Add quickbooks connect ui docs (#3133) by @hassan254-prog
- Fleet into jobs/server (#3129) by @TBonnin
- *(docs)* Connect UI Documentation  (#3107) by @dannylwe
- Reconnect (#3119) by @bodinsamuel
- *(fleet)* Ensure only one fleet supervisor is running (#3141) by @TBonnin
- *(fleet)* Add /rollout endpoint to server (#3140) by @TBonnin
- *(integrations)* Add support for Gerrit (#3144) by @hassan254-prog
- *(integration)* Add verification and remove port from remote site (#3150) by @khaliqgant
- *(integration)* Add docs and post connection script for adobe umapi (#3147) by @hassan254-prog
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/42248878536c13238318eba3d239d9bd3f942b90 by Francis Maina. Commit message: fix(dialpad): addresses the comments made in the last PR review (#147) by @github-actions[bot]

### Changed

- *(deps)* Bump nanoid from 5.0.7 to 5.0.9 (#3142) by @dependabot[bot]
- Update total APIs count (#3146) by @rguldener
- Authorize and reconnect (#3151) by @bodinsamuel

### Fixed

- *(proxy)* Lowercase incoming headers (#3128) by @bodinsamuel
- *(api)* Move more auth endpoints to new format (#3120) by @bodinsamuel
- Bigquery should be off by default by @bodinsamuel
- *(regex)* Allow special characters (#3130) by @khaliqgant
- *(ui)* Do not identify user on debug mode (#3135) by @bodinsamuel
- *(ui)* Rename add connection  (#3134) by @bodinsamuel
- Copy fleet package in server dockerfile (#3137) by @TBonnin
- Fleet connection to main db by @TBonnin
- Return 400 when /connections/:connetionId missing provider_config_key (#3139) by @nalanj
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/06c35efed384a69115c88a78620d850c7287e6ae by Khaliq. Commit message: fix(linear): fix types (#148) by @github-actions[bot]

## [v0.46.1] - 2024-12-06

### Added

- *(providers-yaml)* Add automated for additional salesforce (#3102) by @khaliqgant
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/5f28b046494e2ddaaa522bcb75bfaf78fe71db22 by Hassan_Wari. Commit message: fix(front): add cursor in request param for pagination (#135) by @github-actions[bot]
- *(connect)* Allow passing oauth_scopes (#3104) by @bodinsamuel
- *(ui)* New create connection page (#3072) by @bodinsamuel
- *(integrations)* Add API rate limiting to Front (#3101) by @hassan254-prog
- *(sdk)* Add getIntegration (#3112) by @bodinsamuel
- *(integrations)* Add support for eBay (#3099) by @cassanelligiovanni
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/17524b41a6acfe231713f26144048818893bdd87 by Khaliq. Commit message: fix(xero): add tenant id logic (#138) by @github-actions[bot]
- *(scopes)* [nan-2284] Add a few more default scopes (#3117) by @khaliqgant
- Introducing the fleet package (#3105) by @TBonnin
- *(fleet)* Add control loop and state management (#3116) by @TBonnin
- *(cli)* Take request headers, params, and body into account when saving responses (#3098) by @nalanj

### Changed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/ef8abf3a9f6bd5c1e1afab8dc384036c66566713 by Daniel Roy Lwetabe. Commit message: feat(pennylane): Make penny lane syncs and actions into public templates (#127) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/06bf1271d4b2d7d4226f69a78d0883c51ae7f6f0 by Khaliq. Commit message: feat(avalara): Add avalara syncs and actions (#133) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/5fcc1c01fea5ae1d5dccc813b531e23d01eca301 by nalanj. Commit message: feat(zoom): Add support for recordings (#128) by @github-actions[bot]
- Fix Google drive docs (#3123) by @rguldener

### Fixed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/cd7fcfb034ccb38b450c3c0b235a01c650bc2585 by Khaliq. Commit message: fix(lever-ashby) yaml cleanup (#131) by @github-actions[bot]
- *(server)* Load errorLog regardless of credential refresh result (#3103) by @nalanj
- *(proxy)* Handle more content-disposition edge cases (#3100) by @hassan254-prog
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/fe1184f19c3f580a309f7135699adf788e76695a by Khaliq. Commit message: fix(lever): more cleanup of endpoints (#134) by @github-actions[bot]
- *(providers)* Improve validation for connect (#3109) by @bodinsamuel
- *(providers)* Enforce lowercase headers, enforce categories by @bodinsamuel
- *(providers)* Greenhouse api domain wording (#3111) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/8216083d27fa01d8af5b65a008f8a7375cb6f702 by Khaliq. Commit message: fix(lever): fix typo (#137) by @github-actions[bot]
- *(logos)* Add white background on white logo, add better version when possible (#3114) by @bodinsamuel
- *(connect)* Enforce allowedIntegrations and connectionConfig (#3113) by @bodinsamuel
- *(linear-retries)* [nan-2309] handle linear case (#3108) by @khaliqgant
- *(providers)* Enforce lowercase headers, enforce categories (#3110) by @bodinsamuel
- *(tests)* Fix broken integration test that never fails in CI (#3115) by @nalanj
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/0ac7606862b0d3540c6ae408a5061acf0f76d821 by Khaliq. Commit message: fix(xero): bump versions (#139) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/7d5d23cbb387b51cbc17c351c8203492e8a731a2 by Khaliq. Commit message: fix(xero): clean up scopes (#140) by @github-actions[bot]

## [v0.46.0] - 2024-12-03

### Added

- *(server)* Backfill missing_fields on _nango_config (#3050) by @nalanj
- *(webapp)* Show integration issues in their settings (#3044) by @nalanj
- *(api)* Expose credentials in GET /integrations/:uniqueKey (#3074) by @bodinsamuel
- *(integrations)* Add copper integration (#3071) by @dannylwe
- *(ui)* Add Koala (#3090) by @bodinsamuel
- Adds personio_v2 provider (#3089) by @tonibardina
- *(sdk)* Automatically log http calls to API (#3081) by @bodinsamuel

### Changed

- Verify webhook signature helper (#3078) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/c816bbeb786860540d064796ec6f94319da1b5dc by Hassan_Wari. Commit message: feat(zendesk): improve zendesk tickets sync (#120) by @github-actions[bot]
- Change sample app port (#3079) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/339a89eeb81fc23139213c018b30e420d2b595af by Daniel Roy Lwetabe. Commit message: feat(lever): lever and ashby actions  (#119) by @github-actions[bot]
- Improvements to What is Nango page (#3085) by @bastienbeurier
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/a20d56a2f00b286eb18572566b9c5a51424cd681 by Khaliq. Commit message: feat(gh-app): GitHub app sync (#130) by @github-actions[bot]
- Split CLI/Node tests  (#3096) by @bodinsamuel

### Fixed

- *(cli)* Show on-events scripts in nango deploy output (#3067) by @TBonnin
- *(webapp)* Invalidate cache on deleting integrations and adding connection from integration page (#3068) by @nalanj
- *(server)* Actually only update fields that are missing data (#3073) by @nalanj
- *(CLI)* Show on-events scripts in `nango deploy` confirmation message (#3069) by @TBonnin
- Do not wait for on-event script to finish when triggering them (#3075) by @TBonnin
- *(integrations)* Configure Discourse rate limit header (#3077) by @bodinsamuel
- *(integration)* Update ashby providers.yaml (#3082) by @dannylwe
- *(integration)* Update docusign docs (#3084) by @dannylwe
- *(jobs)* Move runner flags outside shared (#3083) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/8b5866773a768bedf6ce23a7e99a9fc5d8cf3bc4 by Daniel Roy Lwetabe. Commit message: fix(ashby): update nango.yaml (#129) by @github-actions[bot]
- *(getting-started)* Revert to top of menu (#3087) by @bodinsamuel
- *(ui)* Prevent renaming integration with active connections by @bodinsamuel
- *(deploy)* Description was missing after upgrade (#3091) by @bodinsamuel
- *(providers)* Change greenhouse api key validation (#3095) by @bodinsamuel
- *(ui)* Prevent renaming integration with active connections (#3092) by @bodinsamuel
- *(api)* Improve user model usage (#3076) by @bodinsamuel
- *(providers)* Allow fields to be marked as automated (#3094) by @bodinsamuel
- *(sdk)* Expose getIntegration() (#3080) by @bodinsamuel
- *(data-ingestion)* Log end user (#3086) by @bodinsamuel

## [v0.45.1] - 2024-11-27

### Added

- Trigger pre connection deletion script on connection deletion (#3027) by @TBonnin
- *(webapp)* Surface all connection error counts (#3026) by @nalanj
- Add docs for on-events scripts (#3047) by @TBonnin
- *(integrations)* Add support for Tapclicks (#3052) by @hassan254-prog
- *(server)* Add missing fields column for integrations to db (#3045) by @nalanj
- *(ui)* Add missing page titles (#3066) by @bodinsamuel
- *(webhooks)* Send end user on connection creation (#3065) by @bodinsamuel

### Changed

- Clean up errors (#3024) by @bodinsamuel
- Update pull_request_template (#3033) by @TBonnin
- Fix docs redirects (#3055) by @bastienbeurier
- Improve Salesforce API docs (#3058) by @rguldener
- Improve authorization guide (#3064) by @bastienbeurier

### Fixed

- *(getting-started)* Feedback (#3023) by @bodinsamuel
- *(docs)* Plain update (#3029) by @khaliqgant
- *(connect-ui)* Handle two_step, and various (#3030) by @bodinsamuel
- *(connectionConfig)* Ensure user's connectionConfig takes precedence (#3031) by @hassan254-prog
- *(logs)* Correctly logs request headers, redac headers and url, log verification (#3022) by @bodinsamuel
- *(connect-ui)* Enforce session token integrations (#3032) by @bodinsamuel
- *(server)* Update query for counting errors to ensure distinct connections (#3034) by @nalanj
- *(webapp)* Layout bug on app integration settings page (#3038) by @nalanj
- *(jobs)* Execute close only once (#3036) by @TBonnin
- *(connect)* Improve greenhouse support (#3039) by @bodinsamuel
- AcquireTimeoutMillis to equal statement timeout (#3043) by @TBonnin
- Db pool acquireTimeoutMillis cannot be zero (#3046) by @TBonnin
- *(webapp)* Show separate icons for connection error types (#3040) by @nalanj
- *(ui)* Improve endpoints ordering (#3041) by @bodinsamuel
- *(docs)* Docs cleanup (#3051) by @khaliqgant
- *(docs)* Link fixes (#3053) by @khaliqgant
- Not using setInterval for otlp export config refresh (#3056) by @TBonnin
- *(server)* Remove secrets from in app integration api response (#3048) by @nalanj
- *(webapp, server)* Fix custom auth issues (#3042) by @nalanj
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/f3ce0b10745b4b814759f7ff77d7f7fb05e8b043 by Khaliq. Commit message: fix(docusign): fix username (#122) by @github-actions[bot]
- Improve on-events script logs (#3049) by @TBonnin
- *(runner)* Remove setInterval from providers reload (#3057) by @nalanj
- *(docs)* Fix some typos in docs (#3059) by @nalanj
- *(webapp)* Missing delete button (#3061) by @hassan254-prog
- *(runner)* Always truncate errors (#3063) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/d718b188f9d3e40f2dd1ec269ac9a0de4ec40e09 by Hassan_Wari. Commit message: fix(salesforce): remove last_name as it might not be configured on all salesforce accounts (#124) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/6d5d24dd5d972ba7b3653cdbf0f73f89b484b56e by Khaliq. Commit message: fix(sym-links): Add support for symlinked nango.yaml so it stays in sync (#121) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/0b4c7696fc1a009c3a3f921639efb80af00bd09f by Khaliq. Commit message: fix(aliases): Fix upload alias (#125) by @github-actions[bot]
- *(authorization)* Authorization url encoding (#3062) by @hassan254-prog
- Missing .js extension (#3070) by @bodinsamuel

## [v0.45.0] - 2024-11-21

### Added

- *(script)* Script for rolling out env vars to render runners (#2984) by @nalanj
- *(jobs)* Pass PROVIDERS_URL and PROVIDERS_RELOAD_INTERVAL to runners (#2983) by @nalanj
- *(runner)* Add monitorProviders support for runners (#2989) by @nalanj
- Rename post-connection-scripts table to on-event-scripts  (#2990) by @TBonnin
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/e63a06160ea95e05aa76a26e3de4010a397553f4 by Hassan_Wari. Commit message: feat(gorgias): add list tickets sync (#109) by @github-actions[bot]
- *(integration)* Support pulling workable subdomain through post-connection hook (#2991) by @nalanj
- *(integrations)* Add support for beehiiv (#3007) by @hassan254-prog
- *(integrations)* Add support for grain (#3017) by @hassan254-prog
- Getting started (#3001) by @bodinsamuel
- *(integration)* Add support for sage intacct xml (#3014) by @hassan254-prog
- *(integrations)* Add support for Brevo API key (#3015) by @giocass-audiencerate
- *(integrations)* Add support for Unipile  (#2998) by @gkhngyk
- *(server)* Add sync errors to connection count (#3025) by @nalanj
- Add support for on-events syntax in nango.yaml (#3021) by @TBonnin
- *(integrations)* Add Plain API support (#3028) by @omar-inkeep

### Changed

- Connect UI (#2974) by @dannylwe
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/b6e62a32a5aae45e91a54645f4b18e2d74cb7122 by Samuel Bodin. Commit message: feat: migrate to new endpoints format (#108) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/27577d6b54d26c717a549b573bd4eea51c61b0fe by Khaliq. Commit message: feat(group): Backfill Groups (#111) by @github-actions[bot]
- *(deps)* Bump cross-spawn from 7.0.3 to 7.0.5 (#3000) by @dependabot[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/95ceb42e9e07b1ece34cee6902e57a97c4573440 by Daniel Roy Lwetabe. Commit message: feat(linkedIn): LinkedIn post video action in public template (#104) by @github-actions[bot]
- *(orchestrator)* Rename PostConnectionTask to OnEventTask (#2997) by @TBonnin
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/8977157b985eaa7a68dab99e32e2cf3bd96e6468 by Daniel Roy Lwetabe. Commit message: feat(front): List conversation messages (#113) by @github-actions[bot]

### Fixed

- *(scripts)* Add more resilient rate limit handling in runner-update-env (#2988) by @nalanj
- Deprecate publicKey and HMAC (#2980) by @bodinsamuel
- *(flows)* Fix CI, remove old parsing (#2992) by @bodinsamuel
- Post-connection-script (#2993) by @TBonnin
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/290a958b0a5c24502cd35359d60ab0eb0cdc1ec3 by Khaliq. Commit message: fix(outlook): fix sender property (#112) by @github-actions[bot]
- *(flows)* Correct deduplication (#2994) by @bodinsamuel
- *(hosted)* Build connect-ui before copying (#2987) by @bodinsamuel
- *(quickbooks)* Prompt user for a realmId connection config parameter (#2999) by @hassan254-prog
- *(docs)* Fix urls for jira-basic docs (#3002) by @khaliqgant
- *(docs)* [nan-2174] update credentials to have better fields (#3003) by @khaliqgant
- *(auth)* Incorrect validation (#3004) by @bodinsamuel
- *(auth)* Remove more strict (#3009) by @bodinsamuel
- *(runner)* Do not exit the runner process when a sync is cancelled (#3008) by @TBonnin
- *(hmac)* Only handle hmac when using public_key (#3011) by @bodinsamuel
- *(webapp)* Make sure integrations list is in sync with connections (#3006) by @nalanj
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/99abe7cc4d972075cf301418b04075c39bf4c343 by Khaliq. Commit message: fix(groups): backfill quickbooks sandbox (#114) by @github-actions[bot]
- *(webapp)* Only allow one error filter at a time (#3013) by @nalanj
- *(webapp)* Clear any cache from swr/infinite (#3005) by @nalanj
- *(webapp)* Handle empty state for webhook settings coming over the wire (#3010) by @nalanj
- *(docs)* [nan-2174] update images and docs link (#3016) by @khaliqgant
- *(webapp)* Fix filterWithError default value (#3018) by @nalanj
- *(models)* Move User to DBUser (#3020) by @bodinsamuel
- *(cli)* Remove more from shared (#3019) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/f7040563aff78ab1b9978e9af8b9f7e5b13fe28f by Khaliq. Commit message: fix(groups): fix spelling error (#116) by @github-actions[bot]
- *(server)* Update query to paginate correctly against filter (#3012) by @nalanj

## [v0.44.0] - 2024-11-14

### Added

- *(authmode)* Add a new signature authmode (#2942) by @hassan254-prog
- *(integrations)* Add support for emarsys core api (#2944) by @hassan254-prog
- *(integrations)* Add support for brightcrowd (#2962) by @hassan254-prog
- *(api)* Expose providers.yaml through server (#2978) by @nalanj
- *(endpoints)* Store and use "group“ (#2966) by @bodinsamuel

### Changed

- Otlp export (#2977) by @TBonnin

### Fixed

- Lint PR github action is optional on merge queue by @TBonnin
- *(integrations)* Missing base_url for mindbody (#2981) by @bodinsamuel
- *(providers)* Fix whatsapp apiKey regex (#2982) by @hassan254-prog
- *(deploy runner)* For doesn't split json lines properly (#2985) by @TBonnin

## [v0.43.0] - 2024-11-13

### Added

- *(proxy)* Fix TikTok Ads access_token header for proxy requests (#2933) by @hassan254-prog
- Add merge_group trigger event to github action workflow by @TBonnin
- *(okta)* [nan-2124] add okta preview (#2960) by @khaliqgant
- *(okta)* Add the okta pagination configuration (#2965) by @dannylwe
- Hosea/ext 192 add twenty crm support (#2946) by @mungaihosea
- *(integrations)* Add support for mindbody fitness (#2968) by @davidosemwegie
- *(integrations)* Add connection docs (aircall-basic) (#2954) by @dannylwe
- *(xero)* Add retry header for xero (#2969) by @khaliqgant
- Show records count on connections page (#2936) by @TBonnin
- Return records count in /sync/status endpoint/sdk (#2961) by @TBonnin
- *(nango-yaml)* Support new endpoint format (#2958) by @bodinsamuel

### Changed

- Add demo video to docs and readme (#2950) by @bastienbeurier
- Deploy jobs fix (#2959) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/a79b05ad0e63ff1b7ca777752349b283a43c775a by Khaliq. Commit message: feat(okta): [nan-2124] add in okta preview (#101) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/fa19354f28f545728f578b76dea02c7e53f0721a by Daniel Roy Lwetabe. Commit message: feat(freshdesk): Update freshdesk endpoint for conversations (#100) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/436500ee9f2ed83abdf6f0233f01803e9dc074e1 by Mungai Hosea. Commit message: feat: Hosea/ext 213 dropbox file sync (#99) by @github-actions[bot]

### Fixed

- *(server)* Expose env to configure mailgun url (#2953) by @bodinsamuel
- *(webhooks)* Fix graph in homepage, correctly handle errors (#2947) by @bodinsamuel
- *(connection)* Reintroduce copy connectionId in the UI (#2956) by @bodinsamuel
- *(deploy)* Missing hash for jobs (#2963) by @bodinsamuel
- *(pagination)* Offset type casting (#2964) by @bodinsamuel
- *(package)* Pin more internal package (#2955) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/8f74f8f2e07ddd4119bf4aa170d3d712fc2579e5 by Khaliq. Commit message: fix(harvest): incremental sync for harvest users (#105) by @github-actions[bot]
- *(connect)* Explicit optional fields (#2967) by @bodinsamuel
- *(documentation)* Documentation fixes - images and ordering (#2973) by @khaliqgant
- *(connect)* Bad regex for hostname, add prefix when hostname, improve marketo validation (#2970) by @bodinsamuel
- Upsert summary race condition (#2952) by @TBonnin
- Service ID for connect-UI staging (#2975) by @TBonnin
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/1d44fff629df827b42302a532cc69864319f350a by Khaliq. Commit message: fix(intercom): update syncs and actions (#106) by @github-actions[bot]
- *(cli)* Clean up some references to shared and unused code (#2976) by @bodinsamuel
- *(connect)* Support oauth2_cc, fix password, improve bamboohr/jira display (#2979) by @bodinsamuel

## [v0.42.22] - 2024-11-06

### Added

- *(runner)* Add graceful shutdown and error handling (#2949) by @TBonnin
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/3277a8297b79ac511c738970f78099bfe711b555 by Hassan_Wari. Commit message: feat(aws-iam): add user operations (#89) by @github-actions[bot]

### Changed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/4dea5183161008e6aec39b430104e71a6037e0e3 by Daniel Roy Lwetabe. Commit message: feat(okta): list all users (#98) by @github-actions[bot]

### Fixed

- *(cli)* Migrate-to-directories parsing issue (#2948) by @bodinsamuel
- *(jobs)* Use new docker image (#2945) by @bodinsamuel
- *(cli)* Pin all internal packages (#2951) by @bodinsamuel

## [v0.42.21] - 2024-11-06

### Added

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/903441952b0a7f47d21a7b0b39a6f7e34f71a6b5 by Andres Reales. Commit message: feat(harvest): add Harvest integration (#71) by @github-actions[bot]
- Add migration for otlp settings (#2891) by @TBonnin
- *(integrations)* Add support for keeper (#2893) by @hassan254-prog
- *(aircall-basic)* [nan-1963] add aircall basic auth provider (#2907) by @khaliqgant
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/9ffe0c90d2fec727b25a4c52985765a033fc3b40 by Khaliq. Commit message: feat(aircall): add user operations (#77) by @github-actions[bot]
- *(integrations)* Add support for google analytics (#2906) by @hassan254-prog
- *(integrations)* Add support for booking.com (#2904) by @hassan254-prog
- *(integrations)* Add support for adyen (#2902) by @hassan254-prog
- Add OpenTelemetry export (#2892) by @TBonnin
- *(connect)* Allow optional params, cosmetic fixes (#2909) by @bodinsamuel
- *(integrations)* Add support for databricks (#2895) by @hassan254-prog
- *(miro-scim)* Add miro scim (#2911) by @khaliqgant
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/27a700a6ba830b5a619d409c6d7b5bd06ebb4bf6 by Andres Reales. Commit message: feat(ring-central): add RingCentral users integration  (#78) by @github-actions[bot]
- *(integrations)* Add support for Dixa (#2899) by @hassan254-prog
- *(integrations)* Add support for chattermill (#2900) by @hassan254-prog
- *(integrations)* Add support for whatsapp business (#2903) by @hassan254-prog
- *(integrations)* Add TwoStep as a new auth_mode for Perimeter 81 (#2868) by @hassan254-prog
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/084831131c9bd9d7445632c384e9c6d22e36a1d7 by Hassan_Wari. Commit message: feat(salesforce): add salesforce integrations (#75) by @github-actions[bot]
- *(ui)* List connections refactor, show end user profile (#2897) by @bodinsamuel
- *(integrations)* Add retry header (#2917) by @khaliqgant
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/aaef56b31798bd0e97d4f3ec94ba7a669b3b1de3 by Khaliq. Commit message: fix(g-drive): add includeAllDrives query param (#87) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/deff79d1fe635fb13dec55623f6f054892011f8c by Hassan_Wari. Commit message: feat(integrations): add zendesk search action  (#86) by @github-actions[bot]
- *(trello-scim)* Add trello scim (#2926) by @khaliqgant
- Add support for record count (#2874) by @mbiddle153
- *(webapp)* Syncs Table UI (#2916) by @nalanj
- *(ui)* Display organization logo automatically (#2930) by @bodinsamuel
- Add settings for OpenTelemetry export (#2922) by @TBonnin
- *(asana-scim)* Asana scim provider (#2943) by @khaliqgant
- *(integrations)* Add support for aws-iam (#2929) by @hassan254-prog
- *(nango-yaml)* Endpoint explicit definition (#2940) by @bodinsamuel

### Changed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/cfa56973dcc1a0c044e9e7ce5a6f50bd2012ae4f by Khaliq. Commit message: feat(expensify): expensify User operations (#79) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/a467a360bbf6191d328b10c5c8de1f7dad030f8f by Andres Reales. Commit message: feat(keeper): Add Keeper users integration (#80) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/5d68ba94b591071831e9fc4906ec0a0fa38954fb by Andres Reales. Commit message: feat(perimeter81): Add users endpoints to Perimeter81 integration (#81) by @github-actions[bot]
- Clean up packages (#2932) by @bodinsamuel
- *(server)* Slack integration to v2 (#2939) by @bodinsamuel

### Fixed

- *(db)* Drop NANGO_DB_MIGRATION_FOLDER (#2901) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/12c02183dd7f15df28464168342ec79aac9193bc by Khaliq. Commit message: fix(outlook): version bump (#76) by @github-actions[bot]
- *(expensify)* Update expensify proxy settings (#2908) by @khaliqgant
- *(integrations)* Fix auth-mode for chorus (#2915) by @hassan254-prog
- *(connect)* Document connect ui, add apiURL param (#2912) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/676a094e2a593765a84a5a2e142e3e6dbb37406c by Khaliq. Commit message: fix(xero): Fix xero endpoints & tweak precommit script to generate tests (#82) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/aa73bd21fca513021b1a5af3115bc8dac566a053 by Khaliq. Commit message: fix(salesforce): update endpoints and bump versions (#83) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/93f717de010fec4d5ba2ced563d393051c090e30 by Khaliq. Commit message: fix(drive): supportsAllDrives option (#85) by @github-actions[bot]
- *(api)* Reup search in /connections (#2921) by @bodinsamuel
- *(api)* Reup previous behavior of connectionId for GET /connection (#2923) by @bodinsamuel
- Openapi spec bad merge add CI (#2927) by @bodinsamuel
- *(ui)* Various improvments (#2928) by @bodinsamuel
- *(webapp)* Split privateKey for ghost-admin (#2913) by @hassan254-prog
- *(ui)* Connection Show refactor (#2918) by @bodinsamuel
- *(records)* Fix id comparison check in update (#2924) by @nalanj
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/03428dc4ac5fc2a16d8e631d592c1329a3a0dd56 by Hassan_Wari. Commit message: fix(zendesk): fix zendesk search ticket integration (#93) by @github-actions[bot]
- Records update webhook should be sent when coming from webhook exec (#2934) by @TBonnin
- BatchUpdate fails with query is empty if no records (#2937) by @TBonnin
- *(records)* Update records count when marking records as deleted (#2935) by @TBonnin
- *(connection page)* Tooltips and trigger menu action (#2938) by @TBonnin
- *(node-client)* Update listConnections (#2931) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/51404c068bbcaf8a9c046b66f1f833403a0c473a by Mungai Hosea. Commit message: fix: Hosea/ext 211 clean up salesforce templates (#94) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/da9bf55feee952bf70945ea87327d43f4848ffaf by Khaliq. Commit message: fix(gmail-body): update body could be empty (#95) by @github-actions[bot]
- Records update bugs and inefficiency (#2941) by @TBonnin
- *(connect)* Serve in docker image (#2914) by @bodinsamuel

## [v0.42.20] - 2024-10-25

### Added

- *(integrations)* Add support for dialpad sandbox (#2885) by @StephenCole19
- *(validations)* Add provider name and remove credentials and connection_config from interpolation checks (#2894) by @hassan254-prog
- *(integrations)* Add support for elevio (#2896) by @hassan254-prog
- *(integrations)* Add support for apaleo (#2898) by @hassan254-prog

### Changed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/5c830a77dc088a6bfa7b600caa59de7380c004c3 by Khaliq. Commit message: feat(datadog): datadog user operations (#72) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/bbc2526b09b3d55e1dfc9bba7cce78a13349e670 by Khaliq. Commit message: feat(sharepoint-improvements): Sharepoint improvements (#73) by @github-actions[bot]

### Fixed

- *(pagination)* Handle number cursor (#2886) by @bodinsamuel
- *(flows)* Endpoint deduplication conflict (#2887) by @bodinsamuel
- Use DD_SITE env var instead of hardcoded value (#2888) by @TBonnin

## [v0.42.19] - 2024-10-25

### Added

- *(integrations)* Platform changes to add JWT as an auth_mode (#2840) by @hassan254-prog
- *(integration)* Add support for ghost APIs (#2841) by @hassan254-prog
- *(integrations)* Add support for bill (#2852) by @hassan254-prog
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/1be625c44e798c684362708d6fe6b7d34fed122f by Andres Reales. Commit message: feat(freshdesk): add Freshdesk users integration (#63) by @github-actions[bot]
- *(connection)* Add deleted_at to the upsert functions (#2864) by @hassan254-prog
- Basic/apikey credentials check cron job (#2862) by @TBonnin
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/f9b5a6da1b1cb7a095d79f8c9bf62cee32199974 by Hassan_Wari. Commit message: feat(integrations): add bill integrations (#62) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/7d7b6097fe5798bc3d64c4e6c0bb796e5a553c65 by Andres Reales. Commit message: feat(Intercom): add users syncs and actions to intercom integration (#64) by @github-actions[bot]
- *(providers)* Add proxy fields to okta (#2867) by @hassan254-prog
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/620bbfd8754dc6b242f0d2d0e0e4cda7fcbfbd69 by Hassan_Wari. Commit message: feat(integrations): add okta integrations (#65) by @github-actions[bot]
- *(ui)* Add missing script name, webhook secret update (#2865) by @bodinsamuel
- *(integrations)* Add support for sedna (#2869) by @hassan254-prog
- *(docs)* Add code snippet to ghost-admin (#2871) by @hassan254-prog
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/2b5aa3d6f42d91a6ad4f5b56dbdc7849ac3c764c by Hassan_Wari. Commit message: feat(integrations): add front integrations (#67) by @github-actions[bot]
- *(integrations)* Add support for ragie.ai (#2876) by @Marfuen
- *(webhooks)* [nan-1909] add in webhook support for airtable (#2875) by @khaliqgant
- *(integrations)* Add support for malwarebytes (#2877) by @hassan254-prog
- *(integrations)* Add support for datadog (#2879) by @hassan254-prog
- *(notion-scim)* Support notion SCIM (#2880) by @khaliqgant
- *(connections)* Add FK to end users (#2883) by @bodinsamuel
- *(connections)* Link to end_user on success (#2884) by @bodinsamuel
- *(malwarebytes)* Add malwarebytes required header (#2889) by @khaliqgant

### Changed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/6f59edcc16a7268cee5a5d7f2857f869c9e69a38 by Khaliq. Commit message: feat(intercom): [nan-1916] add fetch article action (#60) by @github-actions[bot]
- RefreshTokens cron to use redis based locking  (#2859) by @TBonnin
- Connect UI (#2863) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/5d31fe1ef6ef48f48e36cbe6351a9dabd7c6482e by Khaliq. Commit message: feat(airtable): [nan-1909] add airtable operations (#68) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/ad5ab482e8d9386cc9058122f01b43298f2707fc by Khaliq. Commit message: feat(dropbox): Add Dropbox operations (#69) by @github-actions[bot]
- Typo in node client (#2873) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/a6f831c553f66b659b6334819e6817915c6c6bbd by Khaliq. Commit message: feat(hubspot): [nan-1888] [nan-1900] Hubspot products sync and create-property (#70) by @github-actions[bot]
- Typo in nango.yaml (#2881) by @bodinsamuel

### Fixed

- *(response-saver)* Concat paginated responses (#2857) by @khaliqgant
- *(connect-ui)* Skip integrations list when only one integration is allowed (#2837) by @bodinsamuel
- *(bill.com)* Remove version to be able to put in the script (#2860) by @khaliqgant
- Lock can be released even when not holding the lock (#2858) by @TBonnin
- *(ui)* Allow to dismiss slack banner (#2866) by @bodinsamuel
- *(connection)* GetConnectionCredentials should return credentials even on error (#2870) by @bodinsamuel
- *(api)* Rename internal api connection->connections (#2872) by @bodinsamuel
- *(ui)* Integration rename, env switch when showing one integration (#2878) by @bodinsamuel
- *(dockerfile)* Do not clean up source (#2882) by @bodinsamuel
- *(pagination)* [nan-1958] per page offset pagination (#2890) by @khaliqgant

## [v0.42.18] - 2024-10-18

### Added

- *(integrations)* Add support for umapi (#2853) by @hassan254-prog
- *(post-connection-scripts)* [nan-1901] add post connection scripts (#2856) by @khaliqgant
- Expose auth or sync errors when listing connections (#2851) by @TBonnin
- *(integration)* Add support for Apollo Oauth2 (#2847) by @hassan254-prog

### Changed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/691f12804cae6449d6fec49c40b2a2705edc7647 by Andres Reales. Commit message: feat(docuSign): Add DocuSign and DocuSign-sandbox integration  (#52) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/37aab8f51b3c8f1cd5be1a99783385c494198533 by Khaliq. Commit message: feat(gusto): gusto user operations (#58) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/614f8ff85ebda5d79d3b46258834ba1ddbbe74d1 by Andres Reales. Commit message: feat(calendly): Add users syncs/actions (#57) by @github-actions[bot]

### Fixed

- *(adobe)* Rename umapi to adobe-umapi (#2854) by @khaliqgant
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/64d32bcb4d688a18ddf3976d76e6a8f5b5e2d613 by Khaliq. Commit message: fix(gusto): update description (#59) by @github-actions[bot]

## [v0.42.17] - 2024-10-17

### Added

- *(providers)* Add new token_url_encode parameter to provider config (#2815) by @gorets
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/d58a3a8ddcca05919b61f1a93ddff8dff7c4803e by Hassan_Wari. Commit message: feat(integrations): add outlook templates (#43) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/5e788a0cb163980fa15d239d306c865c19ae8406 by Khaliq. Commit message: fix(notion-db-action): add id of the row in the output (#47) by @github-actions[bot]
- *(integrations)* Add support for firefish (#2836) by @hilmia
- *(integrations)* Add support for workable oauth2 (#2842) by @hassan254-prog
- *(integrations)* Add support for thrivecart (#2843) by @hassan254-prog
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/e0a44f04ac2fa39a2f605d8acb1ae8e940c18e7e by Khaliq. Commit message: feat(notion): add notion database sync (#48) by @github-actions[bot]
- *(pagination)* [nan-1899] zoom operations (#2845) by @khaliqgant
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/d4501e484fa441152048d902b3bbee3e34d4ed56 by Hassan_Wari. Commit message: feat(hubspot): add hubspot integrations (#49) by @github-actions[bot]
- *(integrations)* Add support for loops.so (#2848) by @hassan254-prog

### Changed

- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/25f6f1940c36d54d9815902699f90062ab84c787 by Khaliq. Commit message: feat(hubspot): [nan-1848] additional hubspot syncs (#42) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/2d397758ee31a2ae39a0b29b268fa1e20048c37e by Khaliq. Commit message: feat(hubspot): [nan-1848] hubspot actions (#44) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/d854c2ebb84691dddde1a0f567b1081825ec9f90 by Khaliq. Commit message: feat(discourse): discourse endpoints (#46) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/8944770db7c599b723eff8d7dff41012be441a25 by Khaliq. Commit message: feat(zendesk): [nan-1884] Zendesk updates (#51) by @github-actions[bot]
- Fix typo in handle-large-datasets.mdx (#2846) by @amir-bio
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/0ae108ba0121ee1bbffe5a712c7e2e253f01ae45 by Andres Reales. Commit message: feat(box): Add box integration (#50) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/67d3f0fdbd376a3c70a6f261dde9d1fba8536545 by Khaliq. Commit message: feat(zoom-meetings): [nan-1899] zoom operations (#54) by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/8e42930a80f83cad598769521207dc43cc314b87 by Khaliq. Commit message: feat(jira): [nan-1860] add in user operations (#53) by @github-actions[bot]
- Hard delete sync jobs when a sync is deleted (#2834) by @TBonnin

### Fixed

- Dynamic getOutpout longPolling timeout (#2830) by @TBonnin
- Retry until to fetch task output instead of long-lived request (#2831) by @TBonnin
- Bump jobs/orchestrator server limit for incoming request (#2832) by @TBonnin
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/9c9b2a79b0d06d5933865534e31e8d85c7a4b0b5 by Khaliq. Commit message: fix(outlook): Tweak outlook format to be plain text instead of html (#45) by @github-actions[bot]
- Out of sync between task state and sync_job status (#2829) by @TBonnin
- Enable possibility to run remote runner (#2826) by @TBonnin
- Lower task heartbeat timeout to 5 mins (#2833) by @TBonnin
- *(connections)* Update last fetched at to be 33% (#2838) by @khaliqgant
- *(docs)* Redeploy mintlify (#2839) by @bastienbeurier
- *(proxy)* Handle 204 empty response data (#2844) by @hassan254-prog
- *(object-spec)* [nan-1908] handle nested object fields (#2849) by @khaliqgant
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/6d17af6defa25fdc07597c2f74c559f8c4159988 by Khaliq. Commit message: fix(slack-users-sync): [nan-1912] clean up slack sync (#55) by @github-actions[bot]
- *(node-client)* [nan-1915] pass the body along for a delete request if provided (#2850) by @khaliqgant

## [v0.42.15] - 2024-10-08

### Added

- *(integrations)* Add support for bitly (#2753) by @hassan254-prog
- Add keystore package (#2756) by @TBonnin
- *(connect-ui)* Handle generic auth method (#2754) by @bodinsamuel
- *(integrations)* Add support for OpenAi (#2755) by @hassan254-prog
- *(connect)* Open in dashboard, send events, polish display (#2760) by @bodinsamuel
- *(providers)* Add display name, validate doc/svg path (#2762) by @bodinsamuel
- *(integration-template-tests)* [nan-1696] update sdk so that record responses is less instrusive (#2763) by @khaliqgant
- *(integrations)* Add support for anthropic (#2764) by @hassan254-prog
- *(integrations)* Add support for replicate (#2766) by @claudfuen
- *(providers)* Add connection_config, credentials definition (#2768) by @bodinsamuel
- *(connect)* Add display name, auto generate form from connection_config (#2775) by @bodinsamuel
- Add POST /connect/sessions endpoint (#2769) by @TBonnin
- Add GET /connect/session endpoint (#2776) by @TBonnin
- Add createConnectSession to node-client + docs (#2785) by @TBonnin
- *(connect)* Require session token to load (#2787) by @bodinsamuel
- *(connect)* Add ability to document connection config and credentials (#2790) by @bodinsamuel
- *(connect)* Support for domain suffix, hidden fields, default value (#2797) by @bodinsamuel
- *(integrations)* Support for Typefully (#2800) by @Shubhamai
- *(integrations)* Add support for fal.ai (#2791) by @Shubhamai
- Add middleware to combine connect session and private key auth (#2792) by @TBonnin
- Add support for connect session token auth in frontend sdk (#2806) by @TBonnin
- *(connect)* Open beta (#2809) by @bodinsamuel
- *(integrations)* Add support for Connectwise PSA (#2817) by @hassan254-prog
- *(integrations)* Add support for Buildium (#2818) by @hassan254-prog
- *(integrations)* Add support for acuity scheduling (#2821) by @davidosemwegie
- *(db)* Add missing index for active_logs (#2823) by @bodinsamuel
- *(integrations)* Add Support for Elevenlabs (#2798) by @Shubhamai
- *(integrations)* Perplexity support (#2820) by @Shubhamai
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/3d5a116d5bae497156f12f87a09ef5094be8d7c9 by Khaliq. Commit message: feat(notion): add notion users sync and don't generate tests if mock file doesn't exist (#39) by @github-actions[bot]
- *(integrations)* Add connectwise staging (#2828) by @bodinsamuel
- *(integrations)* Rapidapi support (#2807) by @Shubhamai

### Changed

- *(deps)* Bump rollup from 4.21.2 to 4.22.4 (#2757) by @dependabot[bot]
- *(integration-template-reference)* [nan-1760] update references to integration templates to point to the new repo (#2773) by @khaliqgant
- *(integration-templates)* [nan-1170] remove integration templates (#2774) by @khaliqgant
- *(.env.example cleanup)* Remove temporal and comment out redis as it will crash if not set (#2777) by @khaliqgant
- *(integration-templates)* Automated commit updating flows.yaml from the integration-templates repo by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml from the integration-templates repo by @github-actions[bot]
- Update docs/openapi spec to describe connect session endpoints (#2784) by @TBonnin
- *(integration-templates)* Automated commit updating flows.yaml from the integration-templates repo by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml from the integration-templates repo by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml from the integration-templates repo by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml from the integration-templates repo by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml from the integration-templates repo by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml from the integration-templates repo by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml from the integration-templates repo by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml from the integration-templates repo by @github-actions[bot]
- Update api configuration (#2803) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml from the integration-templates repo by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml from the integration-templates repo by @github-actions[bot]
- Deploy connect ui (#2811) by @bodinsamuel
- *(integration-templates)* Automated commit updating flows.yaml from the integration-templates repo by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml from the integration-templates  Description: by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml from the integration-templates  Description: by @github-actions[bot]
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/2bb78a6d4f6ad98cdf0a0ad169b5d632bc505d69 by Khaliq. Commit message: feat(zod-validation): Add zod validation for all integrations (#40) by @github-actions[bot]

### Fixed

- Missing FLAG_AUTH_ENABLED in docker-compose.yaml (#2752) by @marcodeltongo
- *(integrations)* Update endpoints so entities are organized via headers (#2758) by @khaliqgant
- *(ui)* Clear cache on integration save (#2759) by @bodinsamuel
- *(pagination)* [nan-1793] use next_cursor instead of start_cursor (#2761) by @khaliqgant
- *(publish)* Missing types bump in frontend (#2772) by @bodinsamuel
- *(jobs)* Try to handle knex pool exhaustion (#2771) by @bodinsamuel
- *(ui)* Do not put metadata as input (#2778) by @bodinsamuel
- *(webhook-forward)* [nan-1813] when we arent able to validate a connection the headers should still forward (#2779) by @khaliqgant
- *(jobs)* Missing timeout value (#2781) by @bodinsamuel
- *(ci)* Do not ask for upgrade on CI (#2782) by @bodinsamuel
- *(connect)* Error screen, empty screen, handle verification error, handle quitting too soon (#2780) by @bodinsamuel
- *(integration-tests)* Fix overrides (#2786) by @hassan254-prog
- *(connect)* Fields ordering (#2788) by @bodinsamuel
- Merge fail on routes (#2796) by @bodinsamuel
- *(save-responses)* [nan-1827] save batchSave to namespace model Map and save input for action (#2795) by @khaliqgant
- *(quickbooks-sandbox)* [nan-1824] update quickbooks sandbox (#2799) by @khaliqgant
- Sync frequency can be edited to be 30s or more (#2801) by @TBonnin
- *(sdk)* Sample record validation errors (#2794) by @bodinsamuel
- *(connect)* Handle global error, global loading, fetch session (#2804) by @bodinsamuel
- 'window is already open' bug (#2808) by @TBonnin
- *(connect)* Working e2e, use default values from session (#2805) by @bodinsamuel
- *(templates)* Missing some fields when upgrading  (#2810) by @bodinsamuel
- *(deploy)* Fix quote (#2813) by @bodinsamuel
- *(connect)* Defer token creation after iframe open (#2812) by @bodinsamuel
- Zoom scope delimiter is now ',' (#2816) by @TBonnin
- *(orchestrator)* Slightly improve the timeout query (#2814) by @TBonnin
- *(enterprise-metrics)* [nan-1809] add logic for enterprise flag for datadog (#2824) by @khaliqgant
- *(providers)* Missing $ in snowflake (#2827) by @bodinsamuel
- *(orch)* Timeout to orchestrator /task/output must equal task timeout (#2825) by @TBonnin
- *(integration-templates)* Automated commit updating flows.yaml based on changes in https://github.com/NangoHQ/integration-templates/commit/f20123289442710f78f6124be9298c33af2df065 by Hassan_Wari. Commit message: fix(gmail): fix emails sync and add simple action to fetch (#41) by @github-actions[bot]

## [v0.42.12] - 2024-09-23

### Added

- Add index for sync_config_id column in sync table (#2719) by @TBonnin
- *(big-query)* [nan-1664] add internalintegrationid to bigquery tables (#2729) by @khaliqgant
- *(integration)* Add support for odoo (#2725) by @hassan254-prog
- *(integration-templates)* Add discourse integration template (#2722) by @hassan254-prog
- *(netsuite-tba)* [nan-1736] add endpoints and clarify payments endpoint (#2734) by @khaliqgant
- *(api)* Unauthenticated standard endpoint (#2735) by @bodinsamuel
- *(integration-templates)* Improve google-drive templates (#2727) by @hassan254-prog
- *(api)* GET /providers, GET /providers/:provider (#2732) by @bodinsamuel
- Connect ui (#2721) by @bodinsamuel
- *(integration-templates)* Add quickbooks actions & syncs (#2741) by @hassan254-prog
- *(docs)* Update cloud vs self-hosted page (#2748) by @rguldener
- Make connectionId optional when creating a new connection (#2746) by @TBonnin
- *(connect)* Integrations list (#2749) by @bodinsamuel
- *(sdk)* Add new endpoints (#2747) by @bodinsamuel

### Changed

- *(requestLoggerMiddleware)* Log body when error (#2718) by @TBonnin
- Trace sending webhook when sync completes (#2726) by @TBonnin
- Rename netsuite-tba in docs (#2733) by @bodinsamuel
- Typo in self-hosting instructions (#2738) by @amikofalvy
- *(deps-dev)* Bump vite from 5.3.1 to 5.4.6 (#2742) by @dependabot[bot]
- [nan-1729] netsuite-tba documentation (#2743) by @khaliqgant

### Fixed

- *(hooks)* Update jira hook (#2720) by @hassan254-prog
- *(api)* Remove unused suspend user (#2723) by @bodinsamuel
- Rename netsuite integrations template to netsuite-tba (#2724) by @TBonnin
- *(connectionId)* Missing char in regex by @bodinsamuel
- *(github-app-oauth)* [nan-1733] GitHub app missing secret and update iss in case the app-id is missing (#2730) by @khaliqgant
- *(sdk)* Handle circular json in log() (#2731) by @bodinsamuel
- *(db)* Identify pg lock (#2739) by @bodinsamuel
- *(syncs table)* Sync_config_id must be updated when new deploy (#2736) by @TBonnin
- Slow records deletion query (#2737) by @TBonnin
- *(log)* Handle large payload (#2740) by @bodinsamuel
- *(logs)* Sync_type can be empty (#2745) by @khaliqgant
- *(api)* GET /integrations + GET /integrations/:uniqueKey (#2744) by @bodinsamuel
- *(logs)* Truncate only non required properties (#2751) by @bodinsamuel

## [v0.42.10] - 2024-09-12

### Added

- *(api docs)* Add linkedin api page gotcha for refresh tokens (#2697) by @khaliqgant
- *(integrations)* Add support for manatal (#2692) by @hilmia
- Integration UI revamp (#2594) by @bodinsamuel
- *(integrations)* Add support for shipstation (#2700) by @hassan254-prog
- *(integrations)* Add support for Discourse (#2699) by @hassan254-prog
- *(integrations)* Add support for avalara (#2701) by @hassan254-prog
- *(integration-templates)* Add woocommerce integration templates (#2703) by @hassan254-prog
- *(migration)* Add sync_config_id column to sync_config table (#2711) by @TBonnin
- *(integration-templates)* [nan 1643] dynamic tests against integration templates (#2678) by @khaliqgant

### Changed

- Scripts v2 (#2702) by @bodinsamuel
- Use new sync_config_id column in sync table (#2712) by @TBonnin
- *(deps)* Bump express from 4.19.2 to 4.20.0 (#2715) by @dependabot[bot]
- *(deps)* Bump body-parser from 1.20.2 to 1.20.3 (#2714) by @dependabot[bot]

### Fixed

- Show version in NPM publish github action title (#2693) by @TBonnin
- *(internal-integrations)* [nan-1629] continue on error (#2685) by @khaliqgant
- *(internal-deployment)* Error is a string not json (#2695) by @khaliqgant
- *(internal-deployment)* Fix nango install (#2696) by @khaliqgant
- *(cli)* Handle conflicting script names (#2691) by @bodinsamuel
- *(internal-deployment)* Fix concurrency name & error exit logic (#2698) by @khaliqgant
- *(ui)* Improve code snippets (#2677) by @bodinsamuel
- *(api)* Wrong handling for createProvider return type (#2704) by @bodinsamuel
- *(integration-template-upload)* [nan-1629] update exit code specific logic and don't bail on success (#2705) by @khaliqgant
- *(xero-auth)* [nan-1684] handle multiple tenants (#2706) by @khaliqgant
- *(ui)* Script v2 feedback (#2707) by @bodinsamuel
- *(ui)* Correctly show v1 when there is no template (#2710) by @bodinsamuel
- Allow special characters in provider config key (#2713) by @TBonnin
- Axios error request method can be undefined (#2716) by @TBonnin
- *(proxy)* File upload via multipart/form-data or application/octet-stream (#2708) by @TBonnin

## [v0.42.9] - 2024-09-06

### Added

- *(integrations)* [nan-1598] add cal-v2 syncs (#2667) by @khaliqgant
- *(connection)* Delete also clean opened slack notification (#2666) by @bodinsamuel
- Add support for full log message in persist API (#2659) by @TBonnin
- *(integrations)* Add support for zoho-people (#2684) by @hassan254-prog
- *(integrations)* Add support for coupa compass (#2683) by @hassan254-prog

### Changed

- *(docs)* Github app oauth doc improvements (#2673) by @khaliqgant
- *(deps-dev)* Bump @blakeembrey/template from 1.1.0 to 1.2.0 (#2672) by @dependabot[bot]
- Update count of supported APIs (#2676) by @rguldener
- Refactor persist API to use same pattern as other services (#2658) by @TBonnin
- Pass full log messages from scripts (#2660) by @TBonnin
- Improve syncs log messages (#2687) by @TBonnin
- Lower mininum frequency interval to 30s (#2690) by @TBonnin

### Fixed

- *(logs)* Update operation messages + icons (#2670) by @bodinsamuel
- *(integrations)* Fix cal yaml (#2675) by @khaliqgant
- *(capping)* Reup capping on connection creation (#2674) by @bodinsamuel
- *(node-client)* Sync record types (#2679) by @bodinsamuel
- *(Netsuite)* Use expandSubResources to fetch all subentities (#2680) by @TBonnin
- Connectionid validation (#2688) by @bodinsamuel
- *(demo)* Reup fetch data (#2689) by @bodinsamuel

## [v0.42.8] - 2024-09-03

### Added

- *(internal-script-development)* [nan-1629] add internal deploy logic (#2655) by @khaliqgant

### Changed

- Correctly document basic auth (#2664) by @bodinsamuel

### Fixed

- *(slack)* Log operation to admin account only (#2668) by @bodinsamuel

## [v0.42.7] - 2024-09-02

### Added

- *(integrations)* Add flag auto_start (#2653) by @hassan254-prog
- *(integrations)* Add support for cal.com (#2657) by @hassan254-prog
- *(integrations)* Add support for make (#2656) by @hassan254-prog

### Fixed

- *(deps)* Upgrade botbuilder (#2649) by @bodinsamuel
- *(github-action-example)* Check for the key later based on the determined stage (#2651) by @khaliqgant
- *(cli)* Exit 1 when compilation fail (#2650) by @bodinsamuel
- *(github-app-oauth)* [nan-1628] add escape hatch for avoiding encoding params (#2652) by @khaliqgant
- *(user)* Correctly get user by token (#2654) by @bodinsamuel
- *(github-template)* Fix secret key access (#2662) by @khaliqgant
- *(cli)* Correctly compile file outside an integration (#2663) by @bodinsamuel

## [v0.42.6] - 2024-08-29

### Added

- *(integrations)* Add support for builder.io (#2637) by @hassan254-prog
- *(integrations)* Add support for google play (#2636) by @hassan254-prog
- *(api)* Prebuilt endpoints (#2642) by @bodinsamuel

### Changed

- Clarify start sync behavior (#2644) by @bastienbeurier
- *(deps)* Bump micromatch and lint-staged (#2640) by @dependabot[bot]
- Update the template list in the docs (#2635) by @hassan254-prog
- Incorrect webhook subscription example (#2633) by @bodinsamuel

### Fixed

- *(tiktok-accounts)* [nan-1233] check for nested data (#2641) by @khaliqgant
- *(ui)* Upgrade Info component with Radix (#2645) by @bodinsamuel
- *(proxy)* Correctly stream attachment (#2643) by @bodinsamuel
- *(deps)* Manual upgrade (#2647) by @bodinsamuel
- *(docs)* [nan-1511] update docs for webhooks (#2648) by @khaliqgant

## [v0.42.5] - 2024-08-27

### Added

- POST /connection: add support for OAUTH2_CC auth mode (#2607) by @TBonnin
- *(integrations)* Add support for chargebee (#2615) by @edishu
- *(integrations)* Add support for metabase (#2617) by @hassan254-prog
- *(integrations)* Add support for checkout.com (#2616) by @hassan254-prog
- Add integration provider for Holded (#2620) by @vrouet
- *(integrations)* Add support for bigcommerce (#2621) by @hassan254-prog
- *(integrations)* Add support for codeclimate (#2625) by @hassan254-prog
- Adding templates for Netsuite (#2618) by @TBonnin
- *(pagination)* [nan-1532] add offset_start_value (#2638) by @khaliqgant
- *(scripts)* Add missing native objects (#2639) by @bodinsamuel

### Changed

- Display job and stage in github action name (#2610) by @TBonnin
- Document Google Drive template on docs (#2611) by @rguldener
- *(deps)* Bump axios from 1.7.2 to 1.7.4 (#2612) by @dependabot[bot]
- Update aws s3 lib to fix fast-xml-parse vulnerability (#2626) by @TBonnin
- Allow to run templates upload gh action manually (#2629) by @TBonnin

### Fixed

- *(url)* Handle special characters in connection params (#2608) by @hassan254-prog
- Runner request to jobs /idle endpoint (#2614) by @TBonnin
- Update error message for provider key missing (#2622) by @kndwin
- *(api)* Allow disabling rate limit (#2623) by @bodinsamuel
- *(api)* DELETE integration split logic, dedicated files (#2624) by @bodinsamuel
- Upload templates github action (#2627) by @TBonnin
- Disable proxy debug log by default (#2628) by @TBonnin
- Wrong file path for schema.zod.js in templates (#2630) by @TBonnin
- *(upload templates)* Using cut instead of dirname (#2632) by @TBonnin
- Better payload for proxy logs and operations (#2631) by @TBonnin
- Action and webhook logs improvements (#2634) by @TBonnin

## [v0.42.4] - 2024-08-13

### Added

- Add TickTick OAuth provider (#2555) by @dax
- *(integrations)* Add pagination for exact-online (#2565) by @bodinsamuel
- *(integration-templates)* [nan-1518] update bamboo integration scripts (#2559) by @khaliqgant
- Add note about scale plan limit to incoming webhooks docs (#2570) by @rguldener
- *(integrations)* Add support for e-conomic (#2557) by @hassan254-prog
- *(anrok-integrations)* [nan-1527] add anrok actions (#2569) by @khaliqgant
- *(integrations)* Add support for fiserv (#2573) by @hassan254-prog
- *(integrations)* Add support for tumblr (#2578) by @hassan254-prog
- *(integrations)* Add default headers for exact-online (#2580) by @bodinsamuel
- *(integrations)* Add support for Circle So (#2577) by @hassan254-prog
- *(integrations)* Add templates for exact online (#2583) by @bodinsamuel
- *(integrations)* Add support for Workday SOAP (#2590) by @bodinsamuel
- *(proxy)* Add fallback to proxy base_url (#1873) by @hassan254-prog
- Add base_url for gitlab (#2599) by @hassan254-prog
- *(integrations)* Add support for tsheetsteam (#2598) by @hassan254-prog
- *(integration)* Add support for podium (#2601) by @hassan254-prog
- *(integrations)* Add salesforce-experience-cloud provider (#2592) by @gorets

### Changed

- Refactor runner and run.service (#2547) by @TBonnin
- Remove legacy runner code (#2572) by @TBonnin
- Log error in handlePayloadTooBigError (#2576) by @TBonnin
- *(runner)* Log version and file location (#2579) by @TBonnin
- Retry in orchestrator client (#2581) by @TBonnin
- Add company ID explanation to quickbooks doc (#2593) by @rguldener
- Typos (#2595) by @bodinsamuel

### Fixed

- *(docs)* Small fixes to the docs (#2554) by @khaliqgant
- *(jobs)* PutTask error payload is not always an Record<string, unknown> (#2558) by @TBonnin
- Sync/status type must be INCREMENTAL or INITIAL (#2560) by @TBonnin
- Webhook syncType must be INITIAL instead of FULL (#2561) by @TBonnin
- *(api)* Move GET /config to a dedicated file (#2549) by @bodinsamuel
- Actions failing with cannot convert undefined or null to object (#2563) by @TBonnin
- Compute sync metrics once sync completes (#2564) by @TBonnin
- *(insights)* Feedbacks (#2566) by @bodinsamuel
- *(webhook)* [nan-1528] operation should reflect the sync job run type not the type of sync it is (#2568) by @khaliqgant
- *(proxy)* Send no data if empty body (#2556) by @TBonnin
- *(klaviyo-integration)* [nan-1511] allow oauth to dynamically inject headers (#2571) by @khaliqgant
- Support special characters in db urls (#2575) by @TBonnin
- *(runner)* Serialize error correctly (#2567) by @bodinsamuel
- *(proxy)* Error response with no data should report failure (#2584) by @TBonnin
- *(proxy)* Consolidate error message (#2585) by @TBonnin
- *(cli)* [nan-1145] only compile and deploy single sync (#2582) by @khaliqgant
- *(runner)* Use correct Nango object for webhook (#2587) by @bodinsamuel
- *(oauth2_cc)* Accommodate expires_in for fiserv (#2574) by @hassan254-prog
- *(integrations)* Return siteId in the file-sync response (#2586) by @hassan254-prog
- *(runner)* Pass a syncJobId to webhook handler (#2589) by @bodinsamuel
- *(ui)* Wrong env in sidebar (#2591) by @bodinsamuel
- *(integrations)* Update base_url for gong-oauth (#1770) by @hassan254-prog
- *(cli)* Correct output when getConnection is 404 (#2596) by @bodinsamuel
- *(ui)* Disabled button, improv secret input, http label (#2597) by @bodinsamuel
- *(ui)* SWR types  (#2600) by @bodinsamuel
- Revert expireAt for podium (#2603) by @hassan254-prog
- *(api)* Upsert connection metadata/config (#2602) by @bodinsamuel
- *(env)* Clarify auth flag by @bodinsamuel
- *(ui)* Missing Inter font (#2606) by @bodinsamuel
- *(anrok)* Handle errors correctly, fix types (#2605) by @bodinsamuel
- *(webhook)* Allow handler to save records (#2604) by @bodinsamuel

## [v0.42.2] - 2024-07-26

### Added

- Refactor User Settings (#2513) by @bodinsamuel
- *(integrations)* Add support for contentful (#2515) by @hassan254-prog
- *(webhooks)* [nan-1432] add checkr webhook forwarding possibility (#2516) by @khaliqgant
- Add start endpoint to runner (#2524) by @TBonnin
- Invitation UI (#2520) by @bodinsamuel
- *(cli)* [nan-1309] add .gitignore to ignore dist and .env file (#2527) by @khaliqgant
- *(db)* Add index for invited_users (#2522) by @bodinsamuel
- *(integrations)* Add support for gainsight-cc (#2531) by @hassan254-prog
- *(integrations)* Add helpscout rate limiting (#2534) by @hassan254-prog
- *(server)* Add CSP, cors (#2532) by @bodinsamuel
- *(sdk)* [nan-1474] allow generics for input and output for triggerAction (#2542) by @khaliqgant
- Expose env.js from backend to frontend (#2540) by @bodinsamuel
- In product metrics (#2541) by @bodinsamuel
- *(integration-template)* Add sharepoint fetch-file action (#2551) by @hassan254-prog
- *(tableau-integrations)* Add support for tableau api (#2526) by @hassan254-prog
- *(integrations)* [nan-1195] teams integration (#2550) by @khaliqgant

### Changed

- Dryrun should not depend on run.service (#2507) by @TBonnin
- *(deps)* Manual upgrade (#2514) by @bodinsamuel

### Fixed

- Update sync frequency (#2518) by @TBonnin
- *(xero-integration-template)* [nan-1438] xero updates to match the API better (#2519) by @khaliqgant
- *(documentation)* [nan-1349] update docs (#2517) by @khaliqgant
- *(cli)* [nan-1457] auto confirm for dry run (#2528) by @khaliqgant
- *(logs)* Remove support for number (#2523) by @bodinsamuel
- *(ui)* Feedback on profile/team/invitation (#2530) by @bodinsamuel
- *(integration-templates)* Fix location of upload (#2529) by @khaliqgant
- *(team)* Forbid to remove themselves, handle invitation with wrong account (#2533) by @bodinsamuel
- *(integration-templates-xero)* Validate update-invoices correctly (#2536) by @khaliqgant
- *(auth)* Handle invitation with managed auth (#2535) by @bodinsamuel
- *(auth)* Correct email verification (#2537) by @bodinsamuel
- *(auth)* Secure cookie and allow subdomains (#2538) by @bodinsamuel
- *(team)* Update team/invitation wording (#2539) by @bodinsamuel
- *(cors)* Allow public api to be reached from a frontend (#2543) by @bodinsamuel
- *(csp)* Allow websockets (#2544) by @bodinsamuel
- *(signup)* Correctly verify email when using invitation (#2548) by @bodinsamuel
- *(ui)* Feedback on team/invitation (#2545) by @bodinsamuel
- *(ui)* Various fix (#2552) by @bodinsamuel
- *(ci)* Providers validation (#2546) by @bodinsamuel
- *(sdk)* [nan-1474] type sdk and remove return coercion (#2553) by @khaliqgant

## [v0.42.0] - 2024-07-16

### Added

- *(integrations)* Add support for the Canny API (#2499) by @keedyc
- *(integration-templates)* Improve sharepoint templates (#2495) by @hassan254-prog
- Refactor Team Settings (#2493) by @bodinsamuel

### Changed

- Remove deprecated get records (#2511) by @bodinsamuel

### Fixed

- *(proxy)* Allow empty body for POST, PUT, PATCH (#2506) by @TBonnin
- *(datadog)* Enable tcp tracing (#2510) by @bodinsamuel
- *(db)* Remove unused metrics, reduce pool size (#2509) by @bodinsamuel
- *(runner)* Get random port safely (#2508) by @bodinsamuel
- *(cli)* Handle Windows paths (#2312) (#2496) by @bburns
- *(integration-templates)* Show the link only for the future upgrade not the current integration template (#2512) by @khaliqgant

## [v0.41.1] - 2024-07-12

### Added

- *(internal-integration-templates)* [nan-1343] allow integration templates to be run from the repo (#2473) by @khaliqgant
- *(integrations)* Add support for zoominfo (#2469) by @hassan254-prog
- *(oauth2)* Add coros provider to list of clientProviders (#2476) by @hassan254-prog
- *(integrations)* Add support for Coros (#2449) by @henrymgarrett
- *(integrations)* Add support for listmonk (#2480) by @samuelandert
- *(account)* Check password strength (#2483) by @bodinsamuel
- *(integration-templates)* [nan-1350] internal template versioning process (#2491) by @khaliqgant
- *(integration-templates)* Add luma integration template (#2490) by @hassan254-prog

### Changed

- Data validation (#2468) by @bodinsamuel
- *(CLI)* Protect against sync model renaming destructive consequences (#2475) by @TBonnin
- *(deps-dev)* Bump fast-loops from 1.1.3 to 1.1.4 (#2492) by @dependabot[bot]
- *(scheduler)* Cleanup tasks and schedules (#2485) by @TBonnin

### Fixed

- *(ui)* Toggle was not in sync with actual state (#2472) by @bodinsamuel
- *(integration-templates)* [nan-1328] remove auto start false (#2479) by @khaliqgant
- Handle big payload across the stack (#2474) by @bodinsamuel
- *(slack-notifications)* [nan-1164] add lock check for remove failing connection (#2482) by @khaliqgant
- Slow connection page (#2481) by @TBonnin
- *(validation)* Change default to false (#2487) by @bodinsamuel
- *(auth)* Do not display refresh button if not possible (#2484) by @bodinsamuel
- *(auth)* Stop leaking stack and credentials when erroring (#2489) by @bodinsamuel
- *(types)* Correct Timestamps, move env and account (#2486) by @bodinsamuel
- *(webapp)* [nan-1356] fix UI for syncs (#2498) by @khaliqgant
- *(webapp)* [nan-1295] stable ordering of syncs and actions (#2497) by @khaliqgant
- Token refresh locking logic (#2494) by @TBonnin
- *(integration-templates)* [nan-1366] add .nango dir and fix path (#2500) by @khaliqgant
- *(nango-yaml)* Disallow empty array (#2501) by @bodinsamuel
- *(validation)* Cache ajv compilation (#2502) by @bodinsamuel
- *(ui)* Reup Admin, fix input size (#2503) by @bodinsamuel
- Retry strategy (#2505) by @TBonnin
- *(nango-yaml)* Handle fields duplicated by extends (#2504) by @bodinsamuel

## [v0.41.0] - 2024-07-05

### Added

- *(integration-templates)* [nan-1328] add xero templates (#2452) by @khaliqgant
- *(integrations)* Add support for webflow (#2446) by @hassan254-prog
- *(integrations)* Add support for luma (#2453) by @hassan254-prog
- *(slack-notifications)* [nan-1148] slack notification UI polish (#2455) by @khaliqgant
- Validate action output, support dryun (#2454) by @bodinsamuel
- *(integrations)* Add support for garmin (#2445) by @hassan254-prog
- *(integration-templates)* [nan-1328] update xero more after test (#2463) by @khaliqgant
- Add kapa.ai (#2471) by @bodinsamuel
- *(integrations)* Add support for klaviyo-OAuth (#2470) by @hassan254-prog
- *(cli-reference)* [nan-1168] allow a user to reference a file to use for the input or metadata (#2464) by @khaliqgant
- Validate sync records (#2457) by @bodinsamuel
- *(integration-templates)* Add sharepoint integration templates (#2467) by @hassan254-prog

### Changed

- Reduce dequeue long polling timeout to 10s (#2459) by @TBonnin
- *(CLI)* Force confirmation when deletedSyncs (#2440) by @TBonnin

### Fixed

- *(validation)* Do no throw if invalid json schema (#2447) by @bodinsamuel
- *(webapp)* Fix spinner button (#2450) by @khaliqgant
- *(unanet-integration-template)* [nan-1298] tweaks to the template (#2451) by @khaliqgant
- *(nango-yaml)* Handle deep circular ref, correctly output recursive models (#2448) by @bodinsamuel
- *(ui)* Syncs use table and correct button depending on sync_type (#2441) by @bodinsamuel
- *(types)* Correct webhooks inheritance and exports  (#2458) by @bodinsamuel
- *(integration-templates)* [nan-1327] add response_path (#2460) by @khaliqgant
- *(slack-notifications)* [nan-1148] notification tweaks based on product conversation (#2461) by @khaliqgant
- *(ui)* Truncate long strings (#2456) by @bodinsamuel
- *(nango-yaml)* Object -> Record (#2466) by @bodinsamuel
- *(cli)* [nan-1344] allow type imports (#2465) by @khaliqgant

## [v0.40.10] - 2024-07-02

### Fixed

- *(node)* Correctly export Auth and Webhooks type (#2442) by @bodinsamuel
- *(validation)* Use feature flag (#2444) by @bodinsamuel
- Frequency when no quantity (#2443) by @TBonnin

## [v0.40.9] - 2024-07-02

### Fixed

- *(integration-templates)* [nan-1298] unanet updates (#2438) by @khaliqgant
- Pinning CLI dependencies (#2439) by @TBonnin
- *(ui)* Integration table style + wording (#2435) by @bodinsamuel

## [v0.40.8] - 2024-07-02

### Added

- *(integrations)* Add support for Oura  (#2417) by @henrymgarrett
- *(integrations)* Add certn implementation and cleanup other integrations (#2418) by @khaliqgant

### Changed

- Remove temporal (#2403) by @TBonnin
- Send metric when tasks change state (#2429) by @TBonnin
- Cleaning up legacy records tables (#2432) by @TBonnin
- RECORDS_DATABASE_URL defaults to main db (#2431) by @TBonnin

### Fixed

- *(sdk)* Handle internal issue when reaching persist (#2416) by @bodinsamuel
- Schedule nextDueDate should be null when schedule is not running (#2420) by @TBonnin
- *(tracing)* Various (#2413) by @bodinsamuel
- *(slack-notifications)* [nan-1164] dedupe slack notifications (#2421) by @khaliqgant
- *(webapp)* [nan-1164] fix connection count when filtering (#2423) by @khaliqgant
- *(tba-integration)* [nan 1259] support netsuite tba authorization (#2425) by @khaliqgant
- *(tracing)* Various fix (#2422) by @bodinsamuel
- Support post connection script execution in jobs handler (#2427) by @TBonnin
- Create processor for post connection scripts (#2428) by @TBonnin
- Every 1 hour" in nango.yaml -> "every1h" in UI (#2430) by @TBonnin
- /api/v1/sync is slow (#2424) by @TBonnin
- *(pagination)* [nan-1193] fix pagination (#2434) by @khaliqgant
- *(syncs)* Use JSON schema and validate action input (#2426) by @bodinsamuel
- Missing syncs in connections page (#2437) by @TBonnin
- *(ui)* Display code snippets more appropriately (#2436) by @bodinsamuel
- *(slack-notifications)* [nan-1164] multiple notifications on refresh error (#2433) by @khaliqgant

## [v0.40.7] - 2024-06-27

### Added

- *(integration-templates)* [nan 1235] unanet integration (#2399) by @khaliqgant
- *(google-mail)* Support adding headers to send-email action (#2391) by @Pyloris
- *(integration-templates)* Fix asana update fields (#2392) by @hassan254-prog
- *(integrations)* Add support for autodesk (#2393) by @hassan254-prog
- *(integrations)* Add support for wordpress (#2394) by @hassan254-prog
- *(cli)* Exports json schema (#2362) by @bodinsamuel
- *(integration-templates)* Add outputs (#2405) by @khaliqgant
- *(metrics)* Add sync, action, webhook, post script, proxy (#2398) by @bodinsamuel
- *(jira-basic)* Add support for jira-basic (#2410) by @hassan254-prog
- *(logs.v1)* Drop data (#2414) by @bodinsamuel
- *(tba-integration)* [nan-1259] support netsuite tba authorization (#2415) by @khaliqgant
- *(integrations)* Add support for medallia (#2411) by @hassan254-prog

### Fixed

- *(logs.v1)* Remove auth, slack, activities, etc. (#2400) by @bodinsamuel
- *(tracing)* Missing call to finish() (#2408) by @bodinsamuel
- *(integrations)* Better check for competing model names (#2409) by @khaliqgant
- /sync/status should return sync frequency (#2402) by @TBonnin
- *(orchestrator)* Update schedule last task when running sync manually and add runSyncCommand error loggging (#2401) by @TBonnin
- *(logs.v1)* Remove remaining (#2407) by @bodinsamuel
- *(telemetry)* Missing envId (#2412) by @bodinsamuel
- *(axios)* Disable axios proxy when passing agent (#2396) by @mithlesh135
- *(syncConfigs)* Handle new model_schema + display in the UI (#2404) by @bodinsamuel
- *(deploy)* Pass jsonSchema (#2406) by @bodinsamuel
- *(deploy)* Reconcile flag was turned off (#2419) by @bodinsamuel

## [v0.40.6] - 2024-06-24

### Added

- *(scheduler)* Add tracing (#2374) by @TBonnin
- Add last_scheduled_task_id column to schedules (#2382) by @TBonnin
- *(integration-templates)* [nan-1188] add calendly syncs (#2379) by @khaliqgant
- *(db)* Add models_json_schema to sync_configs (#2369) by @bodinsamuel
- *(integration-templates)* [nan-1192] add checkr syncs and actions (#2378) by @khaliqgant
- *(integration-templates)* Add fields to asana update-task (#2384) by @hassan254-prog
- *(oauth2_cc)* Add necessary parameters when creating connection (#2345) by @hassan254-prog
- *(integrations)* Add support for various oauth2_cc providers (#2346) by @hassan254-prog

### Changed

- Use last_scheduled_task_id for dueSchedules query (#2383) by @TBonnin

### Fixed

- Don't update schedule if frequency is alread set to the same value (#2380) by @TBonnin
- Missing await by @TBonnin
- *(integrations)* [nan-1188] add pagination (#2385) by @khaliqgant
- *(server)* Deploy+confirmation split and check (#2358) by @bodinsamuel
- *(eslint)* Enable @typescript-eslint/require-await (#2381) by @bodinsamuel
- *(connection)* Refresh credentials should re-fetch connection before proceeding (#2387) by @bodinsamuel
- *(activeLogs)* Drop v1 activity_log_id (#2390) by @bodinsamuel
- *(sdk)* Simplify message on validation error (#2389) by @bodinsamuel
- *(logs)* Handle maximum filters gracefully (#2388) by @bodinsamuel
- *(logs.v1)* Remove unauth, deploy, post script, GET connection (#2386) by @bodinsamuel
- *(deploy)* Increase description limit (#2397) by @bodinsamuel
- *(run)* Use SyncConfig instead of NangoConfig (#2375) by @bodinsamuel

## [v0.40.5] - 2024-06-20

### Added

- *(integrations)* [nan-1247] add checkr post connection script (#2370) by @khaliqgant

### Changed

- *(nango-yaml)* Exhaustive list of supported syntax (#2367) by @bodinsamuel
- Remove empty docs pages and fix broken links (#2372) by @bastienbeurier
- *(scheduler)* Create tasks in parallel (#2373) by @TBonnin

### Fixed

- *(auth)* [nan-1249] update number to refresh and update last fetched even if failed (#2368) by @khaliqgant
- *(logs.v1)* Remove auth, action, hooks (#2363) by @bodinsamuel
- *(server)* Log request and add route to tracing (#2371) by @bodinsamuel
- *(nango-yaml)* Support __string advanced syntax (#2377) by @bodinsamuel

## [v0.40.4] - 2024-06-19

### Fixed

- Missing created task events (#2364) by @TBonnin
- *(deps)* Upgrade vitest (#2357) by @bodinsamuel
- *(nango-yaml)* Fine tune parsing (#2366) by @bodinsamuel

## [v0.40.3] - 2024-06-18

### Changed

- *(deps)* Bump braces from 3.0.2 to 3.0.3 (#2304) by @dependabot[bot]
- *(deps)* Bump ws from 8.16.0 to 8.17.1 (#2354) by @dependabot[bot]
- Prevent concurrent scheduling (#2359) by @TBonnin

### Fixed

- *(orchestrator)* Update message when updating frequency (#2355) by @bodinsamuel
- *(integration-templates)* [nan-1239] fix integration-template upload (#2356) by @khaliqgant
- *(jobs)* Initialize tracer in processing worker threads (#2361) by @TBonnin
- *(logs)* Insert message without an ID (#2360) by @bodinsamuel
- *(nango-yaml)* Allow endpoint to be reused across integration (#2365) by @bodinsamuel

## [v0.40.2] - 2024-06-18

### Added

- *(integration-templates)* Add workflow and edit existing (#2337) by @khaliqgant
- *(integrations)* Add support for checkr-partner (#2339) by @hassan254-prog
- *(nango.yaml)* Dedicated package, stricter parsing, wider types support (#2303) by @bodinsamuel

### Changed

- One-off script to migrate undeleted schedules to orchestrator db (#2326) by @TBonnin
- *(logs)* Remove beta (#2350) by @bodinsamuel
- *(logs.v1)* Remove API, proxy (#2349) by @bodinsamuel

### Fixed

- *(webhooks)* [nan-1142] allow empty string for url (#2347) by @khaliqgant
- *(yaml)* Handle extends properly (#2348) by @khaliqgant

## [v0.40.1] - 2024-06-17

### Added

- *(orchestrator)* Pause/unpause/delete sync (#2289) by @TBonnin
- *(orchestrator)* Implement runSyncCommand (#2290) by @TBonnin
- *(integrations)* Add support for fireflies (#2287) by @hassan254-prog
- *(integrations)* Add support for microsoft power bi (#2293) by @hassan254-prog
- *(logs)* Remove v1 UI (#2276) by @bodinsamuel
- *(orchestrator)* Add update frequency (#2298) by @TBonnin
- *(integrations)* Add Jira Data Center support (#2308) by @zdhickman
- Schedule syncs via the orchestrator (#2309) by @TBonnin
- Add contribution guidelines (#2285) by @bastienbeurier
- *(webhooks)* [nan-1142] migrate to the external webhooks table (#2302) by @khaliqgant
- Process syncs via the orchestrator (#2315) by @TBonnin
- *(asana)* [nan-1187] retry after for asana (#2328) by @khaliqgant
- *(integrations)* Add support for unanet (#2330) by @hassan254-prog
- *(integrations)* [nan-1187] add asana templates (#2334) by @khaliqgant
- *(docs)* [nan-1172] relative file imports documentation (#2336) by @khaliqgant
- *(webhooks)* [nan-1142] update options on environment settings to allow more use settings (#2319) by @khaliqgant

### Changed

- Delete sync schedule (#2301) by @TBonnin
- Getting sync data from orchestrator (#2316) by @TBonnin
- Disable sync retry (#2322) by @TBonnin
- *(logger)* Handle object, better local output (#2321) by @bodinsamuel
- *(logs.v1)* Remove from persist (#2332) by @bodinsamuel

### Fixed

- *(logs)* Match preset from date range (#2294) by @bodinsamuel
- Missing webhooks dependencies in jobs (#2299) by @TBonnin
- Prevent concurrent scheduling of tasks (#2296) by @TBonnin
- *(cli)* Use absolute path (#2297) by @bodinsamuel
- *(webhooks)* [nan-1178] disable automatic opt in for webhook settings (#2306) by @khaliqgant
- *(webhooks)* [nan-1173] fix webhooks (#2300) by @khaliqgant
- *(deps)* Simple-oauth2 5.0.1 (#2305) by @bodinsamuel
- *(scheduler)* Retrying when task fails can interfere with scheduling (#2310) by @TBonnin
- *(logs)* Cosmetic fix (#2307) by @bodinsamuel
- Incorrect import of orchestratorService (#2314) by @TBonnin
- *(ui)* Make the connection creation date into a <time> element with a title (#2313) by @eabruzzese
- *(scheduler)* Remove retry_count column for schedules (#2318) by @TBonnin
- Event should be emitted when task is created by scheduling worker (#2317) by @TBonnin
- *(logs)* Correct timeout (#2320) by @bodinsamuel
- *(slack)* Only notify success when refreshing (#2323) by @bodinsamuel
- *(webhooks)* [nan-1204] make queryTimestamp always present (#2324) by @khaliqgant
- *(logs)* Missing success for syncs (#2325) by @bodinsamuel
- *(jobs)* Wrong boolean for getSyncConfigRaw (#2327) by @bodinsamuel
- *(slack)* Only notify success if it has refreshed (again) (#2333) by @bodinsamuel
- Orchestrator bugs (#2331) by @TBonnin
- Remove orchestrator event emmitter max listeners limit (#2335) by @TBonnin
- *(integration-templates)* [nan-1187] add slash (#2340) by @khaliqgant
- Remove schedule_id column in schedules (#2338) by @TBonnin
- *(orchestrator)* Accept every in sync interval (#2341) by @TBonnin
- *(webhook-settings)* [nan-1142] visual feedback while checkboxes are loading and ensure all values are boolean (#2344) by @khaliqgant

## [v0.40.0] - 2024-06-10

### Added

- *(proxy)* Support sending requests through HTTPS_PROXY (#2243) by @mithlesh135
- *(logs)* Timeout old operations (#2220) by @bodinsamuel
- *(integrations)* Add support for marketo (#2234) by @hassan254-prog
- *(processor)* Add tracing/logging to processTask function (#2250) by @TBonnin
- *(google-mail)* Action script to send an email using google-mail integration (#2242) by @Pyloris
- *(integrations)* Add support for highlevel white-label (#2251) by @hassan254-prog
- Add sync type and validation for orchestrator TaskSync (#2256) by @TBonnin
- *(integrations)* Add support for datev (#2223) by @hassan254-prog
- *(orchestrator)* Add support for schedules (#2260) by @TBonnin
- Expose environment name in scripts (#2268) by @TBonnin
- *(integrations)* Add support for vimeo (#2271) by @hassan254-prog
- *(webhooks)* [nan-1063] webhook on refresh error and slack notification (#2254) by @khaliqgant
- *(orchestrator)* Scheduling tasks based on schedules (#2274) by @TBonnin
- *(integrations)* Add support for instantly api key (#2265) by @jwd-dev
- *(cli)* [nan-1106] import relative files in syncs/actions (#2273) by @khaliqgant
- *(webhooks)* [nan 1064] webhook on sync error (#2281) by @khaliqgant
- *(orchestrator)* Add endpoint to api/client to run a schedule (#2283) by @TBonnin

### Changed

- Rename orchestrator waitForCompletion param to longPolling (#2238) by @TBonnin
- Actions and webhooks can be executed by orchestrator (#2237) by @TBonnin

### Fixed

- *(notificaitions)* [nan-981] Tighten up spacing + update notification display on list connections if a failure on the sync (#2247) by @khaliqgant
- *(ui)* Use common fetch method (#2246) by @bodinsamuel
- *(proxy)* Handle gzip response stream (#2248) by @bodinsamuel
- *(cli)* [nan-1088] support older cli versions (#2253) by @khaliqgant
- *(logs)* Ui feedback (#2249) by @bodinsamuel
- *(orchestratorClient)* Race condition in dequeue (#2252) by @TBonnin
- *(logs)* Feedback #3 (#2255) by @bodinsamuel
- *(orchestrator)* Race condition in dequeue (#2261) by @TBonnin
- *(proxy)* [nan-1049] if encoded at all then use pass through (#2262) by @khaliqgant
- *(logs)* Handle buffered activities (#2257) by @bodinsamuel
- *(integrations)* Fix mailgun logo (#2264) by @hassan254-prog
- Actions/webhooks without input should not failed (#2267) by @TBonnin
- *(orchestrator)* Accept bigger task output (#2270) by @TBonnin
- Post script connection error + handle in logs (#2259) by @bodinsamuel
- *(server)* [nan-979] Remove dupes if two or more syncs have an error for the connections list page (#2263) by @khaliqgant
- *(logs)* Feedback #4 (#2269) by @bodinsamuel
- *(webapp)* [nan-1086] route to the demo after verifying (#2275) by @khaliqgant
- *(dependency)* Cleanup and upgrade some (#2272) by @bodinsamuel
- Return error message when action fails (#2277) by @TBonnin
- Actions/webhooks should always report failure when failing (#2278) by @TBonnin
- *(cli)* [nan-1105] don't overwrite post connection file if it exists already (#2282) by @khaliqgant
- *(server)* Embed router in a subpath (#2279) by @bodinsamuel
- *(dockerfile)* Persist use unified Dockerfile (#2280) by @bodinsamuel
- *(webapp)* [nan-1147] remove refresh option on refresh token (#2284) by @khaliqgant
- *(logs)* Missing env, sort query params (#2288) by @bodinsamuel
- *(docker)* Stop compiling persist, autocompile tsconfig.docker.json (#2286) by @bodinsamuel
- *(server)* [nan-1167] fix types (#2295) by @khaliqgant

## [v0.39.33] - 2024-06-03

### Added

- *(logs)* Pagination and infinite scroll (#2213) by @bodinsamuel
- *(logs)* Messages infinite scroll and live refresh (#2214) by @bodinsamuel
- *(integrations)* Add support for various mircosoft graph api services (#2209) by @hassan254-prog
- *(logs)* Daily index, policy, retention (#2216) by @bodinsamuel
- Add command to generate encryption key to .env.example (#2227) by @TBonnin
- *(orchestrator)* Implement task processor (#2221) by @TBonnin
- *(logs)* Share an operation via URL (#2217) by @bodinsamuel
- *(scheduler)* Add indexes for tables tasks (#2230) by @TBonnin
- *(pkgs)* Create kvstore  (#2235) by @bodinsamuel
- *(integrations)* Add mailgun API key (#2177) by @jwd-dev
- *(server)* [nan-981] implement error reporting UI on connection authorization sub notification (#2222) by @khaliqgant
- *(server)* [nan-906] run external client post connection scripts (#2225) by @khaliqgant

### Changed

- *(persist)* Make NANGO_ENCRYPTION_KEY required in persist service (#2226) by @TBonnin

### Fixed

- *(orchestrator)* Harden type safety of orchestrator client execute function (#2205) by @TBonnin
- *(server)* [nan-1037] allow an override connection to be refreshed properly (#2215) by @khaliqgant
- *(jobs)* Local runner for enterprise (#2212) by @khaliqgant
- *(server)* [nan-1037] on refresh keep the overrides (#2218) by @khaliqgant
- *(connection)* Upsert return full connection, logs (#2219) by @bodinsamuel
- *(server.proxy)* [nan-1049] if the response not chunked manually piece the response together (#2228) by @khaliqgant
- *(server.proxy)* [nan-1051] allow DELETE to have a body (#2229) by @khaliqgant
- *(logs)* First prod feedback (#2224) by @bodinsamuel
- *(docker)* Missing orchestrator env (#2232) by @bodinsamuel
- *(processor)* Queue with max concurrency implementation (#2231) by @TBonnin
- *(database)* [nan-1063] migrate to database package (#2236) by @khaliqgant
- Update location of migration directory (#2245) by @khaliqgant

## [v0.39.32] - 2024-05-28

### Added

- *(server)* [nan-981] prep for implementing error reporting UI on connection authorization sub (#2204) by @khaliqgant

### Fixed

- *(docker)* Wrong node version for jobs (#2211) by @bodinsamuel

## [v0.39.31] - 2024-05-27

### Added

- *(scheduler)* All terminated tasks can have an output (#2172) by @TBonnin
- *(runner)* [nan-996] return descriptive error from action with revoked creds (#2182) by @khaliqgant
- *(logs)* Drawer with details (#2155) by @bodinsamuel
- *(webapp)* [nan-983] show slack banner if conditions are met (#2184) by @khaliqgant
- Add orchestrator to deploy Github Actions (#2186) by @TBonnin
- *(server)* [nan-869] email verification on signup (#2173) by @khaliqgant
- *(integrations)* Add support for tremendous (#2192) by @hassan254-prog
- Allow upsert existing basic connection (#2181) by @descampsk
- *(orchestrator)* Dry run execute action/webhook (#2176) by @TBonnin
- *(integrations)* Add support for wrike (#2200) by @hassan254-prog
- *(integrations)* Add support for signnow (#2201) by @hassan254-prog
- *(logs)* UI filtering (#2193) by @bodinsamuel
- *(logs)* Opensearch -> elasticsearch (#2196) by @bodinsamuel
- *(orchestrator)* Add long polling option for /output endpoint (#2202) by @TBonnin
- *(integrations)* Add support for productboard (#2194) by @hassan254-prog
- *(logs)* Add date range filtering (#2207) by @bodinsamuel

### Changed

- Making the scheduler db not rely on env vars (#2171) by @TBonnin
- Moving integrations/webhook folder out of shared (#2185) by @TBonnin
- Move hooks related logic to server (#2188) by @TBonnin
- *(logs)* Document elasticsearch and self-host (#2206) by @bodinsamuel

### Fixed

- *(webpapp)* [nan-968] helper for formatting the frequency (#2183) by @khaliqgant
- *(jobs)* [nan-1010] use void (#2195) by @khaliqgant
- *(cli)* [nan-992] fix with test case (#2199) by @khaliqgant
- *(logs)* Consolidate metadata (#2187) by @bodinsamuel
- *(docs)* More info about frequency notations (#2203) by @bastienbeurier
- *(version)* Store version in a file instead of reading package.json (#2208) by @bodinsamuel
- *(demo)* Incorrect token used to oauth (#2210) by @bodinsamuel

## [v0.39.30] - 2024-05-21

### Added

- Add env.local file (#2178) by @khaliqgant
- *(integrations)* Add support for woocommerce (#2175) by @hassan254-prog

### Fixed

- *(client)* Build esm/cjs compatible client (#2180) by @bodinsamuel

## [v0.39.29] - 2024-05-20

### Added

- *(jobs)* [nan-919] reconcile temporal schedules (#2149) by @khaliqgant
- *(client)* Add user-agent, reuse http agent (#2153) by @bodinsamuel
- [nan-919] only fix for paused and allow concurrent actions (#2165) by @khaliqgant
- *(scripts)* [nan-973] slack integration for each environment (#2168) by @khaliqgant
- Introduces the orchestra API and client (#2162) by @TBonnin
- *(api)* [NAN-793] bulk metadata update api (#2145) by @khaliqgant

### Fixed

- *(action)* Debug empty response (#2160) by @bodinsamuel
- *(api)* Handle invalid json payload (#2161) by @bodinsamuel
- *(temporal)* [nan-919] more quiet logs and add in the previous note (#2164) by @khaliqgant
- *(getSyncs)* Should not join on action (#2167) by @bodinsamuel
- *(persist)* Catch invalid payload early (#2166) by @bodinsamuel
- *(temporal)* Should not be loaded for oauth install (#2151) by @bodinsamuel
- *(temporal)* Handle error outside the scripts (#2163) by @bodinsamuel
- Headers issues in sync (#2169) by @bodinsamuel
- *(webapp)* [nan-968] when success if null it has a specific status (#2170) by @khaliqgant
- *(server)* [nan-990] hosted logic for sync tab (#2174) by @khaliqgant

## [v0.39.28] - 2024-05-15

### Added

- *(db)* Add ability to change schema name (#2126) by @bodinsamuel
- *(orchestration)* Introducing the scheduler (#2132) by @TBonnin
- *(db)* Add extensions to search_path (#2143) by @t1mmen
- *(webapp)* [nan-839] add secondary url (#2135) by @khaliqgant
- [nan-851] improve query to use the nango_config_id (#2124) by @khaliqgant
- *(logs)* GET /logs/operations/:operationId (#2156) by @bodinsamuel
- *(cli)* [nan-918] exit deploy if not everything compiled successfully (#2158) by @khaliqgant

### Fixed

- *(action)* Logs ActionError in activities (#2148) by @bodinsamuel
- *(db)* Backfill secret key hash (#2134) by @bodinsamuel
- *(action)* Log all errors by @bodinsamuel
- *(env)* Correctly parse db-schemas (#2154) by @bodinsamuel
- *(oauth)* [nan-934] fix public key lookup (#2157) by @khaliqgant
- *(ui)* Env switching issue (#2152) by @bodinsamuel
- *(webapp)* [nan-943] fix API reference for multi models (#2159) by @khaliqgant

## [v0.39.27] - 2024-05-13

### Added

- *(logs)* Add more context #2 (#2146) by @bodinsamuel
- *(ui)* Logs search mvp  (#2106) by @bodinsamuel

### Fixed

- *(release)* Improve changelog (#2147) by @bodinsamuel

## [v0.39.26] - 2024-05-13

### Fixed

- *(schedule)* Add scheduleId and warn label (#2142) by @khaliqgant
- *(schedule)* Comparison when checking if a schedule is paused (#2144) by @khaliqgant
- *(release)* Publish correctly to github (#2141) by @bodinsamuel

## [v0.39.25] - 2024-05-10

### Added

- *(integrations)* Add support for dialpad (#2082) by @hassan254-prog
- *(logs)* POST /logs/search (#2063) by @bodinsamuel
- *(debug)* Add more details when pausing temporal schedule (#2139) by @TBonnin
- *(sdk)* Add more caching (#2111) by @bodinsamuel
- *(metrics)* [NAN-664] track more usage metrics in datadog (#2136) by @khaliqgant

### Changed

- Remove heroku/render from self-hosted guides (#2110) by @bodinsamuel
- Better Result types (#2116) by @TBonnin
- Publish missing main package version in lock (#2138) by @bodinsamuel

### Fixed

- *(release)* Automatic release publishing (#2103) by @bodinsamuel
- *(server)* Remove list schedules (#2137) by @khaliqgant
- *(sdk)* Logging null breaks script (#2140) by @bodinsamuel

## [v0.39.24] - 2024-05-10

### Added

- *(oauth2cc)* Add authorization request parameters (#2053) by @hassan254-prog
- *(logs)* Add more context data (#2034) by @bodinsamuel
- *(integrations)* Add support for posthog api (#2102) by @hassan254-prog
- *(integrations)* Add support for wealthbox (#2109) by @hassan254-prog
- *(auth)* Add span and cache 🙈 (#2114) by @bodinsamuel
- *(persist)* Add error details in auth.middleware (#2113) by @TBonnin
- *(integrations)* Add support for lessonly api (#2083) by @hassan254-prog
- *(integrations)* Add support for envoy api (#2092) by @hassan254-prog
- *(integration)* Add strava-web-oauth integration (#2118) by @findachin
- *(integration)* Add Bland.ai (#2098) by @jwd-dev
- *(integrations)* Add support for pivotaltracker api (#2084) by @hassan254-prog

### Changed

- Script to migrate records (#1934) by @TBonnin
- No cap (#2104) by @khaliqgant
- *(deps)* Bump ejs from 3.1.9 to 3.1.10 (#2078) by @dependabot[bot]

### Fixed

- *(persist)* Truncate big logs (#2074) by @bodinsamuel
- *(api)* Handle 404 as json (#2085) by @bodinsamuel
- *(db)* Slow query getSyncs (#2088) by @bodinsamuel
- *(api)* Setup for e2e tests (#2090) by @bodinsamuel
- *(Provider)* Proxy is optional (#2096) by @bodinsamuel
- *(docker)* Set correct platform (#2101) by @bodinsamuel
- *(logs)* Make it completely optional (#2100) by @bodinsamuel
- *(api)* Unified context (#2097) by @bodinsamuel
- Latency and type error (#2112) by @bodinsamuel
- Ensure secret_key_hashed is updated when needed (#2119) by @TBonnin
- Set secret_key_hashed when creating environment (#2122) by @TBonnin
- Show error details from persist in activity logs (#2129) by @TBonnin

## [v0.39.23] - 2024-05-01

### Added

- Add authentication (#2076) by @TBonnin

### Changed

- Return new upsert result + retry upsert (#2079) by @TBonnin

## [v0.39.22] - 2024-05-01

### Fixed

- *(eslint)* Pass #11 (#2058) by @bodinsamuel

## [v0.39.21] - 2024-04-30

### Added

- Types package (#2055) by @bodinsamuel

## [v0.39.20] - 2024-04-30

### Added

- *(integrations)* Add support for pingboard api (#2052) by @hassan254-prog
- *(integrations)* Add support for squarespace (#2031) by @hassan254-prog

### Changed

- *(pkg)* Dirty release commit (#2056) by @bodinsamuel

### Fixed

- *(sync)* Maximum call stack for large dataset (#2064) by @bodinsamuel

## [v0.39.19] - 2024-04-29

### Added

- *(integration)* Add support for google docs api (#1967) by @hassan254-prog
- *(integration)* Add support for kustomer (#1958) by @hassan254-prog
- *(sdks)* Document frontend and node sdks in code (#1984) by @hassan254-prog
- *(db)* Add public to search_path (#2002) by @bodinsamuel
- *(ci)* Add eslint (#2007) by @bodinsamuel
- *(integrations)* Add support for refiner (#2009) by @hassan254-prog
- Add temporal ui to docker-compose (#2006) by @bodinsamuel
- *(integration)* Add api support for insightly (#2028) by @hassan254-prog
- *(integration)* Add api support for freshsales (#2027) by @hassan254-prog
- Hn demo (#2041) by @bodinsamuel
- *(logs)* Implem v2 logging (#1945) by @bodinsamuel
- *(integrations)* Add support for klipfolio api (#2038) by @hassan254-prog
- *(integrations)* Add support for harvest api (#2039) by @hassan254-prog
- *(integrations)* Add support for egnyte api (#2044) by @hassan254-prog
- *(integrations)* Add support for expensify api (#2047) by @hassan254-prog

### Changed

- Correct default action HTTP method by @lukejagg
- Sample app (#2008) by @bodinsamuel
- Sample app feedback (#2013) by @bodinsamuel
- Improve Microsoft OAuth docs by @rguldener

### Fixed

- *(npm)* Use ci instead of install (#1988) by @bodinsamuel
- *(webhooks)* Do not await send (#1977) by @bodinsamuel
- *(node)* Use version 20 (#1989) by @bodinsamuel
- *(api)* Only enable session for web (#1994) by @bodinsamuel
- *(integration)* Use random id on conflict (#1997) by @bodinsamuel
- *(api)* Stop using env cookie (#1987) by @bodinsamuel
- Type of count is a string (#2005) by @bodinsamuel
- *(ci)* Eslint (#2011) by @bodinsamuel
- *(utils)* Move metrics (#2012) by @bodinsamuel
- Logs don't show the context when detecting records differences (#2018) by @TBonnin
- 'localeCompare is not a function' error (#2020) by @TBonnin
- Set same deletedAt/updatedAt for deleted records in the same batch (#2021) by @TBonnin
- *(ui)* Handle long entity names (#2019) by @bodinsamuel
- Swap links in webhooks doc page (#2022) by @TBonnin
- BatchDelete counts already deleted records or non-existing ones as deleted (#2023) by @TBonnin
- *(api)* Wrong join for getSyncs (#2029) by @bodinsamuel
- *(release)* Unify build  (#2026) by @bodinsamuel
- Docker compose  (#2043) by @bodinsamuel
- *(error)* Use stringifier (#2042) by @bodinsamuel
- *(records)* Transaction not reusing opened connection (#2045) by @bodinsamuel
- *(logs)* Wrong zod coerce, add tracer (#2046) by @bodinsamuel
- *(logs)* Missing contextGetter in syncCommand (#2049) by @bodinsamuel
- *(envs)* Allow empty string (#2050) by @bodinsamuel
- *(ui)* Remove HN special login (#2057) by @bodinsamuel
- *(logs)* Only require envs for cloud (#2060) by @bodinsamuel

## [v0.39.18] - 2024-04-11

### Fixed

- *(node)* Missing type for webhook (#1982) by @bodinsamuel

## [v0.39.17] - 2024-04-11

### Changed

- *(deps-dev)* Bump vite from 4.5.2 to 4.5.3 (#1948) by @dependabot[bot]
- *(deps)* Bump undici from 6.6.2 to 6.11.1 (#1955) by @dependabot[bot]

### Fixed

- *(webhooks)* Expose type, fix docs, verifyWebhookSignature helper (#1976) by @bodinsamuel
- *(integration)* Simple fix for peopledatalabs api support (#1964) by @hassan254-prog
- Fix heartbeat (#1980) by @TBonnin
- TypeError: request.headers.split is not a function (#1981) by @TBonnin

## [v0.39.16] - 2024-04-10

### Added

- Logs storage v2 (#1865) by @bodinsamuel
- *(utils)* Add barrel file (#1947) by @bodinsamuel
- *(integrations)* Api support for snowflake (#1962) by @hassan254-prog

### Changed

- *(deps-dev)* Bump webpack-dev-middleware from 5.3.3 to 5.3.4 (#1897) by @dependabot[bot]
- *(deps)* Bump express from 4.18.2 to 4.19.2 (#1914) by @dependabot[bot]
- Report high memory usage (#1943) by @TBonnin

### Fixed

- *(eslint)* Pass #9 (#1928) by @bodinsamuel
- *(ui)* Correct 404 (#1935) by @bodinsamuel
- *(ui)* Sync cookie and url (#1921) by @bodinsamuel
- *(demo)* Server side tracking (#1936) by @bodinsamuel
- *(login)* Correct accountId (#1939) by @bodinsamuel
- *(docker)* Change Postgres version for public docker-compose (#1942) by @bodinsamuel
- Use destructured object on some functions (#1941) by @bodinsamuel
- Remove to getAccountUUIDFromEnvironment (#1944) by @bodinsamuel
- Do not idle runner if idleMaxDurationMs is 0 (#1949) by @TBonnin
- *(eslint)* Pass #10 (#1951) by @bodinsamuel
- *(sync)* VerifyOwnership not awaited (#1952) by @bodinsamuel
- *(error)* Reuse errors definition (#1954) by @bodinsamuel
- *(proxy)* DryRun optional activityLogId (#1959) by @bodinsamuel
- *(demo)* Move step_1 success tracking after the frontend auth (#1961) by @bodinsamuel
- *(providers)* Wave accounting token url (#1966) by @sxtfv
- *(node)* Wrong casing for modified_after (#1972) by @bodinsamuel
- *(node)* Proper types for listRecords and deprecate delta (#1973) by @bodinsamuel
- *(node)* Wrong condition on delta (#1974) by @bodinsamuel

## [v0.39.14] - 2024-04-01

### Fixed

- *(ui)* Environment settings title (#1920) by @bodinsamuel
- *(utils)* Parse env with zod (#1919) by @bodinsamuel
- *(deps)* Pin redis (#1925) by @bodinsamuel

## [v0.39.13] - 2024-03-28

### Added

- *(demo)* Add more backend tracking (#1912) by @bodinsamuel

### Fixed

- *(env)* Re-enable dynamic key (#1899) by @bodinsamuel
- *(ui)* Always identify to posthog (#1900) by @bodinsamuel
- *(demo)* Feedbacks (#1901) by @bodinsamuel
- *(ui)* Hmac issues (#1902) by @bodinsamuel
- *(ui)* Improve cache for session, integrations (#1904) by @bodinsamuel
- BatchDelete returns incorrect sync result (#1907) by @TBonnin
- *(api)* Get env by secretKey (#1908) by @bodinsamuel
- *(env)* Pin Postgres (#1915) by @bodinsamuel

## [v0.37.0] - 2024-03-22

### Fixed

- *(env)* Unsafe getEnvByName (#1896) by @bodinsamuel
- *(flows)* Path + strictness (#1894) by @bodinsamuel

## [v0.39.8] - 2024-03-21

### Fixed

- *(cli)* Glob change of behavior (#1891) by @bodinsamuel

## [v0.39.7] - 2024-03-21

### Fixed

- *(shared)* Specify published files (#1890) by @bodinsamuel

## [v0.39.6] - 2024-03-21

### Added

- Add helpers to vitest (#1869) by @bodinsamuel
- *(integration)* Add integration templates for zoho-mail (#1857) by @hassan254-prog

### Changed

- *(deps)* Bump follow-redirects from 1.15.4 to 1.15.6 (#1864) by @dependabot[bot]
- Unified dockerfile (#1840) by @bodinsamuel
- Remove node 19 (#1883) by @bodinsamuel

### Fixed

- *(deps)* Upgrade knex (#1868) by @bodinsamuel
- *(integrations)* Backfill integration templates (#1833) by @hassan254-prog
- Prevent race condition when updating job results (#1867) by @TBonnin
- *(eslint)* Pass #6 (#1871) by @bodinsamuel
- *(eslint)* Pass #7 (#1874) by @bodinsamuel
- Deleting lots of records (track_deletes=true) (#1878) by @TBonnin
- *(ui)* Env not updating (#1880) by @bodinsamuel
- *(flows)* Enforce compilation (#1881) by @bodinsamuel
- Integration should be unique per environment (#1889) by @TBonnin
- *(eslint)* Pass #8 (#1882) by @bodinsamuel
- *(shared)* Proper ts rootDir (#1887) by @bodinsamuel

## [v0.39.5] - 2024-03-15

### Added

- *(integration)* Add support for lever-basic-sandbox (#1848) by @hassan254-prog

### Fixed

- *(demo)* Feedback (#1855) by @bodinsamuel
- Fix flaky regex (#1859) by @bodinsamuel
- *(demo)* Hide after complete (#1849) by @bodinsamuel
- *(demo)* Feedback 2 (#1860) by @bodinsamuel
- *(activity)* Logs order (#1861) by @bodinsamuel

## [v0.39.4] - 2024-03-14

### Fixed

- *(eslint)* Pass #5 (#1846) by @bodinsamuel
- *(webapp)* Fix copy button value (#1847) by @hassan254-prog
- *(jobs)* Do not wait for temporal (#1850) by @bodinsamuel
- Fix flaky test (#1853) by @bodinsamuel
- *(demo)* Pause new demo (#1851) by @bodinsamuel
- *(ui)* Use hooks for meta/env/user (#1844) by @bodinsamuel

## [v0.39.3] - 2024-03-13

### Added

- Interactive demo (#1801) by @bodinsamuel

## [v0.39.2] - 2024-03-13

### Added

- Show debug mode in UI (#1831) by @bodinsamuel
- *(ui)* Add cn() utils (#1835) by @bodinsamuel
- *(flows)* Add github issues demo example flow (#1834) by @bodinsamuel
- *(eslint)* Add lint-staged (#1843) by @bodinsamuel

### Fixed

- *(demo)* Missing input (#1837) by @bodinsamuel
- *(auth)* Correctly save debug mode in session (#1838) by @bodinsamuel
- Eslint #4 (#1842) by @bodinsamuel

## [v0.39.1] - 2024-03-08

### Added

- *(webapp)* Improve on scopes input fields and download flow (#1794) by @hassan254-prog

### Fixed

- Nango deps version and publish.sh (#1821) by @TBonnin
- *(deps)* Pin aws-sdk (#1826) by @bodinsamuel

## [v0.39.0] - 2024-03-07

### Added

- *(integrations)* Api support for teamtailor (#1747) by @hassan254-prog
- *(integrations)* Integration template for teamtailor (#1748) by @hassan254-prog
- *(webapp)* Improve field values on refresh (#1782) by @hassan254-prog
- *(db)* Add index for isSyncJobRunning (#1793) by @bodinsamuel
- *(integrations)* Api support and integration template for zoho-mail (#1779) by @hassan254-prog
- *(SecretInput)* Handle null optionalvalue gracefully (#1781) by @hassan254-prog
- *(webapp)* Improve input integration ID on edit (#1783) by @hassan254-prog

### Changed

- *(eslint)* --fix #3 (#1798) by @bodinsamuel
- *(deps-dev)* Bump posthog-js from 1.51.4 to 1.57.2 (#1819) by @dependabot[bot]

### Fixed

- *(db)* Missing index on records (#1769) by @bodinsamuel
- *(lint)* Enable type checker (#1756) by @bodinsamuel
- *(cron)* Delete syncs naive approach (#1776) by @bodinsamuel
- *(datadog)* Correctly track runner (#1766) by @bodinsamuel
- *(db)* Clean up indexes (#1787) by @bodinsamuel
- *(dd)* Wrong import in server (#1789) by @bodinsamuel
- *(integration)* Stripe-app access token refresh on expire (#1780) by @hassan254-prog
- *(manifest)* Fix property names (#1795) by @hassan254-prog
- Jobs vulnerability (#1799) by @TBonnin
- *(eslint)* Improve webapp reporting (#1804) by @bodinsamuel
- *(getting-started)* Remove some code snippets, re-up local testing (#1803) by @bodinsamuel
- *(integration)* Teamtailor integration sync template (#1816) by @hassan254-prog
- *(ui)* Remove top nav logout (#1809) by @bodinsamuel
- *(ui)* Move and pin devDependencies (#1808) by @bodinsamuel

## [v0.38.5] - 2024-02-29

### Added

- *(integrations)* Api support for pinterest (#1738) by @hassan254-prog
- *(integrations)* Api support for anrok (#1739) by @hassan254-prog
- *(ui)* Merge with npm workspace (#1735) by @bodinsamuel

### Fixed

- *(db)* Remove schema() (#1746) by @bodinsamuel
- *(deploy)* Correctly output error and end the activity (#1757) by @bodinsamuel
- *(sync)* Off-load data deletion (#1745) by @bodinsamuel

## [v0.38.4] - 2024-02-27

### Changed

- *(deps)* Bump es5-ext from 0.10.62 to 0.10.63 (#1750) by @dependabot[bot]

### Fixed

- *(test)* Update tests (#1749) by @bodinsamuel
- *(connection)* Empty creds when deleting (#1743) by @bodinsamuel
- *(node)* Expose all types (#1751) by @bodinsamuel
- *(cli)* Compiler should skip project (#1752) by @bodinsamuel

## [v0.38.3] - 2024-02-26

### Changed

- *(deps)* Bump ip from 1.1.8 to 1.1.9 (#1711) by @dependabot[bot]

## [v0.38.2] - 2024-02-26

### Added

- *(db)* Add index for getAddedKeys() (#1732) by @bodinsamuel
- *(db)* Add index for connections (#1733) by @bodinsamuel
- *(db)* Add search path (#1727) by @bodinsamuel

### Fixed

- *(server)* Handle undefined status code (#1737) by @bodinsamuel
- *(sync)* Await full cancel (#1740) by @bodinsamuel

## [v0.38.1] - 2024-02-23

### Added

- Add total records count and size metrics (#1725) by @TBonnin

### Changed

- Eslint --fix (#1712) by @bodinsamuel

### Fixed

- *(db)* Remove unnecessary groupBy (#1723) by @bodinsamuel
- *(nango_sync_endpoints)* Relationship doesn't exist (#1731) by @hassan254-prog

## [v0.38.0] - 2024-02-23

### Added

- *(db)* Add index for logs (#1721) by @bodinsamuel
- *(db)* Add index for sync_jobs (#1717) by @bodinsamuel
- *(db)* Add index for data_records (#1719) by @bodinsamuel
- *(db)* Add index to configs (#1724) by @bodinsamuel

## [v0.37.26] - 2024-02-22

### Changed

- Temporal activities timeout (#1720) by @TBonnin

### Fixed

- Use GET /config/KEY to obtain provider in cli dryrun (#1722) by @TBonnin

## [v0.37.25] - 2024-02-22

### Added

- *(integrations)* Add support and integration for nextcloud (#1635) by @hassan254-prog
- *(integrations)* Add integration templates for ashby (#1637) by @hassan254-prog
- *(sdk)* Add optional telemetry (#1683) by @bodinsamuel
- Add logging when returning error in auth middleware (#1694) by @TBonnin
- *(sync)* Allow to force a full sync anytime (#1658) by @bodinsamuel

### Changed

- *(deps)* Bump undici from 6.2.1 to 6.6.1 (#1689) by @dependabot[bot]
- Remove unecessary call to API (#1709) by @TBonnin
- Rate limiter v1 (#1708) by @TBonnin
- Enable sdk telemetry (#1715) by @bodinsamuel

### Fixed

- *(sync)* Always trust lastSyncDate (#1685) by @bodinsamuel
- *(activity)* UI filters are inverted (#1688) by @bodinsamuel
- *(datadog)* Incorrect metric for sync  (#1695) by @bodinsamuel
- Error response logging (#1699) by @TBonnin
- *(ui)* Track getting started (#1700) by @bodinsamuel
- *(cron)* Delete old activities safely (#1698) by @bodinsamuel
- *(dd)* Correctly load tracer (#1705) by @bodinsamuel
- *(cron)* Fine tune delete old activities (#1706) by @bodinsamuel
- *(cron)* Env naming (#1714) by @bodinsamuel

## [v0.37.24] - 2024-02-16

### Added

- *(telemetry)* Use dd-trace for metrics (#1681) by @bodinsamuel
- *(activity)* Connection and integration filters in activities (#1648) by @hassan254-prog
- *(integrations)* Integration template for hibob (#1636) by @hassan254-prog

### Fixed

- *(datadog)* Incorrect instrumentation (#1671) by @bodinsamuel
- *(cli)* Remember upgrade choice (#1666) by @bodinsamuel
- *(sdk)* Deprecate setLastSyncDate() (#1679) by @bodinsamuel
- *(activity)* Limit the number of logs displayed (#1665) by @bodinsamuel

## [v0.37.23] - 2024-02-14

### Added

- Add retry for greenhouse (#1660) by @TBonnin

### Changed

- Dev clean up (#1651) by @bodinsamuel
- Use hosted tag for nango-server (#1663) by @TBonnin

### Fixed

- *(demo)* Run every 5minutes (#1649) by @bodinsamuel
- *(demo)* Auto idle demo after a few days (#1631) by @bodinsamuel
- *(docker)* Dist is not compiled in the docker image but copied (#1654) by @bodinsamuel
- Wrong export (#1655) by @bodinsamuel
- *(ui)* Autocomplete new password (#1652) by @bodinsamuel
- ConnectionConfigParams parsing (#1659) by @TBonnin
- *(jobs)* Missing package (#1661) by @bodinsamuel
- *(ci)* Dedup jobs (#1653) by @bodinsamuel
- *(ci)* Incorrect commit sha in PR (#1664) by @bodinsamuel
- *(runner)* Proper typing  (#1634) by @bodinsamuel
- *(ci)* Bad substition (#1667) by @bodinsamuel
- *(ci)* Missing alternatives on master (#1668) by @bodinsamuel
- Fix action guide link (#1669) by @Hahlh

## [v0.37.22] - 2024-02-08

### Changed

- Proxy should log to console (#1640) by @TBonnin
- Eslint upgrade (#1630) by @bodinsamuel

## [v0.37.21] - 2024-02-08

### Changed

- Reduce js bundle size by a 1/3 with lazy routes (#1577) by @danivazx

### Fixed

- *(action)* Be stricter about error and activity log  (#1628) by @bodinsamuel

## [v0.37.20] - 2024-02-07

### Added

- *(integrations)* Linear incoming webhooks support (#1617) by @bodinsamuel

### Changed

- Eslint --fix (#1627) by @bodinsamuel

### Fixed

- *(webhooks)* Select only configured syncs (#1621) by @bodinsamuel

## [v0.37.19] - 2024-02-06

### Added

- *(reporting)* Add error in datadog APM (#1615) by @bodinsamuel

### Fixed

- *(activity)* Reduce time and memory allocated for cleaning the table (#1616) by @bodinsamuel

## [v0.37.17] - 2024-02-02

### Fixed

- Webapp version number flick (#1578) by @danivazx

## [v0.37.13] - 2024-02-02

### Changed

- Improve errors logging + lastSyncDate = new Date if undefined (#1586) by @TBonnin
- Filter config param if in response_metadata (#1570) by @TBonnin
- Increase request size limit (#1594) by @TBonnin
- Always track records size/count, not just when writing was successful (#1596) by @TBonnin

### Fixed

- Error detail for postgresql 22001 error (#1597) by @TBonnin

## [v0.37.9] - 2024-01-30

### Fixed

- Update sync connection frequency tooling and documentation (#1549) by @bodinsamuel
- Update frontend version in webapp package after publication (#1571) by @TBonnin
- *(api)* Deploying sync now keeps frequency override (#1556) by @bodinsamuel

## [v0.37.8] - 2024-01-26

### Changed

- Link account and environment to authenticated trace (#1564) by @TBonnin

## [v0.37.7] - 2024-01-25

### Changed

- Explicitly install qs (#1565) by @khaliqgant

## [v0.37.5] - 2024-01-25

### Fixed

- *(ui)* Show frequency in connection's sync page (#1559) by @bodinsamuel

## [v0.37.4] - 2024-01-24

### Added

- Override sync frequency  (#1548) by @bodinsamuel

### Fixed

- Fix type of the updateMetadata function (#1557) by @TBonnin
- *(api)* /sync/status returns execution frequency (#1550) by @bodinsamuel

## [v0.37.2] - 2024-01-23

### Fixed

- *(dev)* Upgrade eslint minors (#1546) by @bodinsamuel

## [v0.37.1] - 2024-01-22

### Added

- Adding logs to debug why Nango.auth() sometimes doesn't resolve (#1312) by @TBonnin
- Add support for apollo.io (#1466) by @tonyxiao
- Add option to auth() to enable closed window detection (#1533) by @TBonnin

### Changed

- Revert auth popup closing detection and race condition fix (#1310) by @TBonnin
- Buffer should be available inside Node.vm (#1443) by @TBonnin
- Fallback to default runner if account runner is not ready quickly (#1440) by @TBonnin
- Caching runner (#1505) by @TBonnin
- Disable login window detection when needed (#1528) by @TBonnin

### Fixed

- Fix setMetadata argument type (#1428) by @TBonnin
- NangoProps lastSyncDate is not decoded as a Date (#1451) by @TBonnin
- Runner can run script for up to 24h (#1462) by @TBonnin
- Fix no res response by @khaliqgant
- If condition in push container github action (#1504) by @TBonnin
- Jobs should depends on shared v0.36.88 (#1512) by @TBonnin

## [v0.36.14] - 2023-11-13

### Added

- Key rotation warning (#1196) by @ashishrout-tech

### Changed

- *(webapp)* Improve sidebar ui design (#1163) by @ComfortablyCoding

## [v0.24.4] - 2023-07-13

### Added

- Add separate command to migrate database (#663)

### Changed

- Updated provider wiki. (#618) by @uncle-tee
- Improve explanation of nango.auth params in quickstart (#626) by @KShivendu
- Segment to add basic authorization method (#604) by @Khaalidsub
- Allow the websockets path to be configured (#688) by @richardt-engineb

### Fixed

- Docker compose volumes on windows (#625) by @tilda

## [v0.16.0] - 2023-05-02

### Added

- Add provider for Timely (#576) by @t1mmen
- Force refresh token on the web UI (#587) by @Chakravarthy7102
- *(server/db)* 💾 Add support for connection pool overrides (#588) by @0xRaduan
- Introduce hmac feature to restrict creation of new connections (#591) by @sstone1
- Query connections for only a specific connectionId. (#596)

### Fixed

- Input overlaps (#584) by @Chakravarthy7102
- Correctly display error message when creating a connection (#589) by @sstone1
- Error messages when scopes are missing (#592) by @Chakravarthy7102

## [v0.15.1] - 2023-04-24

### Added

- Adds Bamboo HR provider config. (#486) by @chandu
- Hide secrets by default (#553) by @Chakravarthy7102
- Custom error handler (#557) by @Chakravarthy7102
- Added new scripts to gen source-maps on install (#542) by @Chakravarthy7102
- Tags input for entering scopes (#556) by @Chakravarthy7102
- Add copy option to secret button (#560) by @Chakravarthy7102
- Added tiny space between nav items (#564) by @Chakravarthy7102
- Prism component with super powers (#563) by @Chakravarthy7102

### Changed

- Generic layouts for dashboard and default pages (#550) by @Chakravarthy7102
- Render Default Scope from Providers. (#534)

### Fixed

- Make frontend sdk ssr friendly (#565) by @Chakravarthy7102

## [v0.14.0] - 2023-04-18

### Added

- Added Provider for battlenet (#513)
- Deel Provider (#512)
- Add feature for Gorilla health (#497)
- Add provider for Accelo (#540)
- Add teamwork providers (#539)
- Added Provider for docusign (#533)
- Add providers for Uber. (#532)
- Add Bold sign provider. (#531)
- Add Provider for Squareup (#530)
- Add outreach provider (#529)
- Added Zoho-desk provider (#524)
- Added Provider for pandadoc. (#523)

### Changed

- Add a table to persist OAuth Session (#426)
- Add Provider for Keep (#522)

### Fixed

- Mural authorization URL. (#514)
- Fix typo (#526) by @0xRaduan

## [v0.13.4] - 2023-04-11

### Added

- Add Strava provider (#434)
- Atlassian Provider (#432)
- Add Spotify as a provider (#431)
- Add integration for Mural (#464)
- Add one drive provider. (#498)
- Add Amazon Provider (#496)
- Added oAuth for payfit (#485)
- Add provider for typeform (#484)
- Add provider for Gorgias (#483)

### Changed

- Added Twitch provider. (#435)
- Segment integration (#425) by @Khaalidsub
- Added Yandex Provider. (#436)
- Add Mailchimp provider (#428)
- Add Figma Provider (#440)
- Added Provider for Figjam (#462)
- Add Zenefits Provider (#472)
- Add support for querying an immediate refresh of the provider's refresh token (#465)
- Adobe Service integration (#463)
- Add provider for Gusto. (#473)
- Connection config params (#474)
- Fixes #386 by changing the UI routes for the 'connections' pages (#478) by @chandu

### Fixed

- Bad request request when requesting for refresh token (#430)
- Asana Integrations (#456)
- Added Provider for Miro. (#457)
- Digital Ocean refresh token (#500)
- Allow use of dynamic port for Nango DB in docker compose. (#499)
- Connection create page. (#489)

## [v0.12.7] - 2023-03-31

### Added

- Added precommit hook (#396)

### Fixed

- *(app)* Encode URLs when redirecting (#424) by @AnandChowdhary
- Refresh token contenstack integrations (#398) by @Khaalidsub

## [v0.12.1] - 2023-03-24

### Added

- Added server version on startup logs. (#380)

### Changed

- 🎡 add nodemon for development (#381)

## [v0.11.2] - 2023-03-21

### Added

- Dashboard: Confirmation before delete (#373) by @uncle-tee

### Changed

- ⚡️ added docker volume to the postgres in docker-compose (#376) by @uncle-tee

## [v0.8.5] - 2023-02-17

### Changed

- Support one-click deployment for render & heroku (#329) by @Pranav2612000

## [v0.8.0] - 2023-02-13

### Changed

- Add a one-click deploy to render button (#317) by @Pranav2612000

## [v0.5.1] - 2023-01-17

### Added

- Add support for Brex by @rguldener

## [v0.3.6] - 2022-11-30

### Changed

- Rewrite (details in desc) by @bastienbeurier

## [v0.2.2] - 2021-06-08

### Added

- Add automation to publish container image (#227) by @rawkode

## [v0.2.1] - 2021-05-12

### Added

- Add env.example
- Build with webpack
- Add postgresql by @cfabianski
- Add knex by @cfabianski
- Add procfile
- Add ts node for deployment
- Persist session
- Add more logging by @cfabianski
- Add authentications by @cfabianski
- Store result from authentication by @cfabianski
- Add authId by @cfabianski
- Add save-setup and retrieve-setup by @cfabianski
- Add timestamps to configurations by @cfabianski
- Add setupId by @cfabianski
- Allow user to provide it's own callback url by @Frenchcooc
- Prepare README structure by @Frenchcooc
- Add dashboard views by @Frenchcooc
- Passing API config to frontend by @Frenchcooc
- Link users view to database by @Frenchcooc
- Link dashboard to database by @Frenchcooc
- Add images to the integrations - WIP using Clearbit by @Frenchcooc
- Handle errors on the dashboard by @Frenchcooc
- Api endpoints by @Frenchcooc
- Add deletion actions on the dashboard by @Frenchcooc
- Updating JS client to Pizzly by @Frenchcooc
- Adding first batch of tests by @Frenchcooc
- Add integration methods by @Frenchcooc
- Handle proxy requests by @Frenchcooc
- Update Pizzly's main config files by @Frenchcooc
- Improve common page (home, errors, etc.) by @Frenchcooc
- Click&go connect button by @Frenchcooc
- Introduce a 'prepare' script by @Frenchcooc
- Secure access to the dashboard by @Frenchcooc
- Improve how the errors from the API are returned by @Frenchcooc
- Secure access to the API using a secret key by @Frenchcooc
- Improve API errors on unauthenticated requests by @Frenchcooc
- Proxy feature unauthentificated requests by @Frenchcooc
- Support of proxy requests for OAuth2 by @Frenchcooc
- Handle passing body content in the proxy request by @Frenchcooc
- Secure access to auth and proxy by @Frenchcooc
- New route on the API to retrieve an integration's config by @Frenchcooc
- Handle errors on the API with PizzlyError by @Frenchcooc
- Option to limit frontend call to the proxy service by @Frenchcooc
- Save setup id with a successful authentication by @Frenchcooc
- Add publishable key to pizzly js by @Frenchcooc
- Publish pizzly js by @Frenchcooc
- Update version with request authentication by @Frenchcooc
- Review README by @Frenchcooc
- Review images by @Frenchcooc
- Handle summary by @Frenchcooc
- Add license by @Frenchcooc
- Update images by @Frenchcooc
- Update images by @Frenchcooc
- Reduce logo width by @Frenchcooc
- Handle supported APIs by @Frenchcooc
- Handle token refreshness for OAuth2 by @Frenchcooc
- Add favicon (#33) by @Frenchcooc
- Support of Pizzly initialization with a string (#36) by @Frenchcooc
- Reduce the amount of environment for Heroku (#39) by @Frenchcooc
- Add dev command
- Add logger
- Add option to enable Bearer.sh (#44) by @Frenchcooc
- Add views directory to the docker image (#61) by @Hagbarth
- Added integration file for google hangouts (#152) by @dopecodez
- New pizzly-js release by @Frenchcooc
- Drift.com-integration (#155) (#163) by @lukas-mertens
- Add HSTS header (#159) by @Frenchcooc
- Enable telemetry data (#169) by @Frenchcooc
- Prepare product hunt (#170) by @Frenchcooc
- Add a try this authId link (#171) by @Frenchcooc
- Improve error message on token refreshness (#176) by @Frenchcooc

### Changed

- Update dependencies by @cfabianski
- Dev commands
- Get rid of webpack for server
- Move integrations out of src
- Knex migrations
- Disable migration temporarily
- Re enable migrations
- Enless command
- Providfe mode
- Use correct location
- Clean up by @cfabianski
- Removing some old code by @Frenchcooc
- Remove ts-node dependency by @Frenchcooc
- Split api/dashboard/auth/proxy into differents routers by @Frenchcooc
- Clean routes accross each feature by @Frenchcooc
- Group all things DB in this file by @Frenchcooc
- Moved src/views to views/ by @Frenchcooc
- Uses ejs as template engine by @Frenchcooc
- Remove tslint for now by @Frenchcooc
- Cleanup exressp's app generator by @Frenchcooc
- Nasty credentials by @Frenchcooc
- Moved clients/ under the auth/ directory by @Frenchcooc
- Review JS client README by @Frenchcooc
- Migrate some views by @Frenchcooc
- Remove logs by @Frenchcooc
- Cleanup following updates to the JS client by @Frenchcooc
- Moving auth directory to new legacy dir by @Frenchcooc
- Moving functions dir to new legacy dir by @Frenchcooc
- Moving middleware dir to new legacy dir by @Frenchcooc
- Moving api-config dir to new legacy dir by @Frenchcooc
- Moving functions dir to new legacy dir by @Frenchcooc
- Revert change to test the connect by @Frenchcooc
- Ease onboarding with low config by @Frenchcooc
- Migration of user_attributes to payload by @Frenchcooc
- Migration of clientID to clientId by @Frenchcooc
- Migration of config.setup to config.credentials by @Frenchcooc
- Moved error-handler to legacy directory by @Frenchcooc
- How we handle global errors by @Frenchcooc
- Reduce global middlewares by @Frenchcooc
- Improve comments on the access library by @Frenchcooc
- Remove API reference from README, now in the wiki by @Frenchcooc
- Rename credentials to configurations by @Frenchcooc
- Use of configurations where appropriate by @Frenchcooc
- Rename dashboard user/password by @Frenchcooc
- Upgrade typescript and fix tests
- : use pipe whenever it is possible
- Update link by @Frenchcooc
- *(deps)* Bump lodash in /src/clients/javascript (#81) by @dependabot[bot]
- *(deps)* Bump lodash from 4.17.15 to 4.17.19 in /src/clients/node (#82) by @dependabot[bot]
- Pull-request template by @Frenchcooc
- Pull-request template in the right directory by @Frenchcooc
- *(deps)* Bump node-fetch from 2.6.0 to 2.6.1 in /src/clients/node (#94) by @dependabot[bot]
- *(deps-dev)* Bump node-fetch from 2.6.0 to 2.6.1 (#95) by @dependabot[bot]
- Link to demo app by @Frenchcooc
- Update PR template (#160) by @Frenchcooc
- Adding Monday.com integration (#167) by @picsoung
- Adding fitbit.com integration (#172) by @smartbase-de
- Splitwise integration (#188) by @nosvalds
- Invalid Google cloud URL (#202) by @mikamboo

### Fixed

- Remove legacy files
- Build server
- Remvoe legacy references
- Fix render enndine
- Views path
- Bring back auth id
- Fix app.json by @cfabianski
- Use config foler
- Fix dependencies
- Test unsecure
- Set secure to true by @cfabianski
- SaveUnitialized by @cfabianski
- Use ejs instead of mustache by @cfabianski
- Get rid of aliasBuid by @cfabianski
- Include json files by @cfabianski
- Trigger build by @cfabianski
- Log getAuth by @cfabianski
- Clean up by @cfabianski
- Reduce pool setup by @cfabianski
- Update pool config for db by @cfabianski
- Share connections by @cfabianski
- Trigger build by @cfabianski
- Fix fetchAuthDetails by @cfabianski
- Reuse db connection by @cfabianski
- Fix validator by @cfabianski
- Fix scopes by @cfabianski
- Fix tests by @cfabianski
- Update slack scope by @cfabianski
- Fix setupId by @cfabianski
- Fix setupdetails by @cfabianski
- Fix oauth2 by @cfabianski
- Fix storage by @cfabianski
- Fix migrations by @cfabianski
- Fix migration by @cfabianski
- Update URL with new Pizzly repo by @Frenchcooc
- Use of legacy proxy code to provide proxy endpoint (for now) by @Frenchcooc
- Set logo dimensions by @Frenchcooc
- Using cp temporary to copy more views by @Frenchcooc
- Removing vhost - we don't use it anymore by @Frenchcooc
- Use new callback URl per default by @Frenchcooc
- Plus icon to add an API by @Frenchcooc
- Some issue following migration by @Frenchcooc
- Remove Axios from type definition by @Frenchcooc
- Handle edge case with the auth process by @Frenchcooc
- Issue with credentials rendering by @Frenchcooc
- Auth by forcing a callbackUrl by @Frenchcooc
- UX fixes by @Frenchcooc
- Handle unauthorized errors (401) by @Frenchcooc
- Remove access management on /auth by @Frenchcooc
- Update README by @Frenchcooc
- Minimize summary by @Frenchcooc
- Minimize summary by @Frenchcooc
- Try to use local images by @Frenchcooc
- Minor typo by @Frenchcooc
- A few more relative links by @Frenchcooc
- Headings by @Frenchcooc
- Finish renaming of .credential to .configuration (#32) by @Frenchcooc
- Issue when the setupId is unknown (#34) by @Frenchcooc
- Issue with setupId by @Frenchcooc
- Support multiple scopes (one per line) (#42) by @Frenchcooc
- Fix test config
- Remove Bearer's callback URL (#46) by @Frenchcooc
- Enable cors on proxy (#48) by @Frenchcooc
- No-default scope on integrations (#49) by @Frenchcooc
- Hotfix on configuration auth properties by @Frenchcooc
- Hotfix on req.data.integration renaming by @Frenchcooc
- Typos (#54) by @Frenchcooc
- Open port locally
- Force publish change to pizzly-js by @Frenchcooc
- Remove project link + version (#149) by @Frenchcooc
- Handle param options (#154) by @Hagbarth
- Update Zendesk Chat configuration file (#161) by @Frenchcooc
- APIs using client_credentials as grant type (#165) by @Frenchcooc

[v0.72.10]: https://github.com/NangoHQ/nango/compare/v0.72.9..v0.72.10
[v0.72.9]: https://github.com/NangoHQ/nango/compare/v0.72.8..v0.72.9
[v0.72.8]: https://github.com/NangoHQ/nango/compare/v0.72.7..v0.72.8
[v0.72.7]: https://github.com/NangoHQ/nango/compare/v0.72.6..v0.72.7
[v0.72.6]: https://github.com/NangoHQ/nango/compare/v0.72.5..v0.72.6
[v0.72.5]: https://github.com/NangoHQ/nango/compare/v0.72.4..v0.72.5
[v0.72.4]: https://github.com/NangoHQ/nango/compare/v0.72.3..v0.72.4
[v0.72.3]: https://github.com/NangoHQ/nango/compare/v0.72.2..v0.72.3
[v0.72.2]: https://github.com/NangoHQ/nango/compare/v0.72.1..v0.72.2
[v0.72.1]: https://github.com/NangoHQ/nango/compare/v0.72.0..v0.72.1
[v0.72.0]: https://github.com/NangoHQ/nango/compare/v0.71.14..v0.72.0
[v0.71.14]: https://github.com/NangoHQ/nango/compare/v0.71.13..v0.71.14
[v0.71.13]: https://github.com/NangoHQ/nango/compare/v0.71.12..v0.71.13
[v0.71.12]: https://github.com/NangoHQ/nango/compare/v0.71.11..v0.71.12
[v0.71.11]: https://github.com/NangoHQ/nango/compare/v0.71.10..v0.71.11
[v0.71.10]: https://github.com/NangoHQ/nango/compare/v0.71.9..v0.71.10
[v0.71.9]: https://github.com/NangoHQ/nango/compare/v0.71.8..v0.71.9
[v0.71.8]: https://github.com/NangoHQ/nango/compare/v0.71.7..v0.71.8
[v0.71.7]: https://github.com/NangoHQ/nango/compare/v0.71.6..v0.71.7
[v0.71.6]: https://github.com/NangoHQ/nango/compare/v0.71.5..v0.71.6
[v0.71.5]: https://github.com/NangoHQ/nango/compare/v0.71.4..v0.71.5
[v0.71.4]: https://github.com/NangoHQ/nango/compare/v0.71.3..v0.71.4
[v0.71.3]: https://github.com/NangoHQ/nango/compare/v0.71.2..v0.71.3
[v0.71.2]: https://github.com/NangoHQ/nango/compare/v0.71.1..v0.71.2
[v0.71.1]: https://github.com/NangoHQ/nango/compare/v0.70.9..v0.71.1
[v0.70.9]: https://github.com/NangoHQ/nango/compare/v0.70.8..v0.70.9
[v0.70.8]: https://github.com/NangoHQ/nango/compare/v0.70.7..v0.70.8
[v0.70.7]: https://github.com/NangoHQ/nango/compare/v0.70.6..v0.70.7
[v0.70.6]: https://github.com/NangoHQ/nango/compare/v0.70.5..v0.70.6
[v0.70.5]: https://github.com/NangoHQ/nango/compare/v0.70.4..v0.70.5
[v0.70.4]: https://github.com/NangoHQ/nango/compare/v0.70.3..v0.70.4
[v0.70.3]: https://github.com/NangoHQ/nango/compare/v0.70.2..v0.70.3
[v0.70.2]: https://github.com/NangoHQ/nango/compare/v0.70.1..v0.70.2
[v0.70.1]: https://github.com/NangoHQ/nango/compare/v0.70.0..v0.70.1
[v0.70.0]: https://github.com/NangoHQ/nango/compare/v0.69.50..v0.70.0
[v0.69.50]: https://github.com/NangoHQ/nango/compare/v0.69.49..v0.69.50
[v0.69.49]: https://github.com/NangoHQ/nango/compare/v0.69.48..v0.69.49
[v0.69.48]: https://github.com/NangoHQ/nango/compare/v0.69.47..v0.69.48
[v0.69.47]: https://github.com/NangoHQ/nango/compare/v0.69.46..v0.69.47
[v0.69.46]: https://github.com/NangoHQ/nango/compare/v0.69.45..v0.69.46
[v0.69.45]: https://github.com/NangoHQ/nango/compare/v0.69.44..v0.69.45
[v0.69.44]: https://github.com/NangoHQ/nango/compare/v0.69.43..v0.69.44
[v0.69.43]: https://github.com/NangoHQ/nango/compare/v0.69.42..v0.69.43
[v0.69.42]: https://github.com/NangoHQ/nango/compare/v0.69.41..v0.69.42
[v0.69.41]: https://github.com/NangoHQ/nango/compare/v0.69.40..v0.69.41
[v0.69.40]: https://github.com/NangoHQ/nango/compare/v0.69.39..v0.69.40
[v0.69.39]: https://github.com/NangoHQ/nango/compare/v0.69.38..v0.69.39
[v0.69.38]: https://github.com/NangoHQ/nango/compare/v0.69.36..v0.69.38
[v0.69.36]: https://github.com/NangoHQ/nango/compare/v0.69.35..v0.69.36
[v0.69.35]: https://github.com/NangoHQ/nango/compare/v0.69.34..v0.69.35
[v0.69.34]: https://github.com/NangoHQ/nango/compare/v0.69.33..v0.69.34
[v0.69.33]: https://github.com/NangoHQ/nango/compare/v0.69.32..v0.69.33
[v0.69.32]: https://github.com/NangoHQ/nango/compare/v0.69.31..v0.69.32
[v0.69.31]: https://github.com/NangoHQ/nango/compare/v0.69.30..v0.69.31
[v0.69.30]: https://github.com/NangoHQ/nango/compare/v0.69.29..v0.69.30
[v0.69.29]: https://github.com/NangoHQ/nango/compare/v0.69.28..v0.69.29
[v0.69.28]: https://github.com/NangoHQ/nango/compare/v0.69.27..v0.69.28
[v0.69.27]: https://github.com/NangoHQ/nango/compare/v0.69.26..v0.69.27
[v0.69.26]: https://github.com/NangoHQ/nango/compare/v0.69.22..v0.69.26
[v0.69.22]: https://github.com/NangoHQ/nango/compare/v0.69.21..v0.69.22
[v0.69.21]: https://github.com/NangoHQ/nango/compare/v0.69.20..v0.69.21
[v0.69.19]: https://github.com/NangoHQ/nango/compare/v0.69.18..v0.69.19
[v0.69.18]: https://github.com/NangoHQ/nango/compare/v0.69.17..v0.69.18
[v0.69.17]: https://github.com/NangoHQ/nango/compare/v0.69.16..v0.69.17
[v0.69.16]: https://github.com/NangoHQ/nango/compare/v0.69.15..v0.69.16
[v0.69.15]: https://github.com/NangoHQ/nango/compare/v0.69.14..v0.69.15
[v0.69.14]: https://github.com/NangoHQ/nango/compare/v0.69.13..v0.69.14
[v0.69.13]: https://github.com/NangoHQ/nango/compare/v0.69.12..v0.69.13
[v0.69.12]: https://github.com/NangoHQ/nango/compare/v0.69.10..v0.69.12
[v0.69.10]: https://github.com/NangoHQ/nango/compare/v0.69.9..v0.69.10
[v0.69.8]: https://github.com/NangoHQ/nango/compare/v0.69.7..v0.69.8
[v0.69.7]: https://github.com/NangoHQ/nango/compare/v0.69.6..v0.69.7
[v0.69.6]: https://github.com/NangoHQ/nango/compare/v0.69.5..v0.69.6
[v0.69.5]: https://github.com/NangoHQ/nango/compare/v0.69.4..v0.69.5
[v0.69.4]: https://github.com/NangoHQ/nango/compare/v0.69.3..v0.69.4
[v0.69.3]: https://github.com/NangoHQ/nango/compare/v0.69.2..v0.69.3
[v0.69.2]: https://github.com/NangoHQ/nango/compare/v0.69.1..v0.69.2
[v0.69.1]: https://github.com/NangoHQ/nango/compare/v0.69.0..v0.69.1
[v0.69.0]: https://github.com/NangoHQ/nango/compare/v0.68.0..v0.69.0
[v0.68.0]: https://github.com/NangoHQ/nango/compare/v0.67.8..v0.68.0
[v0.67.8]: https://github.com/NangoHQ/nango/compare/v0.67.7..v0.67.8
[v0.67.7]: https://github.com/NangoHQ/nango/compare/v0.67.6..v0.67.7
[v0.67.6]: https://github.com/NangoHQ/nango/compare/v0.67.5..v0.67.6
[v0.67.5]: https://github.com/NangoHQ/nango/compare/v0.67.4..v0.67.5
[v0.67.4]: https://github.com/NangoHQ/nango/compare/v0.67.3..v0.67.4
[v0.67.3]: https://github.com/NangoHQ/nango/compare/v0.67.2..v0.67.3
[v0.67.2]: https://github.com/NangoHQ/nango/compare/v0.67.1..v0.67.2
[v0.67.1]: https://github.com/NangoHQ/nango/compare/v0.67.0..v0.67.1
[v0.67.0]: https://github.com/NangoHQ/nango/compare/v0.66.2..v0.67.0
[v0.66.2]: https://github.com/NangoHQ/nango/compare/v0.66.1..v0.66.2
[v0.66.1]: https://github.com/NangoHQ/nango/compare/v0.66.0..v0.66.1
[v0.66.0]: https://github.com/NangoHQ/nango/compare/v0.65.0..v0.66.0
[v0.65.0]: https://github.com/NangoHQ/nango/compare/v0.64.4..v0.65.0
[v0.64.4]: https://github.com/NangoHQ/nango/compare/v0.64.3..v0.64.4
[v0.64.3]: https://github.com/NangoHQ/nango/compare/v0.64.2..v0.64.3
[v0.64.2]: https://github.com/NangoHQ/nango/compare/v0.64.1..v0.64.2
[v0.64.1]: https://github.com/NangoHQ/nango/compare/v0.64.0..v0.64.1
[v0.64.0]: https://github.com/NangoHQ/nango/compare/v0.63.1..v0.64.0
[v0.63.1]: https://github.com/NangoHQ/nango/compare/v0.63.0..v0.63.1
[v0.63.0]: https://github.com/NangoHQ/nango/compare/v0.62.1..v0.63.0
[v0.62.1]: https://github.com/NangoHQ/nango/compare/v0.62.0..v0.62.1
[v0.62.0]: https://github.com/NangoHQ/nango/compare/v0.61.3..v0.62.0
[v0.61.3]: https://github.com/NangoHQ/nango/compare/v0.61.2..v0.61.3
[v0.61.2]: https://github.com/NangoHQ/nango/compare/v0.61.1..v0.61.2
[v0.61.1]: https://github.com/NangoHQ/nango/compare/v0.61.0..v0.61.1
[v0.61.0]: https://github.com/NangoHQ/nango/compare/v0.60.5..v0.61.0
[v0.60.5]: https://github.com/NangoHQ/nango/compare/v0.60.4..v0.60.5
[v0.60.4]: https://github.com/NangoHQ/nango/compare/v0.60.3..v0.60.4
[v0.60.3]: https://github.com/NangoHQ/nango/compare/v0.60.2..v0.60.3
[v0.60.2]: https://github.com/NangoHQ/nango/compare/v0.60.1..v0.60.2
[v0.60.1]: https://github.com/NangoHQ/nango/compare/v0.60.0..v0.60.1
[v0.60.0]: https://github.com/NangoHQ/nango/compare/v0.59.13..v0.60.0
[v0.59.13]: https://github.com/NangoHQ/nango/compare/v0.59.12..v0.59.13
[v0.59.12]: https://github.com/NangoHQ/nango/compare/v0.59.11..v0.59.12
[v0.59.11]: https://github.com/NangoHQ/nango/compare/v0.59.8..v0.59.11
[v0.59.8]: https://github.com/NangoHQ/nango/compare/v0.59.7..v0.59.8
[v0.59.7]: https://github.com/NangoHQ/nango/compare/v0.59.3..v0.59.7
[v0.59.3]: https://github.com/NangoHQ/nango/compare/v0.59.1..v0.59.3
[v0.59.1]: https://github.com/NangoHQ/nango/compare/v0.59.0..v0.59.1
[v0.59.0]: https://github.com/NangoHQ/nango/compare/v0.58.7..v0.59.0
[v0.58.7]: https://github.com/NangoHQ/nango/compare/v0.58.6..v0.58.7
[v0.58.6]: https://github.com/NangoHQ/nango/compare/v0.58.5..v0.58.6
[v0.58.5]: https://github.com/NangoHQ/nango/compare/v0.58.4..v0.58.5
[v0.58.4]: https://github.com/NangoHQ/nango/compare/v0.58.3..v0.58.4
[v0.58.3]: https://github.com/NangoHQ/nango/compare/v0.58.2..v0.58.3
[v0.58.2]: https://github.com/NangoHQ/nango/compare/v0.58.1..v0.58.2
[v0.58.1]: https://github.com/NangoHQ/nango/compare/v0.57.6..v0.58.1
[v0.57.6]: https://github.com/NangoHQ/nango/compare/v0.57.5..v0.57.6
[v0.57.5]: https://github.com/NangoHQ/nango/compare/v0.57.4..v0.57.5
[v0.57.4]: https://github.com/NangoHQ/nango/compare/v0.57.3..v0.57.4
[v0.57.3]: https://github.com/NangoHQ/nango/compare/v0.57.2..v0.57.3
[v0.57.2]: https://github.com/NangoHQ/nango/compare/v0.57.1..v0.57.2
[v0.57.1]: https://github.com/NangoHQ/nango/compare/v0.57.0..v0.57.1
[v0.57.0]: https://github.com/NangoHQ/nango/compare/v0.56.4..v0.57.0
[v0.56.4]: https://github.com/NangoHQ/nango/compare/v0.56.3..v0.56.4
[v0.56.3]: https://github.com/NangoHQ/nango/compare/v0.56.2..v0.56.3
[v0.56.2]: https://github.com/NangoHQ/nango/compare/v0.56.1..v0.56.2
[v0.56.1]: https://github.com/NangoHQ/nango/compare/v0.56.0..v0.56.1
[v0.56.0]: https://github.com/NangoHQ/nango/compare/v0.55.0..v0.56.0
[v0.55.0]: https://github.com/NangoHQ/nango/compare/v0.54.0..v0.55.0
[v0.54.0]: https://github.com/NangoHQ/nango/compare/v0.53.2..v0.54.0
[v0.53.2]: https://github.com/NangoHQ/nango/compare/v0.53.1..v0.53.2
[v0.53.1]: https://github.com/NangoHQ/nango/compare/v0.53.0..v0.53.1
[v0.53.0]: https://github.com/NangoHQ/nango/compare/v0.52.5..v0.53.0
[v0.52.5]: https://github.com/NangoHQ/nango/compare/v0.52.4..v0.52.5
[v0.52.4]: https://github.com/NangoHQ/nango/compare/v0.52.3..v0.52.4
[v0.52.3]: https://github.com/NangoHQ/nango/compare/v0.52.2..v0.52.3
[v0.52.2]: https://github.com/NangoHQ/nango/compare/v0.52.1..v0.52.2
[v0.52.1]: https://github.com/NangoHQ/nango/compare/v0.51.0..v0.52.1
[v0.51.0]: https://github.com/NangoHQ/nango/compare/v0.50.0..v0.51.0
[v0.50.0]: https://github.com/NangoHQ/nango/compare/v0.49.0..v0.50.0
[v0.49.0]: https://github.com/NangoHQ/nango/compare/v0.48.4..v0.49.0
[v0.48.4]: https://github.com/NangoHQ/nango/compare/v0.48.3..v0.48.4
[v0.48.3]: https://github.com/NangoHQ/nango/compare/v0.48.2..v0.48.3
[v0.48.2]: https://github.com/NangoHQ/nango/compare/v0.48.1..v0.48.2
[v0.48.1]: https://github.com/NangoHQ/nango/compare/v0.48.0..v0.48.1
[v0.48.0]: https://github.com/NangoHQ/nango/compare/v0.47.1..v0.48.0
[v0.47.1]: https://github.com/NangoHQ/nango/compare/v0.47.0..v0.47.1
[v0.47.0]: https://github.com/NangoHQ/nango/compare/v0.46.1..v0.47.0
[v0.46.1]: https://github.com/NangoHQ/nango/compare/v0.46.0..v0.46.1
[v0.46.0]: https://github.com/NangoHQ/nango/compare/v0.45.1..v0.46.0
[v0.45.1]: https://github.com/NangoHQ/nango/compare/v0.45.0..v0.45.1
[v0.45.0]: https://github.com/NangoHQ/nango/compare/v0.44.0..v0.45.0
[v0.44.0]: https://github.com/NangoHQ/nango/compare/v0.43.0..v0.44.0
[v0.43.0]: https://github.com/NangoHQ/nango/compare/v0.42.22..v0.43.0
[v0.42.22]: https://github.com/NangoHQ/nango/compare/v0.42.21..v0.42.22
[v0.42.21]: https://github.com/NangoHQ/nango/compare/v0.42.20..v0.42.21
[v0.42.20]: https://github.com/NangoHQ/nango/compare/v0.42.19..v0.42.20
[v0.42.19]: https://github.com/NangoHQ/nango/compare/v0.42.18..v0.42.19
[v0.42.18]: https://github.com/NangoHQ/nango/compare/v0.42.17..v0.42.18
[v0.42.17]: https://github.com/NangoHQ/nango/compare/v0.42.15..v0.42.17
[v0.42.15]: https://github.com/NangoHQ/nango/compare/v0.42.12..v0.42.15
[v0.42.12]: https://github.com/NangoHQ/nango/compare/v0.42.10..v0.42.12
[v0.42.10]: https://github.com/NangoHQ/nango/compare/v0.42.9..v0.42.10
[v0.42.9]: https://github.com/NangoHQ/nango/compare/v0.42.8..v0.42.9
[v0.42.8]: https://github.com/NangoHQ/nango/compare/v0.42.7..v0.42.8
[v0.42.7]: https://github.com/NangoHQ/nango/compare/v0.42.6..v0.42.7
[v0.42.6]: https://github.com/NangoHQ/nango/compare/v0.42.5..v0.42.6
[v0.42.5]: https://github.com/NangoHQ/nango/compare/v0.42.4..v0.42.5
[v0.42.4]: https://github.com/NangoHQ/nango/compare/v0.42.2..v0.42.4
[v0.42.2]: https://github.com/NangoHQ/nango/compare/v0.42.0..v0.42.2
[v0.42.0]: https://github.com/NangoHQ/nango/compare/v0.41.1..v0.42.0
[v0.41.1]: https://github.com/NangoHQ/nango/compare/v0.41.0..v0.41.1
[v0.41.0]: https://github.com/NangoHQ/nango/compare/v0.40.10..v0.41.0
[v0.40.10]: https://github.com/NangoHQ/nango/compare/v0.40.9..v0.40.10
[v0.40.9]: https://github.com/NangoHQ/nango/compare/v0.40.8..v0.40.9
[v0.40.8]: https://github.com/NangoHQ/nango/compare/v0.40.7..v0.40.8
[v0.40.7]: https://github.com/NangoHQ/nango/compare/v0.40.6..v0.40.7
[v0.40.6]: https://github.com/NangoHQ/nango/compare/v0.40.5..v0.40.6
[v0.40.5]: https://github.com/NangoHQ/nango/compare/v0.40.4..v0.40.5
[v0.40.4]: https://github.com/NangoHQ/nango/compare/v0.40.3..v0.40.4
[v0.40.3]: https://github.com/NangoHQ/nango/compare/v0.40.2..v0.40.3
[v0.40.2]: https://github.com/NangoHQ/nango/compare/v0.40.1..v0.40.2
[v0.40.1]: https://github.com/NangoHQ/nango/compare/v0.40.0..v0.40.1
[v0.40.0]: https://github.com/NangoHQ/nango/compare/v0.39.33..v0.40.0
[v0.39.33]: https://github.com/NangoHQ/nango/compare/v0.39.32..v0.39.33
[v0.39.32]: https://github.com/NangoHQ/nango/compare/v0.39.31..v0.39.32
[v0.39.31]: https://github.com/NangoHQ/nango/compare/v0.39.30..v0.39.31
[v0.39.30]: https://github.com/NangoHQ/nango/compare/v0.39.29..v0.39.30
[v0.39.29]: https://github.com/NangoHQ/nango/compare/v0.39.28..v0.39.29
[v0.39.28]: https://github.com/NangoHQ/nango/compare/v0.39.27..v0.39.28
[v0.39.27]: https://github.com/NangoHQ/nango/compare/v0.39.26..v0.39.27
[v0.39.26]: https://github.com/NangoHQ/nango/compare/v0.39.25..v0.39.26
[v0.39.25]: https://github.com/NangoHQ/nango/compare/v0.39.24..v0.39.25
[v0.39.24]: https://github.com/NangoHQ/nango/compare/v0.39.23..v0.39.24
[v0.39.23]: https://github.com/NangoHQ/nango/compare/v0.39.22..v0.39.23
[v0.39.22]: https://github.com/NangoHQ/nango/compare/v0.39.21..v0.39.22
[v0.39.21]: https://github.com/NangoHQ/nango/compare/v0.39.20..v0.39.21
[v0.39.20]: https://github.com/NangoHQ/nango/compare/v0.39.19..v0.39.20
[v0.39.19]: https://github.com/NangoHQ/nango/compare/v0.39.18..v0.39.19
[v0.39.18]: https://github.com/NangoHQ/nango/compare/v0.39.17..v0.39.18
[v0.39.17]: https://github.com/NangoHQ/nango/compare/v0.39.16..v0.39.17
[v0.39.16]: https://github.com/NangoHQ/nango/compare/v0.39.15..v0.39.16
[v0.39.14]: https://github.com/NangoHQ/nango/compare/v0.39.13..v0.39.14
[v0.39.13]: https://github.com/NangoHQ/nango/compare/v0.37.0..v0.39.13
[v0.37.0]: https://github.com/NangoHQ/nango/compare/v0.39.8..v0.37.0
[v0.39.8]: https://github.com/NangoHQ/nango/compare/v0.39.7..v0.39.8
[v0.39.7]: https://github.com/NangoHQ/nango/compare/v0.39.6..v0.39.7
[v0.39.6]: https://github.com/NangoHQ/nango/compare/v0.39.5..v0.39.6
[v0.39.5]: https://github.com/NangoHQ/nango/compare/v0.39.4..v0.39.5
[v0.39.4]: https://github.com/NangoHQ/nango/compare/v0.39.3..v0.39.4
[v0.39.3]: https://github.com/NangoHQ/nango/compare/v0.39.2..v0.39.3
[v0.39.2]: https://github.com/NangoHQ/nango/compare/v0.39.1..v0.39.2
[v0.39.1]: https://github.com/NangoHQ/nango/compare/v0.39.0..v0.39.1
[v0.39.0]: https://github.com/NangoHQ/nango/compare/v0.38.5..v0.39.0
[v0.38.5]: https://github.com/NangoHQ/nango/compare/v0.38.4..v0.38.5
[v0.38.4]: https://github.com/NangoHQ/nango/compare/v0.38.3..v0.38.4
[v0.38.3]: https://github.com/NangoHQ/nango/compare/v0.38.2..v0.38.3
[v0.38.2]: https://github.com/NangoHQ/nango/compare/v0.38.1..v0.38.2
[v0.38.1]: https://github.com/NangoHQ/nango/compare/v0.38.0..v0.38.1
[v0.38.0]: https://github.com/NangoHQ/nango/compare/v0.37.26..v0.38.0
[v0.37.26]: https://github.com/NangoHQ/nango/compare/v0.37.25..v0.37.26
[v0.37.25]: https://github.com/NangoHQ/nango/compare/v0.37.24..v0.37.25
[v0.37.24]: https://github.com/NangoHQ/nango/compare/v0.37.23..v0.37.24
[v0.37.23]: https://github.com/NangoHQ/nango/compare/v0.37.22..v0.37.23
[v0.37.22]: https://github.com/NangoHQ/nango/compare/v0.37.21..v0.37.22
[v0.37.21]: https://github.com/NangoHQ/nango/compare/v0.37.20..v0.37.21
[v0.37.20]: https://github.com/NangoHQ/nango/compare/v0.37.19..v0.37.20
[v0.37.19]: https://github.com/NangoHQ/nango/compare/v0.37.18..v0.37.19
[v0.37.17]: https://github.com/NangoHQ/nango/compare/v0.37.16..v0.37.17
[v0.37.13]: https://github.com/NangoHQ/nango/compare/v0.37.12..v0.37.13
[v0.37.9]: https://github.com/NangoHQ/nango/compare/v0.37.8..v0.37.9
[v0.37.8]: https://github.com/NangoHQ/nango/compare/v0.37.7..v0.37.8
[v0.37.7]: https://github.com/NangoHQ/nango/compare/v0.37.6..v0.37.7
[v0.37.5]: https://github.com/NangoHQ/nango/compare/v0.37.4..v0.37.5
[v0.37.4]: https://github.com/NangoHQ/nango/compare/v0.37.3..v0.37.4
[v0.37.2]: https://github.com/NangoHQ/nango/compare/v0.37.1..v0.37.2
[v0.37.1]: https://github.com/NangoHQ/nango/compare/v0.36.14..v0.37.1
[v0.36.14]: https://github.com/NangoHQ/nango/compare/v0.35.5..v0.36.14
[v0.24.4]: https://github.com/NangoHQ/nango/compare/v0.16.0..v0.24.4
[v0.16.0]: https://github.com/NangoHQ/nango/compare/v0.15.1..v0.16.0
[v0.15.1]: https://github.com/NangoHQ/nango/compare/v0.14.0..v0.15.1
[v0.14.0]: https://github.com/NangoHQ/nango/compare/v0.13.5..v0.14.0
[v0.13.4]: https://github.com/NangoHQ/nango/compare/v0.12.7..v0.13.4
[v0.12.7]: https://github.com/NangoHQ/nango/compare/v0.12.6..v0.12.7
[v0.12.1]: https://github.com/NangoHQ/nango/compare/v0.11.3..v0.12.1
[v0.11.2]: https://github.com/NangoHQ/nango/compare/v0.10.7..v0.11.2
[v0.8.5]: https://github.com/NangoHQ/nango/compare/v0.8.0..v0.8.5
[v0.8.0]: https://github.com/NangoHQ/nango/compare/v0.7.2..v0.8.0
[v0.5.1]: https://github.com/NangoHQ/nango/compare/v0.5.0..v0.5.1
[v0.3.6]: https://github.com/NangoHQ/nango/compare/v0.2.2..v0.3.6
[v0.2.2]: https://github.com/NangoHQ/nango/compare/v0.2.1..v0.2.2

<!-- generated by git-cliff -->
