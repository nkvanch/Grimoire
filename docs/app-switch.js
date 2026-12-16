// The Phone / Desktop switch. The page's head has already set data-app on <html> (a saved choice, ?app= in the address, or the
// device: a fine pointer on a wide screen means Desktop), and CSS hides whatever is marked data-only for the other app. Here the
// buttons change it: the choice is kept for the whole site and the page is told (an "appchange" event). A page that exists in two
// files (How it works) names the other app's file in data-app-page and is left for it instead.
(function () {
  "use strict";
  const root = document.documentElement;
  const KEY = "grimoire-app";
  const switches = document.querySelectorAll(".app-switch");
  if (!switches.length) return;
  const paint = () => {
    const app = root.getAttribute("data-app");
    switches.forEach((s) => s.querySelectorAll("button[data-pick]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.pick === app)));
  };
  switches.forEach((s) =>
    s.querySelectorAll("button[data-pick]").forEach((b) =>
      b.addEventListener("click", () => {
        const app = b.dataset.pick;
        if (app === root.getAttribute("data-app")) return;
        try { localStorage.setItem(KEY, app); } catch (e) { /* private mode: this page only */ }
        const other = document.body.dataset[app === "desktop" ? "pageDesktop" : "pagePhone"];
        if (other) { location.href = other + location.hash; return; }
        root.setAttribute("data-app", app);
        paint();
        window.dispatchEvent(new CustomEvent("appchange", { detail: app }));
      }),
    ),
  );
  paint();
})();
