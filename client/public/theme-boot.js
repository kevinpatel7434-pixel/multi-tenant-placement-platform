/* Runs before the first paint, from <head>: a saved dark theme must not flash white.
   It lives in its own file because the app's Content-Security-Policy allows scripts from
   'self' only, so an inline <script> is refused by the browser. */
(function () {
    try {
        var saved = localStorage.getItem('cpp.theme.v1');
        if (saved === 'dark' || saved === 'light') document.documentElement.setAttribute('data-theme', saved);
    } catch (e) { /* first visit, nothing saved */ }
})();
