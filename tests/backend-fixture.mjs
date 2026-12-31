// Run the actual paste-ready Apps Script in an isolated, in-memory container.
import assert from 'node:assert/strict'
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'

const code = readFileSync(new URL('../google-apps-script/Code.gs', import.meta.url), 'utf8')

function chain(target, names) {
  for (const name of names.split(' ')) target[name] = () => target
  return target
}

function formatDate(date, timeZone, pattern) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3,
  }).formatToParts(date)
  const { year, month, day, hour, minute, second, fractionalSecond } =
    Object.fromEntries(parts.map(p => [p.type, p.value]))
  const ymd = [year, month, day].join('-')
  const hm = hour + ':' + minute
  if (pattern === 'yyyy-MM-dd') return ymd
  if (pattern === 'HH:mm') return hm
  if (pattern === 'yyyy-MM-dd HHmmss') return ymd + ' ' + hour + minute + second
  if (pattern === 'yyyy-MM-dd HH:mm') return ymd + ' ' + hm
  if (pattern === "yyyy-MM-dd'T'HH:mm:ss.SSS") return ymd + 'T' + hm + ':' + second + '.' + fractionalSecond
  assert.equal(pattern, "MMM d, yyyy 'at' h:mm a")
  return date.toLocaleString('en-US', { timeZone, dateStyle: 'medium', timeStyle: 'short' })
}

function parseDate(text, zone, pattern) {
  const wall = pattern === 'HH:mm' ? '1970-01-01 ' + text :
    pattern === 'yyyy-MM-dd' ? text + ' 00:00' : text
  const utc = Date.parse(wall.replace(' ', 'T') + ':00Z')
  const here = formatDate(new Date(utc), zone, "yyyy-MM-dd'T'HH:mm:ss.SSS")
  return new Date(utc + utc - Date.parse(here + 'Z'))
}

function sheetMock(name, state, sheets) {
  const { data } = state
  const grid = data[name] = []
  let rules = []
  const notes = new Map()
  const sheet = chain({
    getName: () => name,
    setName(next) {
      assert.ok(!sheets.has(next))
      sheets.delete(name)
      delete data[name]
      name = next
      sheets.set(name, sheet)
      data[name] = grid
      return sheet
    },
    copyTo(book) {
      const copy = book.insertSheet('Copy of ' + name)
      data[copy.getName()].push(...structuredClone(grid))
      return copy
    },
    insertColumnsAfter(col, count) {
      for (const row of grid) {
        if (row && row.length > col) row.splice(col, 0, ...Array(count).fill(''))
      }
    },
    insertRowsBefore(row, count) {
      grid.splice(row - 1, 0, ...Array.from({length:count}, () => []))
    },
    getLastRow: () => grid.findLastIndex(row => row?.some(x => x !== '')) + 1,
    getMaxRows: () => 1000,
    getMaxColumns: () => 26,
    getFilter: () => sheet.filtered,
    getConditionalFormatRules: () => rules,
    setConditionalFormatRules: value => { rules = value },
    getRange(row, col, height = 1, width = 1) {
      const key = row + ',' + col
      const range = chain({
        getRow: () => row, getNumRows: () => height, getSheet: () => sheet,
        createFilter: () => { sheet.filtered = { width, remove() { sheet.filtered = null } } },
        getNote: () => notes.get(key) || '',
        setNote(note) { notes.set(key, note); return range },
        getValue: () => range.getValues()[0][0],
        getValues() {
          state.onRead?.(name, row)
          return Array.from({ length: height }, (_, i) =>
            Array.from({ length: width }, (_, j) => grid[row - 1 + i]?.[col - 1 + j] ?? ''))
        },
        getDisplayValues: () => range.getValues().map(line => line.map(value => value?.display ?? String(value))),
        clearContent() { range.setValues(Array.from({ length: height }, () => Array(width).fill(''))) },
        setValues(values) {
          assert.equal(values.length, height)
          for (let i = 0; i < height; i++) {
            assert.equal(values[i].length, width)
            const line = grid[row - 1 + i] ??= []
            for (let j = 0; j < width; j++) {
              const value = values[i][j]
              line[col - 1 + j] = typeof value === 'string' ? value.replace(/^'/, '') : value
            }
          }
          state.writes.push({ name, row, col, height, width, values })
          return range
        },
      }, 'setBackground setFontColor setFontWeight setWrap setNumberFormat setDataValidation')
      return range
    },
  }, 'setFrozenRows setColumnWidths setColumnWidth setRowHeight hideColumns showColumns setTabColor insertRowsAfter')
  return sheet
}

export function createTracker(seed = true) {
  const props = {}
  let sequence = 0
  const cache = new Map()
  const state = {
    data: {}, writes: [], alerts: [], toasts: [], logs: [], menu: new Map(), active: true, user: 'owner',
    held: false, now: Date.parse('2030-01-20T02:00:00Z'), delays: [],
    zone: 'America/Los_Angeles', scriptZone: 'America/Los_Angeles',
  }
  const sheets = new Map()
  const book = {
    getId: () => 'mock-book',
    getOwner: () => ({ getEmail: () => 'owner' }),
    getSpreadsheetTimeZone: () => state.zone,
    getSheetByName: name => sheets.get(name),
    insertSheet(name) {
      assert.ok(!sheets.has(name))
      sheets.set(name, sheetMock(name, state, sheets))
      return sheets.get(name)
    },
    getActiveRange: () => state.selection,
    toast(message, title, seconds) {
      assert.ok(!state.held)
      state.toasts.push({ message, title, seconds })
    },
  }
  const menu = chain({
    addItem(label, action) { state.menu.set(label, action); return menu },
  }, 'addSeparator addToUi')
  const ui = {
    createMenu(label) { assert.equal(label, 'Graduation'); return menu },
    alert(...args) {
      assert.ok(!state.held, 'a modal prompt must not suspend a locked operation')
      state.alerts.push(String(args.length > 1 ? args[1] : args[0]))
      if (args[2] === 'yes-no') return state.confirm ? state.confirm() : 'yes'
    },
    prompt(title, message, buttons) {
      assert.ok(!state.held, 'a modal prompt must not suspend a locked operation')
      assert.equal(buttons, 'ok-cancel')
      const { text, button = 'ok' } = state.prompt(title, message)
      return { getResponseText: () => text, getSelectedButton: () => button }
    },
    showModalDialog(template) { state.dialog = template },
    ButtonSet: { YES_NO: 'yes-no', OK: 'ok', OK_CANCEL: 'ok-cancel' },
    Button: { YES: 'yes', NO: 'no', OK: 'ok', CANCEL: 'cancel', CLOSE: 'close' },
  }
  const context = createContext({
    console: { error: text => state.logs.push(text) },
    Date: class Clock extends Date {
      constructor(...args) { super(...(args.length ? args : [state.now])) }
      static now() { return state.now }
    },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => state.active ? book : null,
      openById(id) { assert.equal(id, book.getId()); assert.ok(state.held); return book },
      getUi: () => ui,
      newDataValidation: () => chain({}, 'requireCheckbox setAllowInvalid build requireFormulaSatisfied setHelpText requireValueInList'),
      newConditionalFormatRule: () => chain({
        getBooleanCondition: () => ({ getCriteriaValues: () => ['AO:shared'] }),
      }, 'whenFormulaSatisfied setBackground setFontColor setRanges build'),
      flush() { assert.ok(state.held); state.onFlush?.() },
    },
    Session: {
      getActiveUser: () => ({ getEmail: () => state.user }),
      getEffectiveUser: () => book.getOwner(),
      getScriptTimeZone: () => state.scriptZone,
      getTemporaryActiveUserKey: () => state.visitor || '',
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperties: () => ({ ...props }), getProperty: key => props[key],
        setProperties: values => Object.assign(props, values),
        setProperty: (key, value) => { props[key] = value },
      }),
    },
    CacheService: { getScriptCache: () => ({ get: key => cache.get(key), put: (k, v) => cache.set(k, v) }) },
    LockService: { getScriptLock: () => ({
      tryLock() { if (state.held) return false; state.held = true; return true },
      releaseLock() { assert.equal(state.held, true); state.held = false },
    }) },
    Utilities: {
      Charset: { UTF_8: 'utf8' }, formatDate, parseDate,
      getUuid: () => '00000000-0000-4000-8000-' + String(++sequence).padStart(12, '0'),
      sleep(ms) { assert.ok(!state.held); state.delays.push(ms) },
      computeHmacSha256Signature: (message, key) =>
        Array.from(new Int8Array(createHmac('sha256', key).update(message).digest())),
      base64EncodeWebSafe: bytes => Buffer.from(bytes).toString('base64url'),
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: text => ({ setMimeType: () => JSON.parse(text) }) },
    HtmlService: { createTemplateFromFile: name => chain({ name }, 'evaluate setWidth setHeight addMetaTag setTitle') },
  })
  runInContext(code, context, { filename: 'Code.gs' })
  context.onOpen()
  function post(fields, extra = {}) {
    const active = state.active
    state.active = false
    try {
      const contents = new URLSearchParams(fields).toString()
      return context.doPost({
        queryString: null,
        postData: { type: 'application/x-www-form-urlencoded;charset=UTF-8', contents, length: contents.length },
        parameter: fields, parameters: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, [v]])),
        ...extra,
      })
    } finally { state.active = active }
  }
  // Disposable owner codes. The test suite never loads a deployed configuration.
  const codes = { Friday: randomBytes(6).toString('hex'), Saturday: randomBytes(6).toString('hex') }
  function changeCodes(friday, saturday = '', confirmed = true) {
    return context.hostUpdate({
      action: 'codes', friday, saturday, confirmed, requestId: randomUUID(),
      epoch: Number(props.hostEpoch || 0), revision: props.sharedCodes ? JSON.parse(props.sharedCodes).revision : 0,
    })
  }
  function configure() {
    const samples = [
      ['2031-09-05', '13:00', '15:00'],
      ['2031-09-05', '19:00', ''],
      ['2031-09-06', '11:00', '13:00'],
    ]
    samples.forEach(([date, start, end], i) => {
      Object.assign(state.data.Events[i + 1], {
        2: date, 3: start, 4: end, 12: true, 13: true, 14: false,
      })
    })
    if (!props.sharedCodes) {
      const result = changeCodes(codes.Friday, codes.Saturday)
      assert.ok(result.ok, result.message)
    }
  }
  if (seed) {
    context.setup_()
    assert.ok(state.data.Events, state.alerts.at(-1))
    configure()
    state.writes = []
  }
  return { state, data: state.data, cache, props, context, book, post, codes, configure, changeCodes }
}
