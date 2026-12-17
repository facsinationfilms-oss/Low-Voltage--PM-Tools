/* QuaField "Switch to QuaField": understanding the tables.
   Works out what each table is, which column means what, cleans the values and cross-checks the files.
   Rule throughout: never guess a number. Anything that cannot be read is listed, with its original text.
   To teach it a new column heading, add it to that field's list below. */
(function (root) {
  'use strict';

  /* key, label, kind, other headings that mean the same thing (separated by |) */
  function F(k, label, kind, also) {
    return { k: k, label: label, kind: kind, names: [label].concat(also ? also.split('|') : []) };
  }
  var CUSTOMER_REF = F('customer', 'Customer', 'text', 'customer name|client|client name|account name|bill to|billed to|customer display name');
  var JOB_REF = F('jobRef', 'Job', 'text', 'job name|job title|job number|job id|job|work order');
  var NOTES = F('notes', 'Notes', 'text', 'note|internal notes|comments|description notes|memo');
  var CREATED = F('created', 'Created date', 'date', 'created|created at|created on|date created|date added');
  var LINE = [
    F('lineName', 'Line item', 'text', 'item|item name|line item name|product|service|product service|line item description|item description'),
    F('lineQty', 'Quantity', 'number', 'qty|line quantity|item quantity'),
    F('linePrice', 'Unit price', 'money', 'price each|rate|item price|line unit price'),
    F('lineTotal', 'Line total', 'money', 'line amount|item total|extended price')
  ];
  var MONEY_DOC = [
    F('date', 'Date', 'date', 'invoice date|estimate date|quote date|issue date|issued|date issued|created date|created at|created'),
    F('total', 'Total', 'money', 'total amount|grand total|amount|invoice total|estimate total|quote total'),
    F('subtotal', 'Subtotal', 'money', 'sub total|amount before tax'),
    F('tax', 'Tax', 'money', 'tax amount|sales tax|total tax'),
    F('discount', 'Discount', 'money', 'discount amount|total discount'),
    F('title', 'Title', 'text', 'name|subject|summary')
  ];

  var TYPES = [
    { id: 'customers', label: 'Customers', file: /customer|client/i, needs: [['name', 'company', 'first', 'last']], money: null, fields: [
      F('name', 'Customer name', 'text', 'name|display name|full name|customer|client|client name|account name'),
      F('company', 'Company', 'text', 'company name|business name|organization'),
      F('first', 'First name', 'text', 'first|contact first name'),
      F('last', 'Last name', 'text', 'last|surname|contact last name'),
      F('email', 'Email', 'email', 'email address|e mail|primary email|main email|emails'),
      F('phone', 'Phone', 'phone', 'phone number|primary phone|main phone|mobile|cell|mobile phone|cell phone|main phone s'),
      F('phone2', 'Second phone', 'phone', 'phone 2|alternate phone|alt phone|secondary phone|work phone|home phone'),
      F('street', 'Street address', 'text', 'address|street|street 1|address 1|address line 1|service address|service street|service street 1|property street 1'),
      F('street2', 'Address line 2', 'text', 'street 2|address 2|address line 2|suite|unit|service street 2'),
      F('city', 'City', 'text', 'service city|town'),
      F('state', 'State', 'text', 'province|service state|service province'),
      F('zip', 'ZIP code', 'text', 'zip|postal code|postcode|service zip|service zip code'),
      F('billing', 'Billing address', 'text', 'billing street|billing street 1|billing address 1'),
      F('source', 'Lead source', 'text', 'source|referred by'),
      NOTES, CREATED
    ] },
    { id: 'contacts', label: 'Contacts', file: /contact/i, needs: [['name', 'first', 'last'], ['customer', 'role', 'email', 'phone']], money: null, fields: [
      F('name', 'Contact name', 'text', 'name|full name|contact'), F('first', 'First name', 'text', 'first'), F('last', 'Last name', 'text', 'last'),
      CUSTOMER_REF, F('role', 'Role', 'text', 'title|job title|position'),
      F('email', 'Email', 'email', 'email address|e mail'), F('phone', 'Phone', 'phone', 'phone number|mobile|cell'),
      F('phone2', 'Second phone', 'phone', 'phone 2|alternate phone'), NOTES
    ] },
    { id: 'jobs', label: 'Jobs', file: /job|work ?order|project/i, needs: [['name', 'number'], ['customer', 'status', 'start', 'address']], money: 'value', fields: [
      F('number', 'Job number', 'text', 'job id|job no|work order number|number|id'),
      F('name', 'Job name', 'text', 'job title|title|name|job|summary|subject|work order'),
      CUSTOMER_REF,
      F('status', 'Status', 'status', 'job status|status name|stage'),
      F('jobType', 'Job type', 'text', 'type|category|service type'),
      F('address', 'Job address', 'text', 'address|location|service address|job location|property address|service street'),
      F('start', 'Start date', 'date', 'start|start time|scheduled date|schedule date|scheduled start|scheduled start date|visit date'),
      F('end', 'End date', 'date', 'end|end time|completed date|completion date|scheduled end|closed date'),
      F('assigned', 'Assigned to', 'text', 'assigned|technician|technicians|assignee|team|assigned team members'),
      F('value', 'Job value', 'money', 'total|amount|job total|total price|contract amount|value'),
      F('po', 'PO number', 'text', 'po|purchase order|customer po'),
      F('notes', 'Notes', 'text', 'description|job description|instructions|internal notes|note'),
      CREATED
    ] },
    { id: 'quotes', label: 'Quotes / estimates', file: /quote|estimate|proposal/i, needs: [['number'], ['total', 'lineName', 'customer']], money: 'total', lines: true, fields: [
      F('number', 'Quote number', 'text', 'estimate number|estimate no|quote no|estimate id|quote id|estimate|quote|number|id'),
      CUSTOMER_REF, JOB_REF,
      F('status', 'Status', 'status', 'estimate status|quote status|status name'),
      F('validUntil', 'Valid until', 'date', 'expiration date|expires|expiry date|due date'),
      NOTES
    ].concat(MONEY_DOC, LINE) },
    { id: 'invoices', label: 'Invoices', file: /invoice/i, needs: [['number'], ['total', 'balance', 'lineName', 'customer']], money: 'total', lines: true, fields: [
      F('number', 'Invoice number', 'text', 'invoice no|invoice id|invoice|number|id'),
      CUSTOMER_REF, JOB_REF,
      F('status', 'Status', 'status', 'invoice status|status name|payment status'),
      F('due', 'Due date', 'date', 'date due|payment due date'),
      F('paid', 'Amount paid', 'money', 'paid|payments|total paid'),
      F('balance', 'Balance due', 'money', 'balance|amount due|open balance|outstanding|remaining balance'),
      NOTES
    ].concat(MONEY_DOC, LINE) },
    { id: 'payments', label: 'Payments', file: /payment|transaction|deposit/i, needs: [['amount'], ['invoiceRef', 'method', 'date']], money: 'amount', fields: [
      F('date', 'Payment date', 'date', 'date|paid on|paid date|date paid|transaction date|created at'),
      F('amount', 'Amount', 'money', 'payment amount|amount paid|paid|total'),
      F('invoiceRef', 'Invoice number', 'text', 'invoice|invoice no|invoice id|applied to'),
      CUSTOMER_REF,
      F('method', 'Method', 'method', 'payment method|payment type|type'),
      F('reference', 'Reference', 'text', 'reference number|check number|check no|transaction id|confirmation'),
      NOTES
    ] },
    { id: 'items', label: 'Price book / items', file: /item|price ?book|product|service|material|inventory|catalog/i, needs: [['name'], ['price', 'cost', 'sku']], money: null, fields: [
      F('name', 'Item name', 'text', 'name|item|product name|service name|title|product service'),
      F('desc', 'Description', 'text', 'item description|long description|details'),
      F('sku', 'Part number', 'text', 'sku|item number|model|model number|part no|item code|code'),
      F('category', 'Category', 'text', 'item category|group'),
      F('mfr', 'Manufacturer', 'text', 'brand|make'),
      F('vendor', 'Vendor', 'text', 'supplier|preferred vendor'),
      F('cost', 'Cost', 'money', 'unit cost|our cost|purchase cost'),
      F('price', 'Price', 'money', 'unit price|sell price|sales price|retail price|rate|default price|selling price'),
      F('unit', 'Unit', 'text', 'unit of measure|uom'),
      F('onHand', 'On hand', 'number', 'quantity on hand|quantity|qty|in stock|stock|qty on hand|available quantity'),
      F('taxable', 'Taxable', 'text', 'tax'),
      F('barcode', 'Barcode', 'text', 'upc|ean|bar code')
    ] },
    { id: 'expenses', label: 'Expenses', file: /expense|receipt/i, needs: [['amount'], ['vendor', 'category']], money: 'amount', fields: [
      F('date', 'Date', 'date', 'expense date|purchase date|created at'),
      F('amount', 'Amount', 'money', 'total|cost|expense amount'),
      F('vendor', 'Vendor', 'text', 'merchant|supplier|paid to|payee'),
      F('category', 'Category', 'text', 'expense category|type'),
      F('desc', 'Description', 'text', 'description|memo|notes|title|name'),
      JOB_REF, F('paidBy', 'Paid by', 'text', 'employee|submitted by|user')
    ] }
  ];
  var OTHER = { id: 'other', label: 'Something else (keep as it is)', file: /$^/, needs: [], money: null, fields: [] };
  function typeById(id) { for (var i = 0; i < TYPES.length; i++) if (TYPES[i].id === id) return TYPES[i]; return OTHER; }

  /* ---------- headings ---------- */
  function norm(s) {
    return String(s == null ? '' : s).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
      .replace(/#/g, ' number ').replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function headingScore(heading, field) {
    var h = norm(heading), best = 0;
    if (!h) return 0;
    var words = h.split(' ');
    field.names.forEach(function (name, i) {
      var n = norm(name);
      if (n === h) best = Math.max(best, i === 0 ? 1 : 0.95);
      else if (n.replace(/ /g, '') === h.replace(/ /g, '')) best = Math.max(best, 0.9);
      else {
        var nw = n.split(' ');
        if (nw.every(function (w) { return words.indexOf(w) >= 0; })) best = Math.max(best, 0.7 * nw.length / words.length);
      }
    });
    return best;
  }

  /* ---------- values ---------- */
  function clean(v) { return String(v == null ? '' : v).replace(/\u00a0/g, ' ').trim(); }

  /** Money as whole cents, or null when it cannot be read with certainty. */
  function money(v) {
    var s = clean(v), neg = false;
    if (!s) return null;
    var par = /^\((.*)\)$/.exec(s);
    if (par) { neg = true; s = par[1]; }
    s = s.replace(/\s|USD|CAD|US\$|\$|£|€/gi, '');
    if (s.charAt(0) === '-') { neg = !neg; s = s.slice(1); }
    if (!/^(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?$/.test(s) || !/\d/.test(s)) return null;
    var cents = Math.round(parseFloat(s.replace(/,/g, '')) * 100);
    return neg && cents ? -cents : cents;
  }
  function number(v) {
    var s = clean(v).replace(/,(?=\d{3}(\D|$))/g, '');
    return /^-?(\d+(\.\d+)?|\.\d+)$/.test(s) ? parseFloat(s) : null;
  }

  var MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function ymd(y, m, d) {
    if (y < 100) y += y < 70 ? 2000 : 1900;
    var t = new Date(Date.UTC(y, m - 1, d));
    if (y < 1950 || y > 2100 || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
    return t.toISOString().slice(0, 10);
  }
  var SLASH = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})(?!\d)/;
  /** order: 'mdy' or 'dmy' for all-number dates. */
  function date(v, order) {
    var s = clean(v), m;
    if (!s) return null;
    if ((m = /^(\d{4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})(?!\d)/.exec(s))) return ymd(+m[1], +m[2], +m[3]);
    if ((m = SLASH.exec(s))) return order === 'dmy' ? ymd(+m[3], +m[2], +m[1]) : ymd(+m[3], +m[1], +m[2]);
    s = s.replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+/i, '');
    if ((m = /^([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/i.exec(s))) {
      var i = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
      return i < 0 ? null : ymd(+m[3], i + 1, +m[2]);
    }
    if ((m = /^(\d{1,2})[\s\-]([a-z]{3,9})[\s\-,]+(\d{2,4})/i.exec(s))) {
      var j = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
      return j < 0 ? null : ymd(+m[3], j + 1, +m[1]);
    }
    if (/^\d{5}(\.\d+)?$/.test(s) && +s > 25000 && +s < 70000) return new Date(Date.UTC(1899, 11, 30) + Math.floor(+s) * 864e5).toISOString().slice(0, 10);
    return null;
  }
  /** Looks at a whole column to tell month-first from day-first. */
  function dateOrder(values) {
    var first = false, second = false, either = false;
    values.forEach(function (v) {
      var m = SLASH.exec(clean(v));
      if (!m) return;
      if (+m[1] > 12) first = true;
      else if (+m[2] > 12) second = true;
      else if (+m[1] !== +m[2]) either = true;
    });
    if (first && second) return { order: 'mdy', problem: 'This column mixes month-first and day-first dates.' };
    if (first) return { order: 'dmy', problem: '' };
    if (second) return { order: 'mdy', problem: '' };
    return { order: 'mdy', problem: either ? 'Every date here could be read two ways. They were read month first (US).' : '' };
  }

  function isEmail(v) { return /[^\s@]+@[^\s@]+\.[^\s@]+/.test(v); }
  function isPhone(v) { var d = v.replace(/\D/g, ''); return /^[+\d(][\d\s().+\-]*(\s*(x|ext\.?)\s*\d+)?$/i.test(v) && d.length >= 7 && d.length <= 17; }

  var STATUS = {
    jobs: [['done', /complete|closed|done|finished|paid/], ['hold', /hold|paused|waiting/], ['changeorder', /change order/], ['invoice', /to invoice|ready to invoice|needs invoic|requires invoic/],
      ['active', /progress|active|started|on the way|en route/], ['quoted', /quote sent|quoted|estimate sent|awaiting approval/], ['quoting', /quoting|estimating|needs quote/],
      ['scheduled', /scheduled|upcoming|booked/], ['lead', /new|lead|unscheduled|pending|request/]],
    quotes: [['declined', /declin|reject|lost/], ['accepted', /accept|approv|won|sold|convert|signed/], ['viewed', /view|opened/], ['sent', /sent|awaiting|pending|open/], ['draft', /draft|new|created/]],
    invoices: [['void', /void|cancel|write ?off/], ['draft', /draft|unsent|not sent/], ['viewed', /view|opened/], ['sent', /sent|paid|due|open|partial|unpaid|awaiting|outstanding/]]
  };
  function status(type, v) {
    var s = clean(v).toLowerCase(), list = STATUS[type];
    if (!s || !list) return null;
    for (var i = 0; i < list.length; i++) if (list[i][1].test(s)) return list[i][0];
    return null;
  }
  var STATUS_LABEL = { lead: 'Lead', quoting: 'Quoting', quoted: 'Quote sent', scheduled: 'Start date scheduled', active: 'In progress', changeorder: 'Need change order',
    hold: 'On hold', invoice: 'Send invoice', done: 'Completed', draft: 'Draft', sent: 'Sent', viewed: 'Viewed', accepted: 'Accepted', declined: 'Declined', 'void': 'Void',
    check: 'Check', ach: 'Bank transfer / ACH', card: 'Card', cash: 'Cash', zelle: 'Zelle / Venmo', other: 'Other' };
  function method(v) {
    var s = clean(v).toLowerCase();
    if (!s) return null;
    if (/ach|bank|transfer|eft|wire/.test(s)) return 'ach';
    if (/card|visa|master|amex|discover|credit|debit|stripe/.test(s)) return 'card';
    if (/che(ck|que)/.test(s)) return 'check';
    if (/cash/.test(s)) return 'cash';
    if (/zelle|venmo/.test(s)) return 'zelle';
    return 'other';
  }

  /* ---------- private numbers that must never be carried over ---------- */
  var SECRET_HEADING = /(^| )(ssn|social security|password|passcode|cvv|cvc|routing number|bank account|card number|credit card number|cc number|tax id|drivers? licen[cs]e)( |$)/;
  function looksLikeCard(v) {
    var d = String(v).replace(/[\s\-]/g, '');
    // real card ranges only, so equipment numbers such as a communicator IMEI are not mistaken for cards
    if (!/^(3[47]\d{13}|(4\d{3}|5[1-5]\d\d|2[2-7]\d\d|6011|65\d\d)\d{12})$/.test(d)) return false;
    var sum = 0;
    for (var i = 0; i < d.length; i++) {
      var n = +d[d.length - 1 - i];
      if (i % 2) { n *= 2; if (n > 9) n -= 9; }
      sum += n;
    }
    return sum % 10 === 0;
  }
  function redact(v) {
    return String(v).replace(/(?<![\d])\d(?:[ \-]?\d){14,15}(?![\d])/g, function (m) { return looksLikeCard(m) ? '[card number removed]' : m; })
      .replace(/(?<![\d\-])\d{3}-\d{2}-\d{4}(?![\d\-])/g, '[ID number removed]');
  }

  /* ---------- table shape ---------- */
  function headerRow(rows) {
    var best = 0, bestScore = -1;
    for (var i = 0; i < Math.min(rows.length, 12); i++) {
      var seen = {}, score = 0;
      rows[i].forEach(function (c) {
        var s = clean(c);
        if (!s || s.length > 60 || seen[s.toLowerCase()] || money(s) !== null || date(s, 'mdy') || isEmail(s)) return;
        seen[s.toLowerCase()] = 1; score++;
        if (TYPES.some(function (t) { return t.fields.some(function (f) { return headingScore(s, f) >= 0.9; }); })) score += 2;
      });
      if (score > bestScore) { best = i; bestScore = score; }
    }
    return best;
  }

  function prepare(table) {
    var rows = table.rows, h = headerRow(rows), head = rows[h] || [];
    var data = [], rowNumbers = [], width = head.length;
    for (var i = h + 1; i < rows.length; i++) {
      var r = rows[i];
      if (!r.some(function (c) { return clean(c) !== ''; })) continue;
      var first = clean(r[0]).toLowerCase(), filled = r.filter(function (c) { return clean(c) !== ''; }).length;
      if (/^(grand )?totals?:?$/.test(first) && filled < Math.max(3, width / 2)) continue;   // a totals line at the bottom is not a record
      data.push(r); rowNumbers.push(i + 1);
      if (r.length > width) width = r.length;
    }
    var headings = [], removed = [];
    for (var c = 0; c < width; c++) headings.push(clean(head[c]) || 'Column ' + (c + 1));
    var used = [];
    headings.forEach(function (name, c) {
      var vals = data.map(function (r) { return clean(r[c]); }).filter(Boolean);
      if (!vals.length) return;
      if (SECRET_HEADING.test(norm(name)) || vals.filter(looksLikeCard).length > vals.length * 0.3) { removed.push(name); return; }
      used.push(c);
    });
    var scrubbed = 0;
    var values = data.map(function (r) {
      var o = [];
      used.forEach(function (c) {
        var was = clean(r[c]);
        o[c] = redact(was);
        if (o[c] !== was) scrubbed++;
      });
      return o;
    });
    if (scrubbed) removed.push('Card or ID numbers typed inside other fields (' + scrubbed + ')');
    return { file: table.file, sheet: table.sheet, headings: headings, columns: used, removed: removed, rows: values, rowNumbers: rowNumbers };
  }

  function sample(t, c, max) {
    var out = [];
    for (var i = 0; i < t.rows.length && out.length < (max || 200); i++) if (t.rows[i][c]) out.push(t.rows[i][c]);
    return out;
  }
  function share(values, test) { return values.length ? values.filter(test).length / values.length : 0; }

  /** Best column for every field of one type. Returns {map: {column: {field, sure}}, points} */
  function matchColumns(t, type) {
    var pairs = [];
    t.columns.forEach(function (c) {
      var vals = sample(t, c);
      type.fields.forEach(function (f, fi) {
        var s = headingScore(t.headings[c], f);
        if (f.kind === 'email' || f.kind === 'phone') {
          var fit = share(vals, f.kind === 'email' ? isEmail : isPhone);
          if (!s && fit > 0.8 && (f.k === 'email' || f.k === 'phone')) s = 0.5;
          else if (s && fit < 0.4) s *= 0.4;
        } else if (s && (f.kind === 'money' || f.kind === 'number')) {
          if (share(vals, function (v) { return money(v) !== null; }) < 0.5) s *= 0.3;
        } else if (s && f.kind === 'date') {
          if (share(vals, function (v) { return date(v, 'mdy') !== null || date(v, 'dmy') !== null; }) < 0.5) s *= 0.3;
        }
        if (s >= 0.34) pairs.push({ c: c, f: f, s: s, fi: fi });
      });
    });
    pairs.sort(function (a, b) { return b.s - a.s || a.fi - b.fi || a.c - b.c; });
    var map = {}, taken = {}, points = 0;
    pairs.forEach(function (p) {
      if (map[p.c] || taken[p.f.k]) return;
      map[p.c] = { field: p.f.k, sure: p.s >= 0.85 };
      taken[p.f.k] = 1; points += p.s;
    });
    return { map: map, points: points, taken: taken };
  }

  function detect(t) {
    var name = (t.file.split('/').pop() + ' ' + (t.sheet || '')).replace(/[_\-.]+/g, ' ');
    var scored = TYPES.map(function (type) {
      var m = matchColumns(t, type);
      var ok = type.needs.every(function (group) { return group.some(function (k) { return m.taken[k]; }); });
      var score = m.points + (type.file.test(name) ? 2.5 : 0) - (ok ? 0 : 4);
      if ((type.id === 'invoices' || type.id === 'quotes') && t.columns.some(function (c) { return norm(t.headings[c]).indexOf(type.id === 'invoices' ? 'invoice' : 'estimate') === 0 || norm(t.headings[c]).indexOf(type.id === 'invoices' ? 'invoice' : 'quote') === 0; })) score += 1;
      return { id: type.id, score: score, ok: ok };
    }).sort(function (a, b) { return b.score - a.score; });
    var best = scored[0];
    if (!best || !best.ok || best.score < 1) return { type: 'other', sure: false };
    return { type: best.id, sure: best.score - scored[1].score >= 1.5 };
  }

  /** A fingerprint of the headings, so a choice can be remembered for the next export. */
  function signature(t) { return t.headings.map(norm).join('|'); }

  /** saved: {type, fields: {heading: fieldKey or ''}} from an earlier run */
  function plan(t, typeId, saved) {
    var guess = typeId ? { type: typeId, sure: true } : saved ? { type: saved.type, sure: true } : detect(t);
    var type = typeById(guess.type), map = matchColumns(t, type).map;
    if (saved && saved.type === guess.type) {
      t.columns.forEach(function (c) {
        var key = norm(t.headings[c]);
        if (!(key in saved.fields)) return;
        var want = saved.fields[key];
        delete map[c];
        if (want && type.fields.some(function (f) { return f.k === want; })) setField(map, c, want);
      });
    }
    return { type: guess.type, typeSure: guess.sure, map: map };
  }
  /** One field lives in one column: choosing it here takes it away from anywhere else. */
  function setField(map, column, field) {
    Object.keys(map).forEach(function (c) { if (map[c].field === field) delete map[c]; });
    if (field) map[column] = { field: field, sure: true };
    else delete map[column];
  }

  /* ---------- records ---------- */
  function nameKey(v) {
    return clean(v).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ')
      .replace(/\b(llc|inc|incorporated|corp|corporation|co|company|ltd)\b/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function build(t, p) {
    var type = typeById(p.type), fields = {}, orders = {}, notes = [], problems = [];
    type.fields.forEach(function (f) { fields[f.k] = f; });
    Object.keys(p.map).forEach(function (c) {
      var f = fields[p.map[c].field];
      if (!f || f.kind !== 'date') return;
      var o = dateOrder(sample(t, +c, 100000));
      orders[c] = o.order;
      if (o.problem) notes.push(t.headings[c] + ': ' + o.problem);
    });
    var unknownStatus = {};
    var records = t.rows.map(function (row, i) {
      var rec = { row: t.rowNumbers[i], v: {}, extra: {}, raw: {}, lines: [] };
      t.columns.forEach(function (c) {
        var text = row[c];
        if (!text) return;
        var m = p.map[c], f = m && fields[m.field];
        if (!f) { rec.extra[t.headings[c]] = text; return; }
        var val = text;
        if (f.kind === 'money') val = money(text);
        else if (f.kind === 'number') val = number(text);
        else if (f.kind === 'date') val = date(text, orders[c]);
        else if (f.kind === 'status') {
          val = status(type.id, text);
          if (val === null) unknownStatus[text] = (unknownStatus[text] || 0) + 1;
        } else if (f.kind === 'method') val = method(text);
        rec.raw[f.k] = text;
        if (val === null) {
          rec.extra[t.headings[c]] = text;   // never lost: the original stays with the record
          if (f.kind !== 'status') problems.push({ row: rec.row, column: t.headings[c], value: text, why: 'Not a readable ' + (f.kind === 'money' ? 'amount' : f.kind) });
        } else rec.v[f.k] = val;
      });
      var v = rec.v;
      if ((type.id === 'customers' || type.id === 'contacts') && !v.name) {
        v.name = [v.first, v.last].filter(Boolean).join(' ') || v.company || '';
        if (!v.name) delete v.name;
      }
      return rec;
    });

    if (type.lines) records = groupLines(records, problems, t);
    else {
      var seen = {}, same = 0;
      records.forEach(function (r) { var k = JSON.stringify([r.v, r.extra]); if (seen[k]) same++; seen[k] = 1; });
      if (same) notes.push(same + ' row' + (same > 1 ? 's are' : ' is') + ' an exact copy of another row. Nothing was removed; check before importing.');
    }
    Object.keys(unknownStatus).forEach(function (s) {
      notes.push('Status "' + s + '" (' + unknownStatus[s] + ') has no match in QuaField. The word is kept with each record.');
    });
    var totalField = type.money, total = 0, counted = 0, missing = 0;
    if (totalField) records.forEach(function (r) {
      if (typeof r.v[totalField] === 'number') { total += r.v[totalField]; counted++; } else missing++;
    });
    return { type: type.id, records: records, problems: problems, notes: notes, money: totalField ? { cents: total, counted: counted, missing: missing } : null };
  }

  /* One quote or invoice often fills several rows, one per line item. Count it once. */
  var LINE_KEYS = ['lineName', 'lineQty', 'linePrice', 'lineTotal'];
  function groupLines(records, problems, t) {
    var byNumber = {}, out = [];
    records.forEach(function (r) {
      var line = null;
      LINE_KEYS.forEach(function (k) { if (k in r.v) { line = line || { row: r.row }; line[k] = r.v[k]; delete r.v[k]; delete r.raw[k]; } });
      var key = r.v.number ? clean(r.v.number).toLowerCase() : '';
      var head = key && byNumber[key];
      if (!head) {
        if (line) r.lines.push(line);
        if (key) byNumber[key] = r;
        out.push(r);
        return;
      }
      var clash = ['total', 'customer', 'date'].filter(function (k) { return k in r.v && k in head.v && r.v[k] !== head.v[k]; });
      if (clash.length || !line) {
        problems.push({ row: r.row, column: 'Number', value: r.v.number, why: clash.length ? 'Same number as row ' + head.row + ' but a different ' + clash.join(' and ') : 'Same number appears twice (row ' + head.row + ')' });
        if (line) r.lines.push(line);
        out.push(r);
        return;
      }
      Object.keys(r.v).forEach(function (k) { if (!(k in head.v)) head.v[k] = r.v[k]; });
      Object.keys(r.extra).forEach(function (k) {
        if (!(k in head.extra)) head.extra[k] = r.extra[k];
        else if (head.extra[k] !== r.extra[k]) (line.extra || (line.extra = {}))[k] = r.extra[k];
      });
      head.lines.push(line);
    });
    out.forEach(function (r) {
      if ('total' in r.v || !r.lines.length || !r.lines.every(function (l) { return typeof l.lineTotal === 'number'; })) return;
      r.v.total = r.lines.reduce(function (a, l) { return a + l.lineTotal; }, 0);
      r.totalFromLines = true;
    });
    return out;
  }

  /* ---------- checks across all the files ---------- */
  function crossCheck(sets) {
    var customers = {}, emails = {}, invoices = {}, haveCustomers = false, haveInvoices = false;
    var duplicates = [], orphans = [], repeated = [];
    sets.forEach(function (s) {
      s.records.forEach(function (r) {
        if (s.type === 'customers') {
          haveCustomers = true;
          var names = [r.v.name, r.v.company].filter(Boolean).map(nameKey).filter(Boolean);
          var mail = r.v.email ? r.v.email.toLowerCase() : '';
          var twin = customers[names[0]] || (mail && emails[mail]);
          if (twin) duplicates.push({ file: s.file, row: r.row, name: r.v.name || mail, other: twin });
          var here = { file: s.file, row: r.row, name: r.v.name || mail };
          names.forEach(function (n) { customers[n] = customers[n] || here; });
          if (mail) emails[mail] = emails[mail] || here;
        }
        if (s.type === 'invoices' && r.v.number) {
          haveInvoices = true;
          var k = clean(r.v.number).toLowerCase();
          if (invoices[k] && invoices[k] !== s) repeated.push({ file: s.file, row: r.row, name: 'Invoice ' + r.v.number });
          invoices[k] = invoices[k] || s;
        }
      });
    });
    var linked = 0, checked = 0;
    sets.forEach(function (s) {
      s.records.forEach(function (r) {
        if (haveCustomers && s.type !== 'customers' && r.v.customer) {
          checked++;
          if (customers[nameKey(r.v.customer)]) linked++;
          else orphans.push({ file: s.file, row: r.row, name: r.v.customer, why: 'No customer by this name in the customer file' });
        }
        if (haveInvoices && s.type === 'payments') {
          var ref = r.v.invoiceRef ? clean(r.v.invoiceRef).toLowerCase() : '';
          checked++;
          if (ref && invoices[ref]) linked++;
          else orphans.push({ file: s.file, row: r.row, name: ref ? 'Invoice ' + r.v.invoiceRef : 'Payment', why: ref ? 'That invoice is not in the invoice file' : 'No invoice number on this payment' });
        }
      });
    });
    return { duplicates: duplicates, orphans: orphans, repeated: repeated, linked: linked, checked: checked };
  }

  /* ---------- report ---------- */
  function dollars(cents) {
    return (cents < 0 ? '-$' : '$') + (Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\$?[\d,.]+$/.test(s)) s = "'" + s;   // stop spreadsheets running it as a formula
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCsv(rows) { return rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n'); }

  var api = {
    TYPES: TYPES, OTHER: OTHER, typeById: typeById, STATUS_LABEL: STATUS_LABEL,
    norm: norm, money: money, number: number, date: date, dateOrder: dateOrder, status: status, method: method, redact: redact,
    prepare: prepare, detect: detect, plan: plan, setField: setField, signature: signature, build: build,
    crossCheck: crossCheck, sample: sample, dollars: dollars, toCsv: toCsv, nameKey: nameKey
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.QFMatch = api;
})(this);
