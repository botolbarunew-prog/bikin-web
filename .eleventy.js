module.exports = function (eleventyConfig) {
  // Aset statis: CSS, gambar, dan konfigurasi admin
  eleventyConfig.addPassthroughCopy("src/assets");
  eleventyConfig.addPassthroughCopy("src/admin/config.yml");
  eleventyConfig.addPassthroughCopy("src/admin/admin.css");
  eleventyConfig.addPassthroughCopy("src/admin/preview.css");
  eleventyConfig.addPassthroughCopy({"src/_redirects": "_redirects"});
  eleventyConfig.addPassthroughCopy({"src/_headers": "_headers"});

  // Mode lokal (hanya saat "npm run dev" / serve):
  // 1) Membuat config.local.yml untuk admin Decap CMS lewat decap-server (mendukung akses LAN 1 WiFi).
  // 2) Membuat halaman cetak PDF katalog Gizi Prima lengkap dengan harga dari harga-gizi-prima.json.
  // Semua file ini tidak pernah ikut ke "npm run build" maupun situs live Cloudflare Pages.
  eleventyConfig.on("eleventy.after", ({ dir }) => {
    if (process.env.ELEVENTY_RUN_MODE !== "serve") return;
    const fs = require("fs");
    const path = require("path");
    const os = require("os");

    // 1) Deteksi IP LAN IPv4 PC ini untuk config.local.yml
    const cariIpLan = () => {
      const semua = [];
      const interfaces = os.networkInterfaces();
      for (const [nama, list] of Object.entries(interfaces)) {
        for (const info of list || []) {
          if (info.family !== "IPv4" || info.internal) continue;
          const isPrivat = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(info.address);
          if (!isPrivat) continue;
          const skor = /wi-?fi|wlan|ethernet/i.test(nama) ? 0 : 1;
          semua.push({ ip: info.address, skor });
        }
      }
      semua.sort((a, b) => a.skor - b.skor);
      return semua[0]?.ip || null;
    };

    const ipLan = cariIpLan();
    const backendLokal = ipLan
      ? `local_backend:\n  url: http://${ipLan}:8082/api/v1\n  allowed_hosts: ['${ipLan}', 'localhost', '127.0.0.1']\n`
      : "local_backend: true\n";

    const asli = fs.readFileSync("src/admin/config.yml", "utf8");
    const tanpaLokal = asli.replace(/local_backend:\n {2}url: [^\n]*\n\n?/, "");
    const lokal = tanpaLokal.replace(
      /backend:\n {2}name: turbo-github\n {2}turbo_site_id: [^\n]*\n {2}branch: main\n/,
      `${backendLokal}backend:\n  name: github\n  repo: lokal/bikin-web\n  branch: main\n`
    );
    const koleksiHargaLokal = `
  - name: harga_gizi_prima_lokal
    label: "Harga Gizi Prima (Lokal)"
    files:
      - name: harga_gizi_prima
        label: "Daftar Harga Gizi Prima"
        file: "harga-gizi-prima.json"
        fields:
          - {label: "Periode", name: periode, widget: string}
          - {label: "Catatan bawah PDF", name: catatan, widget: text}
          - label: "Daftar Harga Produk"
            name: daftar
            widget: list
            label_singular: "Harga produk"
            summary: "{{fields.produk}} - {{fields.harga}}"
            fields:
              - {label: "Produk", name: produk, widget: relation, collection: produk, search_fields: [title], value_field: slug, display_fields: [title]}
              - {label: "Harga / Keterangan", name: harga, widget: string}
`;
    fs.mkdirSync(path.join(dir.output, "admin"), { recursive: true });
    fs.writeFileSync(path.join(dir.output, "admin", "config.local.yml"), lokal.trimEnd() + "\n" + koleksiHargaLokal);

    // 2) Generate halaman cetak PDF Katalog Gizi Prima (lokal saja, tidak ikut deploy)
    const fileHarga = path.resolve("harga-gizi-prima.json");
    if (!fs.existsSync(fileHarga)) return;

    const dataHarga = JSON.parse(fs.readFileSync(fileHarga, "utf8"));
    const site = JSON.parse(fs.readFileSync("src/_data/site.json", "utf8"));
    const esc = (s = "") =>
      String(s)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

    const bacaFrontmatter = (filePath) => {
      const isi = fs.readFileSync(filePath, "utf8");
      const m = isi.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      if (!m) return {};
      const out = {};
      for (const baris of m[1].split(/\r?\n/)) {
        const kv = baris.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
        if (!kv) continue;
        out[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, "");
      }
      return out;
    };

    const dirJenis = path.resolve("src/jenis");
    const daftarJenis = fs
      .readdirSync(dirJenis)
      .filter((f) => f.endsWith(".md"))
      .map((f) => {
        const fm = bacaFrontmatter(path.join(dirJenis, f));
        return {
          slug: fm.slug || f.replace(/\.md$/, ""),
          title: fm.title || f.replace(/\.md$/, ""),
          lini: fm.lini || "",
          urutan: Number(fm.urutan || 999),
        };
      })
      .filter((j) => j.lini === "gizi-prima")
      .sort((a, b) => a.urutan - b.urutan);

    const dirProduk = path.resolve("src/produk");
    const semuaProduk = fs
      .readdirSync(dirProduk)
      .filter((f) => f.endsWith(".md"))
      .map((f) => {
        const fm = bacaFrontmatter(path.join(dirProduk, f));
        return {
          slug: fm.slug || f.replace(/\.md$/, ""),
          title: fm.title || f.replace(/\.md$/, ""),
          lini: fm.lini || "",
          jenis: fm.jenis || "",
          satuan: fm.satuan || "",
          foto: fm.foto || "",
        };
      })
      .filter((p) => p.lini === "gizi-prima")
      .sort((a, b) => a.title.localeCompare(b.title, "id"));

    // Salin gambar fallback lokal (tidak pernah ikut ke build produksi / situs publik)
    const dirGambarLokal = path.resolve("_lokal-gizi-prima");
    const outCetak = path.join(dir.output, "cetak-gizi-prima");
    const outGambarCetak = path.join(outCetak, "gambar");
    const petaFallbackJenis = {};
    if (fs.existsSync(dirGambarLokal)) {
      fs.mkdirSync(outGambarCetak, { recursive: true });
      for (const file of fs.readdirSync(dirGambarLokal)) {
        if (!/\.(png|jpe?g|webp)$/i.test(file)) continue;
        const srcImg = path.join(dirGambarLokal, file);
        const dstImg = path.join(outGambarCetak, file);
        const perluSalin = !fs.existsSync(dstImg) || fs.statSync(srcImg).size !== fs.statSync(dstImg).size;
        if (perluSalin) {
          try { fs.copyFileSync(srcImg, dstImg); } catch {}
        }
        const base = file.replace(/\.(png|jpe?g|webp)$/i, "");
        if (!/^logo-/i.test(base)) {
          petaFallbackJenis[base] = `/cetak-gizi-prima/gambar/${file}`;
        }
      }
    }

    const petaHarga = {};
    if (Array.isArray(dataHarga.daftar)) {
      for (const item of dataHarga.daftar) {
        if (item && item.produk) petaHarga[item.produk] = item.harga || "Tanya via WA";
      }
    } else if (dataHarga.harga && typeof dataHarga.harga === "object") {
      Object.assign(petaHarga, dataHarga.harga);
    }

    // Susun produk berurutan per kategori; varian yang dipisah "|" dipecah menjadi kartu tersendiri
    // agar setiap kartu punya 1 harga besar & seragam (lebih mudah dipindai, tetap satu urutan).
    const kategoriData = [];
    for (const j of daftarJenis) {
      const item = semuaProduk.filter((p) => p.jenis === j.slug);
      if (!item.length) continue;
      const expanded = [];
      for (const p of item) {
        const rawHarga = String(petaHarga[p.slug] || "Tanya via WA").trim();
        const bagian = rawHarga.split(/\s*\|\s*/).filter(Boolean);
        if (bagian.length > 1) {
          for (const part of bagian) {
            const m = part.match(/^([^:]+):\s*(.+)$/);
            if (m) {
              expanded.push({
                ...p,
                jenisTitle: j.title,
                title: `${p.title} - ${m[1].trim()}`,
                hargaKartu: m[2].trim(),
              });
            } else {
              expanded.push({ ...p, jenisTitle: j.title, hargaKartu: part.trim() });
            }
          }
        } else {
          expanded.push({ ...p, jenisTitle: j.title, hargaKartu: rawHarga });
        }
      }
      kategoriData.push({ slug: j.slug, title: j.title, items: expanded });
    }

    // Gabungkan kategori yang terlalu sedikit (≤2 item, mis. Susu) ke kategori berikutnya
    // agar tidak ada satu halaman A4 penuh hanya berisi 1 produk.
    const grupHalaman = [];
    for (let i = 0; i < kategoriData.length; i++) {
      const kat = kategoriData[i];
      if (kat.items.length <= 2 && i + 1 < kategoriData.length) {
        const next = kategoriData[i + 1];
        grupHalaman.push({
          title: `${kat.title}, ${next.title}`,
          kategoriSlugs: [kat.slug, next.slug],
          subEntries: [kat, next],
          items: [...kat.items, ...next.items],
        });
        i++;
      } else {
        grupHalaman.push({
          title: kat.title,
          kategoriSlugs: [kat.slug],
          subEntries: [kat],
          items: kat.items,
        });
      }
    }

    // Bagi halaman per grup (max 9 item/halaman, seimbang) agar Daftar Isi akurat &
    // tidak ada halaman sisa yang jomplang (mis. 9+1 diubah jadi 5+5 atau 7+7 rapi).
    const daftarHalaman = [];
    const daftarIsi = [];
    for (const grup of grupHalaman) {
      const startPage = daftarHalaman.length + 2; // Hal. 1 = Cover
      for (const sub of grup.subEntries) {
        daftarIsi.push({
          slug: sub.slug,
          title: sub.title,
          jumlah: sub.items.length,
          halamanMulai: startPage,
          foto: petaFallbackJenis[sub.slug] || "",
        });
      }
      const total = grup.items.length;
      const jmlHal = Math.ceil(total / 9);
      const ukuranDasar = Math.floor(total / jmlHal);
      const sisa = total % jmlHal;
      let offset = 0;
      for (let i = 0; i < jmlHal; i++) {
        const take = ukuranDasar + (i < sisa ? 1 : 0);
        daftarHalaman.push({
          kategoriTitle: grup.title,
          kategoriSlug: grup.kategoriSlugs[0],
          bagianKe: i + 1,
          totalBagian: jmlHal,
          items: grup.items.slice(offset, offset + take),
        });
        offset += take;
      }
    }

    const totalHalaman = daftarHalaman.length + 1; // +1 untuk Cover
    const totalKartu = kategoriData.reduce((acc, k) => acc + k.items.length, 0);

    // Peta layout bento 6-kolom: setiap baris selalu penuh 100%, tidak ada kotak kosong janggal.
    const petaBento = {
      1: [6],
      2: [3, 3],
      3: [6, 3, 3],
      4: [3, 3, 3, 3],
      5: [3, 3, 2, 2, 2],
      6: [2, 2, 2, 2, 2, 2],
      7: [3, 3, 2, 2, 2, 3, 3],
      8: [2, 2, 2, 2, 2, 2, 3, 3],
      9: [2, 2, 2, 2, 2, 2, 2, 2, 2],
    };

    const logoUrl = fs.existsSync(path.join(dirGambarLokal, "logo-putih.png"))
      ? "/cetak-gizi-prima/gambar/logo-putih.png"
      : "/assets/uploads/logo-gizi-prima.png";
    const ikonWa = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 3.1 5.2 2 2 0 0 1 5.1 3h3a2 2 0 0 1 2 1.7l.7 3a2 2 0 0 1-.6 1.8L8.8 11a16 16 0 0 0 6.2 6.2l1.5-1.4a2 2 0 0 1 1.8-.6l3 .7a2 2 0 0 1 1.7 2Z"/></svg>`;
    const ikonLokasi = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>`;

    const footerHtml = `<footer class="footer-brosur">
      <div class="footer-kiri">
        <div class="footer-catatan">${esc(dataHarga.catatan || "Harga dapat berubah sewaktu-waktu")}</div>
      </div>
      <div class="footer-kanan">
        <div class="footer-baris-kontak">
          <span class="footer-ikon">${ikonWa}</span>
          <span class="footer-wa">${esc(site.whatsapp_1.display)}</span>
        </div>
        <div class="footer-baris-kontak">
          <span class="footer-ikon">${ikonLokasi}</span>
          <span class="footer-lokasi">Bumirejo, Kebumen</span>
        </div>
      </div>
    </footer>`;

    // Halaman 1: Cover + Strip Foto Kategori + Daftar Isi
    const stripFotoHtml = daftarIsi
      .map((d) =>
        d.foto
          ? `<div class="cover-foto-item"><img src="${esc(d.foto)}" alt="${esc(d.title)}"></div>`
          : `<div class="cover-foto-item"></div>`
      )
      .join("");
    const tocHtml = daftarIsi
      .map(
        (d, idx) => `<div class="toc-baris">
          <span class="toc-no">0${idx + 1}</span>
          <span class="toc-nama">${esc(d.title)}</span>
          <span class="toc-titik"></span>
          <span class="toc-jml">${d.jumlah} item</span>
          <span class="toc-hal">Hal. ${d.halamanMulai}</span>
        </div>`
      )
      .join("\n");

    const coverHtml = `<section class="halaman cover-halaman">
      <div class="cover-atas">
        <div class="cover-badge-atas">Siap Suplai MBG!</div>
        <img src="${esc(logoUrl)}" alt="Gizi Prima" class="cover-logo">
        <h1 class="cover-judul">KATALOG HARGA</h1>
        <div class="cover-subjudul">GIZI PRIMA</div>
        <div class="cover-periode">Periode ${esc(dataHarga.periode || "-")} · ${totalKartu} Item Pilihan</div>
      </div>
      <div class="cover-bawah">
        <div class="cover-strip">${stripFotoHtml}</div>
        <div class="toc-kartu">
          <div class="toc-judul">Daftar Kategori</div>
          <div class="toc-list">${tocHtml}</div>
        </div>
      </div>
      ${footerHtml}
    </section>`;

    // Halaman 2..N: Isi kategori dengan ritme grid bento adaptif
    const halamanHtml = daftarHalaman
      .map((hal, idxHal) => {
        const noHalaman = idxHal + 2;
        const spans = petaBento[hal.items.length] || hal.items.map(() => 2);
        const jumlahBaris =
          spans.reduce((acc, s) => acc + s, 0) <= 6
            ? 1
            : spans.reduce((acc, s) => acc + s, 0) <= 12
              ? 2
              : 3;

        const kartuHtml = hal.items
          .map((p, idx) => {
            const span = spans[idx] || 2;
            const isLebar = span >= 3;
            const rawHarga = p.hargaKartu || "Tanya via WA";
            const isTanya = /tanya via wa|fluktuatif|by request/i.test(rawHarga);
            const fotoWeb = p.foto && !String(p.foto).includes("/assets/placeholder/") ? p.foto : "";
            const fotoUrl = fotoWeb || petaFallbackJenis[p.jenis] || "";
            const fotoHtml = fotoUrl
              ? `<img src="${esc(fotoUrl)}" alt="${esc(p.title)}" class="foto-produk">`
              : `<div class="foto-kosong"></div>`;
            return `<article class="kartu span-${span}${isLebar ? " kartu-lebar" : ""}${span === 6 ? " kartu-hero" : ""}">
              <div class="kartu-foto">${fotoHtml}</div>
              <div class="kartu-isi">
                <div class="nama-produk">${esc(p.title)}</div>
                <div class="harga-produk${isTanya ? " tanya" : ""}">${esc(rawHarga)}</div>
              </div>
            </article>`;
          })
          .join("\n");

        const labelBagian = hal.totalBagian > 1 ? ` · Bagian ${hal.bagianKe}/${hal.totalBagian}` : "";
        return `<section class="halaman">
          <header class="header-brosur">
            <div class="header-kiri">
              <img src="${esc(logoUrl)}" alt="Gizi Prima" class="logo-emblem">
              <div>
                <div class="judul-brosur">${esc(hal.kategoriTitle)}</div>
                <div class="tagline-brosur">Gizi Prima · Siap Suplai MBG!${esc(labelBagian)}</div>
              </div>
            </div>
            <div class="header-kanan">
              <div class="periode-teks">Periode ${esc(dataHarga.periode || "-")}</div>
              <div class="hal-no">Hal. ${noHalaman} dari ${totalHalaman}</div>
            </div>
          </header>
          <main class="grid-brosur baris-${jumlahBaris}">${kartuHtml}</main>
          ${footerHtml}
        </section>`;
      })
      .join("\n");

    const htmlCetak = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>Katalog Gizi Prima - ${esc(dataHarga.periode || "")}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Oswald:wght@600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
  <style>
    :root {
      --gp-merah: #C8101E;
      --gp-putih: #FFFFFF;
      --gp-kanvas: #F3F6FC;
      --gp-foto-bg: #E8EEF9;
      --gp-garis: #DCE3F0;
      --gp-teks: #18181B;
      --gp-redup: #52525B;
    }
    @page { size: A4; margin: 0; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body {
      font-family: "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif;
      color: var(--gp-teks);
      background: #E5E7EB;
      margin: 0;
      padding: 20px 12px 32px;
    }
    .toolbar {
      max-width: 210mm;
      margin: 0 auto 16px;
      background: var(--gp-merah);
      color: #FFFFFF;
      padding: 12px 16px;
      border-radius: 10px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      font-size: 13px;
    }
    .toolbar-tip { font-size: 11px; color: #FEE2E2; margin-top: 2px; }
    .btn-cetak {
      background: #FFFFFF;
      color: var(--gp-merah);
      border: 0;
      padding: 9px 18px;
      border-radius: 8px;
      font-weight: 700;
      font-size: 13px;
      cursor: pointer;
      white-space: nowrap;
    }
    .btn-cetak:hover { background: #FEF2F2; }

    .halaman {
      width: 210mm;
      height: 297mm;
      margin: 0 auto 20px;
      background: var(--gp-putih);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      box-shadow: 0 4px 20px rgba(24, 24, 27, 0.14);
      page-break-after: always;
      break-after: page;
    }
    .halaman:last-child { page-break-after: auto; break-after: auto; }

    /* ----- Cover Page (Hal. 1) ----- */
    .cover-halaman { background: var(--gp-kanvas); }
    .cover-atas {
      background: var(--gp-merah);
      color: #FFFFFF;
      padding: 52px 36px 64px;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      border-bottom-left-radius: 48% 36px;
      border-bottom-right-radius: 48% 36px;
    }
    .cover-badge-atas {
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #FEE2E2;
      margin-bottom: 22px;
    }
    .cover-logo {
      width: 128px;
      height: 128px;
      border-radius: 50%;
      background: #FFFFFF;
      object-fit: contain;
      margin-bottom: 24px;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.18);
    }
    .cover-judul {
      font-family: "Oswald", "Segoe UI", Arial, sans-serif;
      font-size: 54px;
      font-weight: 700;
      letter-spacing: 0.03em;
      line-height: 1;
      margin: 0;
    }
    .cover-subjudul {
      font-family: "Oswald", "Segoe UI", Arial, sans-serif;
      font-size: 22px;
      font-weight: 600;
      letter-spacing: 0.12em;
      color: #FEE2E2;
      margin-top: 8px;
    }
    .cover-periode {
      margin-top: 22px;
      background: #FFFFFF;
      color: var(--gp-merah);
      padding: 8px 20px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 700;
    }
    .cover-bawah {
      flex: 1 1 auto;
      padding: 28px 32px 24px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 24px;
    }
    .cover-strip {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 12px;
    }
    .cover-foto-item {
      aspect-ratio: 1 / 1;
      border-radius: 14px;
      background: var(--gp-foto-bg);
      border: 2px solid #FFFFFF;
      overflow: hidden;
      box-shadow: 0 4px 12px rgba(24, 24, 27, 0.08);
    }
    .cover-foto-item img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .toc-kartu {
      background: #FFFFFF;
      border: 1px solid var(--gp-garis);
      border-radius: 16px;
      padding: 20px 24px;
    }
    .toc-judul {
      font-family: "Oswald", "Segoe UI", Arial, sans-serif;
      font-size: 16px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--gp-merah);
      margin-bottom: 12px;
    }
    .toc-list { display: flex; flex-direction: column; gap: 10px; }
    .toc-baris { display: flex; align-items: baseline; gap: 10px; font-size: 13px; }
    .toc-no {
      font-family: "Oswald", "Segoe UI", Arial, sans-serif;
      font-weight: 700;
      color: var(--gp-merah);
      width: 24px;
      flex: 0 0 24px;
    }
    .toc-nama { font-weight: 600; color: var(--gp-teks); white-space: nowrap; }
    .toc-titik { flex: 1 1 auto; border-bottom: 1px dotted var(--gp-garis); margin: 0 4px; }
    .toc-jml { font-size: 11px; color: var(--gp-redup); white-space: nowrap; }
    .toc-hal { font-weight: 700; color: var(--gp-merah); white-space: nowrap; min-width: 48px; text-align: right; }

    /* ----- Header Halaman Kategori ----- */
    .header-brosur {
      background: var(--gp-merah);
      color: #FFFFFF;
      padding: 14px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex: 0 0 auto;
    }
    .header-kiri { display: flex; align-items: center; gap: 14px; }
    .logo-emblem {
      width: 48px;
      height: 48px;
      border-radius: 50%;
      object-fit: contain;
      flex: 0 0 48px;
      background: #FFFFFF;
    }
    .judul-brosur {
      font-family: "Oswald", "Segoe UI", Arial, sans-serif;
      font-size: 23px;
      font-weight: 700;
      letter-spacing: 0.02em;
      text-transform: uppercase;
      line-height: 1.05;
    }
    .tagline-brosur { font-size: 11px; color: #FEE2E2; margin-top: 3px; font-weight: 500; }
    .header-kanan { text-align: right; }
    .periode-teks { font-size: 13px; font-weight: 700; color: #FFFFFF; }
    .hal-no { font-size: 11px; color: #FEE2E2; margin-top: 2px; }

    /* ----- Adaptive Bento 6-Column Grid (ukuran pasti agar aman di cetak PDF Chromium) ----- */
    .grid-brosur {
      flex: 1 1 auto;
      height: 249mm;
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 4mm;
      padding: 4.5mm 6.5mm;
      background: var(--gp-kanvas);
      overflow: hidden;
    }
    .grid-brosur.baris-1 { grid-template-rows: 240mm; }
    .grid-brosur.baris-2 { grid-template-rows: repeat(2, 118mm); }
    .grid-brosur.baris-3 { grid-template-rows: repeat(3, 77.3mm); }

    .span-2 { grid-column: span 2; }
    .span-3 { grid-column: span 3; }
    .span-6 { grid-column: span 6; }

    .kartu {
      background: #FFFFFF;
      border: 1px solid var(--gp-garis);
      border-radius: 12px;
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      height: 100%;
      min-height: 0;
      overflow: hidden;
    }
    /* position:relative + img absolute memastikan rasio foto asli TIDAK PERNAH menimpa teks/baris lain saat cetak PDF */
    .kartu-foto {
      position: relative;
      flex: 1 1 0%;
      background: var(--gp-foto-bg);
      border-radius: 8px;
      overflow: hidden;
      min-height: 0;
    }
    .foto-produk {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .foto-kosong { position: absolute; inset: 0; background: var(--gp-foto-bg); }
    .kartu-isi {
      flex: 0 0 auto;
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-height: 44px;
    }
    .nama-produk {
      font-size: 12.5px;
      font-weight: 700;
      line-height: 1.22;
      color: var(--gp-teks);
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .harga-produk {
      color: var(--gp-merah);
      font-size: 14px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      line-height: 1.2;
    }
    .harga-produk.tanya { font-size: 12px; color: var(--gp-redup); font-style: italic; font-weight: 500; }

    /* Kartu bento lebar (horizontal): foto besar kiri, teks & harga kanan */
    .kartu-lebar {
      flex-direction: row;
      align-items: stretch;
      gap: 12px;
    }
    .kartu-lebar .kartu-foto { flex: 0 0 46%; height: 100%; }
    .kartu-lebar .kartu-isi {
      flex: 1 1 auto;
      justify-content: center;
      gap: 5px;
      min-height: 0;
    }
    .kartu-lebar .nama-produk { font-size: 14px; -webkit-line-clamp: 3; }
    .kartu-lebar .harga-produk { font-size: 16px; }
    .kartu-hero .kartu-foto { flex: 0 0 50%; height: 100%; }
    .kartu-hero .nama-produk { font-size: 20px; }
    .kartu-hero .harga-produk { font-size: 22px; }

    /* Footer putih bersih dengan aksen garis atas merah */
    .footer-brosur {
      flex: 0 0 auto;
      background: #FFFFFF;
      border-top: 2px solid var(--gp-merah);
      color: var(--gp-teks);
      padding: 12px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 24px;
    }
    .footer-kiri { display: flex; flex-direction: column; justify-content: center; max-width: 390px; }
    .footer-catatan { font-size: 9.5px; color: var(--gp-redup); line-height: 1.35; }
    .footer-kanan {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 6px;
      border-left: 1px solid var(--gp-garis);
      padding-left: 18px;
      white-space: nowrap;
    }
    .footer-baris-kontak { display: flex; align-items: center; gap: 8px; }
    .footer-ikon {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: var(--gp-merah);
      display: flex;
      align-items: center;
      justify-content: center;
      flex: 0 0 22px;
    }
    .footer-wa,
    .footer-lokasi { font-size: 12px; font-weight: 600; color: var(--gp-teks); line-height: 1.1; }

    @media print {
      body { background: #FFFFFF; padding: 0; }
      .toolbar { display: none !important; }
      .halaman { margin: 0; box-shadow: none; width: 210mm; height: 297mm; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div>
      <strong>Katalog Gizi Prima (Lokal Saja)</strong> - Cover + ${totalKartu} item · ${totalHalaman} halaman A4
      <div class="toolbar-tip">Centang <strong>"Background graphics" / "Grafis latar belakang"</strong> saat menyimpan PDF agar warna merah, biru muda &amp; logo ikut tercetak.</div>
    </div>
    <button class="btn-cetak" onclick="window.print()">Cetak / Simpan PDF</button>
  </div>
  ${coverHtml}
  ${halamanHtml}
</body>
</html>`;

    fs.mkdirSync(outCetak, { recursive: true });
    fs.writeFileSync(path.join(outCetak, "index.html"), htmlCetak);
  });

  // Foto upload (JPG/PNG) dibuat versi WebP saat build: lebar maksimal 1200px, kualitas 80.
  // Foto asli tetap ada di situs sebagai cadangan. Fullscreen produk memakai foto asli (data-src), halaman memakai versi WebP.
  eleventyConfig.on("eleventy.after", async ({ dir }) => {
    const fs = require("fs");
    const path = require("path");
    const sharp = require("sharp");
    const asal = "src/assets/uploads";
    if (!fs.existsSync(asal)) return;
    const tujuan = path.join(dir.output, "assets", "uploads");
    fs.mkdirSync(tujuan, { recursive: true });
    const berkas = fs.readdirSync(asal).filter((n) => /\.(jpe?g|png)$/i.test(n));
    await Promise.all(
      berkas.map((n) =>
        sharp(path.join(asal, n))
          .rotate()
          .resize({ width: 1200, withoutEnlargement: true })
          .webp({ quality: 80 })
          .toFile(path.join(tujuan, n.replace(/\.(jpe?g|png)$/i, ".webp")))
      )
    );
  });

  // Alamat versi WebP dari alamat foto asli. Kosong jika bukan JPG/PNG (misalnya placeholder SVG)
  eleventyConfig.addFilter("webpSrc", (s = "") =>
    /\.(jpe?g|png)$/i.test(String(s)) ? String(s).replace(/\.(jpe?g|png)$/i, ".webp") : ""
  );

  eleventyConfig.addGlobalData("year", () => new Date().getFullYear());
  // Alamat situs: SITE_URL (diisi di Cloudflare saat pakai domain sendiri),
  // lalu URL bawaan Cloudflare Pages, lalu alamat cadangan
  eleventyConfig.addGlobalData("siteUrl", () =>
    (process.env.SITE_URL || process.env.CF_PAGES_URL || "https://laju-official.pages.dev").replace(/\/$/, "")
  );

  // Koleksi. Urutan manual dari field "urutan"; yang kosong ditaruh di belakang
  const urutkan = (a, b) => (a.data.urutan ?? 999) - (b.data.urutan ?? 999);
  eleventyConfig.addCollection("lini", (c) => c.getFilteredByGlob("src/lini/*.md").sort(urutkan));
  eleventyConfig.addCollection("jenis", (c) => c.getFilteredByGlob("src/jenis/*.md").sort(urutkan));
  eleventyConfig.addCollection("produk", (c) =>
    c.getFilteredByGlob("src/produk/*.md").sort((a, b) => {
      const aUnggul = a.data.unggulan ? 1 : 0;
      const bUnggul = b.data.unggulan ? 1 : 0;
      if (aUnggul !== bUnggul) return bUnggul - aUnggul;
      const punyaFoto = (p) => (p.data.foto && !String(p.data.foto).includes("/assets/placeholder/") ? 1 : 0);
      const diffFoto = punyaFoto(b) - punyaFoto(a);
      if (diffFoto !== 0) return diffFoto;
      return String(a.data.title || "").localeCompare(String(b.data.title || ""), "id");
    })
  );
  eleventyConfig.addCollection("artikel", (c) =>
    c.getFilteredByGlob("src/artikel/*.md").sort((a, b) => {
      const diffTgl = new Date(b.data.tanggal) - new Date(a.data.tanggal);
      if (diffTgl !== 0) return diffTgl;
      const punyaFoto = (p) => (p.data.foto && !String(p.data.foto).includes("/assets/placeholder/") ? 1 : 0);
      const diffFoto = punyaFoto(b) - punyaFoto(a);
      if (diffFoto !== 0) return diffFoto;
      return String(a.data.title || "").localeCompare(String(b.data.title || ""), "id");
    })
  );

  // Ambil nilai dari path seperti "data.slug"
  const get = (obj, path) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);

  eleventyConfig.addFilter("where", (items = [], key, value) => items.filter((i) => get(i, key) === value));
  eleventyConfig.addFilter("whereIn", (items = [], key, list = []) => items.filter((i) => list.includes(get(i, key))));
  eleventyConfig.addFilter("whereIncludes", (items = [], key, value) =>
    items.filter((i) => {
      const v = get(i, key);
      return Array.isArray(v) ? v.includes(value) : v === value;
    })
  );
  eleventyConfig.addFilter("find", (items = [], key, value) => items.find((i) => get(i, key) === value));
  eleventyConfig.addFilter("exclude", (items = [], url) => items.filter((i) => i.url !== url));
  eleventyConfig.addFilter("limit", (items = [], n) => items.slice(0, n));

  // Tanggal untuk tampilan (Bahasa Indonesia) dan untuk atribut datetime/schema (YYYY-MM-DD)
  eleventyConfig.addFilter("readableDate", (d) =>
    new Date(d).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
  );
  eleventyConfig.addFilter("isoDate", (d) => new Date(d).toISOString().slice(0, 10));

  // Estimasi waktu baca: 200 kata per menit, dihitung dari teks tanpa tag HTML
  eleventyConfig.addFilter("readingTime", (html = "") => {
    const kata = String(html).replace(/<[^>]+>/g, " ").trim().split(/\s+/).filter(Boolean).length;
    return `${Math.max(1, Math.ceil(kata / 200))} mnt baca`;
  });

  // Inisial untuk avatar penulis
  eleventyConfig.addFilter("initial", (s = "") => String(s).trim().charAt(0).toUpperCase());

  // Routing nomor WA: lini yang tercantum di whatsapp_2 memakai nomor 2, selain itu nomor 1
  eleventyConfig.addFilter("waFor", (slug, site) => {
    if (site.whatsapp_2.units.includes(slug)) return site.whatsapp_2.number;
    return site.whatsapp_1.number;
  });

  return {
    dir: { input: "src", includes: "_includes", data: "_data", output: "_site" },
    markdownTemplateEngine: "njk",
    htmlTemplateEngine: "njk",
  };
};
