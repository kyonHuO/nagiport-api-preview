// Anime.js animations for the EN top page, adapted from ja/hero-anime.js.
// Differences from JA: no terminal panel on EN, and plan prices are USD
// with cents ($18.75 etc.), so the count-up must keep "$" and 2 decimals.
// (Copying the JA script as-is would render $18.75 as "1,875円".)
(function () {
  if (!window.anime) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  // --- Hero intro ---
  anime.timeline({ easing: "easeOutCubic" })
    .add({
      targets: ".hero-copy h1 span",
      opacity: [0, 1], translateY: [26, 0],
      duration: 700, delay: anime.stagger(130)
    })
    .add({
      targets: ".hero-copy > p, .hero-copy .actions, .hero-copy .note",
      opacity: [0, 1], translateY: [16, 0],
      duration: 550, delay: anime.stagger(90)
    }, "-=350");

  // --- Scroll reveals ---
  var reveal = document.querySelectorAll(".section-head, .card.plan, .rollover-band");
  anime.set(reveal, { opacity: 0, translateY: 26 });
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      anime({ targets: e.target, opacity: [0, 1], translateY: [26, 0], duration: 650, easing: "easeOutCubic" });
      io.unobserve(e.target);
    });
  }, { threshold: 0.15 });
  reveal.forEach(function (el) { io.observe(el); });

  // --- Plan price count-up (USD, cents preserved) ---
  var grid = document.querySelector(".plan-grid");
  if (grid) {
    var done = false;
    var io2 = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting || done) return;
        done = true;
        document.querySelectorAll(".plan-price strong").forEach(function (el) {
          var target = parseFloat(el.textContent.replace(/[^0-9.]/g, ""));
          if (!target) return;
          var obj = { v: 0 };
          anime({
            targets: obj, v: target, duration: 1100, easing: "easeOutCubic",
            update: function () { el.textContent = "$" + obj.v.toFixed(2); },
            complete: function () { el.textContent = "$" + target.toFixed(2); }
          });
        });
        io2.disconnect();
      });
    }, { threshold: 0.3 });
    io2.observe(grid);
  }
})();
