/* Shared shell for the careers pages: same header/footer as the homepage. */
(function () {
  const LOGO = `
  <svg width="0" height="0" style="position:absolute" aria-hidden="true">
    <symbol id="tm-mark" viewBox="-1 -1 42 42">
      <g stroke-linejoin="round" stroke-width="1.6">
        <polygon points="9.2,5.6 20,5.6 11,27.6 0,27.6" fill="#9be81f" stroke="#9be81f"/>
        <polygon points="28,0 39,0 32,14.6 21,14.6" fill="#ffffff" stroke="#ffffff"/>
        <polygon points="20,18 31,18 21,39.6 10,39.6" fill="#9be81f" stroke="#9be81f"/>
      </g>
    </symbol>
  </svg>`;

  const ARROW = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4"/></svg>`;

  const LINKS = [
    { href: "/#services", label: "Services" },
    { href: "/#process", label: "Process" },
    { href: "/#work", label: "Work" },
    { href: "/#stack", label: "Stack" },
    { href: "/#about", label: "About" },
    { href: "/careers", label: "Careers", key: "careers" },
  ];

  function brand() {
    return `<a href="/" class="brand" aria-label="TechMunda home"><svg aria-hidden="true"><use href="#tm-mark"/></svg><span>Tech<b>Munda</b></span></a>`;
  }

  function navHtml(active) {
    const item = (l) =>
      `<a href="${l.href}"${l.key === active ? ' class="active" aria-current="page"' : ""}>${l.label}</a>`;
    return `${LOGO}
    <a class="skip-link" href="#main">Skip to content</a>
    <header class="nav">
      <div class="wrap">
        ${brand()}
        <nav aria-label="Primary"><ul class="nav-links">${LINKS.map((l) => `<li>${item(l)}</li>`).join("")}</ul></nav>
        <div class="nav-cta">
          <a href="/#contact" class="btn btn-primary btn-sm">Start a project</a>
          <button class="menu-btn" id="menuBtn" aria-label="Open menu" aria-expanded="false" aria-controls="mobileMenu"><span></span><span></span><span></span></button>
        </div>
      </div>
    </header>
    <div class="mobile-menu" id="mobileMenu" aria-hidden="true">
      ${LINKS.map(item).join("")}
      <a href="/#contact" class="btn btn-primary">Start a project</a>
    </div>`;
  }

  function footerHtml() {
    return `
    <footer class="footer">
      <div class="wrap">
        <div class="footer-grid">
          <div>
            ${brand()}
            <p>Smart, scalable, AI-first technology for startups and enterprises worldwide. From cloud to code to campaigns.</p>
          </div>
          <div class="footer-col"><h4>Services</h4><ul>
            <li><a href="/#services">AI Agents</a></li>
            <li><a href="/#services">Data &amp; Analytics</a></li>
            <li><a href="/#services">Cloud &amp; DevOps</a></li>
            <li><a href="/#services">Web &amp; Mobile</a></li>
          </ul></div>
          <div class="footer-col"><h4>Company</h4><ul>
            <li><a href="/#about">About</a></li>
            <li><a href="/#work">Work</a></li>
            <li><a href="/careers">Careers</a></li>
            <li><a href="/privacy">Privacy</a></li>
          </ul></div>
          <div class="footer-col"><h4>Connect</h4><ul>
            <li><a href="mailto:Techmunda21@gmail.com">Email</a></li>
            <li><a href="tel:+917976701222">Call us</a></li>
            <li><a href="https://www.instagram.com/techmunda.in/" target="_blank" rel="noreferrer">Instagram</a></li>
            <li><a href="https://www.linkedin.com/company/techmunda/" target="_blank" rel="noreferrer">LinkedIn</a></li>
          </ul></div>
        </div>
        <div class="footer-bottom">
          <span>© ${new Date().getFullYear()} TechMunda. All rights reserved.</span>
          <span>Made in India, for the world.</span>
        </div>
      </div>
    </footer>`;
  }

  function bindNav() {
    const btn = document.getElementById("menuBtn");
    const menu = document.getElementById("mobileMenu");
    if (!btn || !menu) return;
    const set = (open) => {
      btn.setAttribute("aria-expanded", String(open));
      btn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
      menu.classList.toggle("open", open);
      menu.setAttribute("aria-hidden", String(!open));
      document.body.style.overflow = open ? "hidden" : "";
    };
    btn.addEventListener("click", () => set(btn.getAttribute("aria-expanded") !== "true"));
    menu.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => set(false)));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") set(false); });
    window.addEventListener("resize", () => { if (window.innerWidth > 920) set(false); });
  }

  function formatLabel(value) {
    return String(value || "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /** Multi-line text -> <ul class="checklist">, or a paragraph if it's a single line. */
  function linesToHtml(text) {
    const lines = String(text || "").split(/\r?\n/).map((l) => l.replace(/^[-*•]\s*/, "").trim()).filter(Boolean);
    if (lines.length <= 1) return `<p>${escapeHtml(lines[0] || "")}</p>`;
    return `<ul class="checklist">${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>`;
  }

  window.TMCareers = { navHtml, footerHtml, bindNav, formatLabel, escapeHtml, linesToHtml, ARROW };
})();
