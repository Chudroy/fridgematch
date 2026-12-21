/* FridgeMatch Architecture Guide — Shared Vanilla JS (Steppers, Q&A Toggles, Copy) */
(function () {
  "use strict";

  function initSteppers() {
    document.querySelectorAll("[data-stepper]").forEach((stepper) => {
      const pills = Array.from(stepper.querySelectorAll(".step-pill"));
      const panels = Array.from(stepper.querySelectorAll(".step-panel"));
      const prevBtn = stepper.querySelector("[data-step-prev]");
      const nextBtn = stepper.querySelector("[data-step-next]");
      const counter = stepper.querySelector("[data-step-counter]");

      if (panels.length === 0) return;
      let current = 0;

      function render(index) {
        current = Math.max(0, Math.min(index, panels.length - 1));
        pills.forEach((p, i) => p.classList.toggle("active", i === current));
        panels.forEach((p, i) => p.classList.toggle("active", i === current));
        if (prevBtn) prevBtn.disabled = current === 0;
        if (nextBtn) nextBtn.disabled = current === panels.length - 1;
        if (counter) counter.textContent = "Step " + (current + 1) + " of " + panels.length;
      }

      pills.forEach((pill, idx) => {
        pill.addEventListener("click", () => render(idx));
      });

      if (prevBtn) prevBtn.addEventListener("click", () => render(current - 1));
      if (nextBtn) nextBtn.addEventListener("click", () => render(current + 1));

      render(0);
    });
  }

  function initAccordions() {
    const cards = Array.from(document.querySelectorAll(".qa-card"));
    if (cards.length === 0) return;

    cards.forEach((card) => {
      const btn = card.querySelector(".qa-card-q");
      const chev = card.querySelector(".qa-card-chevron");
      if (!btn) return;
      btn.addEventListener("click", () => {
        const isOpen = card.classList.toggle("open");
        if (chev) chev.textContent = isOpen ? "HIDE" : "SHOW";
      });
    });

    const expandAll = document.getElementById("expand-all-btn");
    const collapseAll = document.getElementById("collapse-all-btn");

    if (expandAll) {
      expandAll.addEventListener("click", () => {
        cards.forEach((c) => {
          c.classList.add("open");
          const chev = c.querySelector(".qa-card-chevron");
          if (chev) chev.textContent = "HIDE";
        });
      });
    }

    if (collapseAll) {
      collapseAll.addEventListener("click", () => {
        cards.forEach((c) => {
          c.classList.remove("open");
          const chev = c.querySelector(".qa-card-chevron");
          if (chev) chev.textContent = "SHOW";
        });
      });
    }

    document.querySelectorAll("[data-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cat = btn.getAttribute("data-filter");
        document.querySelectorAll("[data-filter]").forEach((b) =>
          b.classList.toggle("active", b === btn)
        );
        cards.forEach((card) => {
          const cardCat = card.getAttribute("data-category");
          card.style.display = cat === "all" || cardCat === cat ? "" : "none";
        });
      });
    });
  }

  function initCopyButtons() {
    document.querySelectorAll(".copy-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const block = btn.closest(".code-block");
        const pre = block ? block.querySelector("pre") : null;
        if (!pre) return;
        const text = pre.innerText;
        try {
          await navigator.clipboard.writeText(text);
          const orig = btn.textContent;
          btn.textContent = "Copied!";
          setTimeout(() => {
            btn.textContent = orig;
          }, 1500);
        } catch {
          btn.textContent = "Select & Copy";
        }
      });
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    initSteppers();
    initAccordions();
    initCopyButtons();
  });
})();
