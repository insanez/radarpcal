// Aplica o tema antes da primeira pintura para evitar flash de cores.
;(function () {
  try {
    var pref = localStorage.getItem("radar-theme") || "dark"
    var resolved =
      pref === "system"
        ? window.matchMedia("(prefers-color-scheme: light)").matches
          ? "light"
          : "dark"
        : pref
    var root = document.documentElement
    root.classList.remove("dark", "light")
    root.classList.add(resolved === "light" ? "light" : "dark")
  } catch (e) {}
})()
