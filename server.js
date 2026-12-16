const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = 3000;
const FAIL_TEMPAHAN = path.join(__dirname, 'tempahan.json');
const FOLDER_BUKTI = path.join(__dirname, 'bukti');   // bukti pembayaran disimpan di sini

if (!fs.existsSync(FOLDER_BUKTI)) {
    fs.mkdirSync(FOLDER_BUKTI);
}

// ===== Middleware =====
app.use(express.json({ limit: '6mb' }));   // 6mb untuk muat naik bukti pembayaran
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// ===== Senarai harga (server kira sendiri, pelanggan tak boleh tipu) =====
const hargaMenu = {
    'Burger': 8.00,
    'Nasi Lemak': 5.00,
    'Teh O Ais': 1.00,
    'Milo Ais': 2.00,
    'Kek Coklat': 3.00
};

const KAEDAH_BAYARAN = ['COD', 'QR'];

// ===== Fungsi bantuan =====
function bacaTempahan() {
    try {
        return JSON.parse(fs.readFileSync(FAIL_TEMPAHAN, 'utf8'));
    } catch (err) {
        return [];
    }
}

function simpanTempahan(senarai) {
    fs.writeFileSync(FAIL_TEMPAHAN, JSON.stringify(senarai, null, 2), 'utf8');
}

// Semak dan ubah data gambar (data URL JPEG) kepada Buffer. Pulang null jika tak sah.
function bacaBukti(bukti) {
    const awalan = 'data:image/jpeg;base64,';
    if (typeof bukti !== 'string' || !bukti.startsWith(awalan)) return null;

    const buf = Buffer.from(bukti.slice(awalan.length), 'base64');
    const adalahJpeg = buf.length > 100 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF;
    if (!adalahJpeg || buf.length > 5 * 1024 * 1024) return null;

    return buf;
}

// ===== Halaman utama =====
app.get('/', (req, res) => {
    res.redirect('/menu-baru.html');
});

// ===== Terima tempahan =====
app.post('/tempah', (req, res) => {
    const { nama, telefon, alamat, items, bayaran, bukti, noTempahan } = req.body;

    // 1. Semak maklumat pelanggan
    if (!nama || !telefon || !alamat) {
        return res.status(400).json({ ok: false, mesej: 'Sila lengkapkan maklumat pelanggan.' });
    }
    if (String(nama).length > 100 || String(telefon).length > 20 || String(alamat).length > 300) {
        return res.status(400).json({ ok: false, mesej: 'Maklumat terlalu panjang.' });
    }

    // 2. Semak senarai menu
    if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
        return res.status(400).json({ ok: false, mesej: 'Sila pilih sekurang-kurangnya satu menu.' });
    }

    const butiran = [];
    let jumlah = 0;

    for (const item of items) {
        const harga = hargaMenu[item.nama];
        const qty = Number(item.qty);

        if (harga === undefined || !Number.isInteger(qty) || qty < 1 || qty > 99) {
            return res.status(400).json({ ok: false, mesej: 'Pilihan menu atau kuantiti tidak sah.' });
        }

        const jumlahItem = harga * qty;
        jumlah += jumlahItem;
        butiran.push({ nama: item.nama, qty, harga, jumlah: jumlahItem });
    }

    // 3. Semak kaedah pembayaran
    if (!KAEDAH_BAYARAN.includes(bayaran)) {
        return res.status(400).json({ ok: false, mesej: 'Sila pilih kaedah pembayaran.' });
    }

    let gambarBukti = null;
    if (bayaran === 'QR') {
        gambarBukti = bacaBukti(bukti);
        if (!gambarBukti) {
            return res.status(400).json({ ok: false, mesej: 'Bukti pembayaran tidak sah atau tiada.' });
        }
    }

    // 4. Bina rekod tempahan
    const id = Date.now();
    const tempahan = {
        id,
        noTempahan: /^ZN-\d{6}$/.test(String(noTempahan)) ? noTempahan : null,
        masa: new Date().toLocaleString('ms-MY'),
        nama: String(nama).trim(),
        telefon: String(telefon).trim(),
        alamat: String(alamat).trim(),
        items: butiran,
        jumlah,
        bayaran,
        bukti: gambarBukti ? `bukti-${id}.jpg` : null
    };

    // 5. Paparkan di terminal
    console.log('\n========== TEMPAHAN BARU ==========');
    console.log('No.     :', tempahan.noTempahan || '-');
    console.log('Masa    :', tempahan.masa);
    console.log('Nama    :', tempahan.nama);
    console.log('Telefon :', tempahan.telefon);
    console.log('Alamat  :', tempahan.alamat);
    console.log('Pesanan :');
    butiran.forEach((i) => {
        console.log(`  - ${i.nama} x${i.qty} = RM ${i.jumlah.toFixed(2)}`);
    });
    console.log('Jumlah  : RM', jumlah.toFixed(2));
    console.log('Bayaran :', bayaran === 'QR' ? 'QR (bukti: bukti/' + tempahan.bukti + ')' : 'COD');
    console.log('===================================\n');

    // 6. Simpan tempahan dan gambar bukti
    try {
        if (gambarBukti) {
            fs.writeFileSync(path.join(FOLDER_BUKTI, tempahan.bukti), gambarBukti);
        }
        const senarai = bacaTempahan();
        senarai.push(tempahan);
        simpanTempahan(senarai);
    } catch (err) {
        console.error('Gagal simpan tempahan:', err.message);
        return res.status(500).json({ ok: false, mesej: 'Ralat server semasa simpan tempahan.' });
    }

    res.json({ ok: true, id, jumlah: jumlah.toFixed(2) });
});

// ===== Mulakan server =====
app.listen(PORT, () => {
    console.log('================================');
    console.log(' ZatNode Restaurant');
    console.log(' Server berjaya dijalankan!');
    console.log(` http://localhost:${PORT}`);
    console.log('================================');
});