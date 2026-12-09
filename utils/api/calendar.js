import { del, get, post, put } from '../request'
import { getToken } from '../authToken'
import { getCalendarDeviceList } from './device'

function buildQuery(params) {
  const obj = params && typeof params === 'object' ? params : {}
  const parts = []
  for (const k of Object.keys(obj)) {
    const v = obj[k]
    if (v === undefined || v === null) continue
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
  }
  return parts.length ? `?${parts.join('&')}` : ''
}

function safeJsonParse(raw) {
  try {
    return JSON.parse(raw)
  } catch (e) {
    return null
  }
}

async function resolveDeviceEmail(passed) {
  const direct = String(passed || '').trim()
  if (direct) return direct
  try {
    const raw = uni.getStorageSync('calendar_detail_ctx_v1')
    const obj = typeof raw === 'string' ? safeJsonParse(raw) : raw
    const v = obj && obj.email ? String(obj.email).trim() : ''
    if (v) return v
  } catch (e) {}
  try {
    const v = String(uni.getStorageSync('active_device_email_v1') || '').trim()
    if (v) return v
  } catch (e) {}

  try {
    const list = await getCalendarDeviceList()
    const first = list && list[0] && list[0].deviceEmail ? String(list[0].deviceEmail).trim() : ''
    if (first) {
      try {
        uni.setStorageSync('active_device_email_v1', first)
      } catch (e) {}
      return first
    }
  } catch (e) {}
  return ''
}

async function postForm(path, query) {
  const header = { 'Content-Type': 'application/x-www-form-urlencoded' }
  return post(`${path}${buildQuery(query)}`, undefined, { withAuth: false, showErrorToast: false, header })
}

export function listEvents(params) {
  return get('/calendar/events', params)
}

export function getEvent(id) {
  return get(`/calendar/events/${encodeURIComponent(String(id || ''))}`)
}

export function createEvent(payload) {
  return post('/calendar/events', payload)
}

export function updateEvent(id, payload) {
  return put(`/calendar/events/${encodeURIComponent(String(id || ''))}`, payload)
}

export function deleteEvent(id) {
  return del(`/calendar/events/${encodeURIComponent(String(id || ''))}`)
}

function parseIdList(raw) {
  if (raw === undefined || raw === null) return []
  if (Array.isArray(raw)) {
    return raw
      .map((x) => {
        if (x && typeof x === 'object') {
          const id =
            x.memberId !== undefined
              ? x.memberId
              : x.memberid !== undefined
                ? x.memberid
                : x.id !== undefined
                  ? x.id
                  : ''
          return id === undefined || id === null ? '' : String(id).trim()
        }
        return String(x || '').trim()
      })
      .filter(Boolean)
  }
  const s = String(raw).trim()
  if (!s) return []
  if (s.startsWith('[') && s.endsWith(']')) {
    const parsed = safeJsonParse(s)
    if (Array.isArray(parsed)) {
      return parsed
        .map((x) => {
          if (x && typeof x === 'object') {
            const id =
              x.memberId !== undefined
                ? x.memberId
                : x.memberid !== undefined
                  ? x.memberid
                  : x.id !== undefined
                    ? x.id
                    : ''
            return id === undefined || id === null ? '' : String(id).trim()
          }
          return String(x || '').trim()
        })
        .filter(Boolean)
    }
  }
  return s
    .split(',')
    .map((x) => String(x || '').trim())
    .filter(Boolean)
}

function normalizePositiveInteger(input, fallback = 0) {
  const num = Number(input)
  if (!Number.isFinite(num)) return fallback
  const value = Math.floor(num)
  return value > 0 ? value : fallback
}

function repeatTypeToUnit(raw) {
  const value = Number(raw)
  if (value === 4) return 'year'
  if (value === 3) return 'month'
  if (value === 2) return 'week'
  return 'day'
}

function datePartsFromKey(input) {
  const key = normalizeDateKey(input)
  const parts = String(key || '').split('-')
  if (parts.length !== 3) return { month: 0, day: 0, weekday: 0 }
  const year = Number(parts[0])
  const month = Number(parts[1])
  const day = Number(parts[2])
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return { month: 0, day: 0, weekday: 0 }
  }
  const date = new Date(year, month - 1, day)
  const weekday = date.getDay()
  return {
    month,
    day,
    weekday: Number.isFinite(weekday) ? weekday : 0,
  }
}

function monthRuleFromDateKey(key, type = 'day') {
  const parts = datePartsFromKey(key)
  const safeDay = parts.day > 0 ? parts.day : 1
  return {
    type: type === 'weekday' ? 'weekday' : 'day',
    day: safeDay,
    nth: Math.floor((safeDay - 1) / 7) + 1,
    weekday: parts.weekday,
  }
}

function parseRepeatWeekdays(raw) {
  if (Array.isArray(raw)) {
    return raw
      .map((x) => Number(x))
      .filter((x) => Number.isFinite(x))
      .map((x) => Math.floor(x))
      .filter((x) => x >= 0 && x <= 6)
      .filter((x, index, arr) => arr.indexOf(x) === index)
      .sort((a, b) => a - b)
  }
  const text = String(raw || '').trim()
  if (!text) return []
  if ((text.startsWith('[') && text.endsWith(']')) || (text.startsWith('{') && text.endsWith('}'))) {
    const parsed = safeJsonParse(text)
    if (Array.isArray(parsed)) return parseRepeatWeekdays(parsed)
  }
  return text
    .split(',')
    .map((x) => Number(String(x || '').trim()))
    .filter((x) => Number.isFinite(x))
    .map((x) => Math.floor(x))
    .filter((x) => x >= 0 && x <= 6)
    .filter((x, index, arr) => arr.indexOf(x) === index)
    .sort((a, b) => a - b)
}

function buildRemoteRepeatFields(payload = {}) {
  const p = payload && typeof payload === 'object' ? payload : {}
  const repeat = p.repeat && typeof p.repeat === 'object' ? p.repeat : null
  const explicitRepeat = p.isRepeat !== undefined ? p.isRepeat : p.isrepeat
  const isRepeat = repeat ? 1 : Number(explicitRepeat) === 1 || String(explicitRepeat) === '1' ? 1 : 0
  const unit = repeat && repeat.unit ? String(repeat.unit) : repeatTypeToUnit(p.repeatType !== undefined ? p.repeatType : p.repeattype)
  const repeatType = isRepeat ? (unit === 'year' ? 4 : unit === 'month' ? 3 : unit === 'week' ? 2 : 1) : 0
  const every = isRepeat
    ? repeat
      ? normalizePositiveInteger(repeat.every, 1)
      : normalizePositiveInteger(p.repeatInterval !== undefined ? p.repeatInterval : p.repeatinterval, 1)
    : 0
  const weeks = isRepeat && unit === 'week'
    ? parseRepeatWeekdays(
        repeat
          ? repeat.weekdays
          : p.repeatWeeks !== undefined
            ? p.repeatWeeks
            : p.repeatweeks !== undefined
              ? p.repeatweeks
              : p.weeks,
      )
    : []
  const baseDate = normalizeDateKey(p.startDate !== undefined ? p.startDate : p.startdate)
  const monthParts = datePartsFromKey(baseDate)
  const fallbackMonthRule = monthRuleFromDateKey(baseDate)
  let repeatMonth = 0
  let repeatDay = 0
  if (isRepeat && unit === 'month') {
    const monthRule = repeat && repeat.monthRule && typeof repeat.monthRule === 'object' ? repeat.monthRule : null
    if (monthRule && monthRule.type === 'weekday') {
      repeatMonth = normalizePositiveInteger(monthRule.nth, fallbackMonthRule.nth)
      const weekday = Number(monthRule.weekday)
      repeatDay = Number.isFinite(weekday) ? Math.max(0, Math.min(6, Math.floor(weekday))) : fallbackMonthRule.weekday
    } else if (monthRule && monthRule.day !== undefined) {
      repeatMonth = 0
      repeatDay = normalizePositiveInteger(monthRule.day, fallbackMonthRule.day)
    } else {
      repeatMonth = normalizePositiveInteger(p.repeatMonth !== undefined ? p.repeatMonth : p.repeatmonth, 0)
      repeatDay = normalizePositiveInteger(p.repeatDay !== undefined ? p.repeatDay : p.repeatday, fallbackMonthRule.day)
    }
  } else if (isRepeat && unit === 'year') {
    repeatMonth = monthParts.month
    repeatDay = monthParts.day
  } else if (isRepeat) {
    repeatMonth = normalizePositiveInteger(p.repeatMonth !== undefined ? p.repeatMonth : p.repeatmonth, 0)
    repeatDay = normalizePositiveInteger(p.repeatDay !== undefined ? p.repeatDay : p.repeatday, 0)
  }
  const explicitDeadline = p.deadlineDate !== undefined ? p.deadlineDate : p.deadlinedate
  const repeatUntil = repeat && repeat.until ? normalizeDateKey(repeat.until) || String(repeat.until).trim() : ''
  const deadlineDate = repeatUntil || normalizeDateKey(explicitDeadline) || String(explicitDeadline || '').trim()
  const explicitIsDeadline = p.isDeadline !== undefined ? p.isDeadline : p.isdeadline
  const isDeadline = deadlineDate ? 1 : Number(explicitIsDeadline) === 1 || String(explicitIsDeadline) === '1' ? 1 : 0
  return {
    isRepeat,
    repeatType,
    repeatInterval: every,
    repeatWeeks: weeks.length ? weeks.join(',') : '',
    repeatMonth,
    repeatDay,
    isDeadline,
    deadlineDate: isDeadline ? deadlineDate : '',
    weeks: weeks.length ? JSON.stringify(weeks) : '',
    days: repeatDay || '',
  }
}

function repeatFromMatter(matter) {
  const it = matter && typeof matter === 'object' ? matter : {}
  const isRepeatRaw = it.isRepeat !== undefined ? it.isRepeat : it.isrepeat !== undefined ? it.isrepeat : 0
  const isRepeat = Number(isRepeatRaw) === 1
  if (!isRepeat) return null
  const repeatTypeRaw = it.repeatType !== undefined ? it.repeatType : it.repeattype !== undefined ? it.repeattype : 1
  const unit = repeatTypeToUnit(repeatTypeRaw)
  const repeatIntervalRaw = it.repeatInterval !== undefined ? it.repeatInterval : it.repeatinterval
  const every = normalizePositiveInteger(repeatIntervalRaw, 1)
  const deadlineDateRaw = it.deadlineDate !== undefined ? it.deadlineDate : it.deadlinedate
  const deadlineDate = normalizeDateKey(deadlineDateRaw) || String(deadlineDateRaw || '').trim()
  const out = { unit, every }
  if (deadlineDate) out.until = deadlineDate
  if (unit === 'week') {
    const weeks = parseRepeatWeekdays(
      it.repeatWeeks !== undefined
        ? it.repeatWeeks
        : it.repeatweeks !== undefined
          ? it.repeatweeks
          : it.weeks !== undefined
            ? it.weeks
            : it.weekdays,
    )
    if (weeks.length) out.weekdays = weeks
  }
  if (unit === 'month') {
    const baseDate = normalizeDateKey(it.startDate !== undefined ? it.startDate : it.startdate)
    const fallbackMonthRule = monthRuleFromDateKey(baseDate)
    const repeatMonth = normalizePositiveInteger(it.repeatMonth !== undefined ? it.repeatMonth : it.repeatmonth, 0)
    const repeatDay = normalizePositiveInteger(it.repeatDay !== undefined ? it.repeatDay : it.repeatday, 0)
    if (repeatMonth > 0) {
      out.monthRule = {
        type: 'weekday',
        day: fallbackMonthRule.day,
        nth: repeatMonth,
        weekday: repeatDay >= 0 && repeatDay <= 6 ? repeatDay : fallbackMonthRule.weekday,
      }
    } else {
      const day = repeatDay || fallbackMonthRule.day
      out.monthRule = {
        type: 'day',
        day,
        nth: Math.floor((day - 1) / 7) + 1,
        weekday: fallbackMonthRule.weekday,
      }
    }
  }
  return out
}

function pad2(n) {
  return String(n).padStart(2, '0')
}

function normalizeDateKey(input) {
  const raw = String(input || '').trim()
  if (!raw) return ''
  const head = raw.split('T')[0].split(' ')[0].trim()
  if (!head) return ''
  const s = head.replace(/\//g, '-')
  const parts = s.split('-').map((x) => String(x || '').trim()).filter(Boolean)
  if (parts.length < 3) return ''
  const y = Number(parts[0])
  const m = Number(parts[1])
  const d = Number(parts[2])
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return ''
  return `${String(Math.floor(y))}-${pad2(Math.floor(m))}-${pad2(Math.floor(d))}`
}

function normalizeTimeText(input) {
  const raw = String(input || '').trim()
  if (!raw) return ''
  const head = raw.split('T')[0].split(' ')[0].trim()
  const parts = head.split(':').map((x) => String(x || '').trim()).filter(Boolean)
  if (parts.length < 2) return raw
  const hh = Number(parts[0])
  const mm = Number(parts[1])
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return raw
  return `${pad2(Math.floor(hh))}:${pad2(Math.floor(mm))}`
}

function normalizeMatter(it) {
  const x = it && typeof it === 'object' ? it : {}
  const idRaw =
    x.matterId !== undefined ? x.matterId : x.matterid !== undefined ? x.matterid : x.id !== undefined ? x.id : ''
  const titleRaw =
    x.matterTitle !== undefined
      ? x.matterTitle
      : x.mattertitle !== undefined
        ? x.mattertitle
        : x.title !== undefined
          ? x.title
          : ''
  const isAllDayRaw = x.isAllDay !== undefined ? x.isAllDay : x.isallday !== undefined ? x.isallday : 0
  const allDay = String(isAllDayRaw) === '1' || Number(isAllDayRaw) === 1
  const startDateRaw =
    x.startDate !== undefined ? x.startDate : x.startdate !== undefined ? x.startdate : x.start_date !== undefined ? x.start_date : ''
  const endDateRaw =
    x.endDate !== undefined ? x.endDate : x.enddate !== undefined ? x.enddate : x.end_date !== undefined ? x.end_date : ''
  const startTimeRaw =
    x.startTime !== undefined ? x.startTime : x.starttime !== undefined ? x.starttime : x.start_time !== undefined ? x.start_time : ''
  const endTimeRaw =
    x.endTime !== undefined ? x.endTime : x.endtime !== undefined ? x.endtime : x.end_time !== undefined ? x.end_time : ''
  const startDate = normalizeDateKey(startDateRaw)
  const endDate = normalizeDateKey(endDateRaw)
  const startTime = normalizeTimeText(startTimeRaw)
  const endTime = normalizeTimeText(endTimeRaw)
  const desc =
    x.description !== undefined ? String(x.description) : x.desc !== undefined ? String(x.desc) : ''
  const membersRaw = x.members !== undefined ? x.members : x.memberIds !== undefined ? x.memberIds : []
  const memberIds = parseIdList(membersRaw)
  let memberColorFromMembers = null
  if (Array.isArray(membersRaw) && membersRaw.length === 1 && membersRaw[0] && typeof membersRaw[0] === 'object') {
    const v = membersRaw[0].memberColor !== undefined ? membersRaw[0].memberColor : membersRaw[0].membercolor
    const n = Number(v)
    memberColorFromMembers = Number.isFinite(n) ? Math.round(n) : null
  } else if (typeof membersRaw === 'string' && membersRaw.trim().startsWith('[')) {
    const parsed = safeJsonParse(membersRaw.trim())
    if (Array.isArray(parsed) && parsed.length === 1 && parsed[0] && typeof parsed[0] === 'object') {
      const v = parsed[0].memberColor !== undefined ? parsed[0].memberColor : parsed[0].membercolor
      const n = Number(v)
      memberColorFromMembers = Number.isFinite(n) ? Math.round(n) : null
    }
  }
  const memberColorRaw =
    x.memberColor !== undefined
      ? x.memberColor
      : x.membercolor !== undefined
        ? x.membercolor
        : x.colorIndex !== undefined
          ? x.colorIndex
          : x.colorindex !== undefined
            ? x.colorindex
            : x.colorId !== undefined
              ? x.colorId
              : x.colorid !== undefined
                ? x.colorid
                : memberColorFromMembers
  const memberColorNum = Number(memberColorRaw)
  const memberColor = Number.isFinite(memberColorNum) ? Math.round(memberColorNum) : null

  return {
    id: idRaw === undefined || idRaw === null ? '' : String(idRaw),
    title: titleRaw === undefined || titleRaw === null ? '' : String(titleRaw),
    allDay,
    startDate,
    endDate: endDate || startDate,
    startTime: allDay ? '' : startTime,
    endTime: allDay ? '' : endTime,
    memberIds,
    memberColor,
    desc,
    location: '',
    tagColor: '#3d6afb',
    color: '#ffffff',
    repeat: repeatFromMatter(x),
    createdAtTs: Date.now(),
  }
}

export function mapRemoteMattersToLocalEvents(list) {
  const src = Array.isArray(list) ? list : []
  const out = []
  const seen = new Set()
  for (const it of src) {
    const e = normalizeMatter(it)
    if (!e || !e.id || !e.startDate) continue
    const k = String(e.id)
    if (seen.has(k)) continue
    seen.add(k)
    out.push(e)
  }
  return out
}

function flattenMatterList(list) {
  const src = Array.isArray(list) ? list : []
  const out = []
  for (const item of src) {
    if (item && typeof item === 'object' && Array.isArray(item.matterList)) {
      out.push(...item.matterList)
      continue
    }
    out.push(item)
  }
  return out
}

export async function getMatterInfoList({ deviceEmail, startDate, endDate } = {}) {
  const token = getToken()
  const email = await resolveDeviceEmail(deviceEmail)
  const res = await postForm('/calendar/app/getMatterInfoList', {
    token,
    deviceEmail: email,
    deviceemail: email,
    startDate,
    startdate: startDate,
    endDate,
    enddate: endDate,
  })
  const list =
    Array.isArray(res)
      ? res
      : res && typeof res === 'object' && Array.isArray(res.list)
        ? res.list
        : res && typeof res === 'object' && Array.isArray(res.data)
          ? res.data
          : res && typeof res === 'object' && Array.isArray(res.matterList)
            ? res.matterList
            : []
  return flattenMatterList(list)
}

export async function addMatterInfo(payload = {}) {
  const token = getToken()
  const email = await resolveDeviceEmail(payload && payload.deviceEmail)
  const p = payload && typeof payload === 'object' ? payload : {}
  const repeatFields = buildRemoteRepeatFields(p)
  return postForm('/calendar/app/addMatterInfo', {
    token,
    deviceEmail: email,
    deviceemail: email,
    matterTitle: p.matterTitle,
    mattertitle: p.matterTitle,
    isAllDay: p.isAllDay,
    isallday: p.isAllDay,
    startDate: p.startDate,
    startdate: p.startDate,
    endDate: p.endDate,
    enddate: p.endDate,
    startTime: p.startTime,
    starttime: p.startTime,
    endTime: p.endTime,
    endtime: p.endTime,
    isRepeat: repeatFields.isRepeat,
    isrepeat: repeatFields.isRepeat,
    repeatType: repeatFields.repeatType,
    repeattype: repeatFields.repeatType,
    repeatInterval: repeatFields.repeatInterval,
    repeatinterval: repeatFields.repeatInterval,
    repeatWeeks: repeatFields.repeatWeeks,
    repeatweeks: repeatFields.repeatWeeks,
    repeatMonth: repeatFields.repeatMonth,
    repeatmonth: repeatFields.repeatMonth,
    repeatDay: repeatFields.repeatDay,
    repeatday: repeatFields.repeatDay,
    isDeadline: repeatFields.isDeadline,
    isdeadline: repeatFields.isDeadline,
    deadlineDate: repeatFields.deadlineDate,
    deadlinedate: repeatFields.deadlineDate,
    description: p.description,
    weather: p.weather || '',
    weeks: repeatFields.weeks,
    days: repeatFields.days,
    members: p.members,
  })
}

export async function updateMatterInfo(payload = {}) {
  const token = getToken()
  const p = payload && typeof payload === 'object' ? payload : {}
  const matterId = p.matterId === undefined || p.matterId === null ? '' : String(p.matterId).trim()
  const repeatFields = buildRemoteRepeatFields(p)
  return postForm('/calendar/app/updateMatterInfo', {
    token,
    matterId,
    matterid: matterId,
    matterTitle: p.matterTitle,
    mattertitle: p.matterTitle,
    isAllDay: p.isAllDay,
    isallday: p.isAllDay,
    startDate: p.startDate,
    startdate: p.startDate,
    endDate: p.endDate,
    enddate: p.endDate,
    startTime: p.startTime,
    starttime: p.startTime,
    endTime: p.endTime,
    endtime: p.endTime,
    isRepeat: repeatFields.isRepeat,
    isrepeat: repeatFields.isRepeat,
    repeatType: repeatFields.repeatType,
    repeattype: repeatFields.repeatType,
    repeatInterval: repeatFields.repeatInterval,
    repeatinterval: repeatFields.repeatInterval,
    repeatWeeks: repeatFields.repeatWeeks,
    repeatweeks: repeatFields.repeatWeeks,
    repeatMonth: repeatFields.repeatMonth,
    repeatmonth: repeatFields.repeatMonth,
    repeatDay: repeatFields.repeatDay,
    repeatday: repeatFields.repeatDay,
    isDeadline: repeatFields.isDeadline,
    isdeadline: repeatFields.isDeadline,
    deadlineDate: repeatFields.deadlineDate,
    deadlinedate: repeatFields.deadlineDate,
    description: p.description,
    weather: p.weather || '',
    weeks: repeatFields.weeks,
    days: repeatFields.days,
    members: p.members,
  })
}

export async function deleteMatterInfo({ matterId } = {}) {
  const token = getToken()
  const id = String(matterId || '').trim()
  return postForm('/calendar/app/deleteMatterInfo', { token, matterId: id, matterid: id })
}
