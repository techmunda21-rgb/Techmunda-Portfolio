function navHtml(active) {
  const links = [
    { href: "/#about", label: "About" },
    { href: "/#services", label: "Services" },
    { href: "/#portfolio", label: "Portfolio" },
    { href: "/careers", label: "Careers", key: "careers" },
    { href: "/#contact", label: "Contact" },
  ];
  return `
  <a class="skip-link" href="#main">Skip to content</a>
  <div class="topbar"><p>Building future-ready solutions · Careers at TechMunda</p></div>
  <nav aria-label="Primary">
    <a href="/" class="nav-logo"><div class="icon-mark" aria-hidden="true"></div><div class="tm">Tech<span>Munda</span></div></a>
    <ul class="nav-links">
      ${links
        .map(
          (l) =>
            `<li><a href="${l.href}" class="${l.key === active ? "active" : ""}">${l.label}</a></li>`
        )
        .join("")}
    </ul>
    <button class="hamburger" id="hamburger" aria-label="Toggle menu" aria-expanded="false"><span></span><span></span><span></span></button>
  </nav>
  <div class="mobile-menu" id="mobileMenu">
    ${links.map((l) => `<a href="${l.href}">${l.label}</a>`).join("")}
  </div>`;
}

function footerHtml() {
  return `
  <footer>
    <div class="footer-inner">
      <div class="footer-top">
        <div>
          <div class="footer-brand-name">Tech<span>Munda</span></div>
          <p class="footer-brand-desc">Smart, scalable &amp; AI-first technology solutions for startups and enterprises worldwide.</p>
        </div>
        <div class="footer-col">
          <h4>Company</h4>
          <ul>
            <li><a href="/#about">About</a></li>
            <li><a href="/careers">Careers</a></li>
            <li><a href="/privacy">Privacy</a></li>
          </ul>
        </div>
        <div class="footer-col">
          <h4>Services</h4>
          <ul>
            <li><a href="/#services">Web Dev</a></li>
            <li><a href="/#services">Mobile Apps</a></li>
            <li><a href="/#services">AI Agents</a></li>
          </ul>
        </div>
        <div class="footer-col">
          <h4>Connect</h4>
          <ul>
            <li><a href="/#contact">Contact</a></li>
            <li><a href="https://www.linkedin.com/in/techmunda21/" target="_blank" rel="noreferrer">LinkedIn</a></li>
          </ul>
        </div>
      </div>
      <div class="footer-bottom">© ${new Date().getFullYear()} TechMunda. All rights reserved.</div>
    </div>
  </footer>`;
}

function bindNav() {
  const btn = document.getElementById("hamburger");
  const menu = document.getElementById("mobileMenu");
  if (!btn || !menu) return;
  btn.addEventListener("click", () => {
    const open = menu.classList.toggle("open");
    btn.setAttribute("aria-expanded", String(open));
  });
}

function formatLabel(value) {
  return String(value || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

window.TMCareers = { navHtml, footerHtml, bindNav, formatLabel, escapeHtml };
