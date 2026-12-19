// Trial: Anime.js animations for the JA top page (not in production).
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
    }, "-=350")
    .add({
      targets: ".hero .term",
      opacity: [0, 1], translateY: [30, 0],
      duration: 700
    }, "-=320")
    .add({
      targets: ".term-bar i",
      scale: [0, 1],
      duration: 380, delay: anime.stagger(80), easing: "easeOutBack"
    }, "-=380");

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

  // --- Plan price count-up ---
  var grid = document.querySelector(".plan-grid");
  if (grid) {
    var done = false;
    var io2 = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting || done) return;
        done = true;
        document.querySelectorAll(".plan-price strong").forEach(function (el) {
          var target = parseInt(el.textContent.replace(/[^0-9]/g, ""), 10);
          if (!target) return;
          var obj = { v: 0 };
          anime({
            targets: obj, v: target, duration: 1100, easing: "easeOutCubic", round: 1,
            update: function () { el.textContent = Math.round(obj.v).toLocaleString("ja-JP") + "円"; }
          });
        });
        io2.disconnect();
      });
    }, { threshold: 0.3 });
    io2.observe(grid);
  }
})();
