// Paste into the spreadsheet's bound script. All host commands and helpers are private.
const HOME_ = 'https://awoliver335.github.io/graduation-rsvp/';
const PACIFIC_ = 'America/Los_Angeles';
const ROSTER_ = 'Guest List';
const EVENTS_ = 'Events';
const RESPONSES_ = 'RSVPs';
const SUMMARY_ = 'Summary';
const HEADERS_ = {
  'Guest List': ['Household', 'Dinner Seats', 'Party Seats', 'Active', 'Household ID',
    'Invitation revision', 'Test label', 'Link fingerprint', 'Code fingerprint'],
  Events: ['Event ID', 'Title', 'Date', 'Start', 'End', 'Venue', 'Address', 'Directions',
    'Parking', 'Access notes', 'RSVP cutoff', 'Private notes', 'Date confirmed',
    'Time confirmed', 'Location confirmed'],
  RSVPs: ['Household ID', 'Household', 'Dinner status', 'Dinner count', 'Dinner allowance',
    'Party status', 'Party count', 'Party allowance', 'Note', 'First response (PT)',
    'Last response (PT)', 'Row revision', 'Active', 'Dinner reply (PT)', 'Party reply (PT)',
    'Last request', 'Request fingerprint', 'Test label'],
  Summary: ['Event', 'Invited households', 'Attending households', 'Confirmed people',
    'Declines', 'Pending households', 'Response rate', 'Last response (PT)']
};
// Zero-based columns in the two household tables.
const TYPES_ = [
  { id: 'dinner', label: 'Dinner', seats: 1, status: 2, replied: 13 },
  { id: 'party', label: 'Party', seats: 2, status: 5, replied: 14 }
];
const SAMPLES_ = [
  ['dinner', 'Rivera household', 1, 0],
  ['party', 'Chen household', 0, 2],
  ['both', 'Taylor household', 2, 4]
];

function onOpen() {
  if (!SpreadsheetApp.getActiveSpreadsheet()) return;
  SpreadsheetApp.getUi().createMenu('Graduation')
    .addItem('Set up tracker', 'setup_')
    .addItem('Add test households', 'addTests_')
    .addItem('Remove test households', 'removeTests_')
    .addSeparator()
    .addItem('Prepare invitations', 'prepareInvitations_')
    .addItem('View & print invitations', 'viewInvitations_')
    .addItem('Replace selected link', 'replaceLink_')
    .addSeparator()
    .addItem('Change invitation URL', 'changeUrl_')
    .addToUi();
}

function check_(condition, message) {
  if (!condition) throw new Error(message || 'Review the tracker and run Prepare invitations.');
}

function withLock_(work) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { ok: false, error: 'busy' };
  try {
    return work();
  } finally {
    lock.releaseLock();
  }
}

// Never rely on the effective user alone. Web apps run as the deployer.
function ownerCommand_(action, setup) {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  if (!book) return;
  const ui = SpreadsheetApp.getUi();
  try {
    const owner = book.getOwner();
    const active = Session.getActiveUser().getEmail();
    check_(owner && active && active === owner.getEmail(), 'Open the original sheet as its owner.');
    const props = PropertiesService.getScriptProperties();
    const settings = props.getProperties();
    check_((setup && !settings.trackerId) || settings.trackerId === book.getId(),
      'Run Set up tracker in the original spreadsheet.');
    if (!setup) check_(settings.signingKey, 'Run Set up tracker first.');
    const result = action(book, settings, ui, props);
    if (result) ui.alert(result.error === 'busy' ? 'Tracker busy. Please try again.' : result);
  } catch (error) {
    ui.alert('Graduation', error.message, ui.ButtonSet.OK);
  }
}

function verifyHeaders_(name, found) {
  const headers = HEADERS_[name];
  check_(headers.every((h, i) => h === found[i]),
    'Header conflict in ' + name + '. Move unrelated data to another tab or restore the tracker headers.');
}

function setup_() {
  ownerCommand_((book, settings, ui, props) => withLock_(() => {
    const names = Object.keys(HEADERS_);
    names.forEach(name => {
      const sheet = book.getSheetByName(name);
      if (!sheet || sheet.getLastRow() === 0) return;
      const width = Math.min(sheet.getMaxColumns(), HEADERS_[name].length);
      verifyHeaders_(name, sheet.getRange(1, 1, 1, width).getValues()[0]);
    });
    const prior = book.getSheetByName(ROSTER_);
    if (!settings.signingKey && prior && prior.getLastRow() > 1) {
      check_(!prior.getRange(2, 5, prior.getLastRow() - 1, 1).getValues().some(r => r[0]),
        'The original signing key is missing. Restore Script Properties before proceeding.');
    }
    // Read again after acquiring the lock so simultaneous initial setup cannot rotate the key.
    props.setProperties({
      trackerId: book.getId(),
      signingKey: props.getProperty('signingKey') || Utilities.getUuid() + Utilities.getUuid(),
      baseUrl: props.getProperty('baseUrl') || HOME_
    });
    names.forEach(name => {
      const sheet = book.getSheetByName(name) || book.insertSheet(name);
      const width = HEADERS_[name].length;
      if (sheet.getMaxColumns() < width) {
        sheet.insertColumnsAfter(sheet.getMaxColumns(), width - sheet.getMaxColumns());
      }
      ensureSpace_(sheet, 3);
      if (!sheet.getLastRow()) sheet.getRange(1, 1, 1, width).setValues([HEADERS_[name]]);
      styleTable_(sheet, name);
    });
    const events = table_(book, EVENTS_);
    const byId = indexRows_(events, 0);
    TYPES_.forEach(type => {
      if (!byId.has(type.id)) {
        const v = Array(HEADERS_[EVENTS_].length).fill('');
        v[0] = type.id;
        v[1] = type.label;
        v[12] = v[13] = v[14] = false;
        appendRows_(events.sheet, [v]);
      }
    });
    summary_(book.getSheetByName(SUMMARY_));
    SpreadsheetApp.flush();
    return 'Tracker ready. Edit the gold columns in Events and Guest List. Use Prepare invitations after roster edits, then View & print invitations. Try Add test households before sharing.';
  }), true);
}

function styleTable_(sheet, name) {
  const width = HEADERS_[name].length;
  const rows = sheet.getMaxRows();
  sheet.setFrozenRows(1);
  if (!sheet.getFilter()) sheet.getRange(1, 1, rows, width).createFilter();
  sheet.setColumnWidths(1, width, 155);
  sheet.setColumnWidth(1, 210);
  sheet.setRowHeight(1, 44);
  sheet.getRange(1, 1, 1, width).setBackground('#780000').setFontColor('#ffffff')
    .setFontWeight('bold').setWrap(true);
  const editable = (start, count) => {
    sheet.getRange(1, start, 1, count).setBackground('#ffcc00').setFontColor('#231d1b');
  };
  const body = (start, count) => sheet.getRange(2, start, rows - 1, count);
  const check = SpreadsheetApp.newDataValidation().requireCheckbox().setAllowInvalid(false).build();
  if (name === ROSTER_) {
    editable(1, 4);
    body(1, 1).setNumberFormat('@');
    body(2, 2).setDataValidation(SpreadsheetApp.newDataValidation()
      .requireFormulaSatisfied('=AND(ISNUMBER(B2),B2=INT(B2),B2>=0,B2<=999)')
      .setHelpText('Enter a whole number from 0 to 999. Zero means uninvited.')
      .setAllowInvalid(false).build());
    body(4, 1).setDataValidation(check);
    sheet.hideColumns(8, 2);
  } else if (name === EVENTS_) {
    editable(2, width - 1);
    body(3, 1).setNumberFormat('yyyy-mm-dd');
    body(4, 2).setNumberFormat('hh:mm');
    body(11, 1).setNumberFormat('yyyy-mm-dd hh:mm');
    body(13, 3).setDataValidation(check);
    sheet.setColumnWidth(2, 240);
    sheet.setColumnWidth(7, 300);
  } else if (name === RESPONSES_) {
    sheet.setColumnWidth(2, 210);
    sheet.setColumnWidth(9, 275);
    body(2, 1).setNumberFormat('@');
    body(9, 1).setNumberFormat('@').setWrap(true);
    body(10, 2).setNumberFormat('yyyy-mm-dd hh:mm:ss');
    body(14, 2).setNumberFormat('yyyy-mm-dd hh:mm:ss');
    sheet.hideColumns(16, 2);
    // Retain other rules and refresh only our status rules.
    const rules = sheet.getConditionalFormatRules().filter(rule => {
      const condition = rule.getBooleanCondition();
      return !condition || !condition.getCriteriaValues().some(s => String(s).includes('AO:status'));
    });
    [['Pending', '#fff0bb'], ['Yes', '#c5efda'], ['No', '#ffdcd8'], ['Not invited', '#e6e7eb']]
      .forEach(([label, color]) => {
        [3, 6].forEach(col => {
          const source = String.fromCharCode(64 + col) + '2';
          rules.push(SpreadsheetApp.newConditionalFormatRule()
            .whenFormulaSatisfied('=AND(' + source + '="' + label + '",N("AO:status")=0)')
            .setBackground(color).setFontColor('#231d1b').setRanges([body(col, 1)]).build());
        });
      });
    sheet.setConditionalFormatRules(rules);
  }
}

function summary_(sheet) {
  const rows = TYPES_.map((type, i) => {
    const [status, count, seats, timestamp] = (i ? ['F', 'G', 'H', 'O'] : ['C', 'D', 'E', 'N'])
      .map(col => 'RSVPs!' + col + '2:' + col);
    const invited = 'RSVPs!M2:M,TRUE,' + seats + ',">0"';
    const yes = invited + ',' + status + ',"Yes"';
    const row = i + 2;
    return [
      type.label,
      '=COUNTIFS(' + invited + ')',
      '=COUNTIFS(' + yes + ')',
      '=SUMIFS(' + count + ',' + yes + ')',
      '=COUNTIFS(' + invited + ',' + status + ',"No")',
      '=COUNTIFS(' + invited + ',' + status + ',"Pending")',
      '=IF(B' + row + '=0,0,(C' + row + '+E' + row + ')/B' + row + ')',
      '=IF(C' + row + '+E' + row + '=0,"",MAXIFS(' + timestamp + ',' + invited + '))'
    ];
  });
  sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  sheet.getRange(2, 7, 2, 1).setNumberFormat('0.0%');
  sheet.getRange(2, 8, 2, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
  sheet.setColumnWidth(8, 190);
}

function table_(book, name) {
  const sheet = book.getSheetByName(name);
  check_(sheet, 'Run Set up tracker first.');
  const values = sheet.getRange(1, 1, Math.max(1, sheet.getLastRow()), HEADERS_[name].length).getValues();
  verifyHeaders_(name, values.shift());
  // Time-only cells can come back as dates in 1899, carrying obsolete local
  // offsets. Use the two HH:mm columns exactly as displayed in the tracker.
  if (name === EVENTS_ && values.length) {
    const times = sheet.getRange(2, 4, values.length, 2).getDisplayValues();
    values.forEach((v, n) => { v[3] = times[n][0]; v[4] = times[n][1]; });
  }
  const rows = values.map((v, n) => ({ v, row: n + 2 })).filter(entry =>
    entry.v.some(x => x !== '' && x !== false));
  return { sheet, name, rows };
}

function indexRows_(table, col) {
  const index = new Map();
  table.rows.forEach(entry => {
    const id = entry.v[col];
    check_(id && !index.has(id), 'Check for a missing or duplicate ID in ' + table.name + ', row ' + entry.row + '.');
    index.set(id, entry);
  });
  return index;
}

function ensureSpace_(sheet, end) {
  const max = sheet.getMaxRows();
  if (end > max) sheet.insertRowsAfter(max, end - max);
}

function appendRows_(sheet, rows) {
  if (!rows.length) return;
  const start = sheet.getLastRow() + 1;
  ensureSpace_(sheet, start + rows.length - 1);
  sheet.getRange(start, 1, rows.length, rows[0].length).setValues(rows);
}

// A Sheet copy does not contain either credential. Reprinting requires the owner's key.
function sign_(key, message) {
  return Utilities.computeHmacSha256Signature(message, key, Utilities.Charset.UTF_8);
}

function digest_(key, message) {
  return Utilities.base64EncodeWebSafe(sign_(key, message)).replace(/=+$/, '');
}

function fingerprint_(key, credential) {
  return 'v1:' + digest_(key, 'lookup|' + credential);
}

function credentials_(key, id, revision) {
  const context = '|' + id + '|' + revision;
  const token = digest_(key, 'link' + context);
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const code = sign_(key, 'print' + context).slice(0, 16)
    .map(byte => alphabet[byte & 31]).join('');
  return { token, code };
}

function equal_(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string' || left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return difference === 0;
}

function testLabel_(id) {
  const match = /^test-(dinner|party|both)-/.exec(id);
  return match ? 'TEST · ' + match[1] : '';
}

function validSeats_(n) {
  return Number.isSafeInteger(n) && n >= 0 && n <= 999;
}

function validGuest_(g) {
  return typeof g[0] === 'string' && g[0].trim().length > 0 && g[0].length <= 180 &&
    validSeats_(g[1]) && validSeats_(g[2]) && typeof g[3] === 'boolean' &&
    typeof g[4] === 'string' && /^(?:test-(?:dinner|party|both)-)?[0-9a-f-]{36}$/i.test(g[4]) &&
    Number.isSafeInteger(g[5]) && g[5] >= 1 && g[6] === testLabel_(g[4]);
}

function issue_(g, key) {
  const pair = credentials_(key, g[4], g[5]);
  g[7] = fingerprint_(key, pair.token);
  g[8] = fingerprint_(key, pair.code);
}

function verifyIdentity_(g, key, row) {
  check_(validGuest_(g), 'Check Guest List row ' + row + '. Enter a name and both seat counts (0–999).');
  const pair = credentials_(key, g[4], g[5]);
  check_(equal_(g[7], fingerprint_(key, pair.token)) && equal_(g[8], fingerprint_(key, pair.code)),
    'Restore the generated Guest List columns on row ' + row + '.');
  return pair;
}

function literal_(value) {
  return typeof value === 'string' && /^(?:\s*[=+\-@]|['\t\r\n])/.test(value) ? "'" + value : value;
}

function responseValues_(r) {
  const values = r.slice();
  values[1] = literal_(values[1]);
  values[8] = literal_(values[8]);
  // Re-evaluate Active immediately on a host toggle, independent of row order.
  values[12] = '=IFERROR(INDEX(\'Guest List\'!D:D,MATCH(INDEX(A:A,ROW()),\'Guest List\'!E:E,0)),FALSE)';
  return values;
}

function newResponse_(g) {
  return [g[4], g[0], g[1] ? 'Pending' : 'Not invited', 0, g[1],
    g[2] ? 'Pending' : 'Not invited', 0, g[2], '', '', '', 0, g[3], '', '', '', '', g[6]];
}

function verifyResponse_(r) {
  check_(Number.isSafeInteger(r[11]) && r[11] >= 0 && r[17] === testLabel_(r[0]));
  TYPES_.forEach(t => {
    const i = t.status;
    const status = r[i], count = r[i + 1], allowance = r[i + 2];
    check_(validSeats_(allowance) && validSeats_(count) && count <= allowance &&
      (allowance ? ['Pending', 'Yes', 'No'].includes(status) : status === 'Not invited') &&
      (status === 'Yes' ? count > 0 : count === 0), 'Review the status, counts and allowances in RSVPs.');
  });
}

function currentResponse_(r, g) {
  return r && r[0] === g[4] && r[1] === g[0] && r[4] === g[1] && r[7] === g[2];
}

function reconcile_(entry, g, guestRow) {
  const r = entry.v;
  verifyResponse_(r);
  if (currentResponse_(r, g)) return;
  TYPES_.forEach(t => {
    const i = t.status;
    const seats = g[t.seats];
    const answered = r[i] === 'Yes' || r[i] === 'No';
    check_(!answered || (seats && seats >= r[i + 1]),
      'Review ' + t.label + ' seats on Guest List row ' + guestRow + '. Restore the previous allowance. A recorded answer cannot be removed or reduced below its confirmed count.');
    if (!answered) r[i] = seats ? 'Pending' : 'Not invited';
    r[i + 2] = seats;
  });
  r[1] = g[0];
  r[11]++;
  entry.changed = true;
}

function prepare_(book, settings, addTests) {
  const roster = table_(book, ROSTER_);
  const responses = table_(book, RESPONSES_);
  const byId = indexRows_(responses, 0);
  const key = settings.signingKey;
  const added = [];
  if (addTests) {
    SAMPLES_.forEach(([kind, name, dinner, party]) => {
      const label = 'TEST · ' + kind;
      if (roster.rows.some(entry => entry.v[6] === label)) return;
      const v = ['[TEST] ' + name, dinner, party, true, 'test-' + kind + '-' + Utilities.getUuid(), 1, label];
      issue_(v, key);
      added.push(v);
      roster.rows.push({ v });
    });
  }
  const pending = [];
  roster.rows.forEach(entry => {
    const g = entry.v;
    if (!g[4]) {
      check_(g.slice(5).every(value => value === ''), 'Restore the missing ID on Guest List row ' + entry.row + '.');
      if (g[3] === '') g[3] = true;
      g[4] = Utilities.getUuid();
      g[5] = 1;
      issue_(g, key);
      entry.assigned = true;
    }
    verifyIdentity_(g, key, entry.row);
    const existing = byId.get(g[4]);
    if (existing) reconcile_(existing, g, entry.row);
    else pending.push(responseValues_(newResponse_(g)));
  });
  const guests = indexRows_(roster, 4);
  responses.rows.forEach(entry => check_(guests.has(entry.v[0]),
    'Restore the Guest List ID for RSVPs row ' + entry.row + '. Deactivate a household instead of deleting it.'));
  // All conflicts have been checked before touching the stored rows.
  appendRows_(roster.sheet, added);
  roster.rows.filter(entry => entry.assigned).forEach(entry => {
    roster.sheet.getRange(entry.row, 4, 1, 6).setValues([entry.v.slice(3)]);
  });
  appendRows_(responses.sheet, pending);
  responses.rows.filter(entry => entry.changed).forEach(entry => {
    responses.sheet.getRange(entry.row, 1, 1, entry.v.length).setValues([responseValues_(entry.v)]);
  });
  SpreadsheetApp.flush();
  return 'Prepared ' + roster.rows.length + ' households. Use View & print invitations to copy links or print QR labels.';
}

function prepareInvitations_() {
  ownerCommand_((book, settings) => withLock_(() => prepare_(book, settings, false)));
}

function addTests_() {
  ownerCommand_((book, settings) => withLock_(() => prepare_(book, settings, true)));
}

function removeTests_() {
  ownerCommand_((book, settings) => withLock_(() => {
    const roster = table_(book, ROSTER_);
    const responses = table_(book, RESPONSES_);
    const selected = roster.rows.filter(entry => testLabel_(entry.v[4]));
    selected.forEach(entry => verifyIdentity_(entry.v, settings.signingKey, entry.row));
    const ids = new Set(selected.map(entry => entry.v[4]));
    const replies = responses.rows.filter(entry => ids.has(entry.v[0]));
    replies.forEach(entry => check_(entry.v[17] === testLabel_(entry.v[0]), 'Restore the test labels before removing tests.'));
    // Clear only the managed columns. Unrelated data on these rows stays in place.
    replies.forEach(entry => responses.sheet.getRange(entry.row, 1, 1, entry.v.length).clearContent());
    selected.forEach(entry => roster.sheet.getRange(entry.row, 1, 1, entry.v.length).clearContent());
    SpreadsheetApp.flush();
    return 'Removed ' + selected.length + ' test households.';
  }));
}

function viewInvitations_() {
  ownerCommand_((book, settings, ui) => {
    const printData = withLock_(() => {
      const roster = table_(book, ROSTER_);
      const responses = indexRows_(table_(book, RESPONSES_), 0);
      indexRows_(roster, 4);
      const households = roster.rows.filter(({ v }) => v[3] && (v[1] || v[2])).map(({ v, row }) => {
        const pair = verifyIdentity_(v, settings.signingKey, row);
        const entry = responses.get(v[4]);
        check_(entry && currentResponse_(entry.v, v), 'Run Prepare invitations after editing the guest list.');
        return { name: v[0], token: pair.token, code: pair.code.match(/.{4}/g).join('-') };
      });
      check_(households.length, 'Prepare at least one active household with seats before printing.');
      return { households, baseUrl: settings.baseUrl };
    });
    if (printData.error) return printData;
    const template = HtmlService.createTemplateFromFile('Print');
    template.printData = printData;
    ui.showModalDialog(template.evaluate().setWidth(850).setHeight(680), 'View & print invitations');
  });
}

function replaceLink_() {
  ownerCommand_((book, settings, ui) => {
    const selection = book.getActiveRange();
    check_(selection && selection.getSheet().getName() === ROSTER_ && selection.getNumRows() === 1 && selection.getRow() > 1,
      'Select one household on Guest List first.');
    const first = selection.getSheet().getRange(selection.getRow(), 1, 1, HEADERS_[ROSTER_].length).getValues()[0];
    verifyIdentity_(first, settings.signingKey, selection.getRow());
    if (ui.alert('Replace selected link', 'Revoke the current link and code for ' + first[0] +
      '? The existing RSVP will be kept.', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
    // Prompts suspend execution. Resolve the ID again after confirmation, under a fresh lock.
    return withLock_(() => {
      const roster = table_(book, ROSTER_);
      const entry = indexRows_(roster, 4).get(first[4]);
      check_(entry && entry.v[0] === first[0] && entry.v[5] === first[5], 'The selection changed. Please try again.');
      verifyIdentity_(entry.v, settings.signingKey, entry.row);
      entry.v[5]++;
      issue_(entry.v, settings.signingKey);
      roster.sheet.getRange(entry.row, 6, 1, 4).setValues([entry.v.slice(5)]);
      SpreadsheetApp.flush();
      return 'Old link and code revoked. Open View & print invitations for the new ones.';
    });
  });
}

function changeUrl_() {
  ownerCommand_((book, settings, ui, props) => {
    const answer = ui.prompt('Change invitation URL', 'Current destination is ' + settings.baseUrl +
      '. Enter your trusted HTTPS site URL without a query or fragment.', ui.ButtonSet.OK_CANCEL);
    if (answer.getSelectedButton() !== ui.Button.OK) return;
    const url = answer.getResponseText().trim().replace(/\/+$/, '') + '/';
    check_(url.length <= 160 && /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\/[a-z0-9._~/-]*$/i.test(url),
      'Enter an HTTPS site URL of up to 160 characters with no query or fragment.');
    props.setProperty('baseUrl', url);
    return 'Future printouts will use ' + url;
  });
}

// Guest entry points. There is no GET endpoint or host operation dispatcher.
function error_(error) {
  return { ok: false, error };
}

function json_(result) {
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

function fields_(value, required, optional) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return required.every(key => keys.includes(key)) &&
    keys.every(key => required.includes(key) || (optional && optional.includes(key)));
}

function doPost(e) {
  try {
    if (!e || e.queryString || !e.postData || e.postData.length > 16384 ||
        !/^application\/x-www-form-urlencoded(?:;|$)/i.test(e.postData.type) ||
        !e.parameters || !Object.keys(e.parameters).every(key => e.parameters[key].length === 1)) {
      return json_(error_('invalid'));
    }
    const request = e.parameter;
    if (fields_(request, ['action', 'credential']) && request.action === 'open') {
      // Opening the backup only renders a shell. It always performs an authoritative lookup.
      const guest = HtmlService.createTemplateFromFile('Guest');
      guest.credential = normalize_(request.credential);
      guest.baseUrl = PropertiesService.getScriptProperties().getProperty('baseUrl') || HOME_;
      return guest.evaluate().setTitle('Austin’s Graduation Weekend')
        .addMetaTag('viewport', 'width=device-width, initial-scale=1');
    }
    return json_(guestRequest(request));
  } catch (_) {
    return json_(error_('unavailable'));
  }
}

function normalize_(input) {
  if (typeof input !== 'string' || input.length > 96) return '';
  if (/^[a-zA-Z0-9_-]{43}$/.test(input)) return input;
  const code = input.replace(/[-\s]/g, '').toUpperCase();
  return /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{16}$/.test(code) ? code : '';
}

function guestRequest(request) {
  try {
    if (!request || !['lookup', 'save'].includes(request.action)) return error_('invalid');
    const saving = request.action === 'save';
    if (!fields_(request, saving ? ['action', 'credential', 'payload'] : ['action', 'credential']) ||
        (saving && (typeof request.payload !== 'string' || request.payload.length > 4096))) {
      return error_('validation');
    }
    return withLock_(() => {
      // Anonymous web apps have no trustworthy per-guest IP or session. Bound failed
      // attempts across the deployment for one minute without storing any submitted value.
      const cache = CacheService.getScriptCache();
      const bucket = 'failures-' + Math.floor(Date.now() / 60000);
      const attempts = Number(cache.get(bucket) || 0);
      if (attempts >= 60) return error_('limited');
      const credential = normalize_(request.credential);
      const settings = PropertiesService.getScriptProperties().getProperties();
      if (!settings.trackerId || !settings.signingKey) return error_('unavailable');
      const result = credential ? authorized_(settings, credential, saving ? request.payload : null) : error_('invalid');
      if (result.error === 'invalid') cache.put(bucket, String(attempts + 1), 60);
      return result;
    });
  } catch (_) {
    // No exceptions, submitted data, sheet IDs or internal details cross the guest boundary.
    return error_('unavailable');
  }
}

function authorized_(settings, credential, payload) {
  const book = SpreadsheetApp.openById(settings.trackerId);
  const roster = table_(book, ROSTER_);
  const key = settings.signingKey;
  const token = credential.length === 43;
  const match = fingerprint_(key, credential);
  const found = roster.rows.filter(({ v }) => equal_(v[token ? 7 : 8], match));
  if (found.length !== 1) return error_('invalid');
  const g = found[0].v;
  if (!validGuest_(g) || !g[3] || !(g[1] || g[2]) ||
      roster.rows.filter(({ v }) => v[4] === g[4]).length !== 1) return error_('invalid');
  const pair = credentials_(key, g[4], g[5]);
  if (!equal_(token ? pair.token : pair.code, credential)) return error_('invalid');

  const responses = table_(book, RESPONSES_);
  const entry = indexRows_(responses, 0).get(g[4]);
  if (!entry || !currentResponse_(entry.v, g)) return error_('unavailable');
  const r = entry.v;
  verifyResponse_(r);
  const source = indexRows_(table_(book, EVENTS_), 0);
  const zone = book.getSpreadsheetTimeZone();
  const now = new Date();
  const events = TYPES_.filter(t => g[t.seats] > 0)
    .map(t => event_(source.get(t.id).v, t, g, r, zone, now))
    .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') ||
      (a.start || '99:99').localeCompare(b.start || '99:99'));
  if (payload === null) return invitation_(g, r, events);
  return save_(payload, key, responses.sheet, entry, g, events, now);
}

function invitation_(g, r, events) {
  return { ok: true, household: g[0], revision: r[11], hasNote: Boolean(r[8]), events };
}

// Sheet date objects use the spreadsheet's zone. Extract the wall-clock fields
// the owner entered, then interpret them in Los Angeles without changing settings.
function wallClock_(value, zone, pattern) {
  if (value === '' || value == null) return '';
  let text = value instanceof Date ? Utilities.formatDate(value, zone, pattern) : String(value).trim();
  if (pattern === 'HH:mm' && /^\d:\d\d$/.test(text)) text = '0' + text;
  const instant = Utilities.parseDate(text, PACIFIC_, pattern);
  check_(Utilities.formatDate(instant, PACIFIC_, pattern) === text);
  return text;
}

function event_(v, t, g, r, zone, now) {
  const item = {
    id: t.id, title: String(v[1] || t.label), seats: g[t.seats],
    status: r[t.status], count: r[t.status + 1], closed: false
  };
  if (v[12] === true && v[2] !== '') item.date = wallClock_(v[2], zone, 'yyyy-MM-dd');
  if (v[13] === true) {
    if (v[3] !== '') item.start = wallClock_(v[3], zone, 'HH:mm');
    if (v[4] !== '') item.end = wallClock_(v[4], zone, 'HH:mm');
    if (item.start && item.end) check_(item.end > item.start);
  }
  if (v[14] === true) {
    ['venue', 'address', 'directions', 'parking', 'access'].forEach((field, i) => {
      const text = String(v[5 + i]).trim();
      if (text) item[field] = text;
    });
  }
  if (v[10] !== '') {
    const pattern = 'yyyy-MM-dd HH:mm';
    const cutoff = Utilities.parseDate(wallClock_(v[10], zone, pattern), PACIFIC_, pattern);
    item.closed = now.getTime() >= cutoff.getTime();
    item.cutoff = Utilities.formatDate(cutoff, PACIFIC_, "MMM d, yyyy 'at' h:mm a") + ' PT';
  }
  return item;
}

function change_(payload) {
  let data;
  try { data = JSON.parse(payload); } catch (_) { return null; }
  if (!fields_(data, ['revision', 'requestId', 'answers'], ['note']) ||
      !Number.isSafeInteger(data.revision) || data.revision < 0 ||
      typeof data.requestId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.requestId) ||
      (data.note !== undefined && (typeof data.note !== 'string' || data.note.length > 500)) ||
      !Array.isArray(data.answers) || data.answers.length < 1 || data.answers.length > TYPES_.length ||
      !data.answers.every(a => fields_(a, ['id', 'status', 'count']) &&
        typeof a.id === 'string' && validSeats_(a.count) &&
        (a.status === 'Yes' ? a.count >= 1 : a.status === 'No' && a.count === 0))) return null;
  return data;
}

function pacificSerial_(date) {
  // Spreadsheet serials display as Pacific times even if the file uses a different zone.
  const wall = Utilities.formatDate(date, PACIFIC_, "yyyy-MM-dd'T'HH:mm:ss.SSS");
  return Date.parse(wall + 'Z') / 86400000 + 25569;
}

function save_(payload, key, sheet, entry, g, events, now) {
  const data = change_(payload);
  if (!data) return error_('validation');
  const r = entry.v;
  const answers = data.answers.map(a => [a.id, a.status, a.count]).sort();
  const fingerprint = 'v1:' + digest_(key, 'request|' + JSON.stringify([
    g[4], data.requestId, data.revision, answers, data.note
  ]));
  if (data.requestId === r[15]) {
    // A lost receipt may be recovered after a cutoff. Never rewrite on a replay.
    return data.revision + 1 === r[11] && equal_(fingerprint, r[16])
      ? invitation_(g, r, events) : error_('stale');
  }
  if (data.revision !== r[11]) return error_('stale');
  const open = events.filter(event => !event.closed);
  if (open.length !== data.answers.length || !open.every(event =>
    data.answers.some(a => a.id === event.id && a.count <= event.seats))) {
    return error_('validation');
  }
  const timestamp = pacificSerial_(now);
  data.answers.forEach(answer => {
    const t = TYPES_.find(type => type.id === answer.id);
    const event = open.find(e => e.id === t.id);
    r[t.status] = event.status = answer.status;
    r[t.status + 1] = event.count = answer.count;
    r[t.replied] = timestamp;
  });
  if (data.note !== undefined) r[8] = data.note;
  if (!r[9]) r[9] = timestamp;
  r[10] = timestamp;
  r[11]++;
  r[15] = data.requestId;
  r[16] = fingerprint;
  const target = sheet.getRange(entry.row, 1, 1, r.length);
  // A manual sort in the owner's UI is outside LockService. Never intentionally
  // replace a different household if the row moved while validating events.
  const latest = target.getValues()[0];
  if (!currentResponse_(latest, g) || latest[11] !== data.revision) return error_('stale');
  target.setValues([responseValues_(r)]);
  SpreadsheetApp.flush();
  const saved = target.getValues()[0];
  check_(currentResponse_(saved, g) && saved[9] && saved[10] &&
    saved[11] === r[11] && saved[15] === r[15] && saved[16] === fingerprint &&
    saved[8] === r[8] && TYPES_.every(t => saved[t.status] === r[t.status] &&
      saved[t.status + 1] === r[t.status + 1]));
  return invitation_(g, saved, events);
}
