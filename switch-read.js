/* QuaField "Switch to QuaField": file reading.
   Turns CSV, TSV, Excel (.xlsx) and zip folders into plain tables of text. Everything stays on this device. */
(function (root) {
  'use strict';

  var LIMITS = { file: 150e6, unzipped: 400e6, entries: 5000, rows: 200000, cols: 300, depth: 2 };

  function ext(name) { var m = /\.([a-z0-9]+)$/i.exec(name || ''); return m ? m[1].toLowerCase() : ''; }

  function decodeText(bytes) {
    if (bytes[0] === 0xFF && bytes[1] === 0xFE) return new TextDecoder('utf-16le').decode(bytes);
    if (bytes[0] === 0xFE && bytes[1] === 0xFF) return new TextDecoder('utf-16be').decode(bytes);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch (e) { return new TextDecoder('windows-1252').decode(bytes); }
  }

  /* ---------- CSV / TSV ---------- */
  function sniffDelimiter(text) {
    var counts = { ',': 0, ';': 0, '\t': 0, '|': 0 }, quoted = false, lines = 0;
    for (var i = 0; i < text.length && lines < 10; i++) {
      var c = text[i];
      if (c === '"') quoted = !quoted;
      else if (!quoted && c === '\n') lines++;
      else if (!quoted && counts[c] !== undefined) counts[c]++;
    }
    var best = ',';
    Object.keys(counts).forEach(function (k) { if (counts[k] > counts[best]) best = k; });
    return best;
  }

  function parseDelimited(text, delimiter) {
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    var sep = /^sep=(.)\r?\n/i.exec(text);
    if (sep) { delimiter = sep[1]; text = text.slice(sep[0].length); }
    delimiter = delimiter || sniffDelimiter(text);
    var rows = [], row = [], field = '', quoted = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (quoted) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
        } else field += c;
      } else if (c === '"' && field === '') quoted = true;
      else if (c === delimiter) { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); field = ''; rows.push(row); row = [];
        if (rows.length > LIMITS.rows) throw new Error('This file has more than ' + LIMITS.rows.toLocaleString() + ' rows. Split it and add the parts.');
      } else field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    if (quoted) throw new Error('A quotation mark is never closed, so the rows cannot be trusted. Export this file again.');
    return rows;
  }

  /* ---------- zip ---------- */
  function zipEntries(bytes) {
    var v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), end = -1;
    for (var i = bytes.length - 22; i >= 0 && i > bytes.length - 65600; i--) {
      if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
    }
    if (end < 0) throw new Error('This zip file is damaged or incomplete.');
    var count = v.getUint16(end + 10, true), off = v.getUint32(end + 16, true), out = [];
    if (count === 0xFFFF || off === 0xFFFFFFFF) throw new Error('This zip file is too large. Split it into smaller zips.');
    if (count > LIMITS.entries) throw new Error('This zip holds more than ' + LIMITS.entries + ' files. Split it into smaller zips.');
    for (var n = 0; n < count; n++) {
      if (off + 46 > bytes.length || v.getUint32(off, true) !== 0x02014b50) throw new Error('This zip file is damaged.');
      var flags = v.getUint16(off + 8, true), method = v.getUint16(off + 10, true);
      var csize = v.getUint32(off + 20, true), usize = v.getUint32(off + 24, true);
      var nlen = v.getUint16(off + 28, true), xlen = v.getUint16(off + 30, true), clen = v.getUint16(off + 32, true);
      var local = v.getUint32(off + 42, true);
      var name = new TextDecoder().decode(bytes.subarray(off + 46, off + 46 + nlen));
      out.push({ name: name, method: method, csize: csize, usize: usize, local: local, locked: !!(flags & 1) });
      off += 46 + nlen + xlen + clen;
    }
    return out;
  }

  function unzipEntry(bytes, e, budget) {
    if (e.locked) return Promise.reject(new Error('It is password protected.'));
    var v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var start = e.local + 30 + v.getUint16(e.local + 26, true) + v.getUint16(e.local + 28, true);
    var data = bytes.subarray(start, start + e.csize);
    if (e.method === 0) { budget.left -= data.length; return Promise.resolve(data); }
    if (e.method !== 8) return Promise.reject(new Error('It uses a kind of compression this page cannot open.'));
    var reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    var chunks = [], size = 0;
    function pump() {
      return reader.read().then(function (r) {
        if (r.done) {
          var all = new Uint8Array(size), at = 0;
          chunks.forEach(function (c) { all.set(c, at); at += c.length; });
          return all;
        }
        size += r.value.length; budget.left -= r.value.length;
        if (budget.left < 0) { reader.cancel(); throw new Error('It unpacks to more than this page can hold.'); }
        chunks.push(r.value);
        return pump();
      });
    }
    return pump();
  }

  /* ---------- Excel ---------- */
  function unxml(s) {
    return s.replace(/_x([0-9A-Fa-f]{4})_/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); })
      .replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g, function (m, e) {
        if (e[0] === '#') {
          var code = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
          return code <= 0x10FFFF ? String.fromCodePoint(code) : m;
        }
        return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e];
      });
  }
  function attr(tag, name) { var m = new RegExp('(?:^|\\s)' + name + '="([^"]*)"').exec(tag); return m ? unxml(m[1]) : ''; }
  function textRuns(xml) {
    var out = '', m, re = /<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g;
    xml = xml.replace(/<(?:\w+:)?rPh[\s\S]*?<\/(?:\w+:)?rPh>/g, '');
    while ((m = re.exec(xml))) out += unxml(m[1]);
    return out;
  }
  function colIndex(ref) {
    var n = 0, i = 0;
    for (; i < ref.length; i++) { var c = ref.charCodeAt(i); if (c < 65 || c > 90) break; n = n * 26 + (c - 64); }
    return n - 1;
  }
  function serialToDate(n, date1904) {
    var ms = Date.UTC(1899, 11, 30) + Math.floor(n + (date1904 ? 1462 : 0)) * 864e5;
    return new Date(ms).toISOString().slice(0, 10);
  }

  function parseSheet(xml, shared, dateStyles, date1904) {
    var rows = [], rm, rowRe = /<(?:\w+:)?row(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g;
    while ((rm = rowRe.exec(xml))) {
      var at = +attr(rm[1] || '', 'r') - 1;
      if (at < 0) at = rows.length;
      if (at > LIMITS.rows) throw new Error('This sheet has too many rows. Split it and add the parts.');
      while (rows.length < at) rows.push([]);
      var row = [], cm, cellRe = /<(?:\w+:)?c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g;
      while ((cm = cellRe.exec(rm[2] || ''))) {
        var a = cm[1] || '', body = cm[2] || '', t = attr(a, 't');
        var col = attr(a, 'r') ? colIndex(attr(a, 'r')) : row.length;
        if (col >= LIMITS.cols) continue;
        var vm = /<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/.exec(body), val = vm ? unxml(vm[1]) : '';
        if (t === 's') val = shared[+val] || '';
        else if (t === 'inlineStr') val = textRuns(body);
        else if (t === 'b') val = val === '1' ? 'Yes' : 'No';
        else if (t !== 'str' && t !== 'e' && val !== '') {
          if (dateStyles[+attr(a, 's')] && +val >= 1) val = serialToDate(+val, date1904);
          else if (/[eE]|\.\d{9,}/.test(val)) val = String(Math.round(+val * 1e6) / 1e6);   // 1234.5599999999999
        }
        while (row.length < col) row.push('');
        row[col] = val;
      }
      rows.push(row);
    }
    return rows;
  }

  function readWorkbook(bytes, entries, budget) {
    var byName = {};
    entries.forEach(function (e) { byName[e.name.replace(/^\//, '')] = e; });
    function xml(path) {
      return byName[path] ? unzipEntry(bytes, byName[path], budget).then(decodeText) : Promise.resolve('');
    }
    return Promise.all([xml('xl/workbook.xml'), xml('xl/_rels/workbook.xml.rels'), xml('xl/sharedStrings.xml'), xml('xl/styles.xml')]).then(function (p) {
      var book = p[0], rels = {}, shared = [], m;
      var relRe = /<(?:\w+:)?Relationship\s[^>]*>/g;
      while ((m = relRe.exec(p[1]))) rels[attr(m[0], 'Id')] = attr(m[0], 'Target');
      var siRe = /<(?:\w+:)?si(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g;
      while ((m = siRe.exec(p[2]))) shared.push(textRuns(m[1] || ''));

      var custom = {}, fmtRe = /<(?:\w+:)?numFmt\s[^>]*>/g;
      while ((m = fmtRe.exec(p[3]))) {
        var code = attr(m[0], 'formatCode').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
        custom[attr(m[0], 'numFmtId')] = /[yd]/i.test(code) || /m{3,}/i.test(code);
      }
      var xfs = /<(?:\w+:)?cellXfs[^>]*>([\s\S]*?)<\/(?:\w+:)?cellXfs>/.exec(p[3]), dateStyles = [];
      if (xfs) {
        var xfRe = /<(?:\w+:)?xf(\s[^>]*?)?\/?>/g;
        while ((m = xfRe.exec(xfs[1]))) {
          var id = +attr(m[1] || '', 'numFmtId');
          dateStyles.push((id >= 14 && id <= 17) || id === 22 || !!custom[id]);
        }
      }
      var date1904 = /date1904="(1|true)"/.test(book);
      var sheets = [], shRe = /<(?:\w+:)?sheet\s[^>]*>/g;
      while ((m = shRe.exec(book))) {
        var target = rels[attr(m[0], 'r:id')] || '';
        target = target.charAt(0) === '/' ? target.slice(1) : 'xl/' + target;
        sheets.push({ name: attr(m[0], 'name'), path: target });
      }
      if (!sheets.length) throw new Error('No sheets were found in this Excel file.');
      return sheets.reduce(function (chain, s) {
        return chain.then(function (out) {
          return xml(s.path).then(function (x) {
            out.push({ sheet: s.name, rows: parseSheet(x, shared, dateStyles, date1904) });
            return out;
          });
        });
      }, Promise.resolve([]));
    });
  }

  /* ---------- one dropped file ---------- */
  function hasRows(rows) { return rows.some(function (r) { return r.some(function (c) { return String(c).trim() !== ''; }); }); }

  function readInto(name, bytes, out, budget, depth) {
    var e = ext(name), short = name.split('/').pop();
    function aside(why) { out.others.push({ name: name, why: why, size: bytes.length }); }
    function fail(err) { out.failed.push({ name: name, why: err && err.message ? err.message : 'It could not be read.' }); }
    return Promise.resolve().then(function () {
      var isZip = bytes[0] === 0x50 && bytes[1] === 0x4B;
      var isOldOffice = bytes[0] === 0xD0 && bytes[1] === 0xCF;
      if (e === 'xlsx' || e === 'xlsm') {
        if (!isZip) throw new Error(isOldOffice ? 'It is password protected or an old Excel format. Open it and save it as .xlsx with no password.' : 'It is not a real Excel file.');
        return readWorkbook(bytes, zipEntries(bytes), budget).then(function (sheets) {
          var used = sheets.filter(function (s) { return hasRows(s.rows); });
          if (!used.length) throw new Error('It has no rows.');
          used.forEach(function (s) { out.tables.push({ file: name, sheet: used.length > 1 ? s.sheet : '', rows: s.rows }); });
        });
      }
      if (e === 'xls') throw new Error('This is the old Excel format. Open it and save it as .xlsx or CSV.');
      if (e === 'csv' || e === 'tsv' || e === 'txt') {
        if (isZip || isOldOffice) throw new Error('The name says text, but the file is something else.');
        var rows = parseDelimited(decodeText(bytes), e === 'tsv' ? '\t' : '');
        if (!hasRows(rows)) throw new Error('It has no rows.');
        out.tables.push({ file: name, sheet: '', rows: rows });
        return;
      }
      if (e === 'zip') {
        if (depth >= LIMITS.depth) { aside('A zip inside a zip inside a zip. Add it on its own.'); return; }
        return zipEntries(bytes).reduce(function (chain, z) {
          if (/\/$/.test(z.name) || /(^|\/)(__MACOSX\/|\.DS_Store$|Thumbs\.db$|\._)/.test(z.name)) return chain;
          return chain.then(function () {
            return unzipEntry(bytes, z, budget).then(
              function (data) { return readInto(short + '/' + z.name, data, out, budget, depth + 1); },
              function (err) { out.failed.push({ name: short + '/' + z.name, why: err.message }); });
          });
        }, Promise.resolve());
      }
      aside(e === 'pdf' ? 'PDF. Listed now; reading these comes in a later step.'
        : /^(jpe?g|png|gif|heic|webp|tiff?)$/.test(e) ? 'Photo. Listed now; filing photos comes in a later step.'
          : 'Listed now; filing documents comes in a later step.');
    }).catch(fail);
  }

  /** files: [{name, bytes: Uint8Array}] -> {tables, others, failed} */
  function readFiles(files) {
    var out = { tables: [], others: [], failed: [] }, budget = { left: LIMITS.unzipped };
    return files.reduce(function (chain, f) {
      return chain.then(function () {
        if (f.bytes.length > LIMITS.file) { out.failed.push({ name: f.name, why: 'It is larger than ' + LIMITS.file / 1e6 + ' MB.' }); return; }
        return readInto(f.name, f.bytes, out, budget, 0);
      });
    }, Promise.resolve()).then(function () { return out; });
  }

  var api = { readFiles: readFiles, parseDelimited: parseDelimited, LIMITS: LIMITS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.QFRead = api;
})(this);
