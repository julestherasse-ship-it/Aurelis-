/* Studio measurement is opt-in and only runs on the real commercial domain. */
(function () {
  "use strict";
  var config = window.AURELIS_CONFIG || {};
  if (location.protocol !== "https:" ||
      !["aurelis.ink", "www.aurelis.ink"].includes(location.hostname) ||
      (!config.ga4MeasurementId && !config.googleAdsId)) return;
  var css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = "/assets/site-ui.css";
  document.head.appendChild(css);
  function script(src, done) {
    var tag = document.createElement("script");
    tag.src = src;
    tag.onload = done;
    document.head.appendChild(tag);
  }
  // Consent must be available before analytics can initialise.
  script("/assets/consent.js", function () {
    script("/assets/analytics.js", function () {
      if (window.AurelisConsent && window.AurelisConsent.hasMeasurementConsent()) {
        window.AurelisAnalytics.enable();
      }
    });
  });
})();
