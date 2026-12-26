// Filter instan Lini -> Jenis (accordion buka/tutup terpisah), pencarian, paginasi 24/halaman, dan sinkron URL untuk /katalog/.
(function () {
  var app = document.querySelector("[data-katalog-app]");
  var grid = document.querySelector("[data-katalog-grid]");
  if (!grid) return;
  var scope = app || document;

  var PER_HALAMAN = 24;
  var input = scope.querySelector("[data-katalog-cari]");
  var info = scope.querySelector("[data-katalog-info]");
  var toolbar = scope.querySelector("[data-katalog-toolbar]");
  var aktifLabel = scope.querySelector("[data-katalog-aktif]");
  var resetBtn = scope.querySelector("[data-katalog-reset]");
  var resetKosongBtn = scope.querySelector("[data-katalog-reset-kosong]");
  var paginasi = scope.querySelector("[data-katalog-paginasi]");
  var kosong = scope.querySelector("[data-katalog-kosong]");
  var toggleBtn = scope.querySelector("[data-katalog-toggle]");
  var panel = scope.querySelector("[data-katalog-panel]");
  var badge = scope.querySelector("[data-katalog-badge]");
  var accordionBtns = Array.prototype.slice.call(scope.querySelectorAll("[data-accordion-toggle]"));
  var filterBtns = Array.prototype.slice.call(scope.querySelectorAll("[data-filter-lini]"));

  var semuaItem = Array.prototype.slice.call(grid.querySelectorAll(".katalog-item"));
  var metaItem = semuaItem.map(function (el, idx) {
    var h3 = el.querySelector("h3");
    var spek = el.querySelector(".badge-mono");
    var judul = (h3 ? h3.textContent : "").toLowerCase();
    var spekTeks = (spek ? spek.textContent : "").toLowerCase();
    // Abaikan badge nama lini ("Grosir Botol") agar cari "botol" tidak memunculkan toples/zipper bag.
    return {
      el: el,
      idx: idx,
      lini: el.getAttribute("data-item-lini") || "",
      jenis: el.getAttribute("data-item-jenis") || "",
      judul: judul,
      spek: spekTeks
    };
  });

  var labelLiniMap = {};
  accordionBtns.forEach(function (btn) {
    var slug = btn.getAttribute("data-accordion-toggle") || "";
    var span = btn.querySelector(".kt-lini-label");
    labelLiniMap[slug] = span ? span.textContent.trim() : slug;
  });

  var labelMap = {};
  filterBtns.forEach(function (btn) {
    var k = btn.getAttribute("data-filter-lini") + "|" + btn.getAttribute("data-filter-jenis");
    var span = btn.querySelector("span");
    labelMap[k] = span ? span.textContent.trim() : "";
  });

  var params = new URLSearchParams(location.search);
  var state = {
    lini: params.get("lini") || "",
    jenis: params.get("jenis") || "",
    q: (params.get("q") || "").trim(),
    hal: Math.max(1, parseInt(params.get("hal") || "1", 10) || 1)
  };
  // Status buka/tutup accordion terpisah dari filter aktif: klik header murni buka/tutup.
  var openLini = state.lini || "";
  if (input && state.q) input.value = state.q;

  function perbaruiUrl() {
    var p = new URLSearchParams();
    if (state.lini) p.set("lini", state.lini);
    if (state.jenis) p.set("jenis", state.jenis);
    if (state.q) p.set("q", state.q);
    if (state.hal > 1) p.set("hal", String(state.hal));
    var qs = p.toString();
    history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
  }

  function tutupPanelMobile() {
    if (!panel || !toggleBtn) return;
    panel.classList.remove("buka");
    toggleBtn.setAttribute("aria-expanded", "false");
  }

  function perbaruiSidebar() {
    var groups = scope.querySelectorAll("[data-kt-group]");
    groups.forEach(function (g) {
      var slug = g.getAttribute("data-kt-group") || "";
      var terbuka = slug === openLini;
      g.classList.toggle("terbuka", terbuka);
      var liniBtn = g.querySelector("[data-accordion-toggle]");
      if (liniBtn) liniBtn.setAttribute("aria-expanded", String(terbuka));
      // Tandai header Lini dengan garis kuning saat salah satu filternya aktif
      if (liniBtn) liniBtn.classList.toggle("memiliki-aktif", slug === state.lini);
    });

    filterBtns.forEach(function (btn) {
      var l = btn.getAttribute("data-filter-lini") || "";
      var j = btn.getAttribute("data-filter-jenis") || "";
      var cocok = l === state.lini && j === state.jenis;
      btn.classList.toggle("aktif", cocok);
      if (cocok) btn.setAttribute("aria-current", "true");
      else btn.removeAttribute("aria-current");
    });

    if (badge) {
      var aktif = !!(state.lini || state.jenis);
      badge.hidden = !aktif;
      badge.textContent = !aktif
        ? ""
        : state.jenis
          ? (labelMap[state.lini + "|" + state.jenis] || "Aktif")
          : (labelLiniMap[state.lini] || "Aktif");
    }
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

  function buatEllipsis() {
    var span = document.createElement("span");
    span.className = "pag-ellipsis";
    span.textContent = "…";
    span.setAttribute("aria-hidden", "true");
    return span;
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

    angka.forEach(function (item) {
      if (item === "...") paginasi.appendChild(buatEllipsis());
      else paginasi.appendChild(buatTombol(String(item), item, item === state.hal, false, "Halaman " + item));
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
    var cocokSpek = [];
    for (var i = 0; i < metaItem.length; i++) {
      var it = metaItem[i];
      if (state.lini && it.lini !== state.lini) continue;
      if (state.jenis && it.jenis !== state.jenis) continue;
      if (!q) {
        cocokJudul.push(it);
      } else if (it.judul.indexOf(q) !== -1) {
        cocokJudul.push(it);
      } else if (it.spek.indexOf(q) !== -1) {
        cocokSpek.push(it);
      }
    }
    var sortir = function (arr) {
      return arr.slice().sort(function (a, b) { return a.idx - b.idx; });
    };
    var cocok = sortir(cocokJudul).concat(sortir(cocokSpek)).map(function (x) { return x.el; });

    var total = cocok.length;
    var totalHal = Math.max(1, Math.ceil(total / PER_HALAMAN));
    if (state.hal > totalHal) state.hal = totalHal;

    var mulai = (state.hal - 1) * PER_HALAMAN;
    var akhir = Math.min(mulai + PER_HALAMAN, total);
    var tampilSet = new Set(cocok.slice(mulai, akhir));

    for (var j = 0; j < semuaItem.length; j++) {
      semuaItem[j].hidden = !tampilSet.has(semuaItem[j]);
    }
    // Urutkan agar hasil yang cocok di judul tampil lebih dulu
    cocok.slice(mulai, akhir).forEach(function (el) { grid.appendChild(el); });

    // Transisi halus saat hasil berubah agar aksi pencarian/filter terasa responsif
    grid.classList.remove("hasil-berubah");
    void grid.offsetWidth;
    grid.classList.add("hasil-berubah");

    if (info) {
      var teksInfo = total === 0 ? "0 produk"
        : total <= PER_HALAMAN ? total + " produk"
        : "Menampilkan " + (mulai + 1) + "–" + akhir + " dari " + total + " produk";
      if (info.textContent !== teksInfo) {
        info.textContent = teksInfo;
        info.classList.remove("info-berubah");
        void info.offsetWidth;
        info.classList.add("info-berubah");
      }
    }

    var jmlChip = 0;
    if (aktifLabel) {
      aktifLabel.innerHTML = "";
      function tambahChip(teks, ariaLabel, onHapus) {
        jmlChip++;
        var chip = document.createElement("span");
        chip.className = "katalog-aktif-label";
        var t = document.createElement("span");
        t.textContent = teks;
        var x = document.createElement("button");
        x.type = "button";
        x.className = "katalog-chip-x";
        x.setAttribute("aria-label", ariaLabel);
        x.textContent = "×";
        x.addEventListener("click", onHapus);
        chip.appendChild(t);
        chip.appendChild(x);
        aktifLabel.appendChild(chip);
      }

      if (state.jenis) {
        tambahChip(
          (labelLiniMap[state.lini] || "") + " › " + (labelMap[state.lini + "|" + state.jenis] || ""),
          "Hapus filter kategori",
          function () { state.lini = ""; state.jenis = ""; state.hal = 1; openLini = ""; render(false); }
        );
      } else if (state.lini) {
        tambahChip(
          labelLiniMap[state.lini] || state.lini,
          "Hapus filter lini",
          function () { state.lini = ""; state.jenis = ""; state.hal = 1; openLini = ""; render(false); }
        );
      }

      if (state.q) {
        tambahChip(
          "\"" + state.q + "\"",
          "Hapus kata kunci pencarian",
          function () { state.q = ""; state.hal = 1; if (input) input.value = ""; render(false); }
        );
      }
    }

    if (toolbar) toolbar.hidden = jmlChip === 0;
    if (resetBtn) resetBtn.hidden = jmlChip < 2;

    if (kosong) kosong.hidden = total > 0;

    perbaruiSidebar();
    renderPaginasi(totalHal);
    perbaruiUrl();

    if (scrollKeAtas) {
      (app || grid).scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function resetSemua() {
    state.lini = "";
    state.jenis = "";
    state.q = "";
    state.hal = 1;
    openLini = "";
    if (input) input.value = "";
    tutupPanelMobile();
    render(false);
  }

  // Klik header Lini: murni buka/tutup accordion
  accordionBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      var slug = btn.getAttribute("data-accordion-toggle") || "";
      openLini = openLini === slug ? "" : slug;
      perbaruiSidebar();
    });
  });

  // Klik item filter ("Semua Produk", "Semua <Lini>", atau "<Jenis>")
  filterBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      state.lini = btn.getAttribute("data-filter-lini") || "";
      state.jenis = btn.getAttribute("data-filter-jenis") || "";
      state.hal = 1;
      openLini = state.lini;
      tutupPanelMobile();
      render(true);
    });
  });

  if (input) {
    input.addEventListener("input", function () {
      state.q = input.value.trim();
      state.hal = 1;
      render(false);
    });
  }

  if (toggleBtn && panel) {
    toggleBtn.addEventListener("click", function () {
      var buka = panel.classList.toggle("buka");
      toggleBtn.setAttribute("aria-expanded", String(buka));
    });
  }

  if (resetBtn) resetBtn.addEventListener("click", resetSemua);
  if (resetKosongBtn) resetKosongBtn.addEventListener("click", resetSemua);

  render(false);
})();
