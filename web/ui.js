(() => {
  const root = document.documentElement;
  const menu = document.querySelector(".siteNav");
  const guide = document.getElementById("manual");
  const base = location.protocol === "file:" ? "https://camus512.github.io/volatility-benchmark/" : "";
  const tools = document.getElementById("moreTools");
  const more = menu.querySelector("[data-more]");
  more.onclick = () => tools.showModal();
  tools.querySelector(".exit").onclick = () => tools.close();
  tools.addEventListener("click", e => {
    if (e.target === tools || e.target.closest("a")) tools.close();
  });
  const updateLinks = () => {
    const suffix = languageHash(root.lang === "zh-CN");
    for (const link of document.querySelectorAll("[data-route],[data-tool]")) {
      link.href = base + (link.dataset.route || link.dataset.tool) + suffix;
    }
  };
  new MutationObserver(updateLinks).observe(root, {
    attributes: true,
    attributeFilter: ["lang"]
  });
  updateLinks();
  for (const opener of document.querySelectorAll("[data-guide]")) {
    opener.onclick = () => {
      guide.showModal();
      guide.scrollTop = 0;
    };
  }
  guide.querySelector(".exit").onclick = () => guide.close();
  let outside = false;
  guide.addEventListener("pointerdown", e => {
    outside = e.target === guide;
  });
  guide.addEventListener("click", e => {
    if (outside && e.target === guide) guide.close();
    outside = false;
  });
  document.querySelector(".backTop").onclick = () => {
    menu.querySelector(".siteLogo").focus({
      preventScroll: true
    });
    window.scrollTo(0, 0);
  };
  // Decorative contour lines on the two tool pages.
  const art = document.querySelector(".gridArt");
  if (art) {
    const paths = Array.from({
        length: 34
      }, (_, i) =>
      `<path d="M0 ${223-i*3} C260 ${298-i*9} 214 ${-60+i*6} 468 ${114+i*4} S741 ${248-i*9} 930 ${-32+i*5}"/>`);
    art.innerHTML = `<svg viewBox="0 0 860 290" fill="none" preserveAspectRatio="none">
      <defs><linearGradient id="spectrum"><stop stop-color="#2f54df" stop-opacity=".3"/>
      <stop offset=".53" stop-color="#3592ff" stop-opacity=".54"/>
      <stop offset="1" stop-color="#79dfff" stop-opacity=".74"/></linearGradient></defs>
      <g stroke="url(#spectrum)" stroke-width=".8">${paths.join("")}</g>
    </svg>`;
  }
  // Skip without overwriting the filters or the experiment state in the URL.
  function jumpToContent(e) {
    e.preventDefault();
    const main = document.getElementById("content");
    main.focus({
      preventScroll: true
    });
    main.scrollIntoView();
  }
  document.querySelector(".skip").onclick = jumpToContent;
  const active = menu.querySelector('[aria-current="page"]');
  const view = new URLSearchParams(location.search).get("view");
  const extra = [...tools.querySelectorAll('[data-tool]')].find(a =>
    a.dataset.tool === active.dataset.route + "?view=" + view);
  if (extra) {
    active.removeAttribute("aria-current");
    extra.setAttribute("aria-current","page");
  }
  const current=menu.querySelector('[aria-current="page"]');
  if (tools.contains(current)) more.classList.add("isCurrent");
  if (current.dataset.route !== "lab.html") current.onclick=jumpToContent;
  else current.onclick=e=>{
    if(new URLSearchParams(location.hash.slice(1)).get("track")==="private")jumpToContent(e);
  };
})();
