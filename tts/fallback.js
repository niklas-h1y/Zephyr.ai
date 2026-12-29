/* Zephyr fallback TTS — isolated from the main app implementation.
   The remote iframe receives only the text to be spoken plus fixed voice/speed settings. */
(() => {
  "use strict";
  const ENDPOINT = "https://f2708f51-add9-4b5b-a9c7-ccec82807d1a.aippy.live/";
  const VOICE = "Lyra";
  const SPEED = "0.9";
  let frame = null;
  let requestNumber = 0;

  function getFrame() {
    if (frame && frame.isConnected) return frame;
    frame = document.createElement("iframe");
    frame.title = "Zephyr speech output";
    frame.setAttribute("aria-hidden", "true");
    frame.setAttribute("tabindex", "-1");
    frame.setAttribute("allow", "autoplay");
    frame.style.cssText = [
      "position:fixed", "left:-10000px", "top:0", "width:1px",
      "height:1px", "border:0", "opacity:0", "pointer-events:none"
    ].join(";");
    document.body.appendChild(frame);
    return frame;
  }

  function speak(text, options = {}) {
    const phrase = String(text || "").trim();
    if (!phrase) return Promise.reject(new Error("There is no text to speak."));
    const target = new URL(ENDPOINT);
    target.searchParams.set("read", phrase);
    target.searchParams.set("voice", options.voice || VOICE);
    target.searchParams.set("speed", String(options.speed ?? SPEED));
    // Force a fresh navigation even when the same text is spoken twice.
    target.searchParams.set("_zephyr_request", String(++requestNumber));
    const activeFrame = getFrame();
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        activeFrame.removeEventListener("load", onLoad);
        activeFrame.removeEventListener("error", onError);
        if (error) reject(error); else resolve(true);
      };
      const onLoad = () => finish();
      const onError = () => finish(new Error("The fallback speech page could not be loaded."));
      activeFrame.addEventListener("load", onLoad, { once: true });
      activeFrame.addEventListener("error", onError, { once: true });
      activeFrame.src = target.toString();
      // Some browsers do not dispatch iframe load consistently for embedded audio pages.
      setTimeout(() => finish(), 12000);
    });
  }

  window.ZephyrFallbackTTS = Object.freeze({ speak });
})();