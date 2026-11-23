const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function crc32(buf) {
    let table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
        let c = i;
        for (let k = 0; k < 8; k++) {
            c = ((c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1));
        }
        table[i] = c;
    }
    let crc = 0 ^ (-1);
    for (let i = 0; i < buf.length; i++) {
        crc = (crc >>> 8) ^ table[(crc ^ buf[i]) & 0xFF];
    }
    return (crc ^ (-1)) >>> 0;
}

function makeChunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    const combined = Buffer.concat([typeBuf, data]);
    crcBuf.writeUInt32BE(crc32(combined), 0);
    return Buffer.concat([len, combined, crcBuf]);
}

function createPng(width, height, pixelFn) {
    const header = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr.writeUInt8(8, 8); // bit depth
    ihdr.writeUInt8(6, 9); // RGBA
    ihdr.writeUInt8(0, 10);
    ihdr.writeUInt8(0, 11);
    ihdr.writeUInt8(0, 12);
    const ihdrChunk = makeChunk('IHDR', ihdr);

    const scanlines = [];
    for (let y = 0; y < height; y++) {
        scanlines.push(0); // filter type: none
        for (let x = 0; x < width; x++) {
            const [r, g, b, a] = pixelFn(x, y, width, height);
            scanlines.push(r, g, b, a);
        }
    }
    const rawData = Buffer.from(scanlines);
    const compressed = zlib.deflateSync(rawData);
    const idatChunk = makeChunk('IDAT', compressed);
    const iendChunk = makeChunk('IEND', Buffer.alloc(0));

    return Buffer.concat([header, ihdrChunk, idatChunk, iendChunk]);
}

// Generate ETP branding logo (Dark background, mint "ETP" logo/mark)
function generateEtpLogo(w, h) {
    return createPng(w, h, (x, y, width, height) => {
        const nx = x / width;
        const ny = y / height;
        
        // Circular / rounded badge
        const cx = 0.5, cy = 0.5;
        const dx = (nx - cx) * 2;
        const dy = (ny - cy) * 2;
        const dist = Math.sqrt(dx * dx + dy * dy);

        // Border / Background
        if (dist > 0.98) return [0, 0, 0, 0]; // transparent outside circle
        if (dist > 0.90) return [23, 217, 160, 255]; // Mint ring (#17D9A0)
        if (dist > 0.85) return [18, 17, 16, 255]; // Dark ring gap (#121110)

        // Inside badge: dark onyx #1A1817
        let r = 26, g = 24, b = 23, a = 255;

        // Draw letter "E" in the center (mint color)
        // E: x from 0.35 to 0.65, y from 0.28 to 0.72
        const inE_spine = (nx >= 0.32 && nx <= 0.44 && ny >= 0.28 && ny <= 0.72);
        const inE_top = (nx >= 0.32 && nx <= 0.68 && ny >= 0.28 && ny <= 0.38);
        const inE_mid = (nx >= 0.32 && nx <= 0.60 && ny >= 0.45 && ny <= 0.55);
        const inE_bot = (nx >= 0.32 && nx <= 0.68 && ny >= 0.62 && ny <= 0.72);

        if (inE_spine || inE_top || inE_mid || inE_bot) {
            // Mint #17D9A0 (23, 217, 160)
            return [23, 217, 160, 255];
        }

        return [r, g, b, a];
    });
}

const imagesDir = path.join('C:\\Users\\Dzejkub\\Documents\\TELETURNIEJ OVERLAY', 'public', 'Images');
if (!fs.existsSync(imagesDir)) {
    fs.mkdirSync(imagesDir, { recursive: true });
}

fs.writeFileSync(path.join(imagesDir, 'logo.png'), generateEtpLogo(256, 256));
fs.writeFileSync(path.join(imagesDir, 'favicon.png'), generateEtpLogo(64, 64));
fs.writeFileSync(path.join(imagesDir, 'faviconlow.png'), generateEtpLogo(32, 32));

console.log('ETP logos generated successfully in public/Images/');
