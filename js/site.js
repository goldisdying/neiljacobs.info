(function () {
  var year = String(new Date().getFullYear());
  document.querySelectorAll("[data-year]").forEach(function (el) {
    el.textContent = year;
  });

  var toggle = document.getElementById("navToggle");
  var links = document.getElementById("navLinks");
  if (toggle && links) {
    toggle.addEventListener("click", function () {
      var open = links.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
    links.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () {
        links.classList.remove("open");
        toggle.setAttribute("aria-expanded", "false");
      });
    });
  }

  document.querySelectorAll("[data-youtube]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var id = btn.getAttribute("data-youtube");
      var title = btn.getAttribute("data-title") || "Talk video";
      var iframe = document.createElement("iframe");
      iframe.src = "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1";
      iframe.title = title;
      iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture";
      iframe.allowFullscreen = true;
      iframe.loading = "lazy";
      btn.replaceWith(iframe);
    });
  });

  var form = document.getElementById("contactForm");
  if (!form) return;
  var status = document.getElementById("formStatus");
  var button = form.querySelector('button[type="submit"]');

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    status.textContent = "";
    status.className = "form-status";
    button.disabled = true;
    button.textContent = "Sending…";

    var payload = {
      name: form.name.value.trim(),
      email: form.email.value.trim(),
      inquiry: form.inquiry.value,
      message: form.message.value.trim(),
      newsletter: form.newsletter.checked,
      company_website: form.company_website.value
    };

    try {
      var res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload)
      });
      var data = {};
      try { data = await res.json(); } catch (e) { data = {}; }

      if (res.ok && data.ok) {
        status.textContent = "Message sent. Neil will get back to you.";
        status.className = "form-status ok";
        form.reset();
      } else if (data.code === "not_configured") {
        status.innerHTML = 'The form is not connected yet. Message <a href="https://x.com/NeilJacobs">@NeilJacobs</a> on X.';
        status.className = "form-status err";
      } else {
        status.textContent = data.error || "Something went wrong. Try again, or reach out on X.";
        status.className = "form-status err";
      }
    } catch (err) {
      status.innerHTML = 'Could not send. Message <a href="https://x.com/NeilJacobs">@NeilJacobs</a> on X.';
      status.className = "form-status err";
    }

    button.disabled = false;
    button.textContent = "Send message";
  });
})();
