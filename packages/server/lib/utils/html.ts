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

const NANGO_LOGO = `<svg viewBox="0 0 480 114" fill="currentColor" aria-label="Nango" role="img"><path d="M171.152 26.2667C162.859 26.2667 156.893 29.3095 153.044 35.2608V27.7881H140.426V86.2124H153.044V54.9046C153.044 43.5688 159.011 38.0799 167.885 38.0799C175.955 38.0799 180.966 42.8677 180.966 51.6381V86.2273H193.585V50.3554C193.585 35.395 184.591 26.2816 171.152 26.2816V26.2667Z"/><path d="M253.396 36.0812C248.608 29.5332 241.836 26.2667 232.946 26.2667C224.892 26.2667 218.105 29.1902 212.378 35.1415C206.65 41.0928 203.846 48.3418 203.846 56.9928C203.846 65.6438 206.65 72.8779 212.378 78.8441C218.105 84.8103 224.877 87.7189 232.946 87.7189C241.821 87.7189 248.608 84.4524 253.396 77.7851V86.1975H266.014V27.7881H253.396V36.0812ZM248.131 70.4317C244.625 73.9369 240.181 75.6969 234.93 75.6969C229.68 75.6969 225.235 73.9369 221.73 70.4317C218.225 66.8072 216.48 62.3773 216.48 56.9928C216.48 51.6083 218.225 47.1783 221.73 43.6732C225.235 40.0487 229.68 38.3036 234.93 38.3036C240.181 38.3036 244.625 40.0487 248.131 43.6732C251.636 47.1783 253.381 51.6232 253.381 56.9928C253.381 62.3624 251.636 66.8072 248.131 70.4317Z"/><path d="M311.45 26.2667C303.157 26.2667 297.19 29.3095 293.342 35.2608V27.7881H280.724V86.2124H293.342V54.9046C293.342 43.5688 299.308 38.0799 308.183 38.0799C316.253 38.0799 321.264 42.8677 321.264 51.6381V86.2273H333.883V50.3554C333.883 35.395 324.889 26.2816 311.45 26.2816V26.2667Z"/><path d="M393.918 36.4391C389.13 29.6674 382.343 26.2816 373.588 26.2816C365.295 26.2816 358.404 29.205 352.676 35.1563C346.949 41.0032 344.145 48.1329 344.145 56.4259C344.145 64.719 346.949 71.8486 352.676 77.8148C358.404 83.6617 365.295 86.5852 373.588 86.5852C382.358 86.5852 389.13 83.1994 393.918 76.4277V83.5573C393.918 93.7148 387.37 99.6811 376.511 99.6811C368.218 99.6811 362.491 96.6383 359.448 90.687L348.574 96.9963C353.601 106.453 362.834 111.136 376.273 111.136C384.566 111.136 391.695 108.794 397.542 104.007C403.389 99.2187 406.313 92.4321 406.313 83.5573V27.788H393.933V36.4391H393.918ZM388.548 69.5069C385.043 73.012 380.598 74.7572 375.348 74.7572C370.098 74.7572 365.653 72.9971 362.028 69.5069C358.523 66.0017 356.778 61.6762 356.778 56.4259C356.778 51.1756 358.523 46.8501 362.028 43.345C365.653 39.8398 370.098 38.0947 375.348 38.0947C380.598 38.0947 385.043 39.8398 388.548 43.345C392.173 46.8501 393.918 51.1756 393.918 56.4259C393.918 61.6762 392.173 66.0017 388.548 69.5069Z"/><path d="M470.434 35.1563C464.483 29.205 457.234 26.2816 448.583 26.2816C439.932 26.2816 432.698 29.205 426.732 35.1563C420.781 41.1076 417.738 48.3566 417.738 57.0076C417.738 65.6587 420.781 72.8927 426.732 78.8589C432.683 84.8252 440.051 87.7337 448.583 87.7337C457.115 87.7337 464.468 84.8102 470.434 78.8589C476.386 72.9076 479.429 65.6587 479.429 57.0076C479.429 48.3566 476.386 41.1225 470.434 35.1563ZM461.56 70.2079C458.055 73.7131 453.729 75.4582 448.583 75.4582C443.437 75.4582 439.127 73.7131 435.607 70.2079C432.087 66.7027 430.356 62.2579 430.356 57.0076C430.356 51.7573 432.101 47.3125 435.607 43.8073C439.112 40.3022 443.437 38.5422 448.583 38.5422C453.729 38.5422 458.04 40.3022 461.56 43.8073C465.08 47.3125 466.81 51.7573 466.81 57.0076C466.81 62.2579 465.05 66.7027 461.56 70.2079Z"/><path d="M56.988 0.00115967C25.5161 0.00115967 -0.00439453 25.5217 -0.00439453 56.9935C-0.00439453 63.094 0.950202 68.9857 2.72515 74.4895C9.92937 71.7152 18.3865 68.4785 18.7146 68.3741C19.3113 68.1802 19.0726 67.7775 18.6102 67.7626C18.1479 67.7477 8.02018 67.2853 7.70695 67.2555C7.39373 67.2256 7.03575 67.0019 7.60255 66.6439C10.5409 64.7496 20.1167 58.6641 24.7853 56.919C25.2626 56.74 25.1134 56.4268 24.7256 56.3969C24.3527 56.3522 15.657 55.4423 15.1349 55.3827C14.6129 55.323 14.4935 55.0694 15.12 54.7264C17.8645 53.1901 25.8592 48.8795 31.7807 47.373C32.3624 47.2239 32.78 46.7167 32.8099 46.1201C33.4811 32.532 37.3442 25.119 40.4914 20.868C40.6405 20.6592 40.9388 20.6443 41.1178 20.8233C44.7721 24.4627 48.3071 29.4892 51.0516 34.8141C51.2008 35.0975 51.5736 35.0975 51.6333 34.8141C52.2896 31.0405 53.5425 27.8485 55.1832 24.5969C55.3025 24.3583 55.6158 24.2688 55.8246 24.4478C58.927 27.058 62.7603 32.5917 64.6993 39.5423C64.8634 40.1091 65.3407 40.5118 65.9224 40.5417L70.5313 40.7654C72.3212 40.8549 73.9917 41.6753 75.1552 43.0475L77.5267 45.8367C77.7803 46.135 78.1681 46.314 78.5559 46.314L101.6 46.3438C102.093 46.3438 102.51 46.7316 102.585 47.2537C103.286 53.9955 98.8262 68.0907 86.5208 68.0907C62.8051 68.0907 48.1281 91.3441 56.9432 114.016C88.43 114.016 113.936 88.4952 113.936 57.0234C113.936 25.5515 88.4748 0.00115967 56.988 0.00115967Z"/><path d="M72.6946 50.5809C72.6946 46.5835 69.2044 45.2113 60.6279 45.2113C60.6279 50.9687 70.6959 52.5796 72.6946 50.5809Z"/></svg>`;

// Copies of design-system token values: the API serves this page and can't load the package's CSS.
// Update them here when those tokens change.
const PAGE_STYLES = `
  :root {
    --surface-page: #fafafa; --surface-panel-muted: #fafafa; --border-default: #e0e0e0;
    --text-strong: #18191b; --text-default: #2a2b2f; --text-secondary: #626366; --text-link-neutral: #626366; --text-link-neutral-active: #18191b;
    --icon-secondary: #76777a; --icon-muted: #a1a2a5; --focus-ring-default: #0089b0;
    --status-success-bg: #e6f7ec; --status-success-border: #c7eed2; --status-success-icon: #1d943a;
    --status-danger-bg: #fdecec; --status-danger-border: #f7a6a6; --status-danger-icon: #ee4242;
    --nango-elevated: #fafafa; --nango-text-secondary: #626366;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --surface-page: #0b0b0c; --surface-panel-muted: #18191b; --border-default: #ffffff1a;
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
  footer { flex-shrink: 0; height: 60px; display: flex; align-items: center; justify-content: center; background: var(--surface-panel-muted); border-top: 0.5px solid var(--border-default); }
  footer a { display: inline-flex; align-items: center; gap: 4px; border-radius: 2px; font-size: 12px; line-height: 1.5; color: var(--text-secondary); text-decoration: none; }
  footer svg { width: 58px; height: 14px; color: var(--icon-secondary); }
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
  <footer><a href="https://www.nango.dev?utm_source=connectui" target="_blank" rel="noopener noreferrer">Secured by ${NANGO_LOGO}</a></footer>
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
