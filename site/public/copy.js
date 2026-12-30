// Shows the copy button only where copying works.
const button = document.querySelector('[data-copy]');

if (button && navigator.clipboard) {
  const label = button.textContent;
  let timer;
  button.hidden = false;
  button.setAttribute('aria-live', 'polite');
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(button.dataset.copy);
      button.textContent = button.dataset.done;
      clearTimeout(timer);
      timer = setTimeout(() => (button.textContent = label), 2500);
    } catch {
      // The code is on the page in large letters, so nothing is lost.
    }
  });
}
