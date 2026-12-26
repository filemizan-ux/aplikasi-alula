/* Ikuti tinggi layar yang benar-benar terlihat (di atas keyboard).
   Safari iOS tidak mengecilkan halaman saat keyboard muncul, jadi perlu visualViewport. */
export function watchKeyboard() {
  const view = window.visualViewport;
  if (!view) return;
  const root = document.documentElement;
  let tallest = view.height;

  const update = () => {
    const typing = document.activeElement?.matches("input, textarea") ?? false;
    if (!typing) tallest = view.height;
    const open = typing && tallest - view.height > 150;
    root.classList.toggle("keyboard", open);
    root.style.setProperty("--view-height", `${view.height}px`);
    if (open) document.activeElement!.scrollIntoView({ block: "nearest" });
  };

  view.addEventListener("resize", update);
  document.addEventListener("focusout", () => setTimeout(update, 100));
  update();
}
