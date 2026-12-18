/* V4D click-to-load embed.
   Shows a poster and a button. The viewer (and with it WebGPU, the walker's
   6M points and the models) loads only after a click, never on its own, and
   only where the browser has WebGPU. Markup: an element with data-v4d-embed
   (the viewer's URL) containing a [data-load] button. */
(function () {
  "use strict";
  var boxes = document.querySelectorAll("[data-v4d-embed]");
  Array.prototype.forEach.call(boxes, function (box) {
    var button = box.querySelector("[data-load]");
    var note = box.querySelector("p");
    if (!button) return;
    if (!("gpu" in navigator)) {
      button.hidden = true;
      if (note) note.textContent = "This browser has no WebGPU, so the viewer cannot run here. A current Chrome or Edge on a computer, Safari 26 or later, or Firefox 141 or later will do.";
      return;
    }
    button.addEventListener("click", function () {
      var frame = document.createElement("iframe");
      frame.title = "V4D: Virtual Fourth Dimension, the live viewer";
      frame.allow = "fullscreen";
      frame.src = box.getAttribute("data-v4d-embed");
      box.textContent = "";
      box.appendChild(frame);
      frame.focus();
    });
  });
})();
