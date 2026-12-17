/* QuaField "Switch to QuaField": the screen. Reading is in switch-read.js, understanding in switch-match.js.
   This page only previews. It never sends anything anywhere and never writes to QuaField. */
(function () {
  'use strict';
  var R = window.QFRead, M = window.QFMatch;
  var MEMORY = 'qf.switch.columns.v1';
  var state = { tables: [], others: [], failed: [], nextId: 1 };
  var cross = null;

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function plural(n, one, many) { return n.toLocaleString() + ' ' + (n === 1 ? one : many || one + 's'); }
  function shortName(t) { return t.table.file.split('/').pop() + (t.table.sheet ? ' · ' + t.table.sheet : ''); }

  /* Choices are remembered by column headings only. No customer data is stored. */
  function memory() { try { return JSON.parse(localStorage.getItem(MEMORY)) || {}; } catch (e) { return {}; } }
  function remember(t) {
    var all = memory(), fields = {};
    t.table.columns.forEach(function (c) { fields[M.norm(t.table.headings[c])] = t.plan.map[c] ? t.plan.map[c].field : ''; });
    all[M.signature(t.table)] = { type: t.plan.type, fields: fields };
    try { localStorage.setItem(MEMORY, JSON.stringify(all)); } catch (e) { /* private browsing: just not remembered */ }
  }

  function rebuild(t) {
    t.built = M.build(t.table, t.plan);
    t.built.file = shortName(t);
  }

  /* ---------- adding files ---------- */
  function add(files) {
    if (!files.length) return;
    $('busy').hidden = false;
    var list = Array.prototype.map.call(files, function (f) {
      if (f.bytes instanceof Uint8Array) return Promise.resolve(f);   // the sample company; real files also have a .bytes method
      if (f.size > R.LIMITS.file) return Promise.resolve({ name: f.name, bytes: { length: f.size } });
      return f.arrayBuffer().then(function (b) { return { name: f.name, bytes: new Uint8Array(b) }; },
        function () { return { name: f.name, bytes: new Uint8Array(0) }; });
    });
    Promise.all(list).then(R.readFiles).then(function (out) {
      var repeats = [];
      out.tables.forEach(function (raw) {
        var table = M.prepare(raw);
        var print = JSON.stringify([table.headings, table.rows]);
        var again = state.tables.some(function (t) { return t.print === print; });
        if (again) { repeats.push({ name: raw.file, why: 'Same contents as a file you already added, so it was counted once.' }); return; }
        if (!table.rows.length) { out.failed.push({ name: raw.file, why: 'It has headings but no rows.' }); return; }
        var p = M.plan(table, null, memory()[M.signature(table)]);
        var t = { id: state.nextId++, table: table, plan: p, print: print };
        rebuild(t);
        state.tables.push(t);
      });
      state.others = state.others.concat(out.others);
      state.failed = state.failed.concat(out.failed, repeats);
    }).catch(function (e) {
      state.failed.push({ name: 'Your files', why: (e && e.message) || 'Something went wrong while reading them.' });
    }).then(function () {
      $('busy').hidden = true;
      render();
    });
  }

  /* ---------- drawing ---------- */
  function listBlock(title, items, open) {
    if (!items.length) return '';
    var shown = items.slice(0, 100).map(function (i) { return '<li>' + i + '</li>'; }).join('');
    if (items.length > 100) shown += '<li><small>…and ' + (items.length - 100).toLocaleString() + ' more. The downloaded report has all of them.</small></li>';
    return '<details' + (open ? ' open' : '') + '><summary><span>' + esc(title) + '</span> <span class="pill warn">' + items.length.toLocaleString() + '</span></summary><ul class="list">' + shown + '</ul></details>';
  }

  function totals() {
    var by = {};
    state.tables.forEach(function (t) {
      var b = by[t.plan.type] || (by[t.plan.type] = { count: 0, cents: 0, money: false, missing: 0 });
      b.count += t.built.records.length;
      if (t.built.money) { b.money = true; b.cents += t.built.money.cents; b.missing += t.built.money.missing; }
    });
    return by;
  }

  function toCheck() {
    return state.tables.reduce(function (n, t) {
      return n + (t.plan.typeSure ? 0 : 1) + Object.keys(t.plan.map).filter(function (c) { return !t.plan.map[c].sure; }).length;
    }, 0);
  }

  function renderSummary() {
    var el = $('summary');
    el.hidden = !state.tables.length;
    if (el.hidden) { cross = null; return; }
    cross = M.crossCheck(state.tables.map(function (t) { return t.built; }));
    var by = totals();
    var tiles = M.TYPES.concat(M.OTHER).filter(function (type) { return by[type.id]; }).map(function (type) {
      var b = by[type.id];
      return '<div class="tile"><b>' + b.count.toLocaleString() + '</b><span>' + esc(type.id === 'other' ? 'Rows kept as they are' : type.label) + '</span>' +
        (b.money ? '<em>' + M.dollars(b.cents) + '</em>' + (b.missing ? '<span>' + plural(b.missing, 'has', 'have') + ' no readable amount</span>' : '') : '') + '</div>';
    }).join('');
    var check = toCheck(), problems = [], notes = [], removed = [];
    state.tables.forEach(function (t) {
      t.built.problems.forEach(function (p) { problems.push(esc(p.why) + ': “' + esc(p.value) + '”<small>' + esc(shortName(t)) + ', row ' + p.row + ', ' + esc(p.column) + '</small>'); });
      t.built.notes.forEach(function (n) { notes.push(esc(n) + '<small>' + esc(shortName(t)) + '</small>'); });
      t.table.removed.forEach(function (h) { removed.push(esc(h) + '<small>' + esc(shortName(t)) + '</small>'); });
    });
    function where(x) { return '<small>' + esc(x.file) + ', row ' + x.row + '</small>'; }
    el.innerHTML = '<div class="card"><h2>What is in your files</h2><div class="tiles">' + tiles + '</div>' +
      '<p>' + (check ? '<span class="pill warn">' + plural(check, 'match', 'matches') + ' to check below</span>' : '<span class="pill ok">No matches need checking</span>') +
      (cross.checked ? ' <span class="pill ' + (cross.linked === cross.checked ? 'ok' : 'warn') + '">' + cross.linked.toLocaleString() + ' of ' + cross.checked.toLocaleString() + ' links found between files</span>' : '') + '</p>' +
      listBlock('Possible duplicate customers', cross.duplicates.map(function (d) { return esc(d.name) + ' looks like ' + esc(d.other.name) + where(d); })) +
      listBlock('Records that point to something missing', cross.orphans.map(function (o) { return esc(o.name) + ': ' + esc(o.why) + where(o); })) +
      listBlock('Invoice numbers found in two files', cross.repeated.map(function (o) { return esc(o.name) + where(o); })) +
      listBlock('Values that could not be read', problems) +
      listBlock('Worth knowing', notes) +
      listBlock('Private columns left out on purpose', removed) +
      '</div>';
  }

  function show(type, key, v) {
    var f = type.fields.filter(function (x) { return x.k === key; })[0];
    if (v === undefined) return '';
    if (f && f.kind === 'money') return M.dollars(v);
    if (f && (f.kind === 'status' || f.kind === 'method')) return M.STATUS_LABEL[v] || v;
    return String(v);
  }

  /* A status is shown as "their word → ours" so nothing looks silently changed. */
  function cell(type, key, r) {
    var s = show(type, key, r.v[key]), was = r.raw[key];
    return key === 'status' && s && was && was.toLowerCase() !== s.toLowerCase() ? was + ' → ' + s : s;
  }

  function previewHtml(t) {
    var type = M.typeById(t.plan.type);
    var keys = type.fields.filter(function (f) { return t.built.records.some(function (r) { return f.k in r.v; }); });
    var hasLines = t.built.records.some(function (r) { return r.lines.length; });
    var hasExtra = t.built.records.some(function (r) { return Object.keys(r.extra).length; });
    var head = keys.map(function (f) { return '<th>' + esc(f.label) + '</th>'; }).join('') + (hasLines ? '<th>Line items</th>' : '') + (hasExtra ? '<th>Also kept</th>' : '');
    var body = t.built.records.slice(0, 15).map(function (r) {
      var cells = keys.map(function (f) { var s = cell(type, f.k, r); return '<td title="' + esc(s) + '">' + esc(s) + '</td>'; }).join('');
      var extra = Object.keys(r.extra).map(function (k) { return k + ': ' + r.extra[k]; }).join(' · ');
      return '<tr>' + cells + (hasLines ? '<td>' + r.lines.length + '</td>' : '') + (hasExtra ? '<td title="' + esc(extra) + '">' + esc(extra) + '</td>' : '') + '</tr>';
    }).join('');
    var note = t.plan.type === 'invoices' ? '<p class="note">QuaField works out “Paid” from the payments, so a paid invoice shows as Sent until its payment is brought in.</p>' : '';
    return note + '<div class="preview"><table><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table></div>';
  }

  function tableCard(t, open) {
    var type = M.typeById(t.plan.type);
    var options = M.TYPES.concat(M.OTHER).map(function (x) { return '<option value="' + x.id + '"' + (x.id === type.id ? ' selected' : '') + '>' + esc(x.label) + '</option>'; }).join('');
    var unsure = !t.plan.typeSure || Object.keys(t.plan.map).some(function (c) { return !t.plan.map[c].sure; });
    var cols = t.table.columns.map(function (c) {
      var m = t.plan.map[c];
      var sel = '<option value="">Keep with the record</option>' + type.fields.map(function (f) { return '<option value="' + f.k + '"' + (m && m.field === f.k ? ' selected' : '') + '>' + esc(f.label) + '</option>'; }).join('');
      var pill = !m ? '<span class="pill off">Kept aside</span>' : m.sure ? '<span class="pill ok">Matched</span>' : '<span class="pill warn">Please check</span>';
      return '<div class="col' + (m && !m.sure ? ' check' : '') + '"><div class="from"><b>' + esc(t.table.headings[c]) + '</b><small>' + esc(M.sample(t.table, c, 3).join(' · ')) + '</small></div>' +
        (type.id === 'other' ? '<span></span>' : '<select data-col="' + c + '" aria-label="Where ' + esc(t.table.headings[c]) + ' goes">' + sel + '</select>') +
        '<div class="state">' + pill + '</div></div>';
    }).join('');
    var matched = Object.keys(t.plan.map).length;
    return '<article class="card" data-id="' + t.id + '"><div class="file-head"><div><h3>' + esc(shortName(t)) + '</h3><p class="meta">' +
      plural(t.table.rows.length, 'row') + (t.built.records.length !== t.table.rows.length ? ' → ' + plural(t.built.records.length, 'record') : '') + ' · ' + matched + ' of ' + plural(t.table.columns.length, 'column') + ' matched</p></div>' +
      '<div class="kind"><label>This is <select data-kind>' + options + '</select></label>' + (t.plan.typeSure ? '' : '<span class="pill warn">Please check</span>') +
      (unsure ? '<button type="button" class="confirm" data-confirm>Looks right</button>' : '') +
      '<button type="button" class="x" data-remove aria-label="Remove ' + esc(shortName(t)) + '">✕</button></div></div>' +
      '<details data-part="cols"' + (open.cols ? ' open' : '') + '><summary><span>Columns</span>' + (unsure ? ' <span class="pill warn">check</span>' : '') + '</summary><div class="cols">' + cols + '</div></details>' +
      '<details data-part="preview"' + (open.preview ? ' open' : '') + '><summary><span>Preview the first ' + Math.min(15, t.built.records.length) + '</span></summary>' + previewHtml(t) + '</details></article>';
  }

  /* Which sections are open is read from the screen, so a change never folds things up. */
  function openState() {
    var out = {};
    Array.prototype.forEach.call(document.querySelectorAll('#tables article'), function (a) {
      out[a.dataset.id] = { cols: a.querySelector('[data-part=cols]').open, preview: a.querySelector('[data-part=preview]').open };
    });
    return out;
  }

  function render() {
    var open = openState();
    renderSummary();
    $('tables').innerHTML = state.tables.map(function (t) {
      return tableCard(t, open[t.id] || { cols: !t.plan.typeSure || Object.keys(t.plan.map).some(function (c) { return !t.plan.map[c].sure; }), preview: false });
    }).join('');
    var aside = $('aside'), rows = [];
    state.failed.forEach(function (f) { rows.push('<li>' + esc(f.name) + '<small>' + esc(f.why) + '</small></li>'); });
    state.others.forEach(function (f) { rows.push('<li>' + esc(f.name) + '<small>' + esc(f.why) + '</small></li>'); });
    aside.hidden = !rows.length;
    aside.innerHTML = rows.length ? '<div class="card"><h2>' + (state.failed.length ? 'Not read' : 'Set aside') + '</h2><ul class="list">' + rows.join('') + '</ul></div>' : '';
    $('bar').hidden = !(state.tables.length || state.failed.length || state.others.length);
  }

  /* ---------- report ---------- */
  function report() {
    var rows = [['Switch to QuaField: file check', new Date().toLocaleString()], ['Nothing has been imported yet'], [], ['File', 'Type', 'Rows', 'Records', 'Total', 'Records with no readable amount']];
    state.tables.forEach(function (t) {
      var m = t.built.money;
      rows.push([shortName(t), M.typeById(t.plan.type).label, t.table.rows.length, t.built.records.length, m ? M.dollars(m.cents) : '', m ? m.missing : '']);
    });
    rows.push([], ['File', 'Column', 'Goes to']);
    state.tables.forEach(function (t) {
      var type = M.typeById(t.plan.type);
      t.table.columns.forEach(function (c) {
        var m = t.plan.map[c], f = m && type.fields.filter(function (x) { return x.k === m.field; })[0];
        rows.push([shortName(t), t.table.headings[c], f ? f.label + (m.sure ? '' : ' (not confirmed)') : 'Kept with the record']);
      });
      t.table.removed.forEach(function (h) { rows.push([shortName(t), h, 'Left out: private']); });
    });
    rows.push([], ['Needs a look', 'File', 'Row', 'Detail']);
    state.tables.forEach(function (t) {
      t.built.problems.forEach(function (p) { rows.push([p.why, shortName(t), p.row, p.column + ': ' + p.value]); });
      t.built.notes.forEach(function (n) { rows.push(['Note', shortName(t), '', n]); });
    });
    if (cross) {
      cross.duplicates.forEach(function (d) { rows.push(['Possible duplicate customer', d.file, d.row, d.name + ' looks like ' + d.other.name]); });
      cross.orphans.forEach(function (o) { rows.push([o.why, o.file, o.row, o.name]); });
      cross.repeated.forEach(function (o) { rows.push(['Invoice number in two files', o.file, o.row, o.name]); });
    }
    state.failed.forEach(function (f) { rows.push(['Not read', f.name, '', f.why]); });
    state.others.forEach(function (f) { rows.push(['Set aside', f.name, '', f.why]); });
    var url = URL.createObjectURL(new Blob(['\ufeff' + M.toCsv(rows)], { type: 'text/csv' }));
    var a = document.createElement('a');
    a.href = url; a.download = 'QuaField switch report.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  /* ---------- sample company (made up) ---------- */
  function sampleFiles() {
    var enc = new TextEncoder();
    var files = {
      'sample customers.csv': ['Customer ID,Display Name,Company Name,Email,Phone Number,Street,City,State,Zip,Gate Code,Notes',
        '101,Harbor Dental,Harbor Dental LLC,office@harbordental.example,(555) 201-4400,12 Wharf St,Easton,MD,02134,4411#,Call before arriving',
        '102,Maple Ridge School,,facilities@mapleridge.example,555-310-9921,400 Ridge Rd,Easton,MD,21601,,',
        '103,Priya Nandakumar,,priya@example.com,555.882.1200,9 Fern Ct,Denton,MD,21629,,Has two dogs',
        '104,Harbor Dental,,office@harbordental.example,,,,,,,'],
      'sample jobs.csv': ['Job #,Job Title,Customer,Status,Scheduled Start,Total,Assigned To',
        'J-1001,8 camera system,Harbor Dental,Completed,3/14/2026,"$6,480.00",Sam',
        'J-1002,Access control - 6 doors,Maple Ridge School,In Progress,11/02/2026,"$14,250.00",Alex',
        'J-1003,Alarm panel swap,Priya Nandakumar,Waiting on parts,12/21/2026,$890.00,Sam',
        'J-1004,Intercom repair,Cedar Plaza,Scheduled,13/45/2026,TBD,Alex'],
      'sample invoices.csv': ['Invoice Number,Customer,Invoice Date,Due Date,Status,Item,Qty,Unit Price,Invoice Total,Balance Due',
        'INV-2001,Harbor Dental,3/20/2026,4/19/2026,Paid,Dome camera,8,$310.00,"$6,480.00",$0.00',
        'INV-2001,Harbor Dental,3/20/2026,4/19/2026,Paid,Installation labor,1,"$4,000.00","$6,480.00",$0.00',
        'INV-2002,Maple Ridge School,11/10/2026,12/10/2026,Partially Paid,Door hardware deposit,1,"$7,125.00","$7,125.00","$2,125.00"'],
      'sample payments.csv': ['Payment Date,Invoice Number,Amount,Payment Method,Check Number',
        '4/2/2026,INV-2001,"$6,480.00",Check,5521', '11/18/2026,INV-2002,"$5,000.00",ACH transfer,', '12/1/2026,INV-1987,$250.00,Visa,'],
      'sample price book.csv': ['Item Name,SKU,Category,Unit Cost,Unit Price,Quantity On Hand',
        'Dome camera 4MP,CAM-D4,Cameras,182.50,310.00,14', 'Card reader,AC-RDR,Access Control,96.00,185.00,6', 'CAT6 box 1000ft,CBL-C6,Cable,128.00,215.00,3']
    };
    return Object.keys(files).map(function (n) { return { name: n, bytes: enc.encode(files[n].join('\r\n')) }; });
  }

  /* ---------- events ---------- */
  $('pick').addEventListener('change', function (e) { add(Array.prototype.slice.call(e.target.files)); e.target.value = ''; });
  $('sample').addEventListener('click', function () { add(sampleFiles()); });
  $('report').addEventListener('click', report);
  $('reset').addEventListener('click', function () {
    if (!window.confirm('Clear these files from the page? Your own files are not touched.')) return;
    state.tables = []; state.others = []; state.failed = [];
    render();
  });
  var drop = $('drop');
  ['dragenter', 'dragover'].forEach(function (n) { document.addEventListener(n, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  document.addEventListener('dragleave', function (e) { if (!e.relatedTarget) drop.classList.remove('over'); });
  document.addEventListener('drop', function (e) {
    e.preventDefault(); drop.classList.remove('over');
    if (e.dataTransfer) add(Array.prototype.slice.call(e.dataTransfer.files));
  });

  function tableOf(el) {
    var card = el.closest('article');
    return card && state.tables.filter(function (t) { return String(t.id) === card.dataset.id; })[0];
  }
  $('tables').addEventListener('change', function (e) {
    var t = tableOf(e.target);
    if (!t) return;
    if (e.target.hasAttribute('data-kind')) t.plan = M.plan(t.table, e.target.value);
    else if (e.target.dataset.col !== undefined) M.setField(t.plan.map, e.target.dataset.col, e.target.value);
    else return;
    rebuild(t); remember(t); render();
  });
  $('tables').addEventListener('click', function (e) {
    var b = e.target.closest('button'), t = b && tableOf(b);
    if (!t) return;
    if (b.hasAttribute('data-remove')) state.tables = state.tables.filter(function (x) { return x !== t; });
    else if (b.hasAttribute('data-confirm')) {
      t.plan.typeSure = true;
      Object.keys(t.plan.map).forEach(function (c) { t.plan.map[c].sure = true; });
      remember(t);
    } else return;
    render();
  });
})();
