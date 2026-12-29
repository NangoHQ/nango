import type { Request, Response } from 'express';

const PROVIDER_ERROR_QUERY_KEYS = ['error', 'error_description', 'error_reason', 'error_uri', 'status_code', 'error_message'] as const;

function getProviderErrorObjectFromQuery(res: Response): Record<string, string> | null {
    const req = (res as Response & { req?: Request }).req;
    const query = req?.query as Record<string, string | undefined> | undefined;
    if (!query) return null;
    const obj: Record<string, string> = {};
    for (const key of PROVIDER_ERROR_QUERY_KEYS) {
        const value = query[key];
        if (value != null && String(value).trim() !== '') {
            obj[key] = String(value).trim();
        }
    }
    return Object.keys(obj).length > 0 ? obj : null;
}

function escapeHtml(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const lucide = (size: number, paths: string) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

const ICON_CHECK = lucide(21, '<path d="M20 6 9 17l-5-5"/>');
const ICON_CHECK_SMALL = lucide(12, '<path d="M20 6 9 17l-5-5"/>');
const ICON_X = lucide(21, '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>');
const ICON_CHEVRON_DOWN = lucide(12, '<path d="m6 9 6 6 6-6"/>');
const ICON_COPY = lucide(12, '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>');

// Copies of design-system token values: the API serves this page and can't load the package's CSS.
// Update them here when those tokens change.
const PAGE_STYLES = `
  :root {
    --surface-page: #fafafa; --border-default: #e0e0e0;
    --text-strong: #18191b; --text-default: #2a2b2f; --text-secondary: #626366; --text-link-neutral: #626366; --text-link-neutral-active: #18191b;
    --icon-secondary: #76777a; --icon-muted: #a1a2a5; --focus-ring-default: #0089b0;
    --status-success-bg: #e6f7ec; --status-success-border: #c7eed2; --status-success-icon: #1d943a;
    --status-danger-bg: #fdecec; --status-danger-border: #f7a6a6; --status-danger-icon: #ee4242;
    --nango-elevated: #fafafa; --nango-text-secondary: #626366;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --surface-page: #0b0b0c; --border-default: #ffffff1a;
      --text-strong: #f5f5f5; --text-default: #e0e0e0; --text-secondary: #a1a2a5; --text-link-neutral: #a1a2a5; --text-link-neutral-active: #f5f5f5;
      --icon-secondary: #8b8c8f; --icon-muted: #626366; --focus-ring-default: #00b2e3;
      --status-success-bg: #072a0f; --status-success-border: #1e9e3e; --status-success-icon: #7adf8e;
      --status-danger-bg: #3f0a0a; --status-danger-border: #ee4242; --status-danger-icon: #ee4242;
      --nango-elevated: #18191b; --nango-text-secondary: #a1a2a5;
    }
  }
  body { margin: 0; min-height: 100vh; display: flex; flex-direction: column; background: var(--surface-page); color: var(--text-default); font-family: Geist, ui-sans-serif, system-ui, sans-serif; -webkit-font-smoothing: antialiased; }
  main { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 32px 60px 40px; box-sizing: border-box; }
  .nango-status { display: flex; flex-direction: column; align-items: center; gap: 24px; width: 100%; max-width: 380px; }
  .nango-badge { box-sizing: border-box; width: 48px; height: 48px; display: flex; align-items: center; justify-content: center; border-radius: 9999px; border: 1px solid; }
  .nango-badge-success { background: var(--status-success-bg); border-color: var(--status-success-border); color: var(--status-success-icon); }
  .nango-badge-danger { background: var(--status-danger-bg); border-color: var(--status-danger-border); color: var(--status-danger-icon); }
  .nango-text { display: flex; flex-direction: column; gap: 8px; text-align: center; }
  .nango-text h1 { margin: 0; font-size: 18px; font-weight: 500; line-height: 1.2; letter-spacing: -0.01em; color: var(--text-strong); }
  .nango-text p { margin: 0; font-size: 13px; line-height: 1.5; color: var(--text-secondary); }
  .nango-details { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; width: 100%; }
  .nango-link { display: inline-flex; align-items: center; gap: 4px; padding: 0; border: 0; border-radius: 2px; background: none; font: 500 12px/1.5 Geist, ui-sans-serif, system-ui, sans-serif; color: var(--text-link-neutral); cursor: pointer; }
  .nango-link:hover, .nango-link:active { text-decoration: underline; color: var(--text-link-neutral-active); }
  .nango-chevron { display: inline-flex; }
  .nango-chevron svg { transition: transform 100ms ease-in-out; }
  .nango-chevron.nango-chevron-down svg { transform: rotate(-90deg); }
  .nango-code { position: relative; box-sizing: border-box; width: 100%; padding: 20px 42px 20px 20px; border: 0.5px solid var(--border-default); border-radius: 2px; background: var(--surface-page); }
  .nango-code pre { margin: 0; font: 400 11px/1.5 'Geist Mono', ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--text-default); white-space: pre-wrap; word-break: break-word; text-align: left; }
  .nango-copy { position: absolute; top: 16px; right: 16px; width: 20px; height: 20px; display: flex; align-items: center; justify-content: center; padding: 0; border: 0; border-radius: 2px; background: none; color: var(--icon-secondary); cursor: pointer; }
  .nango-copy:hover { color: var(--text-strong); }
  :focus-visible { outline: none; box-shadow: 0 0 0 2px var(--surface-page), 0 0 0 4px var(--focus-ring-default); }
`;

/**
 *
 * @remarks
 * Yes including a full HTML template here in a string goes against many best practices.
 * Yet it also felt wrong to add another dependency to simply parse 1 template.
 * If you have an idea on how to improve this feel free to submit a pull request.
 */
export function authHtml({ res, error, errorType = 'connection_validation_failed' }: { res: Response; error?: string; errorType?: string }) {
    const providerErrorObj = getProviderErrorObjectFromQuery(res);
    const hasProviderError = providerErrorObj !== null && Object.keys(providerErrorObj).length > 0;
    const hasServerError = error != null && error !== '';
    const hasError = hasServerError || hasProviderError;
    const detailsContent = hasProviderError ? JSON.stringify(providerErrorObj) : (error ?? 'Unknown error');
    const messageToOpener = hasProviderError ? JSON.stringify(providerErrorObj) : (error ?? null);
    const errorPayload =
        hasError && messageToOpener
            ? JSON.stringify({ message: messageToOpener, errorType })
                  .replace(/\u2028/g, '\\u2028')
                  .replace(/\u2029/g, '\\u2029')
                  .replace(/</g, '\\u003c')
                  .replace(/>/g, '\\u003e')
                  .replace(/&/g, '\\u0026')
            : 'null';

    const errorDetailsBlock = hasError
        ? `
        <div class="nango-details">
          <button id="toggleDetails" type="button" class="nango-link" aria-controls="errorDetails" aria-expanded="false">
            <span id="chevron" class="nango-chevron nango-chevron-down">${ICON_CHEVRON_DOWN}</span>
            <span id="toggleText">Show error details</span>
          </button>
          <div id="errorDetails" class="nango-code" style="display: none;">
            <pre id="errorDetailsText">${escapeHtml(detailsContent)}</pre>
            <button id="copyDetails" type="button" class="nango-copy" aria-label="Copy error details" title="Copy error details">${ICON_COPY}</button>
          </div>
        </div>
        `
        : '';

    const successContent = `
      <noscript>JavaScript is required to proceed with the authentication.</noscript>
      <div class="nango-status">
        <div class="nango-badge nango-badge-success">${ICON_CHECK}</div>
        <div class="nango-text">
          <h1>You’re signed in</h1>
          <p>You can close this window.</p>
        </div>
      </div>`;

    const errorContent = `
      <noscript>JavaScript is required to proceed with the authentication.</noscript>
      <div class="nango-status">
        <div class="nango-badge nango-badge-danger">${ICON_X}</div>
        <div class="nango-text">
          <h1>Couldn’t finish signing in</h1>
          <p>Sign-in didn’t finish, so nothing was connected. Close this window and try again from the app.</p>
        </div>
        ${errorDetailsBlock}
        <div id="nangoDebug" style="display: none; margin-top: 24px; padding: 16px; background: var(--nango-elevated); border-radius: 8px; text-align: left; max-width: 100%; font-size: 12px; font-family: monospace; color: var(--nango-text-secondary);">
          <p style="margin: 0 0 8px; font-weight: bold;">Debug (add ?nango_debug=1 to callback URL to show):</p>
          <p id="nangoDebugSteps" style="margin: 0 0 8px;"></p>
          <p id="nangoDebugOpener" style="margin: 0 0 8px;"></p>
          <p style="margin: 0 0 4px; font-weight: bold;">Full URL:</p>
          <p id="nangoDebugUrl" style="margin: 0 0 8px; word-break: break-all;"></p>
          <p style="margin: 0 0 4px; font-weight: bold;">Query params:</p>
          <pre id="nangoDebugParams" style="margin: 0; white-space: pre-wrap; word-break: break-all;"></pre>
        </div>
      </div>`;

    const resultHTML = `
<!--
Nango OAuth flow callback. Read more about how to use it at: https://github.com/NangoHQ/nango
-->
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="color-scheme" content="light dark" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Authorization callback</title>
    <link href="https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400&family=Geist:wght@400;500&display=swap" rel="stylesheet" />
    <style>${PAGE_STYLES}</style>
  </head>
  <body>
  <main>
  ${hasError ? errorContent : successContent}
  </main>
    <script type="text/javascript">
      window.__nangoOAuthError = ${errorPayload};
      var showDebug = window.location.search.indexOf('nango_debug=1') !== -1;
      var stepNum = 0;
      function debugStep(label) {
        stepNum++;
        var el = document.getElementById('nangoDebugSteps');
        if (el) { el.textContent = (el.textContent || '') + stepNum + '. ' + label + ' '; }
      }
      function debugUrlAndParams() {
        var urlEl = document.getElementById('nangoDebugUrl');
        var paramsEl = document.getElementById('nangoDebugParams');
        if (urlEl) urlEl.textContent = window.location.href || '(empty)';
        var params = {};
        try {
          var search = window.location.search;
          if (search && search.indexOf('?') === 0) {
            search.slice(1).split('&').forEach(function(pair) {
              var i = pair.indexOf('=');
              var k = i === -1 ? pair : decodeURIComponent(pair.slice(0, i));
              var v = i === -1 ? '' : decodeURIComponent(pair.slice(i + 1));
              params[k] = v;
            });
          }
        } catch (e) { params = { _error: String(e) }; }
        if (paramsEl) paramsEl.textContent = JSON.stringify(params, null, 2);
      }
      if (showDebug) {
        var debugEl = document.getElementById('nangoDebug');
        if (debugEl) debugEl.style.display = 'block';
        debugStep('script_start');
        debugUrlAndParams();
        debugStep('url_printed');
      }
      var openerEl = document.getElementById('nangoDebugOpener');
      if (openerEl) openerEl.textContent = 'window.opener: ' + (window.opener ? 'present' : 'null');
      function closeWindow() {
        try { window.close(); } catch (e) {}
        try { window.open('', '_self').close(); } catch (e) {}
      }
      function notifyOpener(type, payload) {
        try {
          if (window.opener) {
            window.opener.postMessage(payload ? { type: type, payload: payload } : { type: type }, '*');
          }
        } catch (e) {}
        try {
          if (typeof BroadcastChannel !== 'undefined') {
            var ch = new BroadcastChannel('nango-oauth-callback');
            ch.postMessage(payload ? { type: type, payload: payload } : { type: type });
            ch.close();
          }
        } catch (e) {}
      }
      var toggleBtn = document.getElementById('toggleDetails');
      var errorDetails = document.getElementById('errorDetails');
      var toggleText = document.getElementById('toggleText');
      var chevron = document.getElementById('chevron');
      if (toggleBtn && errorDetails && toggleText && chevron) {
        toggleBtn.addEventListener('click', function() {
          var isHidden = errorDetails.style.display === 'none';
          errorDetails.style.display = isHidden ? 'block' : 'none';
          toggleText.textContent = isHidden ? 'Hide error details' : 'Show error details';
          chevron.className = isHidden ? 'nango-chevron nango-chevron-up' : 'nango-chevron nango-chevron-down';
          toggleBtn.setAttribute('aria-expanded', String(isHidden));
        });
      }
      window.addEventListener('message', function(evt) {
        if (evt.data && evt.data.type === 'nango_oauth_callback_ack') {
          // connect ui has processed our message, now we close
          closeWindow();
        }
      });
      // Server renders this page without error only on success (OAuth2 code, OAuth1 token/verifier, GitHub App install_id, etc.)
      if (window.__nangoOAuthError) {
        notifyOpener('nango_oauth_callback_error', window.__nangoOAuthError);
      } else {
        notifyOpener('nango_oauth_callback_success');
      }
      // Fallback: on success, try to self-close after a delay.
      // After a popup navigates cross-origin, browsers may isolate it from its
      // opener (e.g. via COOP / browsing-context isolation). This can break
      // references like window.opener or popup.closed, making close detection
      // or window.close() from the parent unreliable. Mobile Safari and
      // webviews tend to expose this more often. For headless users there 
      // is no Connect UI to send an ACK either, so this setTimeout acts
      // as a safety net.
      // On error we keep the window open so the user can read the details.
      if (!window.__nangoOAuthError) {
        window.setTimeout(function() {
          closeWindow();
        }, 500);
      }
    </script>
    <script type="text/javascript">
      var copyBtn = document.getElementById('copyDetails');
      var copyText = document.getElementById('errorDetailsText');
      if (copyBtn && copyText && navigator.clipboard) {
        copyBtn.addEventListener('click', function() {
          navigator.clipboard.writeText(copyText.textContent || '').then(function() {
            copyBtn.setAttribute('aria-label', 'Copied');
            copyBtn.title = 'Copied';
            copyBtn.innerHTML = ${JSON.stringify(ICON_CHECK_SMALL)};
          }).catch(function() {});
        });
      } else if (copyBtn) {
        copyBtn.style.display = 'none';
      }
    </script>
  </body>
</html>
`;

    if (error) {
        res.status(400);
    } else {
        res.status(200);
    }
    res.set('Content-Type', 'text/html');
    res.send(Buffer.from(resultHTML));
}
