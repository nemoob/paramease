const choices = document.querySelectorAll("[data-theme-choice]");
const preview = document.querySelector("[data-preview-theme]");

for (const choice of choices) {
  choice.addEventListener("click", () => {
    const theme = choice.dataset.themeChoice;
    preview.dataset.previewTheme = theme;
    for (const item of choices) {
      item.setAttribute("aria-pressed", String(item === choice));
    }
  });
}
