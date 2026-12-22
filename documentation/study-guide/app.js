/* FridgeMatch Study Guide — Shared Vanilla JS (Progress, Steppers, Flashcards, Copy) */
(function () {
  "use strict";

  const STORAGE_KEY = "fridgematch_study_progress_v1";

  // Canonical list of all mastery checkpoints across the 5 pages
  const ALL_CHECKS = [
    "idx-postgres-map",
    "idx-mock-mode",
    "search-tracer",
    "search-anti-hallucination",
    "stripe-two-part",
    "stripe-three-guards",
    "auth-sessions",
    "auth-demo-saved",
    "def-flashcards",
    "def-labs",
  ];

  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveProgress(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors in restricted file:// contexts
    }
  }

  function updateProgressUI(state) {
    const doneCount = ALL_CHECKS.filter((id) => Boolean(state[id])).length;
    const pct = Math.round((doneCount / ALL_CHECKS.length) * 100);

    const fill = document.getElementById("global-progress-fill");
    const label = document.getElementById("global-progress-label");
    if (fill) fill.style.width = pct + "%";
    if (label) label.textContent = doneCount + "/" + ALL_CHECKS.length + " (" + pct + "%)";

    document.querySelectorAll(".check-toggle").forEach((el) => {
      const id = el.getAttribute("data-check-id");
      const input = el.querySelector("input[type='checkbox']");
      const checked = Boolean(state[id]);
      if (input) input.checked = checked;
      el.classList.toggle("done", checked);
    });
  }

  function initCheckpoints() {
    let state = loadProgress();
    updateProgressUI(state);

    document.querySelectorAll(".check-toggle").forEach((el) => {
      const id = el.getAttribute("data-check-id");
      const input = el.querySelector("input[type='checkbox']");
      if (!id || !input) return;

      input.addEventListener("change", () => {
        state = loadProgress();
        state[id] = input.checked;
        saveProgress(state);
        updateProgressUI(state);
      });
    });

    const resetBtn = document.getElementById("reset-progress-btn");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        if (confirm("Reset all study guide progress checkboxes?")) {
          state = {};
          saveProgress(state);
          updateProgressUI(state);
        }
      });
    }
  }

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

  function initFlashcards() {
    const cards = Array.from(document.querySelectorAll(".flashcard"));
    if (cards.length === 0) return;

    cards.forEach((card) => {
      const btn = card.querySelector(".flashcard-q");
      const chev = card.querySelector(".flashcard-chevron");
      if (!btn) return;
      btn.addEventListener("click", () => {
        const isOpen = card.classList.toggle("open");
        if (chev) chev.textContent = isOpen ? "HIDE" : "REVEAL";
      });
    });

    const expandAll = document.getElementById("expand-all-btn");
    const collapseAll = document.getElementById("collapse-all-btn");

    if (expandAll) {
      expandAll.addEventListener("click", () => {
        cards.forEach((c) => {
          c.classList.add("open");
          const chev = c.querySelector(".flashcard-chevron");
          if (chev) chev.textContent = "HIDE";
        });
      });
    }

    if (collapseAll) {
      collapseAll.addEventListener("click", () => {
        cards.forEach((c) => {
          c.classList.remove("open");
          const chev = c.querySelector(".flashcard-chevron");
          if (chev) chev.textContent = "REVEAL";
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
    initCheckpoints();
    initSteppers();
    initFlashcards();
    initCopyButtons();
  });
})();
