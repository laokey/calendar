import { post } from '../request'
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

function pad2(n) {
  return String(n).padStart(2, '0')
}

function normalizeDateKey(input) {
  const raw = String(input || '').trim()
  if (!raw) return ''
  const head = raw.split('T')[0].split(' ')[0].trim().replace(/\//g, '-')
  const parts = head.split('-').map((x) => String(x || '').trim()).filter(Boolean)
  if (parts.length < 3) return ''
  const y = Number(parts[0])
  const m = Number(parts[1])
  const d = Number(parts[2])
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return ''
  return `${Math.floor(y)}-${pad2(Math.floor(m))}-${pad2(Math.floor(d))}`
}

function normalizeTimeText(input) {
  const raw = String(input || '').trim()
  if (!raw) return ''
  const s = raw.includes(' ') ? raw.split(' ').pop() : raw
  const parts = String(s || '').split(':').map((x) => String(x || '').trim()).filter(Boolean)
  if (parts.length < 2) return ''
  const hh = Number(parts[0])
  const mm = Number(parts[1])
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return ''
  return `${pad2(Math.floor(hh))}:${pad2(Math.floor(mm))}`
}

function extractDateTime(raw) {
  const text = String(raw || '').trim()
  if (!text) return { date: '', time: '' }
  return {
    date: normalizeDateKey(text),
    time: normalizeTimeText(text),
  }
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
  const text = normalizeText(raw)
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

function buildRemoteRepeatFields(payload = {}, fallbackDate = '') {
  const p = payload && typeof payload === 'object' ? payload : {}
  const repeat = p.repeat && typeof p.repeat === 'object' ? p.repeat : null
  const explicitRepeat = p.isRepeat !== undefined ? p.isRepeat : p.isrepeat
  const isRepeat = repeat ? 1 : Number(explicitRepeat) === 1 || String(explicitRepeat) === '1' ? 1 : 0
  const unit = repeat && repeat.unit ? String(repeat.unit) : repeatTypeToUnit(p.repeatType !== undefined ? p.repeatType : p.repeattype)
  const baseDate = normalizeDateKey(
    (p.taskDate !== undefined ? p.taskDate : p.taskdate !== undefined ? p.taskdate : p.date) || fallbackDate,
  )
  const every = isRepeat
    ? repeat
      ? normalizePositiveInteger(repeat.every, 1)
      : normalizePositiveInteger(p.repeatInterval !== undefined ? p.repeatInterval : p.repeatinterval, 1)
    : 0
  const repeatType = isRepeat ? (unit === 'year' ? 4 : unit === 'month' ? 3 : unit === 'week' ? 2 : 1) : 0
  const weekdays = isRepeat && unit === 'week'
    ? parseRepeatWeekdays(repeat ? repeat.weekdays : p.repeatWeeks !== undefined ? p.repeatWeeks : p.repeatweeks)
    : []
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
      const monthValue = normalizePositiveInteger(p.repeatMonth !== undefined ? p.repeatMonth : p.repeatmonth, 0)
      const dayValue = normalizePositiveInteger(p.repeatDay !== undefined ? p.repeatDay : p.repeatday, fallbackMonthRule.day)
      repeatMonth = monthValue
      repeatDay = dayValue
    }
  } else if (isRepeat && unit === 'year') {
    repeatMonth = monthParts.month
    repeatDay = monthParts.day
  } else if (isRepeat) {
    repeatMonth = normalizePositiveInteger(p.repeatMonth !== undefined ? p.repeatMonth : p.repeatmonth, 0)
    repeatDay = normalizePositiveInteger(p.repeatDay !== undefined ? p.repeatDay : p.repeatday, 0)
  }
  const explicitDeadline = p.deadlineDate !== undefined ? p.deadlineDate : p.deadlinedate
  const repeatUntil = repeat && repeat.until ? normalizeDateKey(repeat.until) || normalizeText(repeat.until) : ''
  const deadlineDate = repeatUntil || normalizeDateKey(explicitDeadline) || normalizeText(explicitDeadline)
  const explicitIsDeadline = p.isDeadline !== undefined ? p.isDeadline : p.isdeadline
  const isDeadline = deadlineDate ? 1 : Number(explicitIsDeadline) === 1 || String(explicitIsDeadline) === '1' ? 1 : 0
  return {
    isRepeat,
    repeatType,
    repeatInterval: every,
    repeatWeeks: weekdays.length ? weekdays.join(',') : '',
    repeatMonth,
    repeatDay,
    isDeadline,
    deadlineDate: isDeadline ? deadlineDate : '',
  }
}

function parseRemoteRepeat(payload = {}, fallbackDate = '', fallbackId = '') {
  const p = payload && typeof payload === 'object' ? payload : {}
  const isRepeatRaw = p.isRepeat !== undefined ? p.isRepeat : p.isrepeat
  const isRepeat = Number(isRepeatRaw) === 1 || String(isRepeatRaw) === '1'
  if (!isRepeat) return null
  const repeatTypeRaw = p.repeatType !== undefined ? p.repeatType : p.repeattype
  const unit = repeatTypeToUnit(repeatTypeRaw)
  const repeatIntervalRaw = p.repeatInterval !== undefined ? p.repeatInterval : p.repeatinterval
  const every = normalizePositiveInteger(repeatIntervalRaw, 1)
  const explicitDeadline = p.deadlineDate !== undefined ? p.deadlineDate : p.deadlinedate
  const until = normalizeDateKey(explicitDeadline) || normalizeText(explicitDeadline)
  const out = {
    unit,
    every,
    id: `rp_${fallbackId || Date.now()}`,
  }
  if (until) out.until = until
  if (unit === 'week') {
    const weekdays = parseRepeatWeekdays(
      p.repeatWeeks !== undefined
        ? p.repeatWeeks
        : p.repeatweeks !== undefined
          ? p.repeatweeks
          : p.weeks !== undefined
            ? p.weeks
            : '',
    )
    if (weekdays.length) out.weekdays = weekdays
  }
  if (unit === 'month') {
    const baseDate = normalizeDateKey(fallbackDate)
    const fallbackMonthRule = monthRuleFromDateKey(baseDate)
    const repeatMonth = normalizePositiveInteger(p.repeatMonth !== undefined ? p.repeatMonth : p.repeatmonth, 0)
    const repeatDay = normalizePositiveInteger(p.repeatDay !== undefined ? p.repeatDay : p.repeatday, 0)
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

function parseMemberList(raw) {
  if (raw === undefined || raw === null) return []
  if (Array.isArray(raw)) return raw
  const text = String(raw || '').trim()
  if (!text) return []
  if ((text.startsWith('[') && text.endsWith(']')) || (text.startsWith('{') && text.endsWith('}'))) {
    const parsed = safeJsonParse(text)
    if (Array.isArray(parsed)) return parsed
    if (parsed && typeof parsed === 'object') return [parsed]
  }
  return text
    .split(',')
    .map((x) => String(x || '').trim())
    .filter(Boolean)
}

function normalizeTaskMembers(raw) {
  const list = parseMemberList(raw)
  return list
    .map((it) => {
      if (it && typeof it === 'object') {
        const memberIdRaw =
          it.memberId !== undefined ? it.memberId : it.memberid !== undefined ? it.memberid : it.id !== undefined ? it.id : ''
        const memberNameRaw =
          it.memberName !== undefined
            ? it.memberName
            : it.membername !== undefined
              ? it.membername
              : it.name !== undefined
                ? it.name
                : ''
        return {
          id: memberIdRaw === undefined || memberIdRaw === null ? '' : String(memberIdRaw),
          name: memberNameRaw === undefined || memberNameRaw === null ? '' : String(memberNameRaw),
        }
      }
      const id = String(it || '').trim()
      return { id, name: '' }
    })
    .filter((x) => x && x.id)
}

function priorityFromRemote(raw) {
  const num = Number(raw)
  if (num === 3) return 'high'
  if (num === 2) return 'mid'
  if (num === 1) return 'low'
  return 'none'
}

function priorityToRemote(raw) {
  if (raw === 'high') return 3
  if (raw === 'mid') return 2
  if (raw === 'low') return 1
  return 0
}

function parseDateTimeToTs(raw) {
  const text = normalizeText(raw)
  if (!text) return 0
  const m = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/)
  if (!m) return 0
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  const hh = m[4] !== undefined ? Number(m[4]) : 0
  const mm = m[5] !== undefined ? Number(m[5]) : 0
  const ss = m[6] !== undefined ? Number(m[6]) : 0
  if (![y, mo, d, hh, mm, ss].every((n) => Number.isFinite(n))) return 0
  const dt = new Date(y, mo - 1, d, hh, mm, ss, 0)
  const ts = dt.getTime()
  return Number.isFinite(ts) ? ts : 0
}

function normalizeTask(it) {
  const x = it && typeof it === 'object' ? it : {}
  const idRaw = x.taskId !== undefined ? x.taskId : x.taskid !== undefined ? x.taskid : x.id !== undefined ? x.id : ''
  const titleRaw =
    x.taskTitle !== undefined
      ? x.taskTitle
      : x.tasktitle !== undefined
        ? x.tasktitle
        : x.title !== undefined
          ? x.title
          : ''
  const finishTimeRaw =
    x.finishTime !== undefined
      ? x.finishTime
      : x.finishtime !== undefined
        ? x.finishtime
        : x.finish_time !== undefined
          ? x.finish_time
          : x.taskDate !== undefined
            ? x.taskDate
            : x.taskdate !== undefined
              ? x.taskdate
              : x.date !== undefined
                ? x.date
                : ''
  const isTimeRaw = x.isTime !== undefined ? x.isTime : x.istime !== undefined ? x.istime : 1
  const statusRaw = x.status !== undefined ? x.status : x.taskStatus !== undefined ? x.taskStatus : 0
  const completeTimeRaw =
    x.completeTime !== undefined
      ? x.completeTime
      : x.completetime !== undefined
        ? x.completetime
        : x.complete_time !== undefined
          ? x.complete_time
          : ''
  const members = normalizeTaskMembers(x.members !== undefined ? x.members : x.memberList !== undefined ? x.memberList : x.memberIds)
  const dateTime = extractDateTime(finishTimeRaw)
  const isAllDay = Number(isTimeRaw) === 1 || String(isTimeRaw) === '1'
  const isDone = Number(statusRaw) === 1 || String(statusRaw) === '1'
  const completeTime = normalizeText(completeTimeRaw)
  const completeAtTs = isDone ? parseDateTimeToTs(completeTime) : 0
  const heartsRaw =
    x.starNumber !== undefined
      ? x.starNumber
      : x.starnumber !== undefined
        ? x.starnumber
        : x.totalNumber !== undefined
          ? x.totalNumber
          : x.totalnumber !== undefined
            ? x.totalnumber
            : x.points

  return {
    id: idRaw === undefined || idRaw === null ? '' : String(idRaw),
    title: titleRaw === undefined || titleRaw === null ? '' : String(titleRaw),
    emoji: decodeRemoteEmoji(x.emoji === undefined || x.emoji === null ? '' : String(x.emoji)),
    dateEnabled: !!dateTime.date,
    date: dateTime.date,
    timeEnabled: !isAllDay && !!dateTime.time,
    time: !isAllDay ? dateTime.time : '',
    repeat: parseRemoteRepeat(x, dateTime.date, idRaw),
    hearts: Number(heartsRaw || 0) || 0,
    priority: priorityFromRemote(x.priority),
    memberId: members[0] && members[0].id ? members[0].id : 'me',
    members,
    completeTime,
    completedAtTs: isDone ? (completeAtTs || 1) : 0,
    createdAtTs: Date.now(),
    remote: true,
  }
}

function extractTaskListSource(res) {
  const queue = [res]
  const seen = new Set()
  while (queue.length) {
    const cur = queue.shift()
    if (!cur) continue
    if (Array.isArray(cur)) return cur
    if (typeof cur !== 'object') continue
    if (seen.has(cur)) continue
    seen.add(cur)
    const directKeys = ['taskList', 'tasklist', 'taskInfoList', 'taskinfoList', 'list', 'rows', 'records', 'data']
    for (const key of directKeys) {
      if (Array.isArray(cur[key])) return cur[key]
    }
    const nestedKeys = ['data', 'result', 'payload']
    for (const key of nestedKeys) {
      if (cur[key] && typeof cur[key] === 'object') queue.push(cur[key])
    }
  }
  return []
}

function taskListFromResponse(res, fallbackDate = '') {
  const raw = extractTaskListSource(res)
  if (!raw.length) return []
  if (raw.some((item) => Array.isArray(item && (item.tasklist || item.taskList || item.taskInfoList || item.taskinfoList)))) {
    const out = []
    for (const group of raw) {
      const groupDate = normalizeDateKey(
        group &&
          (group.date !== undefined
            ? group.date
            : group.taskDate !== undefined
              ? group.taskDate
              : group.taskdate !== undefined
                ? group.taskdate
                : group.finishTime !== undefined
                  ? group.finishTime
                  : group.finishtime),
      )
      const list = Array.isArray(group && group.tasklist)
        ? group.tasklist
        : Array.isArray(group && group.taskList)
          ? group.taskList
          : Array.isArray(group && group.taskInfoList)
            ? group.taskInfoList
            : Array.isArray(group && group.taskinfoList)
              ? group.taskinfoList
              : []
      const groupMember =
        group && typeof group === 'object'
          ? {
              memberId:
                group.memberId !== undefined
                  ? group.memberId
                  : group.memberid !== undefined
                    ? group.memberid
                    : group.memeberId !== undefined
                      ? group.memeberId
                    : group.id !== undefined
                        ? group.id
                        : '',
              memberName:
                group.memberName !== undefined
                  ? group.memberName
                  : group.membername !== undefined
                    ? group.membername
                    : group.memeberName !== undefined
                      ? group.memeberName
                    : group.name !== undefined
                        ? group.name
                        : '',
            }
          : null
      for (const task of list) {
        const taskMembersRaw =
          task && typeof task === 'object'
            ? task.members !== undefined && task.members !== null
              ? task.members
              : task.memberList !== undefined && task.memberList !== null
                ? task.memberList
                : task.memberIds !== undefined && task.memberIds !== null
                  ? task.memberIds
                  : undefined
            : undefined
        const taskDate =
          normalizeDateKey(
            task &&
              typeof task === 'object' &&
              (task.taskDate !== undefined
                ? task.taskDate
                : task.taskdate !== undefined
                  ? task.taskdate
                  : task.date !== undefined
                    ? task.date
                    : task.finishTime !== undefined
                      ? task.finishTime
                      : task.finishtime),
          ) ||
          groupDate ||
          normalizeDateKey(fallbackDate)
        out.push({
          ...(task && typeof task === 'object' ? task : {}),
          taskDate,
          taskdate: taskDate,
          members:
            taskMembersRaw !== undefined
              ? taskMembersRaw
              : groupMember && groupMember.memberId !== undefined && groupMember.memberId !== null && String(groupMember.memberId).trim()
                ? [groupMember]
                : [],
        })
      }
    }
    return out
  }
  return raw
}

function membersToRemoteValue(payload) {
  const source = Array.isArray(payload && payload.members)
    ? payload.members
    : payload && payload.memberId
      ? [payload.memberId]
      : []
  const ids = source
    .map((it) => {
      if (it && typeof it === 'object') {
        if (it.id !== undefined && it.id !== null) return String(it.id).trim()
        if (it.memberId !== undefined && it.memberId !== null) return String(it.memberId).trim()
        return ''
      }
      return String(it || '').trim()
    })
    .filter(Boolean)
  return JSON.stringify(ids)
}

function finishTimeFromPayload(payload) {
  const p = payload && typeof payload === 'object' ? payload : {}
  if (!p.dateEnabled || !p.date) return ''
  if (p.timeEnabled && p.time) return `${p.date} ${p.time}:00`
  return String(p.date)
}

function normalizeText(input) {
  return input === undefined || input === null ? '' : String(input).trim()
}

function encodeRemoteEmoji(input) {
  const raw = normalizeText(input)
  if (!raw) return ''
  return `__emoji__:${Array.from(raw).map((ch) => ch.codePointAt(0).toString(16)).join('-')}`
}

function decodeRemoteEmoji(input) {
  const raw = normalizeText(input)
  const match = raw.match(/^__emoji__:([0-9a-f-]+)$/i)
  if (!match) return raw
  try {
    return match[1]
      .split('-')
      .map((part) => String.fromCodePoint(parseInt(part, 16)))
      .join('')
  } catch (e) {
    return raw
  }
}

function normalizeHexColor6(input) {
  const raw = normalizeText(input)
  if (!raw) return ''
  const stripped = raw.startsWith('#') ? raw.slice(1) : raw
  const expanded =
    stripped.length === 3 ? stripped.split('').map((c) => `${c}${c}`).join('') : stripped.length === 6 ? stripped : ''
  if (!expanded) return ''
  if (!/^[0-9a-fA-F]{6}$/.test(expanded)) return ''
  return expanded.toLowerCase()
}

function extractList(res, keys) {
  if (Array.isArray(res)) return res
  if (!res || typeof res !== 'object') return []
  for (const key of keys || []) {
    if (Array.isArray(res[key])) return res[key]
  }
  if (Array.isArray(res.list)) return res.list
  if (Array.isArray(res.data)) return res.data
  return []
}

function normalizeListType(it) {
  const x = it && typeof it === 'object' ? it : {}
  const idRaw = x.typeId !== undefined ? x.typeId : x.typeid !== undefined ? x.typeid : x.id !== undefined ? x.id : ''
  const titleRaw =
    x.typeName !== undefined
      ? x.typeName
      : x.typename !== undefined
        ? x.typename
        : x.name !== undefined
          ? x.name
          : ''
  const colorRaw =
    x.typeColor !== undefined
      ? x.typeColor
      : x.typecolor !== undefined
        ? x.typecolor
        : x.color !== undefined
          ? x.color
          : '#3d6afb'
  const createdAtRaw =
    x.createTime !== undefined
      ? x.createTime
      : x.createtime !== undefined
        ? x.createtime
        : x.createdAt !== undefined
          ? x.createdAt
          : x.createdAtTs !== undefined
            ? x.createdAtTs
            : 0
  const createdAtTs = Number(createdAtRaw)
  return {
    id: normalizeText(idRaw),
    title: titleRaw === undefined || titleRaw === null ? '' : String(titleRaw),
    color: normalizeText(colorRaw) || '#3d6afb',
    createdAtTs: Number.isFinite(createdAtTs) && createdAtTs > 0 ? createdAtTs : Date.now(),
    remote: true,
  }
}

function normalizeListItem(it) {
  const x = it && typeof it === 'object' ? it : {}
  const idRaw = x.itemId !== undefined ? x.itemId : x.itemid !== undefined ? x.itemid : x.id !== undefined ? x.id : ''
  const textRaw =
    x.itemName !== undefined
      ? x.itemName
      : x.itemname !== undefined
        ? x.itemname
        : x.name !== undefined
          ? x.name
          : x.text !== undefined
            ? x.text
            : ''
  const statusRaw = x.status !== undefined ? x.status : x.itemStatus !== undefined ? x.itemStatus : 0
  const createdAtRaw =
    x.createTime !== undefined
      ? x.createTime
      : x.createtime !== undefined
        ? x.createtime
        : x.createdAt !== undefined
          ? x.createdAt
          : x.createdAtTs !== undefined
            ? x.createdAtTs
            : 0
  const doneAtRaw =
    x.doneAt !== undefined
      ? x.doneAt
      : x.doneAtTs !== undefined
        ? x.doneAtTs
        : x.updateTime !== undefined
          ? x.updateTime
          : x.updatetime !== undefined
            ? x.updatetime
            : 0
  const createdAtTs = Number(createdAtRaw)
  const doneAtTs = Number(doneAtRaw)
  const done = Number(statusRaw) === 1 || String(statusRaw) === '1'
  return {
    id: normalizeText(idRaw),
    text: textRaw === undefined || textRaw === null ? '' : String(textRaw),
    done,
    status: done ? 1 : 0,
    createdAtTs: Number.isFinite(createdAtTs) && createdAtTs > 0 ? createdAtTs : Date.now(),
    doneAtTs: done && Number.isFinite(doneAtTs) && doneAtTs > 0 ? doneAtTs : 0,
    remote: true,
  }
}

export async function getTaskInfoList({ deviceEmail, startDate, endDate } = {}) {
  const token = getToken()
  const email = await resolveDeviceEmail(deviceEmail)
  const normalizedEndDate = normalizeDateKey(endDate || startDate)
  const res = await postForm('/calendar/app/getTaskInfoList', {
    token,
    deviceEmail: email,
    deviceemail: email,
    taskDate: startDate,
    taskdate: startDate,
    taskEndDate: normalizedEndDate,
    taskendDate: normalizedEndDate,
    endDate: normalizedEndDate,
    enddate: normalizedEndDate,
  })
  const parsed = taskListFromResponse(res, startDate)
  const normalized = parsed.map(normalizeTask).filter((x) => x && x.id)
  return normalized
}

export async function addTaskInfo(payload = {}) {
  const token = getToken()
  const email = await resolveDeviceEmail(payload && payload.deviceEmail)
  const members = membersToRemoteValue(payload)
  const taskDate = normalizeDateKey(
    (payload && (payload.taskDate !== undefined ? payload.taskDate : payload.date)) || finishTimeFromPayload(payload),
  )
  const starNumber = Number(payload && (payload.starNumber !== undefined ? payload.starNumber : payload.hearts)) || 0
  const rawEmoji = payload && payload.emoji ? String(payload.emoji) : ''
  const encodedEmoji = encodeRemoteEmoji(rawEmoji)
  const repeatFields = buildRemoteRepeatFields(payload, taskDate)
  const form = {
    token,
    deviceEmail: email,
    deviceemail: email,
    taskTitle: payload.taskTitle,
    tasktitle: payload.taskTitle,
    taskDate,
    taskdate: taskDate,
    emoji: encodedEmoji,
    isTime: payload.timeEnabled ? 0 : 1,
    istime: payload.timeEnabled ? 0 : 1,
    finishTime: finishTimeFromPayload(payload),
    finishtime: finishTimeFromPayload(payload),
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
    priority: priorityToRemote(payload.priority),
    starNumber,
    starnumber: starNumber,
    members,
  }
  return await postForm('/calendar/app/addTaskInfo', form)
}

export async function updateTaskInfo(payload = {}) {
  const token = getToken()
  const p = payload && typeof payload === 'object' ? payload : {}
  const taskId = normalizeText(p.taskId !== undefined ? p.taskId : p.taskid !== undefined ? p.taskid : p.id)
  const members = membersToRemoteValue(p)
  const taskDate = normalizeDateKey(
    (p && (p.taskDate !== undefined ? p.taskDate : p.date)) || finishTimeFromPayload(p),
  )
  const finishTime = finishTimeFromPayload(p)
  const starNumber = Number(p && (p.starNumber !== undefined ? p.starNumber : p.hearts)) || 0
  const rawEmoji = p.emoji || ''
  const encodedEmoji = encodeRemoteEmoji(rawEmoji)
  const repeatFields = buildRemoteRepeatFields({ ...p, taskDate, taskdate: taskDate }, taskDate)
  const form = {
    token,
    taskId,
    taskid: taskId,
    taskTitle: p.taskTitle !== undefined ? p.taskTitle : p.title,
    tasktitle: p.taskTitle !== undefined ? p.taskTitle : p.title,
    emoji: encodedEmoji,
    taskDate,
    taskdate: taskDate,
    isTime: p.timeEnabled ? 0 : 1,
    istime: p.timeEnabled ? 0 : 1,
    finishTime,
    finishtime: finishTime,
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
    priority: priorityToRemote(p.priority),
    starNumber,
    starnumber: starNumber,
    members,
  }
  return await postForm('/calendar/app/updateTaskInfo', form)
}

export async function completeTask({ taskId, memberId, updateReason, starNumber } = {}) {
  const token = getToken()
  const id = String(taskId || '').trim()
  const mid = String(memberId || '').trim()
  const reason = normalizeText(updateReason) || '完成任务'
  const stars = Number(starNumber || 0) || 0
  return postForm('/calendar/app/completeTask', {
    token,
    taskId: id,
    memberId: mid,
    updateReason: reason,
    starNumber: stars,
  })
}

export async function deleteTaskInfo({ taskId } = {}) {
  const token = getToken()
  const id = String(taskId || '').trim()
  return postForm('/calendar/app/deleteTaskInfo', {
    token,
    taskId: id,
    taskid: id,
    recipeId: id,
    recipeid: id,
  })
}

export async function getItemTypeList({ deviceEmail } = {}) {
  const token = getToken()
  const email = await resolveDeviceEmail(deviceEmail)
  const res = await postForm('/calendar/app/getItemTypeList', {
    token,
    deviceEmail: email,
    deviceemail: email,
  })
  return extractList(res, ['itemTypeList', 'typeList', 'itemtypeList']).map(normalizeListType).filter((x) => x && x.id)
}

export async function addItemTypeInfo({ deviceEmail, typeName, typeColor } = {}) {
  const token = getToken()
  const email = await resolveDeviceEmail(deviceEmail)
  const name = normalizeText(typeName)
  const color = normalizeHexColor6(typeColor)
  return postForm('/calendar/app/addItemTypeInfo', {
    token,
    deviceEmail: email,
    typeName: name,
    typeColor: color || undefined,
  })
}

export async function updateItemTypeInfo({ typeId, typeName, typeColor } = {}) {
  const token = getToken()
  const id = normalizeText(typeId)
  const name = normalizeText(typeName)
  const color = normalizeHexColor6(typeColor)
  return postForm('/calendar/app/updateItemTypeInfo', {
    token,
    typeId: id,
    typeName: name,
    typeColor: color || undefined,
  })
}

export async function deleteItemTypeInfo({ typeId } = {}) {
  const token = getToken()
  const id = normalizeText(typeId)
  return postForm('/calendar/app/deleteItemTypeInfo', {
    token,
    typeId: id,
    typeid: id,
  })
}

export async function getItemListByType({ typeId } = {}) {
  const token = getToken()
  const id = normalizeText(typeId)
  const res = await postForm('/calendar/app/getTypeItemlist', {
    token,
    typeId: id,
  })
  return extractList(res, ['itemList', 'iteminfoList', 'itemInfoList']).map(normalizeListItem).filter((x) => x && x.id)
}

export async function addItemInfo({ typeId, itemName } = {}) {
  const token = getToken()
  const id = normalizeText(typeId)
  const name = normalizeText(itemName)
  return postForm('/calendar/app/addItemInfo', {
    token,
    typeId: id,
    typeid: id,
    itemName: name,
    itemname: name,
  })
}

export async function updateItemInfo({ itemId, itemName, status } = {}) {
  const token = getToken()
  const id = normalizeText(itemId)
  const name = normalizeText(itemName)
  const nextStatus = Number(status) === 1 ? 1 : 0
  return postForm('/calendar/app/updateItemInfo', {
    token,
    itemId: id,
    itemName: name,
    status: nextStatus,
  })
}

export async function deleteItemInfo({ itemId } = {}) {
  const token = getToken()
  const id = normalizeText(itemId)
  return postForm('/calendar/app/deleteItemInfo', {
    token,
    itemId: id,
    itemid: id,
  })
}
