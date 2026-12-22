/* v4d-making-of.html: the dancer plays once when it comes into view and holds on
   its last frame; a link to a note opens that note. */
(function () {
  "use strict";
  var video = document.querySelector("video[data-once]");
  var still = window.matchMedia("(prefers-reduced-motion: reduce)").matches || (navigator.connection && navigator.connection.saveData);

  // With reduced motion the poster, which is the last frame, stays.
  if (video && !still && window.siteVideo && "IntersectionObserver" in window) {
    video.preload = "auto";
    video.addEventListener("loadeddata", function () { if (video.paused && !video.ended) video.currentTime = 0.01; }, { once: true });
    video.addEventListener("inlinevideorefused", function () { video.currentTime = video.duration || 0; });
    var inside = false;
    new IntersectionObserver(function (entries) {
      var e = entries[entries.length - 1];
      if (e.intersectionRatio >= 0.5 && !inside) { inside = true; video.currentTime = 0; window.siteVideo.play(video); }
      else if (!e.isIntersecting) { inside = false; window.siteVideo.pause(video); }
    }, { threshold: [0, 0.5] }).observe(video);
  }

  function openNote() {
    var note = location.hash.length > 1 && document.getElementById(location.hash.slice(1));
    if (note && note.tagName === "DETAILS") { note.open = true; note.scrollIntoView(); }
  }
  window.addEventListener("hashchange", openNote);
  openNote();
})();
