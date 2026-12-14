import zlib from 'zlib';

const MAX_ENTRIES = 200;
const MAX_TOTAL = 60 * 1024 * 1024;
const MAX_ENTRY = 40 * 1024 * 1024;
export const MAX_ROWS = 10000;
const MAX_COLS = 120;

export class XlsxError extends Error {}

// ---------- ZIP ----------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function readZip(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) throw new XlsxError('El archivo no es un Excel valido');
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new XlsxError('El archivo no es un Excel (.xlsx) valido');
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  if (count === 0xffff || offset === 0xffffffff) throw new XlsxError('Archivo demasiado grande o no compatible');
  if (count > MAX_ENTRIES) throw new XlsxError('El archivo tiene demasiados componentes');
  const entries = new Map();
  let total = 0;
  for (let i = 0; i < count; i += 1) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) throw new XlsxError('El archivo Excel esta danado');
    const method = buffer.readUInt16LE(offset + 10);
    const compressed = buffer.readUInt32LE(offset + 20);
    const size = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const local = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
    total += size;
    if (size > MAX_ENTRY || total > MAX_TOTAL) throw new XlsxError('El archivo es demasiado grande al descomprimirse');
    entries.set(name, { method, compressed, size, local });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return {
    names: () => [...entries.keys()],
    has: (name) => entries.has(name),
    read(name) {
      const entry = entries.get(name);
      if (!entry) return null;
      if (entry.local + 30 > buffer.length || buffer.readUInt32LE(entry.local) !== 0x04034b50) throw new XlsxError('El archivo Excel esta danado');
      const start = entry.local + 30 + buffer.readUInt16LE(entry.local + 26) + buffer.readUInt16LE(entry.local + 28);
      const raw = buffer.subarray(start, start + entry.compressed);
      if (entry.method === 0) return raw;
      if (entry.method !== 8) throw new XlsxError('Compresion no compatible dentro del Excel');
      try {
        return zlib.inflateRawSync(raw, { maxOutputLength: Math.min(MAX_ENTRY, entry.size + 1024) });
      } catch (_error) {
        throw new XlsxError('El archivo Excel esta danado');
      }
    }
  };
}

export function writeZip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of files) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const nameBuffer = Buffer.from(name, 'utf8');
    const compressed = zlib.deflateRawSync(data, { level: 6 });
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x5a21, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuffer.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBuffer, compressed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x5a21, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuffer.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuffer);
    offset += local.length + nameBuffer.length + compressed.length;
  }
  const centralBuffer = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuffer.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuffer, end]);
}

// ---------- XML ----------
const decodeXml = (text) => String(text)
  .replace(/_x([0-9A-Fa-f]{4})_/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
  .replace(/&#x([0-9A-Fa-f]+);/g, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
  .replace(/&#(\d+);/g, (_m, num) => String.fromCodePoint(Number(num)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

export const escapeXml = (text) => String(text)
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const attr = (source, name) => {
  const match = new RegExp(`\\b${name}="([^"]*)"`).exec(source);
  return match ? decodeXml(match[1]) : null;
};

const textOf = (xml) => {
  const clean = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
  let out = '';
  const pattern = /<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g;
  let match = pattern.exec(clean);
  while (match) { out += match[1] ? decodeXml(match[1]) : ''; match = pattern.exec(clean); }
  return out;
};

const columnIndex = (ref) => {
  const letters = /^([A-Z]+)/.exec(ref)?.[1] || 'A';
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

const BUILTIN_DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);

function dateStyles(stylesXml) {
  const custom = new Map();
  const numFmts = /<numFmts\b[\s\S]*?<\/numFmts>/.exec(stylesXml)?.[0] || '';
  for (const match of numFmts.matchAll(/<numFmt\b([^>]*?)\/?>/g)) {
    const id = Number(attr(match[1], 'numFmtId'));
    const code = (attr(match[1], 'formatCode') || '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
    custom.set(id, /[dmyhs]/i.test(code));
  }
  const cellXfs = /<cellXfs\b[\s\S]*?<\/cellXfs>/.exec(stylesXml)?.[0] || '';
  const flags = [];
  for (const match of cellXfs.matchAll(/<xf\b([^>]*?)(?:\/>|>[\s\S]*?<\/xf>)/g)) {
    const id = Number(attr(match[1], 'numFmtId') || 0);
    flags.push(BUILTIN_DATE_FORMATS.has(id) || custom.get(id) === true);
  }
  return flags;
}

function serialToIso(serial, date1904) {
  const days = Math.floor(serial);
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const adjusted = !date1904 && days < 60 ? days + 1 : days;
  const date = new Date(epoch + adjusted * 86400000);
  return date.toISOString().slice(0, 10);
}

/** Devuelve [{ name, rows: [{ number, cells: [] }] }] con valores string | number | boolean | null. */
export function readWorkbook(buffer) {
  const zip = readZip(buffer);
  if (!zip.has('xl/workbook.xml')) throw new XlsxError('El archivo no parece un libro de Excel (.xlsx)');
  const workbook = zip.read('xl/workbook.xml').toString('utf8');
  const rels = zip.has('xl/_rels/workbook.xml.rels') ? zip.read('xl/_rels/workbook.xml.rels').toString('utf8') : '';
  const date1904 = /<workbookPr\b[^>]*date1904="(1|true)"/.test(workbook);
  const targets = new Map();
  for (const match of rels.matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
    let target = attr(match[1], 'Target') || '';
    target = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
    targets.set(attr(match[1], 'Id'), target.replace(/\/\.\//g, '/'));
  }
  const shared = [];
  if (zip.has('xl/sharedStrings.xml')) {
    const xml = zip.read('xl/sharedStrings.xml').toString('utf8');
    for (const match of xml.matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)) shared.push(match[1] ? textOf(match[1]) : '');
  }
  const styleFlags = zip.has('xl/styles.xml') ? dateStyles(zip.read('xl/styles.xml').toString('utf8')) : [];

  const sheets = [];
  for (const match of workbook.matchAll(/<sheet\b([^>]*?)\/?>/g)) {
    const name = attr(match[1], 'name');
    const rid = attr(match[1], 'r:id') || attr(match[1], 'id');
    const path = targets.get(rid);
    if (!name || !path || !zip.has(path)) continue;
    const xml = zip.read(path).toString('utf8');
    const rows = [];
    for (const rowMatch of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      if (!rowMatch[2]) continue;
      const number = Number(attr(rowMatch[1], 'r')) || rows.length + 1;
      if (number > MAX_ROWS + 1) throw new XlsxError(`La hoja "${name}" tiene mas de ${MAX_ROWS} filas`);
      const cells = [];
      for (const cell of rowMatch[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = attr(cell[1], 'r') || '';
        const col = ref ? columnIndex(ref) : cells.length;
        if (col >= MAX_COLS) continue;
        const type = attr(cell[1], 't');
        const style = Number(attr(cell[1], 's') || 0);
        const body = cell[2] || '';
        let value = null;
        if (type === 'inlineStr') value = textOf(/<is\b[\s\S]*?<\/is>/.exec(body)?.[0] || '');
        else {
          const raw = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body)?.[1];
          if (raw !== undefined) {
            if (type === 's') value = shared[Number(raw)] ?? '';
            else if (type === 'str') value = decodeXml(raw);
            else if (type === 'b') value = raw === '1';
            else if (type === 'e') value = null;
            else if (type === 'd') value = raw.slice(0, 10);
            else {
              const number = Number(raw);
              value = Number.isFinite(number) ? (styleFlags[style] ? serialToIso(number, date1904) : number) : decodeXml(raw);
            }
          }
        }
        while (cells.length < col) cells.push(null);
        cells[col] = value;
      }
      rows.push({ number, cells });
    }
    sheets.push({ name, rows });
  }
  if (!sheets.length) throw new XlsxError('El libro no tiene hojas');
  return sheets;
}

// ---------- Escritura ----------
const STYLE = { default: 0, header: 1, text: 2, example: 3, note: 4, bad: 5, warn: 6, money: 7, bold: 8, good: 9 };

const columnName = (index) => {
  let n = index + 1;
  let out = '';
  while (n > 0) { out = String.fromCharCode(65 + ((n - 1) % 26)) + out; n = Math.floor((n - 1) / 26); }
  return out;
};

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="5"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><i/><sz val="11"/><color rgb="FF6B7280"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><sz val="11"/><color rgb="FF1A7F4B"/><name val="Calibri"/></font></fonts>
<fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0D7A6B"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFBE3E0"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFDF1D6"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE1F4E8"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD0D5DB"/></left><right style="thin"><color rgb="FFD0D5DB"/></right><top style="thin"><color rgb="FFD0D5DB"/></top><bottom style="thin"><color rgb="FFD0D5DB"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="10">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="49" fontId="2" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFill="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="4" borderId="0" xfId="0" applyFill="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="4" fillId="5" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function cellXml(value, ref, style) {
  const s = style ? ` s="${style}"` : '';
  if (value === null || value === undefined || value === '') return style ? `<c r="${ref}"${s}/>` : '';
  if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${ref}"${s}><v>${value}</v></c>`;
  if (typeof value === 'boolean') return `<c r="${ref}"${s} t="b"><v>${value ? 1 : 0}</v></c>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

/**
 * sheet: { name, columns: [{ header, width, text, list }], rows: [[...]] , examples: n, frozen: bool }
 * Cada celda de rows puede ser un valor o { v, s } con un estilo (STYLE.*).
 */
export function buildWorkbook(sheets) {
  const sheetXml = sheets.map((sheet) => {
    const columns = sheet.columns || [];
    const cols = columns.map((column, index) => `<col min="${index + 1}" max="${index + 1}" width="${column.width || 18}" customWidth="1"${column.text ? ` style="${STYLE.text}"` : ''}/>`).join('');
    const rows = [];
    if (columns.length) {
      rows.push(`<row r="1" ht="32" customHeight="1">${columns.map((c, i) => cellXml(c.header, `${columnName(i)}1`, STYLE.header)).join('')}</row>`);
    }
    const offset = columns.length ? 1 : 0;
    (sheet.rows || []).forEach((row, rowIndex) => {
      const number = rowIndex + 1 + offset;
      const isExample = rowIndex < (sheet.examples || 0);
      const cells = row.map((cell, i) => {
        const object = cell && typeof cell === 'object' && !Array.isArray(cell) && 'v' in cell ? cell : { v: cell };
        const style = object.s ?? (isExample ? STYLE.example : (columns[i]?.text ? STYLE.text : STYLE.default));
        return cellXml(object.v, `${columnName(i)}${number}`, style);
      }).join('');
      rows.push(`<row r="${number}">${cells}</row>`);
    });
    const validations = columns.map((column, index) => (column.list
      ? `<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="Valor no valido" error="Elige un valor de la lista" sqref="${columnName(index)}2:${columnName(index)}5001"><formula1>"${escapeXml(column.list.join(','))}"</formula1></dataValidation>`
      : '')).join('');
    const frozen = columns.length ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>';
    const count = (validations.match(/<dataValidation /g) || []).length;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${frozen}<sheetFormatPr defaultRowHeight="15"/>${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${rows.join('')}</sheetData>${count ? `<dataValidations count="${count}">${validations}</dataValidations>` : ''}</worksheet>`;
  });
  const files = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', STYLES_XML],
    ...sheetXml.map((xml, i) => [`xl/worksheets/sheet${i + 1}.xml`, xml])
  ];
  return writeZip(files);
}

export { STYLE };
