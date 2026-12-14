// First-touch acquisition attribution.
// Records the visitor's FIRST landing on nagiport.com — the UTM
// campaign parameters, the referrer host, the landing path and the
// time — in a first-party cookie scoped to .nagiport.com, so the
// console gateway (app.nagiport.com) can read it at sign-up and stamp
// the new customer record with where they came from. An existing
// cookie is never overwritten: the first touch wins. The cookie
// carries campaign parameters only — no identifiers, no
// fingerprinting — and expires after 30 days.
(function () {
  "use strict";
  try {
    if (/(?:^|;\s*)nagiport_ft=/.test(document.cookie)) return;
    var params = new URLSearchParams(location.search);
    var data = {};
    var source = params.get("utm_source");
    var medium = params.get("utm_medium");
    var campaign = params.get("utm_campaign");
    var twclid = params.get("twclid");
    if (source) data.s = source.slice(0, 100);
    if (medium) data.m = medium.slice(0, 100);
    if (campaign) data.c = campaign.slice(0, 200);
    if (twclid) data.w = twclid.slice(0, 200);
    if (document.referrer) {
      try {
        var refHost = new URL(document.referrer).host;
        if (refHost && refHost !== location.host) data.r = refHost.slice(0, 200);
      } catch (e) { /* unparsable referrer: leave the field unset */ }
    }
    data.p = location.pathname.slice(0, 300);
    data.t = Math.floor(Date.now() / 1000);
    var cookie = "nagiport_ft=" + encodeURIComponent(JSON.stringify(data))
      + "; Domain=.nagiport.com; Path=/; Max-Age=2592000; SameSite=Lax";
    if (location.protocol === "https:") cookie += "; Secure";
    document.cookie = cookie;
  } catch (e) { /* attribution is best-effort; never break the page */ }
})();
