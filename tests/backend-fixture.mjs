// Run the actual paste-ready Apps Script in an isolated, in-memory container.
import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'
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

function sheetMock(name, state) {
  const { data } = state
  const grid = data[name] = []
  let rules = []
  const sheet = chain({
    getName: () => name,
    getLastRow: () => grid.findLastIndex(row => row?.some(x => x !== '')) + 1,
    getMaxRows: () => 1000,
    getMaxColumns: () => 26,
    getFilter: () => sheet.filtered,
    getConditionalFormatRules: () => rules,
    setConditionalFormatRules: value => { rules = value },
    getRange(row, col, height = 1, width = 1) {
      const read = (y, x) => {
        const value = grid[y]?.[x] ?? ''
        if (name === 'RSVPs' && x === 12 && y && value) {
          assert.match(value, /^=IFERROR\(INDEX\('Guest List'!D:D,MATCH\(INDEX\(A:A,ROW\(\)\),'Guest List'!E:E,0\)\),FALSE\)$/)
          return data['Guest List'].find(g => g[4] === grid[y][0])?.[3] ?? false
        }
        return value
      }
      const range = chain({
        getRow: () => row, getNumRows: () => height, getSheet: () => sheet,
        createFilter: () => { sheet.filtered = true },
        getValues() {
          state.onRead?.(name, row)
          return Array.from({ length: height }, (_, i) =>
            Array.from({ length: width }, (_, j) => read(row - 1 + i, col - 1 + j)))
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
  }, 'setFrozenRows setColumnWidths setColumnWidth setRowHeight hideColumns')
  return sheet
}

export function createTracker(seed = true) {
  const props = {}
  const cache = new Map()
  const state = {
    data: {}, writes: [], alerts: [], menu: new Map(), active: true, user: 'owner',
    held: false, now: Date.parse('2030-01-20T02:00:00Z'), zone: 'UTC',
  }
  const sheets = new Map()
  const book = {
    getId: () => 'mock-book',
    getOwner: () => ({ getEmail: () => 'owner' }),
    getSpreadsheetTimeZone: () => state.zone,
    getSheetByName: name => sheets.get(name),
    insertSheet(name) {
      assert.ok(!sheets.has(name))
      sheets.set(name, sheetMock(name, state))
      return sheets.get(name)
    },
    getActiveRange: () => state.selection,
  }
  const menu = chain({
    addItem(label, action) { state.menu.set(label, action); return menu },
  }, 'addSeparator addToUi')
  const ui = {
    createMenu(label) { assert.equal(label, 'Graduation'); return menu },
    alert(...args) {
      state.alerts.push(String(args.length > 1 ? args[1] : args[0]))
      if (args[2] === 'yes-no') return state.confirm ? state.confirm() : 'yes'
    },
    prompt: () => ({ getResponseText: () => state.url, getSelectedButton: () => 'ok' }),
    showModalDialog(template) { state.dialog = template },
    ButtonSet: { YES_NO: 'yes-no', OK: 'ok', OK_CANCEL: 'ok-cancel' },
    Button: { YES: 'yes', OK: 'ok' },
  }
  const context = createContext({
    Date: class Clock extends Date {
      constructor(...args) { super(...(args.length ? args : [state.now])) }
      static now() { return state.now }
    },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => state.active ? book : null,
      openById(id) { assert.equal(id, book.getId()); assert.ok(state.held); return book },
      getUi: () => ui,
      newDataValidation: () => chain({}, 'requireCheckbox setAllowInvalid build requireFormulaSatisfied setHelpText'),
      newConditionalFormatRule: () => chain({
        getBooleanCondition: () => ({ getCriteriaValues: () => ['AO:status'] }),
      }, 'whenFormulaSatisfied setBackground setFontColor setRanges build'),
      flush() { assert.ok(state.held); state.onFlush?.() },
    },
    Session: { getActiveUser: () => ({ getEmail: () => state.user }) },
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
      Charset: { UTF_8: 'utf8' }, getUuid: randomUUID, formatDate, parseDate,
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
  function print() {
    state.dialog = undefined
    context.viewInvitations_()
    assert.equal(state.dialog?.name, 'Print', state.alerts.at(-1))
    return JSON.parse(JSON.stringify(state.dialog.printData.households))
  }
  let invitations
  if (seed) {
    context.setup_()
    context.addTests_()
    invitations = print()
    state.writes = []
  }
  return { state, data: state.data, cache, props, context, book, post, print, invitations }
}
