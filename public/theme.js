// Kept as a file because the content security policy blocks inline scripts. It only restores a saved theme.
(function () {
  try {
    var saved = localStorage.getItem("voltra:theme");
    var dark = saved ? saved === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    document.documentElement.classList.toggle("dark", dark);
  } catch (e) { /* storage can be blocked */ }
})();
