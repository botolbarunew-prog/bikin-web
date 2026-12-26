// Filter topik 1 baris, pencarian, dan paginasi 12 artikel/halaman untuk /artikel/.
(function () {
  var app = document.querySelector("[data-artikel-app]");
  var grid = document.querySelector("[data-artikel-grid]");
  if (!app || !grid) return;

  var PER_HALAMAN = 12;
  var input = app.querySelector("[data-artikel-cari]");
  var info = app.querySelector("[data-artikel-info]");
  var tabs = Array.prototype.slice.call(app.querySelectorAll("[data-artikel-lini]"));
  var toolbar = app.querySelector("[data-artikel-toolbar]");
  var aktifLabel = app.querySelector("[data-artikel-aktif]");
  var resetBarBtn = app.querySelector("[data-artikel-reset-bar]");
  var kosong = app.querySelector("[data-artikel-kosong]");
  var resetBtn = app.querySelector("[data-artikel-reset]");
  var paginasi = app.querySelector("[data-artikel-paginasi]");

  var items = Array.prototype.slice.call(grid.querySelectorAll(".artikel-item")).map(function (el) {
    var h3 = el.querySelector("h3");
    var p = el.querySelector("p");
    return {
      el: el,
      lini: el.getAttribute("data-item-lini") || "__umum",
      judul: (h3 ? h3.textContent : "").toLowerCase(),
      ringkasan: (p ? p.textContent : "").toLowerCase()
    };
  });

  var params = new URLSearchParams(location.search);
  var state = {
    lini: params.get("lini") || "",
    q: (params.get("q") || "").trim(),
    hal: Math.max(1, parseInt(params.get("hal") || "1", 10) || 1)
  };
  if (input && state.q) input.value = state.q;

  function perbaruiUrl() {
    var p = new URLSearchParams();
    if (state.lini) p.set("lini", state.lini);
    if (state.q) p.set("q", state.q);
    if (state.hal > 1) p.set("hal", String(state.hal));
    var qs = p.toString();
    history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
  }

  function buatTombol(label, halTujuan, aktif, nonaktif, ariaLabel) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pag-btn";
    btn.textContent = label;
    if (ariaLabel) btn.setAttribute("aria-label", ariaLabel);
    if (aktif) {
      btn.setAttribute("aria-current", "page");
      btn.classList.add("aktif");
    }
    btn.disabled = !!nonaktif;
    if (!nonaktif && !aktif) {
      btn.addEventListener("click", function () {
        state.hal = halTujuan;
        render(true);
      });
    }
    return btn;
  }

  var mqSempit = window.matchMedia ? window.matchMedia("(max-width: 560px)") : null;
  var totalHalTerakhir = 1;

  function renderPaginasi(totalHal) {
    if (!paginasi) return;
    totalHalTerakhir = totalHal;
    paginasi.innerHTML = "";
    if (totalHal <= 1) {
      paginasi.hidden = true;
      return;
    }
    paginasi.hidden = false;
    paginasi.appendChild(buatTombol("‹", state.hal - 1, false, state.hal <= 1, "Halaman sebelumnya"));

    // Aturan global responsif: layar sempit (<=560px) pakai batas <=5 halaman & elipsis ringkas agar tetap 1 baris.
    var sempit = mqSempit ? mqSempit.matches : window.innerWidth <= 560;
    var angka = [];
    if (sempit) {
      if (totalHal <= 5) {
        for (var m = 1; m <= totalHal; m++) angka.push(m);
      } else if (state.hal <= 2) {
        angka = [1, 2, "...", totalHal];
      } else if (state.hal >= totalHal - 1) {
        angka = [1, "...", totalHal - 1, totalHal];
      } else {
        angka = [1, "...", state.hal, "...", totalHal];
      }
    } else if (totalHal <= 7) {
      for (var i = 1; i <= totalHal; i++) angka.push(i);
    } else {
      angka.push(1);
      var kiri = Math.max(2, state.hal - 1);
      var kanan = Math.min(totalHal - 1, state.hal + 1);
      if (state.hal <= 3) { kiri = 2; kanan = 4; }
      if (state.hal >= totalHal - 2) { kiri = totalHal - 3; kanan = totalHal - 1; }
      if (kiri > 2) angka.push("...");
      for (var j = kiri; j <= kanan; j++) angka.push(j);
      if (kanan < totalHal - 1) angka.push("...");
      angka.push(totalHal);
    }
    angka.forEach(function (it) {
      if (it === "...") {
        var s = document.createElement("span");
        s.className = "pag-ellipsis";
        s.textContent = "…";
        s.setAttribute("aria-hidden", "true");
        paginasi.appendChild(s);
      } else {
        paginasi.appendChild(buatTombol(String(it), it, it === state.hal, false, "Halaman " + it));
      }
    });
    paginasi.appendChild(buatTombol("›", state.hal + 1, false, state.hal >= totalHal, "Halaman berikutnya"));
  }

  if (mqSempit) {
    var onSempitChange = function () { renderPaginasi(totalHalTerakhir); };
    if (mqSempit.addEventListener) mqSempit.addEventListener("change", onSempitChange);
    else if (mqSempit.addListener) mqSempit.addListener(onSempitChange);
  }

  function render(scrollKeAtas) {
    var q = state.q.toLowerCase();
    var cocokJudul = [];
    var cocokRingkasan = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (state.lini && it.lini !== state.lini) continue;
      if (!q) {
        cocokJudul.push(it.el);
      } else if (it.judul.indexOf(q) !== -1) {
        cocokJudul.push(it.el);
      } else if (it.ringkasan.indexOf(q) !== -1) {
        cocokRingkasan.push(it.el);
      }
    }
    var cocok = cocokJudul.concat(cocokRingkasan);

    var total = cocok.length;
    var totalHal = Math.max(1, Math.ceil(total / PER_HALAMAN));
    if (state.hal > totalHal) state.hal = totalHal;
    var mulai = (state.hal - 1) * PER_HALAMAN;
    var akhir = Math.min(mulai + PER_HALAMAN, total);
    var tampilSet = new Set(cocok.slice(mulai, akhir));

    for (var j = 0; j < items.length; j++) {
      items[j].el.hidden = !tampilSet.has(items[j].el);
    }
    cocok.slice(mulai, akhir).forEach(function (el) { grid.appendChild(el); });

    grid.classList.remove("hasil-berubah");
    void grid.offsetWidth;
    grid.classList.add("hasil-berubah");

    tabs.forEach(function (t) {
      var aktif = (t.getAttribute("data-artikel-lini") || "") === state.lini;
      t.classList.toggle("aktif", aktif);
      if (aktif) t.setAttribute("aria-pressed", "true");
      else t.setAttribute("aria-pressed", "false");
    });

    if (toolbar) toolbar.hidden = !q;
    if (aktifLabel) {
      aktifLabel.innerHTML = "";
      if (q) {
        var sp = document.createElement("span");
        sp.textContent = total + " hasil untuk \"" + state.q + "\"";
        var x = document.createElement("button");
        x.type = "button";
        x.className = "katalog-chip-x";
        x.setAttribute("aria-label", "Hapus pencarian");
        x.textContent = "×";
        x.addEventListener("click", resetSemua);
        aktifLabel.appendChild(sp);
        aktifLabel.appendChild(x);
      }
    }

    if (info) {
      var teksInfo = total === 0 ? "0 artikel"
        : total <= PER_HALAMAN ? total + " artikel"
        : "Menampilkan " + (mulai + 1) + "–" + akhir + " dari " + total + " artikel";
      if (info.textContent !== teksInfo) {
        info.textContent = teksInfo;
        info.classList.remove("info-berubah");
        void info.offsetWidth;
        info.classList.add("info-berubah");
      }
    }
    if (kosong) kosong.hidden = total > 0;
    renderPaginasi(totalHal);
    perbaruiUrl();

    if (scrollKeAtas) app.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function resetSemua() {
    state.lini = "";
    state.q = "";
    state.hal = 1;
    if (input) input.value = "";
    render(false);
  }

  tabs.forEach(function (t) {
    t.addEventListener("click", function () {
      state.lini = t.getAttribute("data-artikel-lini") || "";
      state.hal = 1;
      render(false);
    });
  });

  if (input) {
    input.addEventListener("input", function () {
      state.q = input.value.trim();
      state.hal = 1;
      render(false);
    });
  }

  if (resetBtn) resetBtn.addEventListener("click", resetSemua);
  if (resetBarBtn) resetBarBtn.addEventListener("click", resetSemua);

  render(false);
})();
