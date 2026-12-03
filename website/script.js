(() => {
  const copyBtn = document.getElementById("copyCmdBtn");
  const cmdEl = document.getElementById("installCmd");

  if (copyBtn && cmdEl) {
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(cmdEl.textContent || "");
        copyBtn.textContent = "Đã chép";
        window.setTimeout(() => {
          copyBtn.textContent = "Sao chép";
        }, 2000);
      } catch {
        copyBtn.textContent = "Lỗi chép";
      }
    });
  }

  fetch("/latest.json")
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (!data) return;
      const versionEl = document.getElementById("appVersion");
      if (versionEl && data.tag_name) {
        versionEl.textContent = data.tag_name;
      }
      const dmg = Array.isArray(data.assets)
        ? data.assets.find((a) => a.name && a.name.endsWith(".dmg"))
        : null;
      const zip = Array.isArray(data.assets)
        ? data.assets.find((a) => a.name && a.name.endsWith(".zip"))
        : null;

      if (dmg && dmg.browser_download_url) {
        document.querySelectorAll("[data-download-dmg]").forEach((el) => {
          el.setAttribute("href", dmg.browser_download_url);
        });
      }
      if (zip && zip.browser_download_url) {
        document.querySelectorAll("[data-download-zip]").forEach((el) => {
          el.setAttribute("href", zip.browser_download_url);
        });
      }
    })
    .catch(() => {
      // Keep fallback links rendered in HTML
    });
})();
