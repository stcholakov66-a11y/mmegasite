/**
 * MMEGA.NET — Main Application Controller
 * Features:
 * - Light-First Modern Theme & WCAG 2.1 AA/AAA Accessibility Suite
 * - Restricted Project Management (Strictly authorized ONLY for stoyan@mmega.net)
 * - Bilingual Support (BG / EN)
 * - Google Analytics 4 (GA4) Consent Mode v2 & Custom Event Tracking
 */

(function () {
  "use strict";

  const AUTHORIZED_ADMIN_EMAIL = "stoyan@mmega.net";
  const DEFAULT_GA_ID = "G-E19YF9BEGG";
  const PBKDF2_ITERATIONS = 100000;
  const MAX_LOGIN_ATTEMPTS = 5;
  const LOCKOUT_DURATION_MS = 5 * 60 * 1000; // 5 minutes

  const STORAGE_KEYS = {
    PROJECTS: "mmega_projects_v6",
    LANG: "mmega_lang",
    A11Y: "mmega_a11y_prefs_v2",
    COOKIE_CONSENT: "mmega_cookie_consent",
    GA_ID: "mmega_ga_measurement_id_v2",
    ADMIN_SESSION: "mmega_admin_session_email",
    ADMIN_AUTH_HASH: "mmega_admin_pbkdf2_v2",
    ADMIN_LOCKOUT: "mmega_admin_lockout_v1",
    ADMIN_DOWNLOADS: "mmega_admin_downloads_v1"
  };

  // Purge any legacy plaintext password key from localStorage immediately
  try {
    localStorage.removeItem("mmega_admin_pass_v1");
  } catch (e) {}

  const state = {
    lang: localStorage.getItem(STORAGE_KEYS.LANG) || "bg",
    projects: [],
    activeFilter: "all",
    searchQuery: "",
    editingProjectId: null,
    downloads: [],
    downloadFilter: "all",
    downloadSearch: "",
    editingDownloadId: null,
    adminEmail: sessionStorage.getItem(STORAGE_KEYS.ADMIN_SESSION) || "",
    gaId: localStorage.getItem(STORAGE_KEYS.GA_ID) || DEFAULT_GA_ID,
    a11y: {
      theme: "light", // Светла гама по подразбиране
      highContrast: false,
      largeFont: false,
      wideSpacing: false,
      reduceMotion: false
    }
  };

  function isAuthorizedAdmin() {
    return state.adminEmail.trim().toLowerCase() === AUTHORIZED_ADMIN_EMAIL;
  }

  /* ==========================================================================
     1. GOOGLE ANALYTICS 4 (GA4) & CONSENT MANAGEMENT
     ========================================================================== */
  function initGoogleAnalytics() {
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () {
      window.dataLayer.push(arguments);
    };

    const consentStatus = localStorage.getItem(STORAGE_KEYS.COOKIE_CONSENT);

    window.gtag("consent", "default", {
      analytics_storage: consentStatus === "accepted" ? "granted" : "denied",
      ad_storage: "denied",
      wait_for_update: 500
    });

    window.gtag("js", new Date());
    window.gtag("config", state.gaId, {
      anonymize_ip: true,
      page_title: document.title,
      page_location: window.location.href
    });

    loadGtagScript(state.gaId);

    const cookieBanner = document.getElementById("cookieBanner");
    if (!consentStatus && cookieBanner) {
      cookieBanner.hidden = false;
    }
  }

  function loadGtagScript(measurementId) {
    if (!measurementId || !measurementId.startsWith("G-")) return;
    const existing = document.getElementById("ga4-gtag-script");
    if (existing && existing.src && existing.src.includes(encodeURIComponent(measurementId))) {
      return;
    }
    if (existing) existing.remove();

    const script = document.createElement("script");
    script.id = "ga4-gtag-script";
    script.async = true;
    script.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(measurementId);
    document.head.appendChild(script);
  }

  function trackEvent(eventName, params = {}) {
    if (typeof window.gtag === "function") {
      window.gtag("event", eventName, params);
    }
  }

  function handleCookieConsent(accepted) {
    localStorage.setItem(STORAGE_KEYS.COOKIE_CONSENT, accepted ? "accepted" : "declined");
    if (typeof window.gtag === "function") {
      window.gtag("consent", "update", {
        analytics_storage: accepted ? "granted" : "denied"
      });
    }
    const cookieBanner = document.getElementById("cookieBanner");
    if (cookieBanner) {
      cookieBanner.hidden = true;
    }
    trackEvent("cookie_consent_updated", { status: accepted ? "accepted" : "declined" });
  }

  /* ==========================================================================
     2. ACCESSIBILITY (WCAG 2.1 AA/AAA) SUITE
     ========================================================================== */
  function loadA11yPrefs() {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.A11Y);
      if (saved) {
        state.a11y = Object.assign({}, state.a11y, JSON.parse(saved));
      }
    } catch (e) {
      console.warn("Could not read accessibility preferences:", e);
    }
    applyA11yPrefs();
  }

  function saveA11yPrefs() {
    localStorage.setItem(STORAGE_KEYS.A11Y, JSON.stringify(state.a11y));
    applyA11yPrefs();
  }

  function applyA11yPrefs() {
    const root = document.documentElement;
    root.setAttribute("data-theme", state.a11y.theme || "light");
    root.classList.toggle("a11y-high-contrast", !!state.a11y.highContrast);
    root.classList.toggle("a11y-large-font", !!state.a11y.largeFont);
    root.classList.toggle("a11y-wide-spacing", !!state.a11y.wideSpacing);
    root.classList.toggle("a11y-reduce-motion", !!state.a11y.reduceMotion);

    const btnTheme = document.getElementById("a11yToggleTheme");
    const btnContrast = document.getElementById("a11yToggleContrast");
    const btnFont = document.getElementById("a11yToggleFont");
    const btnSpacing = document.getElementById("a11yToggleSpacing");
    const btnMotion = document.getElementById("a11yToggleMotion");

    if (btnTheme) btnTheme.setAttribute("aria-pressed", String(state.a11y.theme === "dark"));
    if (btnContrast) btnContrast.setAttribute("aria-pressed", String(!!state.a11y.highContrast));
    if (btnFont) btnFont.setAttribute("aria-pressed", String(!!state.a11y.largeFont));
    if (btnSpacing) btnSpacing.setAttribute("aria-pressed", String(!!state.a11y.wideSpacing));
    if (btnMotion) btnMotion.setAttribute("aria-pressed", String(!!state.a11y.reduceMotion));
  }

  function resetA11yPrefs() {
    state.a11y = {
      theme: "light",
      highContrast: false,
      largeFont: false,
      wideSpacing: false,
      reduceMotion: false
    };
    saveA11yPrefs();
    trackEvent("a11y_reset");
  }

  /* ==========================================================================
     3. ADMIN AUTHENTICATION (PBKDF2-HMAC-SHA256 via Web Crypto API, zero hardcoded passwords)
     ========================================================================== */
  function bytesToHex(bytes) {
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  function hexToBytes(hex) {
    const clean = String(hex || "").replace(/[^0-9a-fA-F]/g, "");
    const out = new Uint8Array(clean.length / 2);
    for (let i = 0; i < out.length; i++) {
      out[i] = parseInt(clean.substr(i * 2, 2), 16);
    }
    return out;
  }

  function generateSaltHex() {
    const rand = new Uint8Array(16);
    window.crypto.getRandomValues(rand);
    return bytesToHex(rand);
  }

  async function derivePasswordHash(password, saltHex) {
    const enc = new TextEncoder();
    const keyMaterial = await window.crypto.subtle.importKey(
      "raw",
      enc.encode(password),
      { name: "PBKDF2" },
      false,
      ["deriveBits"]
    );
    const derivedBits = await window.crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        salt: hexToBytes(saltHex),
        iterations: PBKDF2_ITERATIONS,
        hash: "SHA-256"
      },
      keyMaterial,
      256
    );
    return bytesToHex(new Uint8Array(derivedBits));
  }

  function timingSafeEqual(a, b) {
    const strA = String(a || "");
    const strB = String(b || "");
    if (strA.length !== strB.length) return false;
    let diff = 0;
    for (let i = 0; i < strA.length; i++) {
      diff |= strA.charCodeAt(i) ^ strB.charCodeAt(i);
    }
    return diff === 0;
  }

  function getStoredAdminCredentials() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.ADMIN_AUTH_HASH);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.salt === "string" && typeof parsed.hash === "string") {
        return parsed;
      }
    } catch (e) {}
    return null;
  }

  async function saveAdminCredentials(plainPassword) {
    const salt = generateSaltHex();
    const hash = await derivePasswordHash(plainPassword, salt);
    localStorage.setItem(
      STORAGE_KEYS.ADMIN_AUTH_HASH,
      JSON.stringify({
        algo: "PBKDF2-HMAC-SHA256",
        iterations: PBKDF2_ITERATIONS,
        salt,
        hash,
        updatedAt: new Date().toISOString()
      })
    );
  }

  function getLockoutState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.ADMIN_LOCKOUT);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return { attempts: 0, lockedUntil: 0 };
  }

  function recordFailedAttempt() {
    const lock = getLockoutState();
    lock.attempts = (lock.attempts || 0) + 1;
    if (lock.attempts >= MAX_LOGIN_ATTEMPTS) {
      lock.lockedUntil = Date.now() + LOCKOUT_DURATION_MS;
      trackEvent("admin_login_lockout", { attempts: lock.attempts });
    }
    localStorage.setItem(STORAGE_KEYS.ADMIN_LOCKOUT, JSON.stringify(lock));
    return lock;
  }

  function clearLockoutState() {
    localStorage.removeItem(STORAGE_KEYS.ADMIN_LOCKOUT);
  }

  function syncAdminVisibility() {
    const authorized = isAuthorizedAdmin();
    document.querySelectorAll("[data-admin-only]").forEach((el) => {
      el.hidden = !authorized;
    });
    const footerAdminBtn = document.getElementById("footerAdminLoginBtn");
    if (footerAdminBtn) {
      footerAdminBtn.hidden = true;
    }
    if (authorized) {
      loadDownloads();
    } else {
      state.downloads = [];
      const dlGrid = document.getElementById("downloadsGrid");
      if (dlGrid) dlGrid.innerHTML = "";
    }
    renderProjects();
  }

  function openAdminLoginModal() {
    if (isAuthorizedAdmin()) return;
    const modal = document.getElementById("adminLoginModal");
    const errEl = document.getElementById("adminLoginError");
    const form = document.getElementById("adminLoginForm");
    const confirmGroup = document.getElementById("adminConfirmPassGroup");
    const confirmInput = document.getElementById("adminConfirmPasswordInput");
    const subtitleEl = modal ? modal.querySelector("[data-i18n='adminLoginSubtitle'], [data-i18n='adminSetupSubtitle']") : null;
    const submitBtn = document.getElementById("adminLoginSubmitBtn");
    if (!modal) return;
    if (form) form.reset();
    if (errEl) {
      errEl.hidden = true;
      errEl.textContent = "";
    }

    const isFirstTimeSetup = !getStoredAdminCredentials();
    if (confirmGroup && confirmInput) {
      confirmGroup.hidden = !isFirstTimeSetup;
      confirmInput.required = isFirstTimeSetup;
    }
    if (subtitleEl) {
      const subKey = isFirstTimeSetup ? "adminSetupSubtitle" : "adminLoginSubtitle";
      subtitleEl.setAttribute("data-i18n", subKey);
      subtitleEl.textContent = t(subKey);
    }
    if (submitBtn) {
      const btnKey = isFirstTimeSetup ? "adminSetupSubmit" : "adminLoginSubmit";
      submitBtn.setAttribute("data-i18n", btnKey);
      submitBtn.textContent = t(btnKey);
    }

    modal.hidden = false;
    const emailInput = document.getElementById("adminEmailInput");
    if (emailInput) emailInput.focus();
  }

  function closeAdminLoginModal() {
    const modal = document.getElementById("adminLoginModal");
    if (modal) modal.hidden = true;
  }

  async function handleAdminLogin(e) {
    e.preventDefault();
    const emailInput = document.getElementById("adminEmailInput");
    const passInput = document.getElementById("adminPasswordInput");
    const confirmInput = document.getElementById("adminConfirmPasswordInput");
    const errEl = document.getElementById("adminLoginError");

    const showError = (msgKey) => {
      if (errEl) {
        errEl.textContent = t(msgKey);
        errEl.hidden = false;
      }
    };

    const lock = getLockoutState();
    if (lock.lockedUntil && Date.now() < lock.lockedUntil) {
      showError("adminErrorLockout");
      return;
    }

    const enteredEmail = (emailInput ? emailInput.value : "").trim().toLowerCase();
    const enteredPass = passInput ? passInput.value : "";

    if (enteredEmail !== AUTHORIZED_ADMIN_EMAIL) {
      recordFailedAttempt();
      showError("adminErrorUnauthorized");
      trackEvent("admin_login_denied", { reason: "unauthorized_email" });
      return;
    }

    if (enteredPass.length < 8) {
      showError("adminErrorPassLength");
      return;
    }

    const storedCreds = getStoredAdminCredentials();
    if (!storedCreds) {
      // First-time local cryptographic setup
      const confirmedPass = confirmInput ? confirmInput.value : "";
      if (enteredPass !== confirmedPass) {
        showError("adminErrorPassMismatch");
        return;
      }
      await saveAdminCredentials(enteredPass);
    } else {
      const candidateHash = await derivePasswordHash(enteredPass, storedCreds.salt);
      if (!timingSafeEqual(candidateHash, storedCreds.hash)) {
        const updatedLock = recordFailedAttempt();
        showError(
          updatedLock.lockedUntil && Date.now() < updatedLock.lockedUntil
            ? "adminErrorLockout"
            : "adminErrorWrongPass"
        );
        trackEvent("admin_login_denied", { reason: "wrong_password" });
        return;
      }
    }

    clearLockoutState();
    state.adminEmail = AUTHORIZED_ADMIN_EMAIL;
    sessionStorage.setItem(STORAGE_KEYS.ADMIN_SESSION, AUTHORIZED_ADMIN_EMAIL);
    closeAdminLoginModal();
    syncAdminVisibility();
    showToast(t("toastAdminLoggedIn"));
    trackEvent("admin_login_success", { admin: AUTHORIZED_ADMIN_EMAIL });
  }

  function handleAdminLogout() {
    state.adminEmail = "";
    sessionStorage.removeItem(STORAGE_KEYS.ADMIN_SESSION);
    closeProjectModal();
    closeDownloadModal();
    const dataModal = document.getElementById("dataSettingsModal");
    if (dataModal) dataModal.hidden = true;
    syncAdminVisibility();
    showToast(t("toastAdminLoggedOut"));
    trackEvent("admin_login_logout", { admin: AUTHORIZED_ADMIN_EMAIL });
  }

  /* ==========================================================================
     4. INTERNATIONALIZATION (BG / EN)
     ========================================================================== */
  function t(key) {
    const dict = window.MMEGA_I18N[state.lang] || window.MMEGA_I18N.bg;
    return dict[key] || key;
  }

  function applyLanguage(lang) {
    state.lang = lang === "en" ? "en" : "bg";
    localStorage.setItem(STORAGE_KEYS.LANG, state.lang);
    document.documentElement.lang = state.lang;

    const langBtn = document.getElementById("langSwitchBtn");
    if (langBtn) {
      langBtn.textContent = state.lang === "bg" ? "EN" : "БГ";
      langBtn.setAttribute(
        "aria-label",
        state.lang === "bg" ? "Switch language to English" : "Превключи езика на Български"
      );
    }

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (key) {
        el.textContent = t(key);
      }
    });

    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      const key = el.getAttribute("data-i18n-placeholder");
      if (key) {
        el.setAttribute("placeholder", t(key));
      }
    });

    renderProjects();
    if (isAuthorizedAdmin()) {
      renderDownloads();
    }
  }

  /* ==========================================================================
     5. PROJECTS LOADING, FILTERING & RENDERING
     ========================================================================== */
  async function loadProjects() {
    const saved = localStorage.getItem(STORAGE_KEYS.PROJECTS);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          state.projects = parsed;
          renderProjects();
          updateProjectStats();
          return;
        }
      } catch (e) {
        console.warn("Invalid stored projects, loading default...", e);
      }
    }

    try {
      const response = await fetch("data/projects.json", { cache: "no-cache" });
      if (response.ok) {
        const data = await response.json();
        if (Array.isArray(data)) {
          state.projects = data;
          saveProjectsToStorage();
          renderProjects();
          updateProjectStats();
          return;
        }
      }
    } catch (err) {
      // Fallback for file:// protocol
    }

    state.projects = JSON.parse(JSON.stringify(window.MMEGA_DEFAULT_PROJECTS || []));
    saveProjectsToStorage();
    renderProjects();
    updateProjectStats();
  }

  function saveProjectsToStorage() {
    localStorage.setItem(STORAGE_KEYS.PROJECTS, JSON.stringify(state.projects));
    updateProjectStats();
  }

  function updateProjectStats() {
    const countEl = document.getElementById("statProjectCount");
    if (countEl) {
      countEl.textContent = state.projects.length + "+";
    }
  }

  function extractHostname(urlStr) {
    try {
      const url = new URL(urlStr);
      return url.hostname;
    } catch (e) {
      return urlStr.replace(/^https?:\/\//i, "").split("/")[0] || "mmega.net";
    }
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function getFilteredProjects() {
    const query = state.searchQuery.trim().toLowerCase();
    const canSeeInternal = isAuthorizedAdmin();
    return state.projects.filter((proj) => {
      if (proj.status === "internal" && !canSeeInternal) return false;
      const matchesCat = state.activeFilter === "all" || proj.category === state.activeFilter;
      if (!matchesCat) return false;
      if (!query) return true;

      const titleBg = (proj.titleBg || "").toLowerCase();
      const titleEn = (proj.titleEn || "").toLowerCase();
      const descBg = (proj.descriptionBg || "").toLowerCase();
      const descEn = (proj.descriptionEn || "").toLowerCase();
      const url = (proj.url || "").toLowerCase();
      const tags = (proj.tags || []).join(" ").toLowerCase();

      return (
        titleBg.includes(query) ||
        titleEn.includes(query) ||
        descBg.includes(query) ||
        descEn.includes(query) ||
        url.includes(query) ||
        tags.includes(query)
      );
    });
  }

  function getStatusLabelAndClass(status) {
    if (status === "maintenance") {
      return { label: t("statusMaintenance"), cls: "status-maintenance" };
    }
    if (status === "internal") {
      return { label: t("statusInternal"), cls: "status-internal" };
    }
    return { label: t("statusLive"), cls: "status-live" };
  }

  function renderProjects() {
    const grid = document.getElementById("projectsGrid");
    if (!grid) return;

    const filtered = getFilteredProjects();
    const canManage = isAuthorizedAdmin();

    if (filtered.length === 0) {
      grid.innerHTML = `
        <div class="empty-state" role="status">
          <h3 style="margin-bottom:8px;">${escapeHtml(t("emptyProjectsTitle"))}</h3>
          <p style="color:var(--text-secondary);">${escapeHtml(t("emptyProjectsSub"))}</p>
        </div>
      `;
      return;
    }

    const sorted = filtered.slice().sort((a, b) => Number(!!b.featured) - Number(!!a.featured));

    grid.innerHTML = sorted
      .map((proj) => {
        const title =
          state.lang === "en" ? proj.titleEn || proj.titleBg : proj.titleBg || proj.titleEn;
        const desc =
          state.lang === "en"
            ? proj.descriptionEn || proj.descriptionBg
            : proj.descriptionBg || proj.descriptionEn;
        const hostname = extractHostname(proj.url);
        const statusInfo = getStatusLabelAndClass(proj.status);
        const accent = proj.accentColor || "#393185";
        const tagsHtml = (proj.tags || [])
          .map((tag) => `<span class="tag-chip">${escapeHtml(tag)}</span>`)
          .join("");

        const highlightsList =
          state.lang === "en"
            ? proj.highlightsEn || proj.highlightsBg || []
            : proj.highlightsBg || proj.highlightsEn || [];

        const highlightsHtml =
          Array.isArray(highlightsList) && highlightsList.length > 0
            ? `<ul class="project-highlights">
                ${highlightsList
                  .map(
                    (item) => `
                  <li>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
                      <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                    <span>${escapeHtml(item)}</span>
                  </li>`
                  )
                  .join("")}
              </ul>`
            : "";

        const demoBtnHtml = proj.demoUrl
          ? `<a href="${escapeHtml(proj.demoUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm" data-track-project="${escapeHtml(proj.id)}">
              <span>${escapeHtml(t("demoProject"))}</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <polygon points="5 3 19 12 5 21 5 3"></polygon>
              </svg>
            </a>`
          : "";

        const imageHtml = proj.imageUrl
          ? `<img src="${escapeHtml(proj.imageUrl)}" alt="${escapeHtml(title)}" class="project-thumb" loading="lazy" />`
          : "";

        const featuredHtml = proj.featured
          ? `<span class="featured-pill">★ ${escapeHtml(t("featuredBadge"))}</span>`
          : "";

        // Admin controls are rendered ONLY when stoyan@mmega.net is logged in
        const adminControlsHtml = canManage
          ? `
            <div class="project-admin-controls">
              <button type="button" class="icon-btn" data-edit-project="${escapeHtml(proj.id)}" aria-label="${escapeHtml(t("editProject"))}: ${escapeHtml(title)}">
                ✎ ${escapeHtml(t("editProject"))}
              </button>
              <button type="button" class="icon-btn delete-btn" data-delete-project="${escapeHtml(proj.id)}" aria-label="${escapeHtml(t("deleteProject"))}: ${escapeHtml(title)}">
                ✕
              </button>
            </div>
          `
          : "";

        return `
          <article class="project-card" style="--card-accent: ${escapeHtml(accent)};">
            <div>
              <div class="project-accent-bar" aria-hidden="true"></div>
              <div class="project-card-body">
                <div class="project-meta-top">
                  <span class="project-domain-badge" title="${escapeHtml(proj.url)}">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                      <circle cx="12" cy="12" r="10"></circle>
                      <line x1="2" y1="12" x2="22" y2="12"></line>
                      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>
                    </svg>
                    ${escapeHtml(hostname)}
                  </span>
                  <div class="project-badges-right">
                    ${featuredHtml}
                    <span class="status-badge ${statusInfo.cls}">${escapeHtml(statusInfo.label)}</span>
                  </div>
                </div>

                ${imageHtml}

                <h3 class="project-title">
                  <a href="${escapeHtml(proj.url)}" target="_blank" rel="noopener noreferrer" data-track-project="${escapeHtml(proj.id)}">
                    ${escapeHtml(title)}
                  </a>
                </h3>

                <p class="project-desc">${escapeHtml(desc)}</p>

                ${highlightsHtml}

                <div class="project-tags" aria-label="Technologies">
                  ${tagsHtml}
                </div>
              </div>
            </div>

            <div class="project-card-footer">
              <div class="project-cta-links">
                <a href="${escapeHtml(proj.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm" data-track-project="${escapeHtml(proj.id)}">
                  <span>${escapeHtml(t("visitProject"))}</span>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                    <polyline points="15 3 21 3 21 9"></polyline>
                    <line x1="10" y1="14" x2="21" y2="3"></line>
                  </svg>
                </a>
                ${demoBtnHtml}
              </div>
              ${adminControlsHtml}
            </div>
          </article>
        `;
      })
      .join("");
  }

  /* ==========================================================================
     6. PROJECT MODAL (ADD / EDIT) & JSON IMPORT/EXPORT (Guarded for stoyan@mmega.net)
     ========================================================================== */
  function openProjectModal(projectId = null) {
    if (!isAuthorizedAdmin()) {
      openAdminLoginModal();
      return;
    }

    const modal = document.getElementById("projectModal");
    const modalTitle = document.getElementById("projectModalTitle");
    const form = document.getElementById("projectForm");
    if (!modal || !form) return;

    form.reset();
    state.editingProjectId = projectId;

    if (projectId) {
      const existing = state.projects.find((p) => p.id === projectId);
      if (existing) {
        if (modalTitle) modalTitle.textContent = t("modalEditTitle");
        document.getElementById("projTitleBg").value = existing.titleBg || "";
        document.getElementById("projTitleEn").value = existing.titleEn || "";
        document.getElementById("projUrl").value = existing.url || "";
        document.getElementById("projCategory").value = existing.category || "web";
        document.getElementById("projStatus").value = existing.status || "live";
        document.getElementById("projDescBg").value = existing.descriptionBg || "";
        document.getElementById("projDescEn").value = existing.descriptionEn || "";
        document.getElementById("projTags").value = (existing.tags || []).join(", ");
        document.getElementById("projAccent").value = existing.accentColor || "#0284c7";
        document.getElementById("projImage").value = existing.imageUrl || "";
        document.getElementById("projFeatured").checked = !!existing.featured;
      }
    } else {
      if (modalTitle) modalTitle.textContent = t("modalAddTitle");
      document.getElementById("projAccent").value = "#0284c7";
    }

    modal.hidden = false;
    document.getElementById("projTitleBg").focus();
  }

  function closeProjectModal() {
    const modal = document.getElementById("projectModal");
    if (modal) modal.hidden = true;
    state.editingProjectId = null;
  }

  function handleSaveProject(e) {
    e.preventDefault();
    if (!isAuthorizedAdmin()) return;

    const titleBg = document.getElementById("projTitleBg").value.trim();
    const titleEn = document.getElementById("projTitleEn").value.trim() || titleBg;
    let url = document.getElementById("projUrl").value.trim();
    const category = document.getElementById("projCategory").value;
    const status = document.getElementById("projStatus").value;
    const descriptionBg = document.getElementById("projDescBg").value.trim();
    const descriptionEn = document.getElementById("projDescEn").value.trim() || descriptionBg;
    const tagsRaw = document.getElementById("projTags").value;
    const accentColor = document.getElementById("projAccent").value || "#0284c7";
    const imageUrl = document.getElementById("projImage").value.trim();
    const featured = document.getElementById("projFeatured").checked;

    if (!titleBg || !url || !descriptionBg) return;

    if (!/^https?:\/\//i.test(url)) {
      url = "https://" + url;
    }

    const tags = tagsRaw
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    if (state.editingProjectId) {
      const idx = state.projects.findIndex((p) => p.id === state.editingProjectId);
      if (idx !== -1) {
        state.projects[idx] = Object.assign({}, state.projects[idx], {
          titleBg,
          titleEn,
          url,
          category,
          status,
          descriptionBg,
          descriptionEn,
          tags,
          accentColor,
          imageUrl,
          featured
        });
      }
      trackEvent("project_edited", { project_id: state.editingProjectId, url });
    } else {
      const newProj = {
        id: "proj-" + Date.now(),
        titleBg,
        titleEn,
        url,
        category,
        status,
        featured,
        descriptionBg,
        descriptionEn,
        tags: tags.length ? tags : ["IT Project"],
        accentColor,
        imageUrl,
        createdAt: new Date().toISOString().split("T")[0]
      };
      state.projects.unshift(newProj);
      trackEvent("project_added", { project_id: newProj.id, url });
    }

    saveProjectsToStorage();
    renderProjects();
    closeProjectModal();
    showToast(t("toastProjectSaved"));
  }

  function handleDeleteProject(projectId) {
    if (!isAuthorizedAdmin()) return;
    const idx = state.projects.findIndex((p) => p.id === projectId);
    if (idx === -1) return;
    state.projects.splice(idx, 1);
    saveProjectsToStorage();
    renderProjects();
    trackEvent("project_deleted", { project_id: projectId });
    showToast(t("toastProjectDeleted"));
  }

  function exportProjectsJson() {
    if (!isAuthorizedAdmin()) return;
    const jsonString = JSON.stringify(state.projects, null, 2);
    const blob = new Blob([jsonString], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "projects.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    trackEvent("projects_json_exported", { count: state.projects.length });
  }

  function importProjectsJson(file) {
    if (!isAuthorizedAdmin() || !file) return;
    const reader = new FileReader();
    reader.onload = function (evt) {
      try {
        const parsed = JSON.parse(evt.target.result);
        if (Array.isArray(parsed)) {
          state.projects = parsed;
          saveProjectsToStorage();
          renderProjects();
          showToast(t("toastJsonImported"));
          trackEvent("projects_json_imported", { count: parsed.length });
        }
      } catch (err) {
        alert("Невалиден JSON файл / Invalid JSON file.");
      }
    };
    reader.readAsText(file);
  }

  function resetProjectsToDefault() {
    if (!isAuthorizedAdmin()) return;
    state.projects = JSON.parse(JSON.stringify(window.MMEGA_DEFAULT_PROJECTS || []));
    saveProjectsToStorage();
    renderProjects();
    showToast(t("toastProjectsReset"));
    trackEvent("projects_reset_default");
  }

  /* ==========================================================================
     6.5. PRIVATE ADMIN DOWNLOADS VAULT (Google Drive / OneDrive Links Only)
     ========================================================================== */
  function isSafeHttpUrl(urlStr) {
    try {
      const parsed = new URL(String(urlStr || "").trim());
      return parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch (e) {
      return false;
    }
  }

  function getDownloadProvider(urlStr) {
    const host = extractHostname(urlStr).toLowerCase();
    if (host.includes("drive.google.com") || host.includes("docs.google.com")) return "Google Drive";
    if (host.includes("1drv.ms") || host.includes("onedrive.live.com") || host.includes("sharepoint.com")) return "OneDrive";
    if (host.includes("dropbox.com")) return "Dropbox";
    if (host.includes("github.com") || host.includes("githubusercontent.com")) return "GitHub";
    if (host.includes("ninjaone.com") || host.includes("ninjarmm.com")) return "NinjaOne";
    if (host.includes("withsecure.com") || host.includes("f-secure.com")) return "WithSecure";
    return host || "URL";
  }

  function getDownloadCategoryLabel(cat) {
    if (cat === "monitoring") return t("dlFilterMonitoring");
    if (cat === "security") return t("dlFilterSecurity");
    if (cat === "scripts") return t("dlFilterScripts");
    if (cat === "docs") return t("dlFilterDocs");
    return cat || t("dlFilterAll");
  }

  function loadDownloads() {
    if (!isAuthorizedAdmin()) {
      state.downloads = [];
      return;
    }
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.ADMIN_DOWNLOADS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          state.downloads = parsed;
          renderDownloads();
          return;
        }
      }
    } catch (e) {
      console.warn("Could not read admin downloads:", e);
    }
    state.downloads = [];
    renderDownloads();
  }

  function saveDownloadsToStorage() {
    if (!isAuthorizedAdmin()) return;
    localStorage.setItem(STORAGE_KEYS.ADMIN_DOWNLOADS, JSON.stringify(state.downloads));
  }

  function getFilteredDownloads() {
    const query = state.downloadSearch.trim().toLowerCase();
    return state.downloads.filter((item) => {
      const matchesCat = state.downloadFilter === "all" || item.category === state.downloadFilter;
      if (!matchesCat) return false;
      if (!query) return true;
      return (
        (item.title || "").toLowerCase().includes(query) ||
        (item.description || "").toLowerCase().includes(query) ||
        (item.version || "").toLowerCase().includes(query) ||
        (item.url || "").toLowerCase().includes(query) ||
        (item.checksum || "").toLowerCase().includes(query)
      );
    });
  }

  function renderDownloads() {
    const grid = document.getElementById("downloadsGrid");
    if (!grid) return;
    if (!isAuthorizedAdmin()) {
      grid.innerHTML = "";
      return;
    }

    const items = getFilteredDownloads();
    if (items.length === 0) {
      grid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <h3>${escapeHtml(t("dlEmptyTitle"))}</h3>
          <p>${escapeHtml(t("dlEmptySub"))}</p>
        </div>
      `;
      return;
    }

    grid.innerHTML = items
      .map((item) => {
        const safeUrl = isSafeHttpUrl(item.url) ? item.url : "#";
        const provider = getDownloadProvider(safeUrl);
        const catLabel = getDownloadCategoryLabel(item.category);
        return `
          <article class="download-card">
            <div>
              <div class="download-card-top">
                <div class="download-badges">
                  <span class="download-cat-badge">${escapeHtml(catLabel)}</span>
                  <span class="download-provider-badge">${escapeHtml(provider)}</span>
                </div>
                ${item.version ? `<span class="download-version-tag">${escapeHtml(item.version)}</span>` : ""}
              </div>
              <h3 class="download-card-title" style="margin-top:10px;">${escapeHtml(item.title)}</h3>
              ${item.description ? `<p class="download-card-desc" style="margin-top:6px;">${escapeHtml(item.description)}</p>` : ""}
              ${item.checksum ? `<div class="download-checksum" style="margin-top:10px;">SHA-256: ${escapeHtml(item.checksum)}</div>` : ""}
            </div>
            <div class="download-card-actions">
              <div class="download-primary-actions">
                <a
                  href="${escapeHtml(safeUrl)}"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn btn-primary btn-sm"
                  data-track-download="${escapeHtml(item.id)}"
                >
                  ${escapeHtml(t("dlBtnOpen"))} ↗
                </a>
                <button
                  type="button"
                  class="btn btn-secondary btn-sm"
                  data-copy-download="${escapeHtml(item.id)}"
                >
                  ${escapeHtml(t("dlBtnCopy"))}
                </button>
              </div>
              <div class="download-manage-actions">
                <button
                  type="button"
                  class="btn btn-ghost btn-sm"
                  data-edit-download="${escapeHtml(item.id)}"
                >
                  ${escapeHtml(t("editProject"))}
                </button>
                <button
                  type="button"
                  class="btn btn-danger btn-sm"
                  data-delete-download="${escapeHtml(item.id)}"
                >
                  ${escapeHtml(t("deleteProject"))}
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function openDownloadModal(downloadId = null) {
    if (!isAuthorizedAdmin()) {
      openAdminLoginModal();
      return;
    }
    const modal = document.getElementById("downloadModal");
    const titleEl = document.getElementById("downloadModalTitle");
    const form = document.getElementById("downloadForm");
    if (!modal || !form) return;

    state.editingDownloadId = downloadId;
    form.reset();

    if (downloadId) {
      const existing = state.downloads.find((d) => d.id === downloadId);
      if (existing) {
        if (titleEl) titleEl.textContent = t("dlModalEditTitle");
        document.getElementById("dlTitleInput").value = existing.title || "";
        document.getElementById("dlUrlInput").value = existing.url || "";
        document.getElementById("dlCategoryInput").value = existing.category || "monitoring";
        document.getElementById("dlVersionInput").value = existing.version || "";
        document.getElementById("dlDescInput").value = existing.description || "";
        document.getElementById("dlChecksumInput").value = existing.checksum || "";
      }
    } else {
      if (titleEl) titleEl.textContent = t("dlModalAddTitle");
    }

    modal.hidden = false;
    const titleInput = document.getElementById("dlTitleInput");
    if (titleInput) titleInput.focus();
  }

  function closeDownloadModal() {
    const modal = document.getElementById("downloadModal");
    if (modal) modal.hidden = true;
    state.editingDownloadId = null;
  }

  function handleSaveDownload(e) {
    e.preventDefault();
    if (!isAuthorizedAdmin()) return;

    const title = document.getElementById("dlTitleInput").value.trim();
    const url = document.getElementById("dlUrlInput").value.trim();
    const category = document.getElementById("dlCategoryInput").value || "monitoring";
    const version = document.getElementById("dlVersionInput").value.trim();
    const description = document.getElementById("dlDescInput").value.trim();
    const checksum = document.getElementById("dlChecksumInput").value.trim();

    if (!title || !isSafeHttpUrl(url)) {
      showToast(t("toastDownloadInvalidUrl"));
      return;
    }

    if (state.editingDownloadId) {
      const idx = state.downloads.findIndex((d) => d.id === state.editingDownloadId);
      if (idx !== -1) {
        state.downloads[idx] = Object.assign({}, state.downloads[idx], {
          title,
          url,
          category,
          version,
          description,
          checksum,
          updatedAt: new Date().toISOString()
        });
      }
    } else {
      state.downloads.unshift({
        id: "dl-" + Date.now(),
        title,
        url,
        category,
        version,
        description,
        checksum,
        createdAt: new Date().toISOString()
      });
    }

    saveDownloadsToStorage();
    renderDownloads();
    closeDownloadModal();
    showToast(t("toastDownloadSaved"));
    trackEvent("admin_download_saved", { category });
  }

  function handleDeleteDownload(downloadId) {
    if (!isAuthorizedAdmin()) return;
    const idx = state.downloads.findIndex((d) => d.id === downloadId);
    if (idx === -1) return;
    state.downloads.splice(idx, 1);
    saveDownloadsToStorage();
    renderDownloads();
    showToast(t("toastDownloadDeleted"));
    trackEvent("admin_download_deleted");
  }

  function copyDownloadUrl(downloadId) {
    if (!isAuthorizedAdmin()) return;
    const item = state.downloads.find((d) => d.id === downloadId);
    if (!item || !item.url) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(item.url).then(() => {
        showToast(t("toastDownloadCopied"));
      });
    } else {
      const tmp = document.createElement("textarea");
      tmp.value = item.url;
      document.body.appendChild(tmp);
      tmp.select();
      document.execCommand("copy");
      tmp.remove();
      showToast(t("toastDownloadCopied"));
    }
  }

  function exportDownloadsJson() {
    if (!isAuthorizedAdmin()) return;
    const jsonString = JSON.stringify(state.downloads, null, 2);
    const blob = new Blob([jsonString], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mmega-admin-downloads.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    trackEvent("admin_downloads_exported", { count: state.downloads.length });
  }

  function importDownloadsJson(file) {
    if (!isAuthorizedAdmin() || !file) return;
    const reader = new FileReader();
    reader.onload = function (evt) {
      try {
        const parsed = JSON.parse(evt.target.result);
        if (Array.isArray(parsed)) {
          const valid = parsed.filter((d) => d && typeof d.title === "string" && isSafeHttpUrl(d.url));
          state.downloads = valid;
          saveDownloadsToStorage();
          renderDownloads();
          showToast(t("toastDownloadsImported"));
          trackEvent("admin_downloads_imported", { count: valid.length });
        }
      } catch (err) {
        alert("Невалиден JSON файл / Invalid JSON file.");
      }
    };
    reader.readAsText(file);
  }

  /* ==========================================================================
     7. TOAST NOTIFICATIONS (ARIA-LIVE)
     ========================================================================== */
  function showToast(message) {
    const container = document.getElementById("toastContainer");
    if (!container) return;

    const toast = document.createElement("div");
    toast.className = "toast-message";
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.remove();
    }, 4000);
  }

  /* ==========================================================================
     8. EVENT LISTENERS & INITIALIZATION
     ========================================================================== */
  function bindEvents() {
    // Mobile Menu
    const mobileMenuBtn = document.getElementById("mobileMenuBtn");
    const mainNav = document.getElementById("mainNav");
    if (mobileMenuBtn && mainNav) {
      mobileMenuBtn.addEventListener("click", () => {
        const isOpen = mainNav.classList.toggle("open");
        mobileMenuBtn.setAttribute("aria-expanded", String(isOpen));
      });
    }

    // Language Switcher
    const langSwitchBtn = document.getElementById("langSwitchBtn");
    if (langSwitchBtn) {
      langSwitchBtn.addEventListener("click", () => {
        const nextLang = state.lang === "bg" ? "en" : "bg";
        applyLanguage(nextLang);
        trackEvent("language_switched", { language: nextLang });
      });
    }

    // Accessibility Panel Toggle
    const a11yMenuBtn = document.getElementById("a11yMenuBtn");
    const a11yPanel = document.getElementById("a11yPanel");
    if (a11yMenuBtn && a11yPanel) {
      a11yMenuBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const isHidden = a11yPanel.hidden;
        a11yPanel.hidden = !isHidden;
        a11yMenuBtn.setAttribute("aria-expanded", String(isHidden));
      });

      document.addEventListener("click", (e) => {
        if (!a11yPanel.hidden && !a11yPanel.contains(e.target) && e.target !== a11yMenuBtn) {
          a11yPanel.hidden = true;
          a11yMenuBtn.setAttribute("aria-expanded", "false");
        }
      });
    }

    // Accessibility Option Buttons
    const btnTheme = document.getElementById("a11yToggleTheme");
    if (btnTheme) {
      btnTheme.addEventListener("click", () => {
        state.a11y.theme = state.a11y.theme === "dark" ? "light" : "dark";
        saveA11yPrefs();
        trackEvent("a11y_theme_change", { theme: state.a11y.theme });
      });
    }

    const btnContrast = document.getElementById("a11yToggleContrast");
    if (btnContrast) {
      btnContrast.addEventListener("click", () => {
        state.a11y.highContrast = !state.a11y.highContrast;
        saveA11yPrefs();
        trackEvent("a11y_high_contrast", { enabled: state.a11y.highContrast });
      });
    }

    const btnFont = document.getElementById("a11yToggleFont");
    if (btnFont) {
      btnFont.addEventListener("click", () => {
        state.a11y.largeFont = !state.a11y.largeFont;
        saveA11yPrefs();
      });
    }

    const btnSpacing = document.getElementById("a11yToggleSpacing");
    if (btnSpacing) {
      btnSpacing.addEventListener("click", () => {
        state.a11y.wideSpacing = !state.a11y.wideSpacing;
        saveA11yPrefs();
      });
    }

    const btnMotion = document.getElementById("a11yToggleMotion");
    if (btnMotion) {
      btnMotion.addEventListener("click", () => {
        state.a11y.reduceMotion = !state.a11y.reduceMotion;
        saveA11yPrefs();
      });
    }

    const btnResetA11y = document.getElementById("a11yResetBtn");
    if (btnResetA11y) {
      btnResetA11y.addEventListener("click", resetA11yPrefs);
    }

    // Search & Category Filters
    const searchInput = document.getElementById("projectSearchInput");
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        state.searchQuery = e.target.value;
        renderProjects();
      });
    }

    document.querySelectorAll("[data-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-filter]").forEach((b) => {
          b.classList.remove("active");
          b.setAttribute("aria-selected", "false");
        });
        btn.classList.add("active");
        btn.setAttribute("aria-selected", "true");
        state.activeFilter = btn.getAttribute("data-filter") || "all";
        renderProjects();
        trackEvent("project_filter_selected", { category: state.activeFilter });
      });
    });

    // Admin Login & Logout Triggers
    const footerAdminLoginBtn = document.getElementById("footerAdminLoginBtn");
    if (footerAdminLoginBtn) {
      footerAdminLoginBtn.addEventListener("click", openAdminLoginModal);
    }

    const adminLoginForm = document.getElementById("adminLoginForm");
    if (adminLoginForm) {
      adminLoginForm.addEventListener("submit", handleAdminLogin);
    }

    document.querySelectorAll("[data-close-admin-login]").forEach((btn) => {
      btn.addEventListener("click", closeAdminLoginModal);
    });

    const adminLogoutBtn = document.getElementById("adminLogoutBtn");
    if (adminLogoutBtn) {
      adminLogoutBtn.addEventListener("click", handleAdminLogout);
    }

    // Open Add Project Modal Triggers (Guarded for stoyan@mmega.net)
    document.querySelectorAll("[data-open-add-project]").forEach((btn) => {
      btn.addEventListener("click", () => openProjectModal(null));
    });

    // Private Admin Downloads Vault Triggers & Events
    document.querySelectorAll("[data-scroll-downloads]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!isAuthorizedAdmin()) return;
        const sec = document.getElementById("adminDownloadsSection");
        if (sec) sec.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    document.querySelectorAll("[data-open-add-download]").forEach((btn) => {
      btn.addEventListener("click", () => openDownloadModal(null));
    });

    document.querySelectorAll("[data-close-download-modal]").forEach((btn) => {
      btn.addEventListener("click", closeDownloadModal);
    });

    const downloadForm = document.getElementById("downloadForm");
    if (downloadForm) {
      downloadForm.addEventListener("submit", handleSaveDownload);
    }

    const downloadSearchInput = document.getElementById("downloadSearchInput");
    if (downloadSearchInput) {
      downloadSearchInput.addEventListener("input", (e) => {
        state.downloadSearch = e.target.value;
        renderDownloads();
      });
    }

    document.querySelectorAll("[data-dl-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-dl-filter]").forEach((b) => {
          b.classList.remove("active");
          b.setAttribute("aria-selected", "false");
        });
        btn.classList.add("active");
        btn.setAttribute("aria-selected", "true");
        state.downloadFilter = btn.getAttribute("data-dl-filter") || "all";
        renderDownloads();
      });
    });

    const downloadsGrid = document.getElementById("downloadsGrid");
    if (downloadsGrid) {
      downloadsGrid.addEventListener("click", (e) => {
        const copyBtn = e.target.closest("[data-copy-download]");
        if (copyBtn) {
          copyDownloadUrl(copyBtn.getAttribute("data-copy-download"));
          return;
        }
        const editBtn = e.target.closest("[data-edit-download]");
        if (editBtn) {
          openDownloadModal(editBtn.getAttribute("data-edit-download"));
          return;
        }
        const deleteBtn = e.target.closest("[data-delete-download]");
        if (deleteBtn) {
          handleDeleteDownload(deleteBtn.getAttribute("data-delete-download"));
          return;
        }
        const dlLink = e.target.closest("[data-track-download]");
        if (dlLink) {
          trackEvent("admin_download_opened", { download_id: dlLink.getAttribute("data-track-download") });
        }
      });
    }

    const btnExportDownloads = document.getElementById("btnExportDownloads");
    if (btnExportDownloads) {
      btnExportDownloads.addEventListener("click", exportDownloadsJson);
    }

    const downloadsFileInput = document.getElementById("downloadsFileInput");
    const btnImportDownloads = document.getElementById("btnImportDownloads");
    if (btnImportDownloads && downloadsFileInput) {
      btnImportDownloads.addEventListener("click", () => downloadsFileInput.click());
      downloadsFileInput.addEventListener("change", (e) => {
        if (e.target.files && e.target.files[0]) {
          importDownloadsJson(e.target.files[0]);
          e.target.value = "";
        }
      });
    }

    // Project Card Delegated Actions
    const projectsGrid = document.getElementById("projectsGrid");
    if (projectsGrid) {
      projectsGrid.addEventListener("click", (e) => {
        const editBtn = e.target.closest("[data-edit-project]");
        if (editBtn) {
          const id = editBtn.getAttribute("data-edit-project");
          openProjectModal(id);
          return;
        }

        const deleteBtn = e.target.closest("[data-delete-project]");
        if (deleteBtn) {
          const id = deleteBtn.getAttribute("data-delete-project");
          handleDeleteProject(id);
          return;
        }

        const outboundLink = e.target.closest("[data-track-project]");
        if (outboundLink) {
          const id = outboundLink.getAttribute("data-track-project");
          const proj = state.projects.find((p) => p.id === id);
          if (proj) {
            trackEvent("project_link_click", {
              project_id: proj.id,
              project_title: proj.titleBg,
              destination_url: proj.url
            });
          }
        }
      });
    }

    // Project Form Save & Close
    const projectForm = document.getElementById("projectForm");
    if (projectForm) {
      projectForm.addEventListener("submit", handleSaveProject);
    }

    document.querySelectorAll("[data-close-project-modal]").forEach((btn) => {
      btn.addEventListener("click", closeProjectModal);
    });

    // Data / JSON & GA4 Settings Modal (Guarded for stoyan@mmega.net)
    const dataModal = document.getElementById("dataSettingsModal");
    document.querySelectorAll("[data-open-data-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!isAuthorizedAdmin()) return;
        const gaInput = document.getElementById("gaMeasurementIdInput");
        if (gaInput) gaInput.value = state.gaId;
        dataModal.hidden = false;
      });
    });

    document.querySelectorAll("[data-close-data-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (dataModal) dataModal.hidden = true;
      });
    });

    const btnExportJson = document.getElementById("btnExportJson");
    if (btnExportJson) {
      btnExportJson.addEventListener("click", exportProjectsJson);
    }

    const jsonFileInput = document.getElementById("jsonFileInput");
    const btnImportJson = document.getElementById("btnImportJson");
    if (btnImportJson && jsonFileInput) {
      btnImportJson.addEventListener("click", () => jsonFileInput.click());
      jsonFileInput.addEventListener("change", (e) => {
        if (e.target.files && e.target.files[0]) {
          importProjectsJson(e.target.files[0]);
          e.target.value = "";
        }
      });
    }

    const btnResetDefault = document.getElementById("btnResetDefaultProjects");
    if (btnResetDefault) {
      btnResetDefault.addEventListener("click", resetProjectsToDefault);
    }

    const btnSaveGa = document.getElementById("btnSaveGaId");
    if (btnSaveGa) {
      btnSaveGa.addEventListener("click", () => {
        if (!isAuthorizedAdmin()) return;
        const gaInput = document.getElementById("gaMeasurementIdInput");
        if (gaInput && gaInput.value.trim()) {
          state.gaId = gaInput.value.trim();
          localStorage.setItem(STORAGE_KEYS.GA_ID, state.gaId);
          loadGtagScript(state.gaId);
          showToast(t("toastGaSaved"));
        }
      });
    }

    const btnSaveNewPass = document.getElementById("btnSaveNewPass");
    if (btnSaveNewPass) {
      btnSaveNewPass.addEventListener("click", async () => {
        if (!isAuthorizedAdmin()) return;
        const passInput = document.getElementById("newAdminPassInput");
        if (!passInput || passInput.value.trim().length < 8) {
          showToast(t("adminErrorPassLength"));
          return;
        }
        await saveAdminCredentials(passInput.value.trim());
        passInput.value = "";
        showToast(t("toastPassSaved"));
      });
    }

    // Contact Form Submission
    const contactForm = document.getElementById("contactForm");
    if (contactForm) {
      contactForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const name = document.getElementById("contactName").value.trim();
        const email = document.getElementById("contactEmail").value.trim();
        const service = document.getElementById("contactService").value;
        const message = document.getElementById("contactMessage").value.trim();

        trackEvent("service_inquiry_submitted", { service_category: service });
        showToast(t("toastFormSent"));

        const subject = encodeURIComponent(`[mmega.net] Запитване от ${name}`);
        const body = encodeURIComponent(
          `Име / Компания: ${name}\nИмейл: ${email}\nУслуга: ${service}\n\nСъобщение:\n${message}`
        );
        window.location.href = `mailto:stoyan@mmega.net?subject=${subject}&body=${body}`;
        contactForm.reset();
      });
    }

    // Cookie Banner Buttons & Reopen Trigger
    const cookieAcceptBtn = document.getElementById("cookieAcceptBtn");
    const cookieDeclineBtn = document.getElementById("cookieDeclineBtn");
    const openCookieSettingsBtn = document.getElementById("openCookieSettingsBtn");
    if (cookieAcceptBtn) {
      cookieAcceptBtn.addEventListener("click", () => handleCookieConsent(true));
    }
    if (cookieDeclineBtn) {
      cookieDeclineBtn.addEventListener("click", () => handleCookieConsent(false));
    }
    if (openCookieSettingsBtn) {
      openCookieSettingsBtn.addEventListener("click", () => {
        const cookieBanner = document.getElementById("cookieBanner");
        if (cookieBanner) {
          cookieBanner.hidden = false;
        }
      });
    }

    // Legal / GDPR / Accessibility Modal
    const legalModal = document.getElementById("legalModal");
    document.querySelectorAll("[data-open-legal-modal]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        if (legalModal) {
          legalModal.hidden = false;
          const sectionId = btn.getAttribute("data-open-legal-modal");
          if (sectionId) {
            const targetEl = document.getElementById(sectionId);
            if (targetEl) {
              setTimeout(() => targetEl.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
            }
          }
        }
      });
    });

    document.querySelectorAll("[data-close-legal-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (legalModal) legalModal.hidden = true;
      });
    });

    // Keyboard Shortcuts (Escape to close modals, Ctrl+Shift+A for Admin Login)
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeProjectModal();
        closeDownloadModal();
        closeAdminLoginModal();
        if (dataModal) dataModal.hidden = true;
        if (legalModal) legalModal.hidden = true;
        if (a11yPanel) {
          a11yPanel.hidden = true;
          if (a11yMenuBtn) a11yMenuBtn.setAttribute("aria-expanded", "false");
        }
      }
      if (e.ctrlKey && e.shiftKey && (e.key === "A" || e.key === "a")) {
        e.preventDefault();
        openAdminLoginModal();
      }
    });

    // Check URL hash #admin to open login modal
    if (window.location.hash === "#admin") {
      openAdminLoginModal();
    }
    window.addEventListener("hashchange", () => {
      if (window.location.hash === "#admin") {
        openAdminLoginModal();
      }
    });
  }

  // Initialize on DOMContentLoaded
  document.addEventListener("DOMContentLoaded", () => {
    loadA11yPrefs();
    initGoogleAnalytics();
    bindEvents();
    syncAdminVisibility();
    applyLanguage(state.lang);
    loadProjects();
  });
})();
