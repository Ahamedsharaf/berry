export function sanitizePreviewHtml(html: string) {
  const d = new DOMParser().parseFromString(html, 'text/html');
  d.querySelectorAll('script,iframe,frame,frameset,object,embed,style,link,meta').forEach((n) => n.remove());
  d.querySelectorAll('*').forEach((el) => {
    for (const a of [...el.attributes]) {
      const name = a.name.toLowerCase();
      if (name.startsWith('on') || name === 'srcdoc' || ((name === 'href' || name === 'src' || name === 'xlink:href') && /^\s*javascript:/i.test(a.value))) el.removeAttribute(a.name);
    }
  });
  return d.body.innerHTML;
}
