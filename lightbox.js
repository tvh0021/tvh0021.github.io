// Any <a class="zoom" href="figure" data-caption="..."> opens in a dialog. Without JS it is a plain link.
const links = document.querySelectorAll('a.zoom');
if (links.length) {
  const box = document.createElement('dialog');
  box.className = 'lightbox';
  box.setAttribute('aria-label', 'Full-size figure');
  box.innerHTML = '<form method="dialog"><button class="close">Close</button></form><figure><div class="mat"><img alt=""></div><figcaption></figcaption></figure>';
  document.body.append(box);
  const img = box.querySelector('img'), caption = box.querySelector('figcaption'), figure = box.querySelector('figure');
  links.forEach(a => a.addEventListener('click', e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    const inner = a.querySelector('img');
    img.src = a.href;
    img.alt = a.dataset.alt || inner?.alt || a.textContent.trim();
    caption.textContent = a.dataset.caption || '';
    figure.classList.toggle('paper', a.hasAttribute('data-paper'));
    figure.classList.toggle('tall', a.hasAttribute('data-tall'));
    box.showModal();
    box.scrollTop = 0;
  }));
  box.addEventListener('click', e => { if (e.target === box) box.close(); });
  box.addEventListener('close', () => { if (!box.open) img.removeAttribute('src'); });
}
