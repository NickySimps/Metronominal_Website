/**
 * themeTransitions.js
 * Compositor-only WAAPI theme-switch transitions ported from A Better Gallery.
 * Zero layout reflow, zero embedded text, self-cleaning finite animations,
 * completely disabled under prefers-reduced-motion: reduce and forced-colors: active.
 */

const SVG_NS = "http://www.w3.org/2000/svg";
let mqReduced = null;
let mqForced = null;

function isReduced() {
  if (typeof window.matchMedia !== "function") return true;
  if (!mqReduced) mqReduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (!mqForced) mqForced = window.matchMedia("(forced-colors: active)");
  return mqReduced.matches || mqForced.matches;
}

function spawn(host, tag, styleObj, keyframes, options) {
  const el = document.createElement(tag);
  Object.assign(el.style, { position: "absolute", pointerEvents: "none", willChange: "transform, opacity" }, styleObj);
  host.appendChild(el);
  return el.animate(keyframes, { fill: "forwards", ...options });
}

function spawnSvg(host, viewBox, inner, styleObj, keyframes, options) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", viewBox);
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = inner;
  Object.assign(svg.style, { position: "absolute", pointerEvents: "none", willChange: "transform, opacity" }, styleObj);
  host.appendChild(svg);
  return svg.animate(keyframes, { fill: "forwards", ...options });
}

export function playThemeTransition(skin) {
  if (isReduced() || !document.body) return;

  document.querySelectorAll(".theme-transition-stage").forEach((el) => el.remove());

  const host = document.createElement("div");
  host.className = "theme-transition-stage";
  host.setAttribute("aria-hidden", "true");
  Object.assign(host.style, {
    position: "fixed",
    inset: "0",
    zIndex: "2147483640",
    pointerEvents: "none",
    overflow: "hidden",
  });
  document.body.appendChild(host);

  const anims = [];

  switch (skin) {
    case "gundam": {
      anims.push(
        spawn(
          host, "div",
          {
            inset: "0 48% 0 0",
            background: "linear-gradient(135deg, #f4f7fa 0%, #dce4ee 72%, #1655a4 72%, #1655a4 94%, #d92e3b 94%)",
            clipPath: "polygon(0 0, 100% 0, 88% 100%, 0 100%)",
          },
          [
            { transform: "translateX(-12%)", opacity: 0.92 },
            { transform: "translateX(0%)", opacity: 0.92, offset: 0.25 },
            { transform: "translateX(-105%)", opacity: 0 },
          ],
          { duration: 420, easing: "cubic-bezier(.18,.92,.25,1)" }
        ),
        spawn(
          host, "div",
          {
            inset: "0 0 0 48%",
            background: "linear-gradient(315deg, #f4f7fa 0%, #dce4ee 72%, #1655a4 72%, #1655a4 94%, #f2bd24 94%)",
            clipPath: "polygon(12% 0, 100% 0, 100% 100%, 0 100%)",
          },
          [
            { transform: "translateX(12%)", opacity: 0.92 },
            { transform: "translateX(0%)", opacity: 0.92, offset: 0.25 },
            { transform: "translateX(105%)", opacity: 0 },
          ],
          { duration: 420, easing: "cubic-bezier(.18,.92,.25,1)" }
        )
      );
      break;
    }
    case "tuxedo": {
      anims.push(
        spawn(
          host, "div",
          { inset: "0 50% 0 0", background: "linear-gradient(90deg, #0b0910, #1a1524)", borderRight: "3px solid #e8bd68" },
          [{ transform: "translateX(0)", opacity: 0.88 }, { transform: "translateX(-104%)", opacity: 0 }],
          { duration: 460, easing: "cubic-bezier(.25,.8,.25,1)" }
        ),
        spawn(
          host, "div",
          { inset: "0 0 0 50%", background: "linear-gradient(270deg, #0b0910, #1a1524)", borderLeft: "3px solid #e8bd68" },
          [{ transform: "translateX(0)", opacity: 0.88 }, { transform: "translateX(104%)", opacity: 0 }],
          { duration: 460, easing: "cubic-bezier(.25,.8,.25,1)" }
        )
      );
      break;
    }
    case "synthwave": {
      anims.push(
        spawn(
          host, "div",
          { inset: "0", background: "repeating-linear-gradient(0deg, #ff149b22 0 2px, transparent 2px 6px)" },
          [{ opacity: 0.8 }, { opacity: 0 }],
          { duration: 380, easing: "ease-out" }
        ),
        spawn(
          host, "div",
          { left: "0", right: "0", top: "36%", height: "6px", background: "linear-gradient(90deg, transparent, #28fcff, #ffffff, #28fcff, transparent)" },
          [{ transform: "translateX(-100%)", opacity: 1 }, { transform: "translateX(100%)", opacity: 0 }],
          { duration: 340, easing: "cubic-bezier(.16,1,.3,1)" }
        ),
        spawn(
          host, "div",
          { left: "0", right: "0", top: "62%", height: "6px", background: "linear-gradient(90deg, transparent, #ff149b, #fff980, #ff149b, transparent)" },
          [{ transform: "translateX(100%)", opacity: 1 }, { transform: "translateX(-100%)", opacity: 0 }],
          { duration: 340, delay: 40, easing: "cubic-bezier(.16,1,.3,1)" }
        )
      );
      break;
    }
    case "hiVis": {
      anims.push(
        spawn(
          host, "div",
          { inset: "0", background: "repeating-linear-gradient(-45deg, #eeff00 0 18px, #000000 18px 36px)" },
          [{ transform: "translateX(-100%)", opacity: 0.78 }, { transform: "translateX(100%)", opacity: 0 }],
          { duration: 340, easing: "cubic-bezier(.14,1,.28,1)" }
        )
      );
      break;
    }
    case "comicBook": {
      anims.push(
        spawn(
          host, "div",
          { inset: "0", background: "radial-gradient(circle at 50% 50%, #ffd428aa 0%, #d91e3666 48%, transparent 74%)" },
          [{ transform: "scale(.25)", opacity: 0.9 }, { transform: "scale(1.9)", opacity: 0 }],
          { duration: 400, easing: "cubic-bezier(.24,1.25,.45,1)" }
        )
      );
      break;
    }
    case "manga": {
      anims.push(
        spawn(
          host, "div",
          { inset: "-10%", background: "linear-gradient(115deg, transparent 38%, #141418cc 47%, #d41335dd 51%, transparent 60%)" },
          [{ transform: "translateX(-70%)", opacity: 0.95 }, { transform: "translateX(75%)", opacity: 0 }],
          { duration: 360, easing: "cubic-bezier(.16,1,.3,1)" }
        )
      );
      break;
    }
    case "arizonaTea": {
      anims.push(
        spawn(
          host, "div",
          { inset: "0", background: "linear-gradient(110deg, transparent 15%, #5ec6b666 42%, #f7b2ca77 56%, #d49b2a55 64%, transparent 82%)" },
          [{ transform: "translateX(-90%)", opacity: 0.9 }, { transform: "translateX(90%)", opacity: 0 }],
          { duration: 460, easing: "ease-out" }
        )
      );
      break;
    }
    case "beach": {
      anims.push(
        spawn(
          host, "div",
          { inset: "0 -20%", background: "linear-gradient(90deg, transparent 5%, #11829e55 34%, #29c6c477 55%, #ffffffaa 64%, transparent 72%)" },
          [{ transform: "translateX(-85%)", opacity: 0.9 }, { transform: "translateX(85%)", opacity: 0 }],
          { duration: 480, easing: "cubic-bezier(.25,.75,.35,1)" }
        )
      );
      break;
    }
    case "helloKitty":
    case "iceCream":
    case "pastel": {
      const tint = skin === "helloKitty" ? "#ff9ec488" : skin === "iceCream" ? "#ffb7ca88" : "#c9b4eb88";
      anims.push(
        spawn(
          host, "div",
          { inset: "0", background: `radial-gradient(circle at 50% 48%, ${tint} 0%, transparent 72%)` },
          [{ transform: "scale(.3)", opacity: 0.88 }, { transform: "scale(1.85)", opacity: 0 }],
          { duration: 440, easing: "cubic-bezier(.28,1.25,.48,1)" }
        )
      );
      break;
    }
    case "nierAutomata": {
      anims.push(
        spawn(
          host, "div",
          { inset: "0", background: "repeating-linear-gradient(0deg, rgba(69,65,56,0.22) 0 2px, transparent 2px 6px)" },
          [{ opacity: 0.9, transform: "scaleY(0.08)" }, { opacity: 0.85, transform: "scaleY(1)", offset: 0.4 }, { opacity: 0, transform: "scaleY(1)" }],
          { duration: 360, easing: "cubic-bezier(.22,1,.36,1)" }
        ),
        spawnSvg(
          host, "0 0 120 120",
          `<circle cx="60" cy="60" r="38" fill="none" stroke="#454138" stroke-width="2"/><line x1="60" y1="8" x2="60" y2="112" stroke="#b84a39" stroke-width="1.5"/><line x1="8" y1="60" x2="112" y2="60" stroke="#b84a39" stroke-width="1.5"/>`,
          { width: "220px", height: "220px", left: "50%", top: "50%", margin: "-110px 0 0 -110px" },
          [{ transform: "scale(.5) rotate(-25deg)", opacity: 0.95 }, { transform: "scale(1.6) rotate(0deg)", opacity: 0 }],
          { duration: 400, easing: "cubic-bezier(.2,.9,.28,1)" }
        )
      );
      break;
    }
    case "evangelion01": {
      anims.push(
        spawnSvg(
          host, "0 0 120 120",
          `<polygon points="40,10 80,10 110,40 110,80 80,110 40,110 10,80 10,40" fill="rgba(255,140,26,0.16)" stroke="#ff8c1a" stroke-width="3.5"/><polygon points="44,20 76,20 100,44 100,76 76,100 44,100 20,76 20,44" fill="none" stroke="#7dff3b" stroke-width="2"/>`,
          { width: "220px", height: "220px", left: "50%", top: "50%", margin: "-110px 0 0 -110px" },
          [{ transform: "scale(.22)", opacity: 0.95 }, { transform: "scale(2.8)", opacity: 0 }],
          { duration: 440, easing: "cubic-bezier(.16,.9,.24,1)" }
        )
      );
      break;
    }
    case "spiderMan": {
      anims.push(
        spawnSvg(
          host, "0 0 120 120",
          `<g stroke="#c41624" stroke-width="2.2" fill="none"><line x1="60" y1="60" x2="60" y2="4"/><line x1="60" y1="60" x2="108" y2="28"/><line x1="60" y1="60" x2="108" y2="92"/><line x1="60" y1="60" x2="60" y2="116"/><line x1="60" y1="60" x2="12" y2="92"/><line x1="60" y1="60" x2="12" y2="28"/><polygon points="60,26 89,43 89,77 60,94 31,77 31,43" stroke="#123c8a" stroke-width="2"/><polygon points="60,42 75,51 75,69 60,78 45,69 45,51" stroke="#12151f" stroke-width="1.6"/></g>`,
          { width: "240px", height: "240px", left: "50%", top: "50%", margin: "-120px 0 0 -120px" },
          [{ transform: "scale(.2) rotate(-18deg)", opacity: 0.96 }, { transform: "scale(2.6) rotate(8deg)", opacity: 0 }],
          { duration: 430, easing: "cubic-bezier(.18,.9,.28,1)" }
        )
      );
      break;
    }
    case "dark": {
      anims.push(
        spawn(
          host, "div",
          { inset: "0", background: "radial-gradient(circle at 74% 26%, transparent 18%, #0d193399 42%, #88cfff55 46%, #050814aa 54%)" },
          [{ transform: "scale(.25)", opacity: 0.9 }, { transform: "scale(2.2)", opacity: 0 }],
          { duration: 420, easing: "cubic-bezier(.22,.85,.3,1)" }
        )
      );
      break;
    }
    default: {
      const main = getComputedStyle(document.documentElement).getPropertyValue("--Main").trim() || "#00b430";
      anims.push(
        spawnSvg(
          host, "0 0 120 120",
          `<circle cx="60" cy="60" r="46" fill="none" stroke="${main}" stroke-width="4"/>`,
          { width: "180px", height: "180px", left: "50%", top: "50%", margin: "-90px 0 0 -90px" },
          [{ transform: "scale(.35)", opacity: 0.85 }, { transform: "scale(2.6)", opacity: 0 }],
          { duration: 400, easing: "cubic-bezier(.2,.9,.28,1)" }
        )
      );
      break;
    }
  }

  Promise.allSettled(anims.map((a) => a.finished)).then(() => {
    host.remove();
  });
}
