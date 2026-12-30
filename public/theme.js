/* Runs before the stylesheets paint, so the saved theme never flashes the wrong colours.
   Kept as a file because the content security policy blocks inline scripts. */
(function () {
  var root = document.documentElement;
  var preference = "system";
  try {
    var saved = localStorage.getItem("voltra:theme");
    if (saved === "light" || saved === "dark" || saved === "system") preference = saved;
  } catch (error) { /* storage can be blocked */ }
  var systemDark = false;
  try { systemDark = Boolean(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches); } catch (error) { /* old browser */ }
  var dark = preference === "dark" || (preference === "system" && systemDark);
  root.setAttribute("data-theme", dark ? "dark" : "light");
  root.style.colorScheme = dark ? "dark" : "light";
  try {
    var meta = document.querySelector('meta[name="theme-color"]');
    var paper = getComputedStyle(root).getPropertyValue("--site-paper").trim() || "#f7f7f4";
    if (meta) meta.setAttribute("content", dark ? "#0a0d12" : paper);
  } catch (error) { /* the browser bar keeps the server value */ }
})();
