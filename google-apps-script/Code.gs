// Container-bound Apps Script. The only web operations are lookup, save and the
// explicit backup form. Script Properties belong to this particular spreadsheet.
const HOME_ = 'https://awoliver335.github.io/graduation-rsvp/';
const PACIFIC_ = 'America/Los_Angeles';
const EVENTS_ = 'Events';
const RESPONSES_ = 'RSVPs';
const SUMMARY_ = 'Summary';
const MODES_ = ['Test', 'Live'];
const GROUPS_ = ['Friday', 'Saturday'];
const TYPES_ = [
  { id: 'ceremony', label: 'Ceremony', group: 'Friday', column: 4 },
  { id: 'dinner', label: 'Dinner', group: 'Friday', column: 6 },
  { id: 'party', label: 'Party', group: 'Saturday', column: 8 }
];
// These signatures serve only to recognize and archive the original tracker.
const LEGACY_ = {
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
const HEADERS_ = {
  Events: LEGACY_.Events.concat(['Total capacity', 'Ceremony limit', 'Arrival']),
  RSVPs: ['RSVP ID', 'Group', 'Full name', 'Email', 'Ceremony status', 'Ceremony count',
    'Dinner status', 'Dinner count', 'Party status', 'Party count', 'Companion', 'Private note',
    'First response (PT)', 'Last change (PT)', 'Revision', 'Edit digest',
    'Last request', 'Request digest', 'Mode', 'Test marker'],
  Summary: ['Mode', 'Event', 'People attending', 'Yes replies', 'Declined', 'Seats left', 'Latest update (PT)']
};
const CONTACTS_ = ['Mode', 'Distinct contacts', 'Friday contacts', 'Saturday contacts'];

function onOpen() {
  if (!SpreadsheetApp.getActiveSpreadsheet()) return;
  SpreadsheetApp.getUi().createMenu('Graduation')
    .addItem('Set up shared RSVPs', 'setup_')
    .addItem('Manage invitation codes', 'codes_')
    .addItem('Print site QR', 'print_')
    .addSeparator()
    .addItem('Correct selected RSVP', 'correct_')
    .addItem('Clear test replies', 'clearTests_')
    .addToUi();
}

// Only messages authored here may cross the dialog boundary. Google exceptions
// may contain private cell contents, account names or service identifiers.
class TrackerError_ extends Error {
  constructor(message, category) {
    super(message || 'Review the tracker settings and response columns.');
    this.category = category || 'validation';
  }
}

function check_(condition, message, category) {
  if (!condition) throw new TrackerError_(message, category);
}

function ownerFailure_(err, stage, uncertain) {
  if (err instanceof TrackerError_ && !uncertain) {
    return { ok: false, error: err.category, message: err.message };
  }
  const category = uncertain ? 'uncertain' : 'unavailable';
  let correlationId;
  try { correlationId = Utilities.getUuid(); } catch (_) { correlationId = String(Date.now()); }
  console.error(JSON.stringify({ stage, category, correlationId }));
  const message = uncertain ? 'Save not confirmed.' : 'The tracker is temporarily unavailable.';
  return { ok: false, error: category, message: message + ' Reference ' + correlationId + '.' };
}

function error_(error) {
  return { ok: false, error };
}

function withLock_(work) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return error_('busy');
  try { return work(); } finally { lock.releaseLock(); }
}

function owner_(setup) {
  // A web app executes as its deployer. Only the actual signed-in owner in the
  // original bound spreadsheet can open or submit an administrative dialog.
  const book = SpreadsheetApp.getActiveSpreadsheet();
  const owner = book && book.getOwner();
  const user = owner && Session.getActiveUser();
  const active = user && user.getEmail();
  const denied = 'Owner access required. Open the original spreadsheet as its owner.';
  check_(active && active.trim() && owner.getEmail() === active, denied, 'access');
  const props = PropertiesService.getScriptProperties();
  const settings = props.getProperties();
  const existing = ['sharedReady', 'sharedKey', 'sharedCodes', 'fridayHash', 'saturdayHash']
    .some(key => settings[key] !== undefined);
  if (settings.trackerId) check_(settings.trackerId === book.getId(), denied, 'access');
  else check_(setup && !existing, existing ? 'The original tracker binding is missing.' :
    'Run Set up shared RSVPs first.', 'setup');
  if (!setup || existing) {
    check_(settings.sharedKey && settings.sharedKey.trim() && (setup || settings.sharedReady === 'yes'),
      'Shared RSVP setup is incomplete. The original tracker settings are required.', 'setup');
  }
  return { book, props, settings };
}

function command_(handler, setup) {
  if (!SpreadsheetApp.getActiveSpreadsheet()) return;
  const ui = SpreadsheetApp.getUi();
  try {
    const result = handler(owner_(setup), ui);
    if (result) ui.alert(result.error === 'busy' ? 'The tracker is busy. Try again.' : result);
  } catch (err) {
    ui.alert('Graduation', ownerFailure_(err, 'menu', false).message, ui.ButtonSet.OK);
  }
}

function matches_(expected, found) {
  return expected.every((cell, i) => cell === found[i]);
}

function table_(book, name) {
  const sheet = book.getSheetByName(name);
  const headers = HEADERS_[name];
  check_(sheet && sheet.getMaxColumns() >= headers.length, 'Check the ' + name + ' tab.');
  const values = sheet.getRange(1, 1, Math.max(sheet.getLastRow(), 1), headers.length).getValues();
  check_(matches_(headers, values.shift()), 'Check headers in ' + name + '.');
  if (name === EVENTS_ && values.length) {
    // Time-only values otherwise become dates in 1899 with historical offsets.
    const times = sheet.getRange(2, 4, values.length, 2).getDisplayValues();
    values.forEach((v, i) => { v[3] = times[i][0]; v[4] = times[i][1]; });
  }
  const rows = values.map((v, i) => ({ v, row: i + 2 })).filter(({ v }) => v.some(x => x !== '' && x !== false));
  const byId = new Map();
  rows.forEach(entry => {
    const id = entry.v[0];
    check_(id && !byId.has(id), 'Missing or duplicate ID in ' + name + ', row ' + entry.row + '.');
    byId.set(id, entry);
  });
  return { sheet, rows, byId };
}

function space_(sheet, endRow, endColumn) {
  const rows = sheet.getMaxRows(), cols = sheet.getMaxColumns();
  if (rows < endRow) sheet.insertRowsAfter(rows, endRow - rows);
  if (cols < endColumn) sheet.insertColumnsAfter(cols, endColumn - cols);
}

function plan_(book, settings) {
  const plan = {
    fresh: [], legacy: [], replies: 0, pending: settings.reconcile === 'yes',
    sheetZone: book.getSpreadsheetTimeZone(), scriptZone: Session.getScriptTimeZone()
  };
  for (const name of Object.keys(HEADERS_)) {
    const sheet = book.getSheetByName(name);
    if (!sheet || !sheet.getLastRow()) {
      plan.fresh.push(name);
      continue;
    }
    const width = Math.min(sheet.getMaxColumns(), Math.max(HEADERS_[name].length, LEGACY_[name].length, 20));
    const header = sheet.getRange(1, 1, 1, width).getValues()[0];
    if (matches_(HEADERS_[name], header)) {
      if (name === EVENTS_) {
        check_(header[19] === 'Mode' && MODES_.includes(sheet.getRange(2, 20).getValue()),
          'Check Events T1 and T2. Restore the Mode header and select Test or Live.');
        plan.mode = sheet.getRange(2, 20).getValue();
      }
      if (name === SUMMARY_) check_(matches_(CONTACTS_, header.slice(8)), 'Review Summary I1:L1.');
    } else {
      check_(settings.sharedReady !== 'yes' && matches_(LEGACY_[name], header) &&
        !(name === EVENTS_ && header[19] === 'Mode'),
        'Header conflict in ' + name + '. Restore its headers or move unrelated data before setup.');
      plan.legacy.push(name);
      if (name === RESPONSES_ && sheet.getLastRow() > 1) {
        const old = sheet.getRange(2, 1, sheet.getLastRow() - 1, LEGACY_.RSVPs.length).getValues();
        plan.replies = old.filter(v => !(String(v[0]).startsWith('test-') && String(v[17]).startsWith('TEST')) &&
          (['Yes', 'No'].includes(v[2]) || ['Yes', 'No'].includes(v[5]) || v[8] || v[9] || v[10])).length;
      }
    }
    if (name === EVENTS_ && sheet.getLastRow() > 1) {
      const width = plan.legacy.includes(name) ? LEGACY_.Events.length : HEADERS_.Events.length;
      const ids = sheet.getRange(2, 1, sheet.getLastRow() - 1, width).getValues()
        .filter(row => row.some(cell => cell !== '' && cell !== false)).map(row => row[0]);
      check_(new Set(ids).size === ids.length && ids.every(id => TYPES_.some(t => t.id === id)),
        'Review Events. Each event ID must be unique and recognized.');
      plan.eventsComplete = ids.length === TYPES_.length;
    }
  }
  if (settings.sharedReady !== 'yes') {
    const roster = book.getSheetByName('Guest List');
    if (roster && roster.getLastRow() && roster.getMaxColumns() >= LEGACY_['Guest List'].length &&
        matches_(LEGACY_['Guest List'], roster.getRange(1, 1, 1, LEGACY_['Guest List'].length).getValues()[0])) {
      plan.legacy.push('Guest List');
    }
  }
  check_(settings.sharedKey || plan.fresh.includes(RESPONSES_) || plan.legacy.includes(RESPONSES_),
    'Missing original shared key. Restore Script Properties before proceeding.');
  plan.current = settings.sharedReady === 'yes' && settings.trackerId === book.getId() &&
    !plan.fresh.length && !plan.legacy.length && plan.eventsComplete;
  return plan;
}

function setup_() {
  command_(({ book, settings }, ui) => {
    const plan = plan_(book, settings);
    const zones = 'Spreadsheet time zone · ' + plan.sheetZone + '\nApps Script time zone · ' + plan.scriptZone +
      (plan.sheetZone === PACIFIC_ && plan.scriptZone === PACIFIC_ ? '' :
        '\nCheck both settings against ' + PACIFIC_ + '. Setup leaves them unchanged. Review event times and cutoffs before sharing.');
    if (plan.current && !plan.pending) {
      return 'Shared RSVP setup is current in ' + plan.mode + ' mode. No changes made.\n\n' + zones;
    }
    const preview = [
      zones,
      'Set up Events, RSVPs and Summary. Existing shared responses and event settings will be preserved.',
      plan.fresh.length ? 'Initialize ' + plan.fresh.join(', ') + '.' : '',
      plan.legacy.length ? 'Keep dated backups of ' + plan.legacy.join(', ') +
        '. The old Guest List stays archived. No old replies will be imported.' : '',
      plan.replies ? plan.replies + ' old replies need manual review. Live mode will be blocked until you reconcile them.' : '',
      'Mode after setup will be ' + (plan.mode || 'Test') + '. Continue?'
    ].filter(Boolean).join('\n\n');
    if (ui.alert('Preview shared RSVP setup', preview, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
    const acknowledged = plan.pending && !plan.replies && ui.alert('Reconcile prior replies',
      'Have you reconciled the archived replies with your plans? Choose Yes only when finished to permit Live mode.',
      ui.ButtonSet.YES_NO) === ui.Button.YES;
    // A UI prompt suspends the script and releases locks. Re-check the plan and
    // binding after ALL prompts, before any backup or mutation.
    return withLock_(() => {
      const current = owner_(true);
      check_(JSON.stringify(plan) === JSON.stringify(plan_(current.book, current.settings)),
        'Setup details changed. Preview the tracker again.');
      if (plan.current) {
        if (!acknowledged) return 'Live mode stays blocked until archived replies are reconciled.';
        current.props.setProperty('reconcile', 'no');
        return 'Review acknowledged. Check Events T2 before sharing.';
      }
      return install_(current, plan, acknowledged);
    });
  }, true);
}

function backupName_(book, name) {
  const base = 'Archive ' + name + ' ' + Utilities.formatDate(new Date(), PACIFIC_, 'yyyy-MM-dd HHmmss');
  let candidate = base, n = 1;
  while (book.getSheetByName(candidate)) candidate = base + ' (' + (++n) + ')';
  return candidate;
}

function install_({ book, settings, props }, plan, acknowledged) {
  const pending = plan.replies > 0 || (plan.pending && !acknowledged);
  // Fail closed until setup finishes, including after an interrupted migration.
  props.setProperties({
    trackerId: book.getId(), sharedReady: 'no', reconcile: pending ? 'yes' : 'no',
    sharedKey: settings.sharedKey || Utilities.getUuid() + Utilities.getUuid()
  });
  // Archive incompatible originals intact (preserves formulas and references).
  // For tabs kept in place, first make a separate dated copy.
  for (const name of plan.legacy) {
    const sheet = book.getSheetByName(name);
    const archive = backupName_(book, name);
    if (name === RESPONSES_ || name === SUMMARY_) sheet.setName(archive);
    else sheet.copyTo(book).setName(archive);
  }
  if (plan.legacy.includes('Guest List')) {
    const roster = book.getSheetByName('Guest List').setTabColor('#888888');
    const header = roster.getRange(1, 1);
    const note = header.getNote();
    if (!note.includes('Archived tracker')) header.setNote((note ? note + '\n' : '') + 'Archived tracker · no longer used for RSVPs.');
  }
  for (const name of Object.keys(HEADERS_)) {
    const sheet = book.getSheetByName(name) || book.insertSheet(name);
    const fresh = !sheet.getLastRow();
    const upgrade = name === EVENTS_ && plan.legacy.includes(EVENTS_);
    if (upgrade) {
      // The original filter ended at O. Sorting with it would detach the new
      // capacities and arrival instructions from their events.
      const filter = sheet.getFilter();
      if (filter) filter.remove();
      sheet.insertColumnsAfter(15, 5); // Keep unrelated existing columns intact.
    }
    space_(sheet, 9, 20);
    if (fresh) sheet.getRange(1, 1, 1, HEADERS_[name].length).setValues([HEADERS_[name]]);
    if (upgrade) sheet.getRange(1, 16, 1, 3).setValues([HEADERS_.Events.slice(15)]);
    if (name === EVENTS_) {
      // Prepend only when absent, so old dinner and party rows retain all cells.
      if (upgrade && !table_(book, name).byId.has('ceremony')) sheet.insertRowsBefore(2, 1);
      if (fresh || upgrade) sheet.getRange(1, 20, 2, 1).setValues([['Mode'], ['Test']]);
      const existing = table_(book, name).byId;
      for (const type of TYPES_) {
        if (existing.has(type.id)) continue;
        const row = upgrade && type.id === 'ceremony' ? 2 : Math.max(2, sheet.getLastRow() + 1);
        // T2 already holds the mode. Fill row 2 first on fresh installs.
        const target = fresh && type.id === 'ceremony' ? 2 : row;
        space_(sheet, target, 20);
        sheet.getRange(target, 1, 1, 2).setValues([[type.id, type.label]]);
        sheet.getRange(target, 13, 1, 3).setValues([[false, false, false]]);
      }
    }
    if (name === SUMMARY_) {
      summary_(sheet);
      if (fresh) {
        sheet.getRange(9, 1, 1, 2).setValues([['Mode · Events T2', '=Events!$T$2']])
          .setBackground('#780000').setFontColor('#ffffff').setFontWeight('bold');
      }
    }
    styleTable_(sheet, name);
  }
  SpreadsheetApp.flush();
  props.setProperty('sharedReady', 'yes');
  return 'Ready in ' + (plan.mode || 'Test') + ' mode. Configure Events and Manage invitation codes. ' +
    (pending ? 'Reconcile archived replies, then run setup again to acknowledge your review before going Live.' :
      'Use Events T2 to choose Test or Live.');
}

function styleTable_(sheet, name) {
  const width = HEADERS_[name].length;
  const rows = sheet.getMaxRows();
  sheet.setFrozenRows(1);
  const header = (start, count, editable) => sheet.getRange(1, start, 1, count)
    .setBackground(editable ? '#ffcc00' : '#780000').setFontColor(editable ? '#231d1b' : '#ffffff')
    .setFontWeight('bold').setWrap(true);
  header(1, width, false);
  sheet.setRowHeight(1, 48);
  sheet.setColumnWidths(1, width, 155);
  const body = (start, count) => sheet.getRange(2, start, rows - 1, count);
  if (name === EVENTS_) {
    if (!sheet.getFilter()) sheet.getRange(1, 1, rows, width).createFilter(); // Leave T2 fixed.
    header(2, width - 1, true);
    header(20, 1, true);
    sheet.setColumnWidth(2, 230);
    sheet.setColumnWidth(7, 310);
    sheet.setColumnWidth(20, 170);
    body(3, 1).setNumberFormat('yyyy-mm-dd');
    body(4, 2).setNumberFormat('hh:mm');
    body(11, 1).setNumberFormat('yyyy-mm-dd hh:mm');
    body(13, 3).setDataValidation(SpreadsheetApp.newDataValidation().requireCheckbox().setAllowInvalid(false).build());
    body(16, 2).setDataValidation(SpreadsheetApp.newDataValidation()
      .requireFormulaSatisfied('=OR(ISBLANK(P2),AND(ISNUMBER(P2),P2=INT(P2),IF(COLUMN(P2)=16,P2>=0,AND($A2="ceremony",P2>0))))')
      .setHelpText('Optional whole numbers. Column Q applies only to the ceremony and must be positive.')
      .setAllowInvalid(false).build());
    sheet.getRange(2, 20).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(MODES_, true)
      .setAllowInvalid(false).build()).setBackground('#ffcc00').setFontColor('#231d1b').setFontWeight('bold');
    sheet.getRange(1, 20).setNote('Test tags all new replies as tests. Live writes real replies.');
  } else if (name === RESPONSES_) {
    if (!sheet.getFilter()) sheet.getRange(1, 1, rows, width).createFilter();
    sheet.setColumnWidth(4, 230);
    sheet.setColumnWidth(12, 275);
    body(3, 2).setNumberFormat('@');
    body(11, 2).setNumberFormat('@').setWrap(true);
    body(13, 2).setNumberFormat('yyyy-mm-dd hh:mm:ss');
    sheet.hideColumns(15, 6);
    const rules = sheet.getConditionalFormatRules().filter(rule => {
      const condition = rule.getBooleanCondition();
      return !condition || !condition.getCriteriaValues().some(v => String(v).includes('AO:shared'));
    });
    rules.push(SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=AND($S2="Test",N("AO:shared")=0)')
      .setBackground('#fff0bb').setFontColor('#231d1b').setRanges([body(1, 14)]).build());
    sheet.setConditionalFormatRules(rules);
  } else {
    header(9, 4, false);
    sheet.setColumnWidths(9, 4, 160);
    sheet.setColumnWidth(7, 190);
    sheet.getRange(2, 7, 6, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
    sheet.getRange(5, 1, 3, 7).setBackground('#fff0bb');
    sheet.getRange(3, 9, 1, 4).setBackground('#fff0bb');
  }
}

function summary_(sheet) {
  const totals = [];
  const contacts = [CONTACTS_];
  MODES_.slice().reverse().forEach(mode => {
    const matchMode = 'RSVPs!$S$2:$S,"' + mode + '"';
    const distinct = group => '=COUNTUNIQUEIFS(RSVPs!$D$2:$D,' + matchMode + ',RSVPs!$D$2:$D,"<>"' +
      (group ? ',RSVPs!$B$2:$B,"' + group + '"' : '') + ')';
    contacts.push([mode, distinct(), ...GROUPS_.map(distinct)]);
    TYPES_.forEach((type, index) => {
      const status = ['RSVPs!$E$2:$E', 'RSVPs!$G$2:$G', 'RSVPs!$I$2:$I'][index];
      const count = ['RSVPs!$F$2:$F', 'RSVPs!$H$2:$H', 'RSVPs!$J$2:$J'][index];
      const match = matchMode + ',' + status + ',';
      const row = totals.length + 2;
      const limit = 'INDEX(Events!$P$2:$P,MATCH("' + type.id + '",Events!$A$2:$A,0))';
      totals.push([
        mode, type.label, '=SUMIFS(' + count + ',' + match + '"Yes")',
        '=COUNTIFS(' + match + '"Yes")', '=COUNTIFS(' + match + '"No")',
        '=IF(ISBLANK(' + limit + '),"",MAX(0,' + limit + '-C' + row + '))',
        '=IF(D' + row + '+E' + row + '=0,"",MAXIFS(RSVPs!$N$2:$N,' + match +
          '"<>Not applicable",' + status + ',"<>Closed",' + status + ',"<>"))'
      ]);
    });
  });
  sheet.getRange(2, 1, totals.length, 7).setValues(totals);
  sheet.getRange(1, 9, contacts.length, 4).setValues(contacts);
}

function fields_(object, required) {
  return object && typeof object === 'object' && !Array.isArray(object) &&
    Object.keys(object).length === required.length &&
    required.every(key => Object.prototype.hasOwnProperty.call(object, key));
}

function digest_(key, domain, value) {
  const bytes = Utilities.computeHmacSha256Signature(domain + '|' + value, key, Utilities.Charset.UTF_8);
  return 'v2:' + Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}

function equal_(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string' || left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return difference === 0;
}

function normalize_(input) {
  if (typeof input !== 'string' || input.length > 96) return '';
  const compact = input.replace(/[\s\-\u2010-\u2015]+/g, '');
  if (!/^[a-zA-Z0-9]{6,32}$/.test(compact)) return '';
  const code = compact.toUpperCase();
  return code === 'FRIDAY' || code === 'SATURDAY' ? '' : code;
}

function requestId_(value) {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function pairProof_(settings, pair) {
  return digest_(settings.sharedKey, 'invitation-pair', JSON.stringify([
    settings.trackerId, pair.revision, pair.requestId, pair.changedAt, pair.fridayHash, pair.saturdayHash
  ]));
}

// Existing installs need no migration. Once the first change is committed, one
// property is the sole authority for both groups and the matching receipt.
function codePair_(settings) {
  const invalid = 'The invitation settings are incomplete. No codes were changed.';
  const hash = value => typeof value === 'string' && /^v2:[A-Za-z0-9_-]{43}$/.test(value);
  if (settings.sharedCodes === undefined) {
    const { fridayHash, saturdayHash } = settings;
    check_((!fridayHash || hash(fridayHash)) && (!saturdayHash || hash(saturdayHash)) &&
      (!fridayHash || fridayHash !== saturdayHash), invalid, 'setup');
    return { fridayHash, saturdayHash, revision: 0, changedAt: '' };
  }
  let pair;
  try { pair = JSON.parse(settings.sharedCodes); } catch (_) { /* reject below */ }
  check_(fields_(pair, ['fridayHash', 'saturdayHash', 'revision', 'requestId', 'changedAt', 'proof']) &&
    hash(pair.fridayHash) && hash(pair.saturdayHash) && pair.fridayHash !== pair.saturdayHash &&
    whole_(pair.revision) && pair.revision > 0 && requestId_(pair.requestId) &&
    typeof pair.changedAt === 'string' && equal_(pair.proof, pairProof_(settings, pair)), invalid, 'setup');
  return pair;
}

function json_(result) {
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    if (!e || e.queryString || !e.postData || e.postData.length > 16384 ||
        !/^application\/x-www-form-urlencoded(?:;|$)/i.test(e.postData.type) ||
        !e.parameters || !Object.keys(e.parameters).every(k => e.parameters[k].length === 1)) {
      return json_(error_('invalid'));
    }
    const input = e.parameter;
    if (fields_(input, ['action']) && input.action === 'open') {
      // No code, response or edit state crosses transports. The backup starts
      // blank and requires its own server-side code check.
      const guest = HtmlService.createTemplateFromFile('Guest');
      guest.baseUrl = HOME_;
      return guest.evaluate().setTitle('Austin’s Graduation Weekend')
        .addMetaTag('viewport', 'width=device-width, initial-scale=1');
    }
    return json_(guestRequest(input));
  } catch (_) {
    return json_(error_('unavailable'));
  }
}

// Anonymous requests have no reliable IP or per-visitor identity. Use a temporary
// Apps Script key if available, or group repeated guesses. Keep only short-lived
// keyed counters. A shared or evicted cache bucket must never block a valid code.
function failedCode_(key, hash) {
  let visitor;
  try { visitor = Session.getTemporaryActiveUserKey(); } catch (_) { /* anonymous */ }
  const bucket = digest_(key, 'miss|' + Math.floor(Date.now() / 60000),
    visitor ? 'visitor|' + visitor : 'guess|' + hash);
  const cache = CacheService.getScriptCache();
  const attempts = Number(cache.get(bucket) || 0);
  if (attempts >= 8) return error_('limited');
  cache.put(bucket, String(attempts + 1), 60);
  return error_('invalid');
}

function guestRequest(request) {
  try {
    if (!request || !['lookup', 'save'].includes(request.action)) return error_('invalid');
    const saving = request.action === 'save';
    if (!fields_(request, saving ? ['action', 'credential', 'payload'] : ['action', 'credential']) ||
        (saving && (typeof request.payload !== 'string' || request.payload.length > 4096))) {
      return error_('validation');
    }
    const reply = withLock_(() => {
      const settings = PropertiesService.getScriptProperties().getProperties();
      if (settings.sharedReady !== 'yes' || !settings.sharedKey || !settings.trackerId) return error_('unavailable');
      const pair = codePair_(settings);
      if (!pair.fridayHash || !pair.saturdayHash) return error_('unavailable');
      const code = normalize_(request.credential);
      const hash = digest_(settings.sharedKey, 'shared', code);
      const friday = equal_(pair.fridayHash, hash), saturday = equal_(pair.saturdayHash, hash);
      if (!code || (!friday && !saturday)) return failedCode_(settings.sharedKey, hash);
      const book = SpreadsheetApp.openById(settings.trackerId);
      const group = friday ? 'Friday' : 'Saturday';
      const state = snapshot_(book, settings);
      if (state.mode === 'Live' && settings.reconcile === 'yes') return error_('unavailable');
      if (!saving) return result_(state, group);
      let data;
      try { data = JSON.parse(request.payload); } catch (_) { return error_('validation'); }
      if (!validGuestData_(data) || data.group !== group) return error_('validation');
      if (data.mode !== state.mode) return error_('stale');
      return save_(state, data);
    });
    // Slow repeated failures only after releasing the lock for other guests.
    if (reply.error === 'limited') Utilities.sleep(300);
    return reply;
  } catch (_) {
    // Never propagate sheet names, IDs, submitted fields or stack traces.
    return error_('unavailable');
  }
}

// Preserve the spreadsheet's time zone. Interpret the actual wall-clock fields
// entered in the tracker as LA time, including daylight saving transitions.
function wallClock_(value, zone, pattern) {
  if (value === '' || value == null) return '';
  let text = value instanceof Date ? Utilities.formatDate(value, zone, pattern) : String(value).trim();
  if (pattern === 'HH:mm' && /^\d:\d\d$/.test(text)) text = '0' + text;
  const instant = Utilities.parseDate(text, PACIFIC_, pattern);
  check_(Utilities.formatDate(instant, PACIFIC_, pattern) === text, 'Review event dates, times and cutoffs.');
  return text;
}

function pacificSerial_(date) {
  const wall = Utilities.formatDate(date, PACIFIC_, "yyyy-MM-dd'T'HH:mm:ss.SSS");
  return Date.parse(wall + 'Z') / 86400000 + 25569;
}

function whole_(number) {
  return Number.isSafeInteger(number) && number >= 0;
}

function event_(v, type, zone, now) {
  const item = { id: type.id, title: String(v[1]).trim(), closed: false };
  const date = wallClock_(v[2], zone, 'yyyy-MM-dd');
  const start = wallClock_(v[3], zone, 'HH:mm');
  const end = wallClock_(v[4], zone, 'HH:mm');
  check_(item.title && date && start && (end ? end > start : type.id === 'dinner'),
    'Check the event title, date and times. Only dinner may omit an end.');
  if (v[12] === true) item.date = date;
  if (v[13] === true) {
    item.start = start;
    if (end) item.end = end;
    if (type.id === 'ceremony' && v[17]) item.arrival = String(v[17]).trim();
  }
  if (v[14] === true) {
    ['venue', 'address', 'directions', 'parking', 'access'].forEach((key, i) => {
      const text = String(v[5 + i]).trim();
      if (text) item[key] = text;
    });
  }
  if (v[10] !== '') {
    const pattern = 'yyyy-MM-dd HH:mm';
    const cutoff = Utilities.parseDate(wallClock_(v[10], zone, pattern), PACIFIC_, pattern);
    item.closed = now.getTime() >= cutoff.getTime();
    item.cutoff = Utilities.formatDate(cutoff, PACIFIC_, "MMM d, yyyy 'at' h:mm a") + ' PT';
  }
  if (v[15] !== '') {
    check_(whole_(v[15]), 'Check total capacity.');
    item.remaining = v[15];
  }
  if (v[16] !== '') {
    check_(type.id === 'ceremony' && whole_(v[16]) && v[16] > 0, 'Check the optional ceremony limit.');
    item.limit = v[16];
  }
  if (type.id !== 'ceremony') item.limit = 2;
  return item;
}

function snapshot_(book, settings) {
  const source = table_(book, EVENTS_);
  const mode = source.sheet.getRange(2, 20).getValue();
  check_(MODES_.includes(mode), 'In Events T2, choose Test or Live.');
  const responses = table_(book, RESPONSES_);
  const key = settings.sharedKey;
  const contacts = new Set();
  for (const { v } of responses.rows) {
    const identity = [v[18], v[1], v[3]].join('|');
    check_(GROUPS_.includes(v[1]) && MODES_.includes(v[18]) && typeof v[3] === 'string' &&
      v[3] === v[3].trim().toLowerCase() && v[3] && !contacts.has(identity) && whole_(v[14]) && v[14] > 0,
      'Check for incomplete or duplicate responses.');
    contacts.add(identity);
    check_(v[18] === 'Test' ? equal_(v[19], digest_(key, 'test', v[0])) : !v[19],
      'Review the test markers in RSVPs.');
    TYPES_.forEach(({ column, group }) => {
      const status = v[column], count = v[column + 1];
      check_(whole_(count) && (status === 'Yes' ? count > 0 : count === 0) &&
        (group === v[1] ? ['Yes', 'No', 'Closed'].includes(status) : status === 'Not applicable'),
        'Review the RSVP answers and counts.');
    });
  }
  const now = new Date();
  const zone = book.getSpreadsheetTimeZone();
  const items = {};
  TYPES_.forEach(type => {
    const event = source.byId.get(type.id);
    check_(event, 'Restore all event rows.');
    items[type.id] = event_(event.v, type, zone, now);
  });
  return { source, responses, items, key, mode, now };
}

function eventsFor_(state, group, excludeId) {
  return TYPES_.filter(t => t.group === group).map(type => {
    const event = Object.assign({}, state.items[type.id]);
    if (event.remaining !== undefined) {
      const used = state.responses.rows.reduce((sum, { v }) =>
        v[18] === state.mode && v[0] !== excludeId && v[type.column] === 'Yes' ?
          sum + v[type.column + 1] : sum, 0);
      event.remaining = Math.max(0, event.remaining - used);
    }
    return event;
  });
}

// No PII, status or stored answers are ever serialized to a guest. On success
// the guest can show only the choices held in their own current form.
function result_(state, group, row) {
  const reply = {
    ok: true, group, mode: state.mode, revision: row ? row[14] : 0,
    events: eventsFor_(state, group, row && row[0])
  };
  if (row) {
    reply.saved = true;
    reply.requestId = row[16];
  }
  return reply;
}

function validName_(value) {
  return typeof value === 'string' && value.trim().length >= 2 && value.trim().length <= 120 &&
    !/[\u0000-\u001f\u007f]/.test(value);
}

function validContact_(data) {
  return validName_(data.name) && typeof data.email === 'string' && data.email.trim().length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim()) && !/[\u0000-\u001f\u007f]/.test(data.email) &&
    typeof data.note === 'string' && data.note.length <= 500 && !data.note.includes('\0') &&
    Array.isArray(data.answers) && data.answers.length >= 1 && data.answers.length <= 2 &&
    data.answers.every(a => fields_(a, ['id', 'status', 'count', 'companion']) &&
      typeof a.id === 'string' && whole_(a.count) && typeof a.companion === 'string' &&
      (a.status === 'Yes' ? a.count > 0 &&
        (a.id !== 'ceremony' && a.count === 2 ? validName_(a.companion) : a.companion === '') :
        (a.status === 'No' || a.status === 'Closed') && a.count === 0 && a.companion === ''));
}

function validGuestData_(data) {
  return fields_(data, ['mode', 'group', 'revision', 'requestId', 'editKey', 'name', 'email', 'note', 'answers']) &&
    whole_(data.revision) && typeof data.editKey === 'string' && /^[A-Za-z0-9_-]{43}$/.test(data.editKey) &&
    requestId_(data.requestId) &&
    validContact_(data) && data.answers.every(a => a.status !== 'Closed');
}

function contact_(state, group, email) {
  return state.responses.rows.find(({ v }) => v[1] === group && v[3] === email && v[18] === state.mode);
}

function save_(state, data) {
  const email = data.email.trim().toLowerCase();
  const entry = contact_(state, data.group, email);
  const id = entry ? entry.v[0] : Utilities.getUuid();
  const digest = digest_(state.key, 'edit|' + id, data.editKey);
  const fingerprint = digest_(state.key, 'request|' + id, JSON.stringify(data));
  if (entry) {
    const row = entry.v;
    if (!equal_(row[15], digest)) return error_('contact');
    // A matching request is a read-only acknowledgment, even after a deadline.
    if (data.requestId === row[16]) {
      return data.revision + 1 === row[14] && equal_(row[17], fingerprint)
        ? result_(state, data.group, row) : error_('stale');
    }
    if (data.revision !== row[14]) return error_('stale');
  } else if (data.revision !== 0) return error_('contact');
  if (state.responses.rows.some(({ v }) => v[16] === data.requestId)) return error_('contact');
  return write_(state, entry, data, id, digest, fingerprint, false);
}

function literal_(value) {
  return typeof value === 'string' && /^(?:\s*[=+\-@]|['\t\r\n])/.test(value) ? "'" + value : value;
}

// Sign the corrected content and receipt together, excluding the two date
// serials which Sheets may return as Date objects, and the proof cell itself.
function correctionProof_(key, v) {
  return digest_(key, 'correction', JSON.stringify(v.slice(0, 12).concat(v.slice(14, 17), v.slice(18))));
}

function write_(state, entry, data, id, digest, fingerprint, correcting) {
  const events = eventsFor_(state, data.group, id);
  const seen = new Set();
  for (const a of data.answers) {
    const event = events.find(e => e.id === a.id);
    if (!event || seen.has(a.id)) return error_('validation');
    seen.add(a.id);
    if (!correcting && event.closed) return { ok: false, error: 'closed', eventId: event.id };
    if (a.status === 'Closed' && (!correcting || entry.v[TYPES_.find(t => t.id === a.id).column] !== 'Closed')) {
      return error_('validation');
    }
    if (event.limit !== undefined && a.count > event.limit) return error_('validation');
    if (event.remaining !== undefined && a.count > event.remaining) {
      return { ok: false, error: 'capacity', eventId: a.id, remaining: event.remaining };
    }
  }
  if (events.some(event => (correcting || !event.closed) && !seen.has(event.id))) return error_('validation');

  const timestamp = pacificSerial_(state.now);
  const v = entry ? entry.v.slice() : [
    id, data.group, '', '', 'Not applicable', 0, 'Not applicable', 0, 'Not applicable', 0, '', '', timestamp,
    '', 0, '', '', '', state.mode, state.mode === 'Test' ? digest_(state.key, 'test', id) : ''
  ];
  v[2] = data.name.trim();
  v[3] = data.email.trim().toLowerCase();
  v[11] = data.note;
  v[13] = timestamp;
  v[14]++;
  v[15] = digest;
  v[16] = data.requestId;
  v[17] = fingerprint;
  for (const type of TYPES_.filter(t => t.group === data.group)) {
    const answer = data.answers.find(a => a.id === type.id);
    if (!answer) {
      if (!entry) v[type.column] = 'Closed';
      continue; // Existing answers on closed events are immutable for guests.
    }
    v[type.column] = answer.status;
    v[type.column + 1] = answer.count;
    if (type.id !== 'ceremony') v[10] = answer.companion.trim();
  }
  if (correcting) v[17] = correctionProof_(state.key, v);

  const sheet = state.responses.sheet;
  const n = entry ? entry.row : sheet.getLastRow() + 1;
  space_(sheet, n, v.length);
  const target = sheet.getRange(n, 1, 1, v.length);
  // Manual sorts and mode changes in the Sheet UI do not acquire script locks.
  const current = target.getValues()[0];
  if (entry ? current.some((cell, i) => cell.valueOf() !== entry.v[i].valueOf()) :
      current.some(x => x !== '')) return error_('stale');
  if (!correcting && state.source.sheet.getRange(2, 20).getValue() !== state.mode) return error_('stale');
  try {
    target.setValues([v.map(literal_)]);
    SpreadsheetApp.flush();
    const saved = target.getValues()[0];
    if (!v.every((cell, i) => i === 12 || i === 13 ? Boolean(saved[i]) : saved[i] === cell)) {
      return error_('uncertain');
    }
    return correcting ? { ok: true } : result_(state, data.group, saved);
  } catch (err) {
    if (correcting) return ownerFailure_(err, 'correction-write', true);
    return error_('uncertain');
  }
}

function dialog_(ui, hostData, title) {
  const template = HtmlService.createTemplateFromFile('Print');
  template.hostData = hostData;
  ui.showModalDialog(template.evaluate().setWidth(640).setHeight(685), title);
}

function print_() {
  command_((_, ui) => dialog_(ui, { mode: 'print', baseUrl: HOME_ }, 'Print site QR'));
}

function codes_() {
  command_(({ settings }, ui) => {
    const pair = codePair_(settings);
    dialog_(ui, {
      mode: 'codes', fridaySet: Boolean(pair.fridayHash), saturdaySet: Boolean(pair.saturdayHash),
      revision: pair.revision, changedAt: pair.changedAt, epoch: epoch_(settings)
    }, 'Manage invitation codes');
  });
}

function correct_() {
  command_(({ book, settings }, ui) => {
    const selection = book.getActiveRange();
    check_(selection && selection.getSheet().getName() === RESPONSES_ &&
      selection.getNumRows() === 1 && selection.getRow() > 1, 'Select one response row in RSVPs first.');
    const row = selection.getSheet().getRange(selection.getRow(), 1, 1, HEADERS_.RSVPs.length).getValues()[0];
    check_(row[0] && GROUPS_.includes(row[1]), 'Select a row containing a response.');
    const answers = TYPES_.filter(t => t.group === row[1]).map(t => ({
      id: t.id, status: row[t.column], count: row[t.column + 1],
      companion: t.id === 'ceremony' ? '' : row[10]
    }));
    dialog_(ui, { mode: 'correct', epoch: epoch_(settings), test: row[18] === 'Test', record: {
      id: row[0], group: row[1], name: row[2], email: row[3], note: row[11], revision: row[14], answers
    } }, 'Correct selected RSVP');
  });
}

function epoch_(settings) {
  const epoch = Number(settings.hostEpoch || '0');
  check_(whole_(epoch), 'The owner save settings are incomplete.', 'setup');
  return epoch;
}

function receipt_(data) {
  const message = data.action === 'codes' ? 'Invitation codes saved. Keep your private copy.' :
    'Correction saved. Totals updated.';
  return { ok: true, requestId: data.requestId, revision: data.revision + 1, message };
}

function rotate_(owner, data) {
  check_(fields_(data, ['action', 'confirmed', 'friday', 'saturday', 'revision', 'requestId', 'epoch']) &&
    typeof data.friday === 'string' && typeof data.saturday === 'string' &&
    (data.friday || data.saturday), 'Enter a new code.');
  const { settings, props } = owner;
  const current = codePair_(settings);
  const replay = current.requestId === data.requestId;
  const stale = 'Invitation codes changed since this dialog opened. Reopen it before making another change.';
  check_(data.revision + (replay ? 1 : 0) === current.revision, stale, 'stale');
  const next = (value, prior) => {
    if (value === '' && prior) return prior;
    const code = normalize_(value);
    check_(code, 'Use 6–32 letters or digits per code. Avoid the day labels.');
    return digest_(settings.sharedKey, 'shared', code);
  };
  const fridayHash = next(data.friday, current.fridayHash);
  const saturdayHash = next(data.saturday, current.saturdayHash);
  const unchanged = equal_(fridayHash, current.fridayHash) && equal_(saturdayHash, current.saturdayHash);
  if (replay) {
    check_(unchanged, stale, 'stale');
    return receipt_(data);
  }
  check_(!unchanged, 'Those codes are already active. No changes saved.');
  check_(!equal_(fridayHash, saturdayHash) && !equal_(fridayHash, current.saturdayHash) &&
    !equal_(saturdayHash, current.fridayHash), 'Choose distinct codes. Do not exchange the two codes.');
  const pair = {
    fridayHash, saturdayHash, revision: current.revision + 1, requestId: data.requestId,
    changedAt: Utilities.formatDate(new Date(), PACIFIC_, 'yyyy-MM-dd HH:mm') + ' PT'
  };
  pair.proof = pairProof_(settings, pair);
  const encoded = JSON.stringify(pair);
  try {
    // One commit point. Never undo a write on an ambiguous service exception.
    props.setProperty('sharedCodes', encoded);
    if (props.getProperty('sharedCodes') !== encoded) return ownerFailure_(null, 'codes-readback', true);
  } catch (err) {
    return ownerFailure_(err, 'codes-commit', true);
  }
  return receipt_(data);
}

function correction_(owner, data) {
  check_(fields_(data, ['action', 'confirmed', 'id', 'group', 'name', 'email', 'note', 'revision', 'answers',
    'requestId', 'epoch']) && validContact_(data), 'Check the name, email, note, answers and companion.');
  const state = snapshot_(owner.book, owner.settings);
  const entry = state.responses.byId.get(data.id);
  check_(entry && entry.v[1] === data.group && entry.v[14] === data.revision,
    'The response changed. Select it again before correcting.', 'stale');
  state.mode = entry.v[18]; // Always charge the original row's pool, independent of T2.
  const duplicate = contact_(state, data.group, data.email.trim().toLowerCase());
  check_(!duplicate || duplicate === entry, 'There is another response for this email in this group.');
  // Invalidate the prior browser edit credential even when correcting a closed event.
  const result = write_(state, entry, data, data.id, '', '', true);
  if (result.ok) return receipt_(data);
  if (result.error === 'uncertain') return result.message ? result : ownerFailure_(null, 'correction-readback', true);
  if (result.error === 'capacity') return { ...result, message: 'Capacity exceeded for ' + result.eventId + '.' };
  return { ...result, message: 'Correction not saved. Review the row and limits before retrying.' };
}

// A timed-out RPC can reach the lock AFTER the status check. In that case
// invalidate outstanding writes before telling the dialog it is safe to retry.
// This counter is independent of the code and RSVP revisions. No form data is
// stored here, and a repeated check of the same request cannot advance it twice.
function verifyChange_(owner, data) {
  const keys = ['action', 'requestId', 'revision', 'epoch'];
  const { settings, props } = owner;
  if (data.action === 'correct') keys.push('id');
  check_(fields_(data, keys), 'Invalid status request.');
  const stale = 'The tracker has changed. Reopen the dialog to see the latest revision.';
  if (data.action === 'codes') {
    const pair = codePair_(settings);
    if (pair.requestId === data.requestId && pair.revision === data.revision + 1) return receipt_(data);
    check_(pair.revision === data.revision, stale, 'stale');
  } else {
    const entry = table_(owner.book, RESPONSES_).byId.get(data.id);
    const row = entry && entry.v;
    if (row && row[16] === data.requestId && row[14] === data.revision + 1 &&
        row[15] === '' && equal_(row[17], correctionProof_(settings.sharedKey, row))) return receipt_(data);
    check_(row && row[14] === data.revision, stale, 'stale');
  }
  let epoch = epoch_(settings);
  check_(data.epoch <= epoch, 'Invalid status request.');
  if (epoch === data.epoch) {
    epoch++;
    props.setProperty('hostEpoch', String(epoch));
    if (props.getProperty('hostEpoch') !== String(epoch)) return ownerFailure_(null, 'status-readback', true);
  }
  return { ok: false, error: 'uncommitted', requestId: data.requestId, epoch,
    message: 'No changes saved. You can try again.' };
}

// Both public RPCs check the signed-in owner and bound tracker before entering
// the queue and again inside the same script lock used by guest lookups/saves.
function ownerRequest_(data, verifying) {
  let stage = 'access';
  let attempted = false;
  try {
    owner_(false);
    stage = 'lock';
    const response = withLock_(() => {
      const owner = owner_(false);
      check_(data && (data.action === 'codes' || data.action === 'correct'), 'Unknown change.');
      if (!verifying) check_(data.confirmed === true, 'Confirm the change first.', 'confirmation');
      check_(requestId_(data.requestId) && whole_(data.revision) && whole_(data.epoch),
        'This dialog is out of date. Reopen it to continue.');
      stage = verifying ? 'status' : data.action;
      if (verifying) return verifyChange_(owner, data);
      check_(data.epoch === epoch_(owner.settings),
        'This dialog expired after a save check. Reopen it to continue.', 'stale');
      const result = data.action === 'codes' ? rotate_(owner, data) : correction_(owner, data);
      attempted = true;
      return result;
    });
    if (response && response.ok === false && response.error === 'busy') {
      return { ok: false, error: 'busy', message: 'The tracker is busy. Try again.' };
    }
    if (!response || typeof response.message !== 'string' || !response.message) {
      return ownerFailure_(null, 'response', true);
    }
    if (response.ok === false && typeof response.error === 'string') return response;
    if (!fields_(response, ['ok', 'message', 'requestId', 'revision']) || response.ok !== true ||
        response.requestId !== data.requestId || response.revision !== data.revision + 1) {
      return ownerFailure_(null, 'response', true);
    }
    return response;
  } catch (err) {
    return ownerFailure_(err, stage, attempted);
  }
}

function hostUpdate(data) {
  return ownerRequest_(data, false);
}

function hostStatus(data) {
  return ownerRequest_(data, true);
}

function tests_(book, key) {
  return table_(book, RESPONSES_).rows.filter(({ v }) => {
    if (v[18] !== 'Test') return false;
    check_(equal_(v[19], digest_(key, 'test', v[0])), 'Review test markers before clearing.');
    return true;
  });
}

function clearTests_() {
  command_(({ book, settings }, ui) => {
    const signature = rows => JSON.stringify(rows.map(({ v }) => [v[0], v[14]]).sort());
    const selected = tests_(book, settings.sharedKey);
    if (!selected.length) return 'No tagged test replies.';
    const approved = ui.alert('Clear test replies', 'Clear ' + selected.length +
      ' tagged test replies? Live replies, events and invitation codes will stay unchanged.', ui.ButtonSet.YES_NO);
    if (approved !== ui.Button.YES) return;
    return withLock_(() => {
      const owner = owner_(false);
      const rows = tests_(owner.book, owner.settings.sharedKey);
      check_(signature(rows) === signature(selected), 'Test rows changed. Preview the list again.');
      const sheet = owner.book.getSheetByName(RESPONSES_);
      for (const { v, row } of rows) {
        const range = sheet.getRange(row, 1, 1, HEADERS_.RSVPs.length);
        const latest = range.getValues()[0];
        check_(latest[0] === v[0] && latest[14] === v[14] && latest[18] === 'Test' && latest[19] === v[19],
          'Test rows moved. Review the remaining rows before retrying.');
        range.clearContent();
      }
      SpreadsheetApp.flush();
      return 'Cleared ' + rows.length + ' tagged test replies.';
    });
  });
}
