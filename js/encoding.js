// AutoCAD Color Index (ACI 0-255) & Vietnamese CAD font decoder (TCVN3 / VNI-Windows -> Unicode)

export const ACI = [
  0x000000, 0xff0000, 0xffff00, 0x00ff00, 0x00ffff, 0x0000ff, 0xff00ff, 0xffffff,
  0x808080, 0xc0c0c0, 0xff0000, 0xff7f7f, 0xcc0000, 0xcc6666, 0x990000, 0x994c4c,
  0x7f0000, 0x7f3f3f, 0x4c0000, 0x4c2626, 0xff3f00, 0xff9f7f, 0xcc3300, 0xcc7f66,
  0x992600, 0x995f4c, 0x7f1f00, 0x7f4f3f, 0x4c1300, 0x4c2f26, 0xff7f00, 0xffbf7f,
  0xcc6600, 0xcc9966, 0x994c00, 0x99724c, 0x7f3f00, 0x7f5f3f, 0x4c2600, 0x4c3926,
  0xffbf00, 0xffdf7f, 0xcc9900, 0xccb266, 0x997200, 0x99854c, 0x7f5f00, 0x7f6f3f,
  0x4c3900, 0x4c4226, 0xffff00, 0xffff7f, 0xcccc00, 0xcccc66, 0x999900, 0x99994c,
  0x7f7f00, 0x7f7f3f, 0x4c4c00, 0x4c4c26, 0xbfff00, 0xdfff7f, 0x99cc00, 0xb2cc66,
  0x729900, 0x85994c, 0x5f7f00, 0x6f7f3f, 0x394c00, 0x424c26, 0x7fff00, 0xbfff7f,
  0x66cc00, 0x99cc66, 0x4c9900, 0x72994c, 0x3f7f00, 0x5f7f3f, 0x264c00, 0x394c26,
  0x3fff00, 0x9fff7f, 0x33cc00, 0x7fcc66, 0x269900, 0x5f994c, 0x1f7f00, 0x4f7f3f,
  0x134c00, 0x2f4c26, 0x00ff00, 0x7fff7f, 0x00cc00, 0x66cc66, 0x009900, 0x4c994c,
  0x007f00, 0x3f7f3f, 0x004c00, 0x264c26, 0x00ff3f, 0x7fff9f, 0x00cc33, 0x66cc7f,
  0x009926, 0x4c995f, 0x007f1f, 0x3f7f4f, 0x004c13, 0x264c2f, 0x00ff7f, 0x7fffbf,
  0x00cc66, 0x66cc99, 0x00994c, 0x4c9972, 0x007f3f, 0x3f7f5f, 0x004c26, 0x264c39,
  0x00ffbf, 0x7fffdf, 0x00cc99, 0x66ccb2, 0x009972, 0x4c9985, 0x007f5f, 0x3f7f6f,
  0x004c39, 0x264c42, 0x00ffff, 0x7fffff, 0x00cccc, 0x66cccc, 0x009999, 0x4c9999,
  0x007f7f, 0x3f7f7f, 0x004c4c, 0x264c4c, 0x00bfff, 0x7fdfff, 0x0099cc, 0x66b2cc,
  0x007299, 0x4c8599, 0x005f7f, 0x3f6f7f, 0x00394c, 0x26424c, 0x007fff, 0x7fbfff,
  0x0066cc, 0x6699cc, 0x004c99, 0x4c7299, 0x003f7f, 0x3f5f7f, 0x00264c, 0x26394c,
  0x003fff, 0x7f9fff, 0x0033cc, 0x667fcc, 0x002699, 0x4c5f99, 0x001f7f, 0x3f4f7f,
  0x00134c, 0x262f4c, 0x0000ff, 0x7f7fff, 0x0000cc, 0x6666cc, 0x000099, 0x4c4c99,
  0x00007f, 0x3f3f7f, 0x00004c, 0x26264c, 0x3f00ff, 0x9f7fff, 0x3300cc, 0x7f66cc,
  0x260099, 0x5f4c99, 0x1f007f, 0x4f3f7f, 0x13004c, 0x2f264c, 0x7f00ff, 0xbf7fff,
  0x6600cc, 0x9966cc, 0x4c0099, 0x724c99, 0x3f007f, 0x5f3f7f, 0x26004c, 0x39264c,
  0xbf00ff, 0xdf7fff, 0x9900cc, 0xb266cc, 0x720099, 0x854c99, 0x5f007f, 0x6f3f7f,
  0x39004c, 0x42264c, 0xff00ff, 0xff7fff, 0xcc00cc, 0xcc66cc, 0x990099, 0x994c99,
  0x7f007f, 0x7f3f7f, 0x4c004c, 0x4c264c, 0xff00bf, 0xff7fdf, 0xcc0099, 0xcc66b2,
  0x990072, 0x994c85, 0x7f005f, 0x7f3f6f, 0x4c0039, 0x4c2642, 0xff007f, 0xff7fbf,
  0xcc0066, 0xcc6699, 0x99004c, 0x994c72, 0x7f003f, 0x7f3f5f, 0x4c0026, 0x4c2639,
  0xff003f, 0xff7f9f, 0xcc0033, 0xcc667f, 0x990026, 0x994c5f, 0x7f001f, 0x7f3f4f,
  0x4c0013, 0x4c262f, 0x333333, 0x5b5b5b, 0x848484, 0xadadad, 0xd6d6d6, 0xffffff,
];

export function aciToHex(colorVal, isLightTheme = false) {
  if (colorVal === -1) return isLightTheme ? '#111827' : '#f1f5f9';
  const r = (colorVal >> 16) & 255;
  const g = (colorVal >> 8) & 255;
  const b = colorVal & 255;
  // Auto-adjust pure white/black for contrast against theme
  if (isLightTheme && r > 235 && g > 235 && b > 235) return '#111827';
  if (!isLightTheme && r < 25 && g < 25 && b < 25) return '#e2e8f0';
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}

// TCVN3 (ABC / .VnTime) single-byte character map -> Unicode
const TCVN3_MAP = new Map([
  ['\u00a8', 'ă'], ['\u00a9', 'â'], ['\u00aa', 'ê'], ['\u00ab', 'ô'], ['\u00ac', 'ơ'], ['\u00ad', 'ư'], ['\u00ae', 'đ'],
  ['\u00a1', 'Ă'], ['\u00a2', 'Â'], ['\u00a3', 'Ê'], ['\u00a4', 'Ô'], ['\u00a5', 'Ơ'], ['\u00a6', 'Ư'], ['\u00a7', 'Đ'],
  ['\u00b5', 'à'], ['\u00b6', 'ả'], ['\u00b7', 'ã'], ['\u00b8', 'á'], ['\u00b9', 'ạ'],
  ['\u00bb', 'ằ'], ['\u00bc', 'ẳ'], ['\u00bd', 'ẵ'], ['\u00be', 'ắ'], ['\u00c6', 'ặ'],
  ['\u00c7', 'ầ'], ['\u00c8', 'ẩ'], ['\u00c9', 'ẫ'], ['\u00ca', 'ấ'], ['\u00cb', 'ậ'],
  ['\u00cc', 'è'], ['\u00ce', 'ẻ'], ['\u00cf', 'ẽ'], ['\u00d0', 'é'], ['\u00d1', 'ẹ'],
  ['\u00d2', 'ề'], ['\u00d3', 'ể'], ['\u00d4', 'ễ'], ['\u00d5', 'ế'], ['\u00d6', 'ệ'],
  ['\u00d7', 'ì'], ['\u00d8', 'ỉ'], ['\u00dc', 'ĩ'], ['\u00dd', 'í'], ['\u00de', 'ị'],
  ['\u00df', 'ò'], ['\u00e1', 'ỏ'], ['\u00e2', 'õ'], ['\u00e3', 'ó'], ['\u00e4', 'ọ'],
  ['\u00e5', 'ồ'], ['\u00e6', 'ổ'], ['\u00e7', 'ỗ'], ['\u00e8', 'ố'], ['\u00e9', 'ộ'],
  ['\u00ea', 'ờ'], ['\u00eb', 'ở'], ['\u00ec', 'ỡ'], ['\u00ed', 'ớ'], ['\u00ee', 'ợ'],
  ['\u00ef', 'ù'], ['\u00f1', 'ủ'], ['\u00f2', 'ũ'], ['\u00f3', 'ú'], ['\u00f4', 'ụ'],
  ['\u00f5', 'ừ'], ['\u00f6', 'ử'], ['\u00f7', 'ữ'], ['\u00f8', 'ứ'], ['\u00f9', 'ự'],
  ['\u00fa', 'ỳ'], ['\u00fb', 'ỷ'], ['\u00fc', 'ỹ'], ['\u00fd', 'ý'], ['\u00fe', 'ỵ'],
]);

// VNI-Windows multi-char & single-char sequences -> Unicode (longest first)
const VNI_PAIRS = [
  ['a\u00f9', 'à'], ['a\u00f8', 'á'], ['a\u00fb', 'ả'], ['a\u00f5', 'ã'], ['a\u00ef', 'ạ'],
  ['A\u00d9', 'À'], ['A\u00d8', 'Á'], ['A\u00db', 'Ả'], ['A\u00d5', 'Ã'], ['A\u00cf', 'Ạ'],
  ['a\u00ea', 'â'], ['a\u00e0', 'ầ'], ['a\u00e1', 'ấ'], ['a\u00e5', 'ẩ'], ['a\u00e3', 'ẫ'], ['a\u00e4', 'ậ'],
  ['A\u00ca', 'Â'], ['A\u00c0', 'Ầ'], ['A\u00c1', 'Ấ'], ['A\u00c5', 'Ẩ'], ['A\u00c3', 'Ẫ'], ['A\u00c4', 'Ậ'],
  ['a\u00e8', 'ă'], ['a\u00bb', 'ằ'], ['a\u00e9', 'ắ'], ['a\u00fa', 'ẳ'], ['a\u00fc', 'ẵ'], ['a\u00eb', 'ặ'],
  ['A\u00c8', 'Ă'], ['A\u00b8', 'Ằ'], ['A\u00c9', 'Ắ'], ['A\u00da', 'Ẳ'], ['A\u00dc', 'Ẵ'], ['A\u00cb', 'Ặ'],
  ['e\u00f9', 'è'], ['e\u00f8', 'é'], ['e\u00fb', 'ẻ'], ['e\u00f5', 'ẽ'], ['e\u00ef', 'ẹ'],
  ['E\u00d9', 'È'], ['E\u00d8', 'É'], ['E\u00db', 'Ẻ'], ['E\u00d5', 'Ẽ'], ['E\u00cf', 'Ẹ'],
  ['e\u00ea', 'ê'], ['e\u00e0', 'ề'], ['e\u00e1', 'ế'], ['e\u00e5', 'ể'], ['e\u00e3', 'ễ'], ['e\u00e4', 'ệ'],
  ['E\u00ca', 'Ê'], ['E\u00c0', 'Ề'], ['E\u00c1', 'Ế'], ['E\u00c5', 'Ể'], ['E\u00c3', 'Ễ'], ['E\u00c4', 'Ệ'],
  ['o\u00f9', 'ò'], ['o\u00f8', 'ó'], ['o\u00fb', 'ỏ'], ['o\u00f5', 'õ'], ['o\u00ef', 'ọ'],
  ['O\u00d9', 'Ò'], ['O\u00d8', 'Ó'], ['O\u00db', 'Ỏ'], ['O\u00d5', 'Õ'], ['O\u00cf', 'Ọ'],
  ['o\u00ea', 'ô'], ['o\u00e0', 'ồ'], ['o\u00e1', 'ố'], ['o\u00e5', 'ổ'], ['o\u00e3', 'ỗ'], ['o\u00e4', 'ộ'],
  ['O\u00ca', 'Ô'], ['O\u00c0', 'Ồ'], ['O\u00c1', 'Ố'], ['O\u00c5', 'Ổ'], ['O\u00c3', 'Ỗ'], ['O\u00c4', 'Ộ'],
  ['\u00f4\u00f9', 'ờ'], ['\u00f4\u00f8', 'ớ'], ['\u00f4\u00fb', 'ở'], ['\u00f4\u00f5', 'ỡ'], ['\u00f4\u00ef', 'ợ'],
  ['\u00d4\u00d9', 'Ờ'], ['\u00d4\u00d8', 'Ớ'], ['\u00d4\u00db', 'Ở'], ['\u00d4\u00d5', 'Ỡ'], ['\u00d4\u00cf', 'Ợ'],
  ['u\u00f9', 'ù'], ['u\u00f8', 'ú'], ['u\u00fb', 'ủ'], ['u\u00f5', 'ũ'], ['u\u00ef', 'ụ'],
  ['U\u00d9', 'Ù'], ['U\u00d8', 'Ú'], ['U\u00db', 'Ủ'], ['U\u00d5', 'Ũ'], ['U\u00cf', 'Ụ'],
  ['\u00f6\u00f9', 'ừ'], ['\u00f6\u00f8', 'ứ'], ['\u00f6\u00fb', 'ử'], ['\u00f6\u00f5', 'ữ'], ['\u00f6\u00ef', 'ự'],
  ['\u00d6\u00d9', 'Ừ'], ['\u00d6\u00d8', 'Ứ'], ['\u00d6\u00db', 'Ử'], ['\u00d6\u00d5', 'Ữ'], ['\u00d6\u00cf', 'Ự'],
  ['y\u00f9', 'ỳ'], ['y\u00f8', 'ý'], ['y\u00fb', 'ỷ'], ['y\u00f5', 'ỹ'], ['y\u00ee', 'ỵ'],
  ['Y\u00d9', 'Ỳ'], ['Y\u00d8', 'Ý'], ['Y\u00db', 'Ỷ'], ['Y\u00d5', 'Ỹ'], ['Y\u00ce', 'Ỵ'],
];

const VNI_SINGLES = new Map([
  ['\u00ec', 'ì'], ['\u00ed', 'í'], ['\u00e6', 'ỉ'], ['\u00f3', 'ĩ'], ['\u00f2', 'ị'],
  ['\u00cc', 'Ì'], ['\u00cd', 'Í'], ['\u00c6', 'Ỉ'], ['\u00d3', 'Ĩ'], ['\u00d2', 'Ị'],
  ['\u00f1', 'đ'], ['\u00d1', 'Đ'],
  ['\u00f4', 'ơ'], ['\u00d4', 'Ơ'],
  ['\u00f6', 'ư'], ['\u00d6', 'Ư'],
]);

export function convertTCVN3(str) {
  let out = '';
  for (let i = 0; i < str.length; i++) {
    out += TCVN3_MAP.get(str[i]) || str[i];
  }
  return out;
}

export function convertVNI(str) {
  let s = str;
  for (const [src, dst] of VNI_PAIRS) {
    if (s.includes(src)) s = s.split(src).join(dst);
  }
  let out = '';
  for (let i = 0; i < s.length; i++) {
    out += VNI_SINGLES.get(s[i]) || s[i];
  }
  return out;
}

export function cleanCadFormatting(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let s = raw;
  // Decode AutoCAD \U+XXXX and \M+nXXXX unicode escapes
  s = s.replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  // Standard AutoCAD special symbols
  s = s.replace(/%%c/gi, 'Ø').replace(/%%d/gi, '°').replace(/%%p/gi, '±').replace(/%%[ou]/gi, '');
  // MTEXT line breaks & tabs
  s = s.replace(/\\P/g, '\n').replace(/\\~/g, ' ');
  // Strip MTEXT inline formatting codes like \fArial|b0|i0; \H1.5x; \C1; \A1; \Q15; \W0.8; \T0.1; \L \O \K
  s = s.replace(/\\[fFHCTWQApqlokLOK][^;]*;/g, '');
  s = s.replace(/\\[LOKlok]/g, '');
  // Stacked fractions \S1/2; -> 1/2
  s = s.replace(/\\S([^;^#]+)[/^#]([^;]*);/g, '$1/$2');
  // Remove grouping braces
  s = s.replace(/[{}]/g, '');
  return s.trim();
}

export function detectVietnameseEncoding(str, styleName = '', fontName = '') {
  const hint = (styleName + ' ' + fontName).toLowerCase();
  if (/\.vn|tcvn|abc|vntime|vnarial|vnheli/.test(hint)) return 'tcvn3';
  if (/vni-|vni_|vni /.test(hint)) return 'vni';

  // Already has proper Vietnamese Unicode characters (> U+0100)
  if (/[\u0102\u0103\u0110\u0111\u0128\u0129\u0168\u0169\u01a0\u01a1\u01af\u01b0\u1ea0-\u1ef9]/.test(str)) {
    return 'unicode';
  }
  // Heuristic check for TCVN3 vs VNI high-ASCII bytes
  let tcvnHits = 0;
  let vniHits = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (TCVN3_MAP.has(ch)) tcvnHits++;
    if (VNI_SINGLES.has(ch)) vniHits++;
  }
  for (const [pair] of VNI_PAIRS) {
    if (str.includes(pair)) vniHits += 3;
  }
  if (vniHits > tcvnHits && vniHits >= 2) return 'vni';
  if (tcvnHits >= 1) return 'tcvn3';
  return 'unicode';
}

export function decodeCadText(raw, mode = 'auto', styleName = '', fontName = '') {
  const cleaned = cleanCadFormatting(raw);
  if (!cleaned) return '';
  const enc = mode === 'auto' ? detectVietnameseEncoding(cleaned, styleName, fontName) : mode;
  if (enc === 'tcvn3') return convertTCVN3(cleaned);
  if (enc === 'vni') return convertVNI(cleaned);
  return cleaned;
}
