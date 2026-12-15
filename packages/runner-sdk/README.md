# runner-sdk

## Entrypoints

- `@nangohq/runner-sdk`: authoring factories and legacy runtime compatibility.
- `@nangohq/runner-sdk/pagination`: pagination helpers
- `@nangohq/runner-sdk/facade`: the RPC-backed SDK object passed to integration code.
- `@nangohq/runner-sdk/host`: host-side validation, outbound HTTP, and execution errors, shared by the runner and CLI dryrun.
- `@nangohq/runner-sdk/errors`: SDK error constructors with no runtime dependencies, usable on either side.

Public contracts live in `@nangohq/types`.
