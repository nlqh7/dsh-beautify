;(function () {
if (window.__dshBeautifyWhaleCompat) return
window.__dshBeautifyWhaleCompat = true

var IMG_URL = '/dsh-whale/image.png?v=2'
var SKIN_STORAGE_KEY = 'dsh-beautify:whaleSkin'
var mainRoot = null
var mainImg = null
var dsniangSrc = IMG_URL

var style = document.createElement('style')
style.textContent = [
  '@keyframes dshwv-local-pet{0%{transform:scale(1)}35%{transform:scale(1.1,.9)}55%{transform:scale(.94,1.06)}75%{transform:scale(1.04,.97)}100%{transform:scale(1)}}',
  '.dshwv-img.dshwv-local-petting{animation:dshwv-local-pet .45s cubic-bezier(.34,1.56,.64,1)}',
].join('\n')
document.head.appendChild(style)

function readWhaleSkin() {
  try { return localStorage.getItem(SKIN_STORAGE_KEY) === 'dafeiyu' ? 'dafeiyu' : 'dsniang' } catch (err) { return 'dsniang' }
}
function ensureWhaleGirl() {
  var host = document.querySelector('[data-whale-girl]')
  if (host) return host
  var plugin = window.__dshBeautifyWhaleGirl
  if (!plugin || typeof plugin.apply !== 'function') return null
  try { plugin.apply({}) } catch (err) {
    console.warn('[dsh-beautify] 鲸鱼娘挂载失败：', err)
    return null
  }
  return document.querySelector('[data-whale-girl]')
}
/* 换皮联动：dsniang（立绘）与 dafeiyu（鲸鱼娘插件）互斥显示。
   早前这里还负责「每只子代理一只小鲸鱼」那层的显隐 —— 该形象已按需求整体移除，
   只剩主鲸鱼本体与鲸鱼娘宿主两者切换。 */
function syncSkin() {
  var whaleGirl = readWhaleSkin() === 'dafeiyu'
  if (mainRoot) {
    mainRoot.style.visibility = whaleGirl ? 'hidden' : ''
    mainRoot.style.pointerEvents = whaleGirl ? 'none' : ''
  }
  var host = whaleGirl ? ensureWhaleGirl() : document.querySelector('[data-whale-girl]')
  if (host) {
    host.style.visibility = whaleGirl ? 'visible' : 'hidden'
    host.style.pointerEvents = whaleGirl ? '' : 'none'
  }
  if (!whaleGirl) document.documentElement.removeAttribute('data-dsh-whale-hover')
}
function petBounce(el) {
  if (!el) return
  el.classList.remove('dshwv-local-petting')
  void el.offsetWidth
  el.classList.add('dshwv-local-petting')
  setTimeout(function () { el.classList.remove('dshwv-local-petting') }, 480)
}
function applySkin() {
  if (mainImg && readWhaleSkin() === 'dsniang') mainImg.src = dsniangSrc || IMG_URL
  syncSkin()
}

var mainPointer = null
document.addEventListener('pointerdown', function (event) {
  if (!mainImg || event.target !== mainImg || (event.button !== 0 && event.pointerType === 'mouse')) return
  mainPointer = { x: event.clientX, y: event.clientY, moved: false }
}, true)
document.addEventListener('pointermove', function (event) {
  if (mainPointer && Math.abs(event.clientX - mainPointer.x) + Math.abs(event.clientY - mainPointer.y) > 5) mainPointer.moved = true
  var target = event.target
  var hit = target && typeof target.closest === 'function' && target.closest('.dshwv-img,[data-whale-girl] .pet-hitarea')
  if (hit) document.documentElement.setAttribute('data-dsh-whale-hover', '')
  else document.documentElement.removeAttribute('data-dsh-whale-hover')
}, { passive: true, capture: true })
document.addEventListener('pointerup', function () {
  if (!mainPointer) return
  var moved = mainPointer.moved
  mainPointer = null
  if (!moved && mainImg) petBounce(mainImg)
}, true)
function clearPetHover() {
  mainPointer = null
  document.documentElement.removeAttribute('data-dsh-whale-hover')
}
document.addEventListener('pointercancel', clearPetHover, true)
document.addEventListener('pointerleave', clearPetHover, true)
window.addEventListener('blur', clearPetHover)
window.addEventListener('dshw-skin-change', applySkin)
window.addEventListener('storage', function (event) { if (event.key === SKIN_STORAGE_KEY) applySkin() })

/* 阿里云 / 千问挂件联动：不另画外置胶囊，直接按当前活跃模型复用默认思考泡泡样式。
   官方余量/余额读同源的 /token-plan-quota/summary；今日实测读 /token-plan-quota/usage?range=today，
   无 quota 插件时回退 /dsh-whale/api-models.json。未配置 AK/SK 或 Cookie 时不报错误，直接显示本机实测今日用量。 */
var QUOTA_SUMMARY_ROUTE = '/token-plan-quota/summary'
var QUOTA_USAGE_TODAY_ROUTE = '/token-plan-quota/usage?range=today'
var API_MODELS_ROUTE = '/dsh-whale/api-models.json'
var QUOTA_POLL_MS = 60000
var quotaTimer = null
var lastFetchAt = 0
var liveActiveProvider = null
var hasLiveActiveProvider = false
var lastQuotaSummary = null
var lastUsageToday = null
var lastApiModels = null
var bubbleObserver = null
var applyingBubble = false
var observedTextBox = null
var observedGifEl = null

function normProvider(p) {
  return String(p || '').trim().toLowerCase()
}
function hasDelimSuffix(full, tail) {
  if (full.length <= tail.length + 1) return false
  var sep = full.charAt(full.length - tail.length - 1)
  if (sep !== '/' && sep !== ':' && sep !== '.') return false
  return full.slice(full.length - tail.length) === tail
}
function sameProvider(a, b) {
  var na = normProvider(a)
  var nb = normProvider(b)
  if (!na || !nb) return false
  if (na === nb) return true
  return hasDelimSuffix(na, nb) || hasDelimSuffix(nb, na)
}
function isAliyunProvider(p) {
  var np = normProvider(p)
  if (!np) return false
  return /qwen|dashscope|aliyun|bailian/.test(np)
}
function matchesAnyProvider(route, list) {
  for (var i = 0; i < list.length; i++) {
    if (sameProvider(route, list[i])) return true
  }
  return false
}
function pushUniqueProvider(list, value) {
  var v = String(value || '').trim()
  if (!v) return
  for (var i = 0; i < list.length; i++) {
    if (sameProvider(list[i], v)) return
  }
  list.push(v)
}
function activeProviders(summary) {
  if (hasLiveActiveProvider && liveActiveProvider) return [liveActiveProvider]
  var out = []
  var tp = summary && summary.throughput && summary.throughput.byProvider
  if (Array.isArray(tp)) {
    for (var t = 0; t < tp.length; t++) {
      if (tp[t] && tp[t].provider) pushUniqueProvider(out, tp[t].provider)
    }
  }
  if (out.length > 0) return out
  var cards = (summary && summary.cards) || []
  for (var i = 0; i < cards.length; i++) {
    if (!cards[i] || cards[i].id !== 'instance-usage' || !cards[i].items) continue
    for (var j = 0; j < cards[i].items.length; j++) {
      var p = cards[i].items[j] && cards[i].items[j].provider
      if (p) pushUniqueProvider(out, p)
    }
  }
  return out
}
function currentAliyunProvider() {
  if (hasLiveActiveProvider && liveActiveProvider) {
    return isAliyunProvider(liveActiveProvider) ? liveActiveProvider : ''
  }
  var list = activeProviders(lastQuotaSummary)
  for (var i = 0; i < list.length; i++) {
    if (isAliyunProvider(list[i])) return list[i]
  }
  return ''
}
function isFiniteNum(v) {
  return v !== null && v !== undefined && v !== '' && isFinite(Number(v))
}
function clampPct(n) {
  return Math.max(0, Math.min(100, n))
}
function remainingPercentOf(card) {
  var direct = [card.remainingPercent, card.remainPct, card.percent]
  for (var i = 0; i < direct.length; i++) {
    if (isFiniteNum(direct[i])) return clampPct(Number(direct[i]))
  }
  var used = [card.usedPercent, card.usedPct, card.extra && card.extra.usedPercent]
  for (var j = 0; j < used.length; j++) {
    if (isFiniteNum(used[j])) return clampPct(100 - Number(used[j]))
  }
  if (isFiniteNum(card.remaining) && isFiniteNum(card.total) && Number(card.total) > 0) {
    return clampPct((Number(card.remaining) / Number(card.total)) * 100)
  }
  return null
}
function fmtCount(n) {
  var rounded = Math.round(Number(n) * 100) / 100
  return String(rounded)
}
function fmtMoney(amount, currency) {
  var num = Number(amount)
  var fixed = isFinite(num) ? num.toFixed(2) : '--'
  var cur = String(currency || 'CNY').toUpperCase()
  if (cur === 'CNY') return '¥ ' + fixed
  if (cur === 'USD') return '$ ' + fixed
  return fixed + ' ' + cur
}
function fmtTokens(n) {
  var v = Number(n) || 0
  if (v >= 100000000) return (v / 100000000).toFixed(2).replace(/\.?0+$/, '') + '亿'
  if (v >= 10000) return (v / 10000).toFixed(v >= 1000000 ? 0 : 1).replace(/\.0$/, '') + '万'
  return String(Math.round(v))
}
function fmtResetShort(resetAt) {
  if (!resetAt) return ''
  var ms = isFiniteNum(resetAt) ? Number(resetAt) : Date.parse(String(resetAt))
  if (!isFinite(ms)) return ''
  var diff = ms - Date.now()
  if (diff <= 0) return '即将重置'
  var hours = Math.floor(diff / 3600000)
  var days = Math.floor(hours / 24)
  if (days > 0) return days + '天后重置'
  if (hours > 0) return hours + 'h后重置'
  return Math.max(1, Math.floor(diff / 60000)) + 'm后重置'
}
function joinParts(parts) {
  var out = []
  for (var i = 0; i < parts.length; i++) {
    var s = String(parts[i] || '').trim()
    if (s && out.indexOf(s) === -1) out.push(s)
  }
  return out.join('｜')
}
function collectTodayStats(usageToday, provider) {
  var out = { available: false, disabled: false, tokens: 0, calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
  if (!usageToday || typeof usageToday !== 'object') return out
  if (usageToday.enabled === false || usageToday.emptyReason === 'usage-stats-disabled') {
    out.disabled = true
    return out
  }
  out.available = true
  var models = Array.isArray(usageToday.models) ? usageToday.models : []
  for (var i = 0; i < models.length; i++) {
    var m = models[i]
    if (!m || !m.totals) continue
    if (provider && m.provider && !sameProvider(m.provider, provider)) continue
    out.tokens += Number(m.totals.tokens) || 0
    out.calls += Number(m.totals.calls) || 0
    out.input += Number(m.totals.input) || 0
    out.output += Number(m.totals.output) || 0
    out.cacheRead += Number(m.totals.cacheRead) || 0
    out.cacheWrite += Number(m.totals.cacheWrite) || 0
  }
  return out
}
function collectMonthStats(summary, provider) {
  var out = { tokens: 0, calls: 0 }
  var cards = (summary && summary.cards) || []
  for (var i = 0; i < cards.length; i++) {
    var c = cards[i]
    if (!c || c.id !== 'instance-usage' || !Array.isArray(c.items)) continue
    for (var j = 0; j < c.items.length; j++) {
      var it = c.items[j]
      if (!it || !sameProvider(it.provider, provider)) continue
      out.tokens += Number(it.monthTokens) || 0
      out.calls += Number(it.monthCalls) || 0
    }
  }
  return out
}
function findWindowCard(summary, provider) {
  var cards = (summary && summary.cards) || []
  for (var i = 0; i < cards.length; i++) {
    var c = cards[i]
    if (!c) continue
    if (c.id !== 'token-plan-window' && String(c.id || '').indexOf('window:') !== 0) continue
    if (Array.isArray(c.bindProviders) && c.bindProviders.length > 0 && matchesAnyProvider(provider, c.bindProviders)) {
      return c
    }
  }
  return null
}
function findThroughputRow(summary, provider) {
  var rows = summary && summary.throughput && summary.throughput.byProvider
  if (!Array.isArray(rows)) return null
  for (var i = 0; i < rows.length; i++) {
    if (rows[i] && sameProvider(rows[i].provider, provider)) return rows[i]
  }
  return null
}
function pickOfficialAliyunCards(summary, provider) {
  var cards = (summary && summary.cards) || []
  var active = [provider]
  function isRouteBound(c) { return Array.isArray(c.bindProviders) && c.bindProviders.length > 0 }
  function isAccountWide(c) { return !Array.isArray(c.bindProviders) || c.bindProviders.length === 0 }
  function binds(c) {
    if (isAccountWide(c)) return true
    for (var i = 0; i < c.bindProviders.length; i++) {
      if (matchesAnyProvider(c.bindProviders[i], active)) return true
    }
    return false
  }
  function isAliyunOfficialCard(c) {
    if (!c || c.veracity === 'local' || c.estimated === true) return false
    var id = String(c.id || '')
    if (id === 'token-plan-console' || id === 'account-balance' || id === 'aliyun-balance' || id === 'fr-instances' || id === 'resource-package') {
      return true
    }
    return isRouteBound(c) && binds(c)
  }
  function hasOfficialData(c) {
    if (c.error || c.emptyReason) return false
    if (c.metric === 'money' && isFiniteNum(c.remaining)) return true
    if (c.metric === 'credits' && (remainingPercentOf(c) !== null || isFiniteNum(c.remaining))) return true
    return false
  }
  var dataCard = null
  var pkgCard = null
  var errorCard = null
  var emptyCard = null
  var passes = [isRouteBound, isAccountWide]
  for (var p = 0; p < passes.length; p++) {
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i]
      if (!isAliyunOfficialCard(c) || !passes[p](c) || !binds(c)) continue
      if (hasOfficialData(c)) {
        if (!dataCard) dataCard = c
        if (!pkgCard && (c.id === 'fr-instances' || c.id === 'resource-package')) pkgCard = c
      } else if (c.error && String(c.errorCode || '') !== 'NoCredentials') {
        // 默认配置下没有 AK/SK 或 Cookie 不当作错误；只报已配置凭据但实际失败的情况
        if (!errorCard) errorCard = c
      } else if (c.emptyReason && !emptyCard) {
        emptyCard = c
      }
    }
  }
  return { dataCard: dataCard, pkgCard: pkgCard, errorCard: errorCard, emptyCard: emptyCard }
}
function shortErrorStatus(card) {
  var code = String((card && card.errorCode) || '')
  if (code === 'BailianGateway.Login.NotLogined' || /NotLogined/i.test(code)) return 'Cookie 已失效'
  if (code === 'BailianNotAuthorised') return '百炼未授权'
  if (code === 'MissingSecToken' || code === 'PostonlyOrTokenError') return '缺少 sec_token'
  if (code === 'NotAuthorized' || code === 'NoPermission') return 'RAM 无权限'
  if (code === 'InvalidAccessKeyId' || code === 'SignatureDoesNotMatch' || code === 'IncompleteSignature' || code === 'AuthSiteFail') {
    return 'AK/SK 无效'
  }
  if (code === 'NotApplicable') return '账号不适用'
  return '官方源异常'
}
function findFallbackApiModel(apiModels, provider) {
  var list = apiModels && Array.isArray(apiModels.models) ? apiModels.models : []
  for (var i = 0; i < list.length; i++) {
    var m = list[i]
    if (!m || m.builtin) continue
    if (sameProvider(m.provider, provider) || (isAliyunProvider(provider) && sameProvider(m.provider, 'dashscope'))) {
      return m
    }
  }
  return null
}
function buildAliyunBubbleModel(provider) {
  var summary = lastQuotaSummary
  var today = collectTodayStats(lastUsageToday, provider)
  var month = collectMonthStats(summary, provider)
  var winCard = findWindowCard(summary, provider)
  var tpRow = findThroughputRow(summary, provider)
  var official = pickOfficialAliyunCards(summary, provider)
  var dataCard = official.dataCard
  var errCard = official.errorCard
  var apiModel = findFallbackApiModel(lastApiModels, provider)
  var defaultTitle = normProvider(provider).indexOf('dashscope') !== -1 && normProvider(provider).indexOf('qwen') === -1
    ? '阿里云百炼'
    : '阿里云千问'
  var todayLine = today.available
    ? (today.calls > 0 ? ('今日 ' + fmtTokens(today.tokens) + ' tok') : '今日 0 tok')
    : ''
  var speedText = tpRow && isFiniteNum(tpRow.genTps) && Number(tpRow.genTps) > 0
    ? Math.round(Number(tpRow.genTps)) + ' tok/s'
    : ''
  var todayDetailTip = today.available
    ? ('今日输入 ' + fmtTokens(today.input) + ' · 缓存 ' + fmtTokens(today.cacheRead) + ' · 输出 ' + fmtTokens(today.output) + ' · ' + today.calls + ' 次')
    : ''

  if (dataCard) {
    if (dataCard.metric === 'money') {
      var amt = Number(dataCard.remaining)
      var sym = String(dataCard.unit || 'CNY').toUpperCase() === 'USD' ? '$' : '¥'
      var subMoney = todayLine || (dataCard.extra && isFiniteNum(dataCard.extra.cash)
        ? ('现金 ' + sym + Number(dataCard.extra.cash).toFixed(2))
        : '今日暂无调用')
      var pkgPct = official.pkgCard ? remainingPercentOf(official.pkgCard) : null
      var statusMoney = pkgPct !== null
        ? ('资源包 ' + Math.round(pkgPct) + '%')
        : (speedText || (dataCard.extra && isFiniteNum(dataCard.extra.credit) && Number(dataCard.extra.credit) > 0
          ? ('信控 ' + sym + Number(dataCard.extra.credit).toFixed(2))
          : '费用中心'))
      var extraMoney = []
      if (dataCard.extra) {
        if (isFiniteNum(dataCard.extra.cash)) extraMoney.push('现金 ' + sym + Number(dataCard.extra.cash).toFixed(2))
        if (isFiniteNum(dataCard.extra.credit)) extraMoney.push('信控 ' + sym + Number(dataCard.extra.credit).toFixed(2))
      }
      return {
        title: dataCard.label || '阿里云余额',
        hero: fmtMoney(amt, dataCard.unit || 'CNY'),
        heroScheme: 'indigo',
        sub: subMoney,
        pill: '官方',
        pillScheme: 'bamboo',
        status: statusMoney,
        statusColor: '#2fa24c',
        tooltip: joinParts([dataCard.label || '阿里云余额', extraMoney.join(' / '), todayDetailTip, dataCard.sourceNote]),
      }
    }
    var pct = remainingPercentOf(dataCard)
    var titleCredits = dataCard.id === 'token-plan-console' ? '千问 Token Plan' : (dataCard.label || '阿里云资源包')
    var heroCredits = pct !== null ? (Math.round(pct) + '%') : fmtCount(dataCard.remaining)
    var remSummary = isFiniteNum(dataCard.remaining) && isFiniteNum(dataCard.total)
      ? ('余 ' + fmtTokens(Number(dataCard.remaining)) + ' / ' + fmtTokens(Number(dataCard.total)))
      : ''
    var subCredits = (today.available && (today.tokens > 0 || today.calls > 0))
      ? ('今日 ' + fmtTokens(today.tokens) + ' tok')
      : (remSummary || '今日 0 tok')
    var resetStr = fmtResetShort(dataCard.resetAt || dataCard.expiresAt)
    var ratioStr = dataCard.extra && dataCard.extra.denominatorFailed && isFiniteNum(dataCard.usedPercent !== undefined ? dataCard.usedPercent : dataCard.extra.usedPercent)
      ? ('已用 ' + Math.round(Number(dataCard.usedPercent !== undefined ? dataCard.usedPercent : dataCard.extra.usedPercent)) + '%')
      : ''
    var statusCredits = resetStr || ratioStr || speedText || (isFiniteNum(dataCard.remaining) ? ('余 ' + fmtTokens(Number(dataCard.remaining))) : '官方余量')
    var lowQuota = pct !== null && pct < 20
    return {
      title: titleCredits,
      hero: heroCredits,
      heroScheme: lowQuota ? 'amber' : 'indigo',
      sub: subCredits,
      pill: '官方',
      pillScheme: lowQuota ? 'rouge' : 'bamboo',
      status: statusCredits,
      statusColor: lowQuota ? '#e0433f' : '#2fa24c',
      tooltip: joinParts([titleCredits, remSummary, ratioStr, todayDetailTip, dataCard.sourceNote]),
    }
  }

  var heroVal = '—'
  var subVal = '今日暂无调用'
  if (today.available) {
    heroVal = fmtTokens(today.tokens)
    if (today.calls > 0) subVal = '今日 ' + today.calls + ' 次 · tokens'
    else if (month.tokens > 0) subVal = '本月 ' + fmtTokens(month.tokens) + ' tok'
  } else if (today.disabled) {
    heroVal = month.tokens > 0 ? fmtTokens(month.tokens) : '已关闭'
    subVal = '用量统计已关闭'
  } else if (winCard && isFiniteNum(winCard.tokens)) {
    heroVal = fmtTokens(winCard.tokens)
    subVal = (winCard.windowDays || 7) + '天 ' + (winCard.calls || 0) + ' 次 · tokens'
  } else if (month.tokens > 0) {
    heroVal = fmtTokens(month.tokens)
    subVal = '本月 ' + month.calls + ' 次 · tokens'
  } else if (apiModel) {
    heroVal = isFiniteNum(apiModel.balance) ? fmtMoney(apiModel.balance, apiModel.currency) : '—'
    subVal = '今日已用 ' + fmtMoney(apiModel.todayUsage || 0, apiModel.todayUsageCurrency || apiModel.currency)
  }

  var pillLabel = '实测'
  var pillBg = 'bamboo'
  var stText = speedText || (month.tokens > 0 && subVal.indexOf('本月') !== 0 ? ('本月 ' + fmtTokens(month.tokens)) : '本机实测')
  var stColor = '#2fa24c'
  if (errCard) {
    pillLabel = '异常'
    pillBg = 'rouge'
    stText = shortErrorStatus(errCard)
    stColor = '#e0433f'
  } else if (official.emptyCard && !speedText && month.tokens === 0) {
    var reason = String(official.emptyCard.emptyReason || '').trim()
    stText = reason && reason.length <= 8 ? reason : '暂无资源包'
  }
  return {
    title: defaultTitle,
    hero: heroVal,
    heroScheme: 'indigo',
    sub: subVal,
    pill: pillLabel,
    pillScheme: pillBg,
    status: stText,
    statusColor: stColor,
    tooltip: joinParts([
      defaultTitle + '（' + provider + '）',
      todayDetailTip || (month.tokens > 0 ? ('本月累计 ' + fmtTokens(month.tokens) + ' tokens · ' + month.calls + ' 次') : ''),
      errCard ? joinParts([errCard.error, errCard.hint]) : '',
    ]),
  }
}
function findNativeBalanceRows(textBox) {
  var children = textBox.children || []
  var rows = []
  var hasTitle = false
  for (var i = 0; i < children.length; i++) {
    var el = children[i]
    if (!el || !el.classList || el.getAttribute('data-dshq-ali') === '1') continue
    if (el.classList.contains('dshwv-trow')) {
      rows.push(el)
      if (rows.length === 1 && String(el.textContent || '').trim() === 'DeepSeek 余额') hasTitle = true
    }
  }
  return hasTitle ? rows : null
}
function findLegacyBalanceEls(textBox, bubbleBox) {
  var gifEl = (bubbleBox && bubbleBox.querySelector('.dshwv-gif')) || textBox.querySelector('.dshwv-gif')
  if (gifEl && gifEl.style.display === 'block') return null
  var labelEl = textBox.querySelector('.dshwv-label')
  var amountEl = textBox.querySelector('.dshwv-amount')
  var hintEl = textBox.querySelector('.dshwv-hint')
  if (!labelEl || !amountEl || !hintEl) return null
  if (labelEl.style.display === 'none') return null
  if (String(labelEl.textContent || '').trim() !== 'DeepSeek 余额') return null
  return [labelEl, amountEl, hintEl]
}
function clearHiddenMarkers(textBox) {
  var hidden = textBox.querySelectorAll('[data-dshq-hidden="1"]')
  for (var i = 0; i < hidden.length; i++) {
    hidden[i].removeAttribute('data-dshq-prev-display')
    hidden[i].removeAttribute('data-dshq-hidden')
  }
}
function removeAliRows(textBox) {
  var aliRows = textBox.querySelectorAll('[data-dshq-ali="1"]')
  for (var i = 0; i < aliRows.length; i++) {
    if (aliRows[i].parentNode) aliRows[i].parentNode.removeChild(aliRows[i])
  }
  textBox.removeAttribute('data-dshq-key')
}
function unhideNativeRows(textBox) {
  var hidden = textBox.querySelectorAll('[data-dshq-hidden="1"]')
  for (var i = 0; i < hidden.length; i++) {
    var prev = hidden[i].getAttribute('data-dshq-prev-display') || ''
    hidden[i].style.display = prev
    hidden[i].removeAttribute('data-dshq-prev-display')
    hidden[i].removeAttribute('data-dshq-hidden')
  }
}
function setBubbleTooltip(bubbleBox, tip) {
  if (!bubbleBox) return
  if (!bubbleBox.hasAttribute('data-dshq-orig-title')) {
    bubbleBox.setAttribute('data-dshq-orig-title', bubbleBox.getAttribute('title') || '')
  }
  if (tip) bubbleBox.setAttribute('title', tip)
  else bubbleBox.removeAttribute('title')
}
function restoreBubbleTooltip(bubbleBox) {
  if (!bubbleBox || !bubbleBox.hasAttribute('data-dshq-orig-title')) return
  var orig = bubbleBox.getAttribute('data-dshq-orig-title') || ''
  bubbleBox.removeAttribute('data-dshq-orig-title')
  if (orig) bubbleBox.setAttribute('title', orig)
  else bubbleBox.removeAttribute('title')
}
function renderAliRows(textBox, model) {
  var rowTitle = document.createElement('div')
  rowTitle.className = 'dshwv-trow'
  rowTitle.setAttribute('data-dshq-ali', '1')
  rowTitle.style.fontSize = 'calc(var(--dshw-u) * 69)'
  rowTitle.style.fontWeight = '700'
  rowTitle.textContent = model.title

  var rowHero = document.createElement('div')
  rowHero.className = 'dshwv-trow dshwv-rgb dshwv-rgb-' + (model.heroScheme || 'indigo')
  rowHero.setAttribute('data-dshq-ali', '1')
  rowHero.style.fontSize = 'calc(var(--dshw-u) * 118)'
  rowHero.style.fontWeight = '800'
  rowHero.textContent = model.hero

  var rowSub = document.createElement('div')
  rowSub.className = 'dshwv-trow'
  rowSub.setAttribute('data-dshq-ali', '1')
  rowSub.style.fontSize = 'calc(var(--dshw-u) * 52)'
  rowSub.style.color = '#9fb0d9'
  rowSub.textContent = model.sub

  var rowBottom = document.createElement('div')
  rowBottom.className = 'dshwv-trow dshwv-trowline'
  rowBottom.setAttribute('data-dshq-ali', '1')
  rowBottom.style.textAlign = 'center'

  var pill = document.createElement('div')
  pill.className = 'dshwv-trow dshwv-bgrgb dshwv-bgrgb-' + (model.pillScheme || 'bamboo')
  pill.style.display = 'inline'
  pill.style.verticalAlign = 'baseline'
  pill.style.margin = '0 calc(var(--dshw-u) * 6) 0 0'
  pill.style.padding = '1px 6px'
  pill.style.borderRadius = '7px'
  pill.style.textShadow = 'none'
  pill.style.color = '#ffffff'
  pill.style.fontSize = 'calc(var(--dshw-u) * 44)'
  pill.style.fontWeight = '700'
  var pillTx = document.createElement('span')
  pillTx.className = 'dshwv-trowtx'
  pillTx.textContent = model.pill
  pill.appendChild(pillTx)

  var stat = document.createElement('div')
  stat.className = 'dshwv-trow'
  stat.style.display = 'inline'
  stat.style.verticalAlign = 'baseline'
  stat.style.margin = '0'
  stat.style.padding = '1px 0'
  stat.style.fontSize = 'calc(var(--dshw-u) * 52)'
  stat.style.fontWeight = '700'
  stat.style.color = model.statusColor || '#2fa24c'
  stat.textContent = model.status

  rowBottom.appendChild(pill)
  rowBottom.appendChild(stat)
  textBox.appendChild(rowTitle)
  textBox.appendChild(rowHero)
  textBox.appendChild(rowSub)
  textBox.appendChild(rowBottom)
}
function syncAliyunBubble() {
  if (applyingBubble) return
  var bubbleBox = document.querySelector('.dshwv-pop') || document.querySelector('.dshwv-bubble')
  var textBox = bubbleBox && bubbleBox.querySelector('.dshwv-text')
  if (!textBox) return
  if (textBox !== observedTextBox) observeBubbleTextBox(textBox, bubbleBox)
  var gifNode = bubbleBox && bubbleBox.querySelector('.dshwv-gif')
  if (bubbleObserver && gifNode && gifNode !== observedGifEl && !textBox.contains(gifNode)) {
    observedGifEl = gifNode
    bubbleObserver.observe(gifNode, { attributes: true, attributeFilter: ['style'] })
  }

  applyingBubble = true
  try {
    var provider = currentAliyunProvider()
    if (!provider) {
      removeAliRows(textBox)
      unhideNativeRows(textBox)
      restoreBubbleTooltip(bubbleBox)
      return
    }
    var gifEl = bubbleBox && bubbleBox.querySelector('.dshwv-gif')
    var gifOpen = !!(gifEl && gifEl.style.display === 'block')
    var nativeRows = gifOpen ? null : findNativeBalanceRows(textBox)
    var legacyEls = gifOpen || nativeRows ? null : findLegacyBalanceEls(textBox, bubbleBox)
    var targetNative = nativeRows || legacyEls
    if (!targetNative) {
      // 非默认余额页（如随机语句 / 每轮消耗 / 提问等待气泡）：不打扰
      removeAliRows(textBox)
      clearHiddenMarkers(textBox)
      restoreBubbleTooltip(bubbleBox)
      return
    }
    var allHidden = true
    for (var i = 0; i < targetNative.length; i++) {
      var el = targetNative[i]
      if (el.getAttribute('data-dshq-hidden') !== '1') {
        allHidden = false
        el.setAttribute('data-dshq-prev-display', el.style.display || '')
        el.setAttribute('data-dshq-hidden', '1')
        el.style.display = 'none'
      }
    }
    var model = buildAliyunBubbleModel(provider)
    var key = JSON.stringify(model)
    var existingAli = textBox.querySelectorAll('[data-dshq-ali="1"]')
    if (existingAli.length === 4 && textBox.getAttribute('data-dshq-key') === key && allHidden) {
      setBubbleTooltip(bubbleBox, model.tooltip)
      return
    }
    removeAliRows(textBox)
    renderAliRows(textBox, model)
    textBox.setAttribute('data-dshq-key', key)
    setBubbleTooltip(bubbleBox, model.tooltip)
  } finally {
    if (bubbleObserver) bubbleObserver.takeRecords()
    applyingBubble = false
  }
}
function observeBubbleTextBox(textBox, bubbleBox) {
  if (!textBox || typeof MutationObserver !== 'function') return
  if (bubbleObserver) bubbleObserver.disconnect()
  observedTextBox = textBox
  observedGifEl = null
  bubbleObserver = new MutationObserver(function () {
    syncAliyunBubble()
  })
  bubbleObserver.observe(textBox, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['style'],
  })
  if (bubbleBox && bubbleBox !== textBox) {
    bubbleObserver.observe(bubbleBox, { childList: true })
  }
  var gifEl = bubbleBox && bubbleBox.querySelector('.dshwv-gif')
  if (gifEl && !textBox.contains(gifEl)) {
    observedGifEl = gifEl
    bubbleObserver.observe(gifEl, { attributes: true, attributeFilter: ['style'] })
  }
}
function fetchJsonOptional(url) {
  if (typeof fetch !== 'function') return Promise.resolve(null)
  return fetch(url, { credentials: 'same-origin' })
    .then(function (res) { return res && res.ok ? res.json() : null })
    .catch(function () { return null })
}
function pollQuota() {
  if (typeof fetch !== 'function') return
  lastFetchAt = Date.now()
  Promise.all([
    fetchJsonOptional(QUOTA_SUMMARY_ROUTE),
    fetchJsonOptional(QUOTA_USAGE_TODAY_ROUTE),
  ]).then(function (results) {
    lastQuotaSummary = results[0]
    lastUsageToday = results[1]
    if (!results[0] && !results[1]) {
      return fetchJsonOptional(API_MODELS_ROUTE).then(function (apiModels) {
        lastApiModels = apiModels
        syncAliyunBubble()
      })
    }
    syncAliyunBubble()
  }).catch(function () { /* 接口未就绪：保持现状 */ })
}
function onActiveProvider(event) {
  var detail = event && event.detail
  var p = detail && typeof detail.provider === 'string' ? detail.provider.trim() : ''
  if (p) {
    hasLiveActiveProvider = true
    liveActiveProvider = p
  } else {
    hasLiveActiveProvider = false
    liveActiveProvider = null
  }
  syncAliyunBubble()
  if (p && isAliyunProvider(p) && ((!lastQuotaSummary && !lastUsageToday && !lastApiModels) || Date.now() - lastFetchAt > 10000)) {
    pollQuota()
  }
}
function startAliyunBubble() {
  var bubbleBox = document.querySelector('.dshwv-pop') || document.querySelector('.dshwv-bubble')
  var textBox = bubbleBox && bubbleBox.querySelector('.dshwv-text')
  if (textBox) observeBubbleTextBox(textBox, bubbleBox)
  syncAliyunBubble()
  if (quotaTimer) return
  window.addEventListener('dshw:active-provider', onActiveProvider)
  if (typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent('dshw:active-provider-ready'))
  }
  pollQuota()
  quotaTimer = setInterval(pollQuota, QUOTA_POLL_MS)
}

function install() {
  if (mainRoot && mainImg && document.contains(mainImg)) return true
  var root = document.querySelector('.dshwv-root')
  var img = root && root.querySelector('.dshwv-img')
  if (!root || !img) return false
  mainRoot = root
  mainImg = img
  dsniangSrc = img.getAttribute('src') || IMG_URL
  applySkin()
  var srcObserver = new MutationObserver(function () {
    if (mainImg && readWhaleSkin() === 'dsniang') dsniangSrc = mainImg.getAttribute('src') || IMG_URL
  })
  srcObserver.observe(img, { attributes: true, attributeFilter: ['src'] })
  startAliyunBubble()
  return true
}
var installObserver = new MutationObserver(function () {
  if (install()) installObserver.disconnect()
})
installObserver.observe(document.documentElement, { childList: true, subtree: true })
var installPoll = setInterval(function () {
  if (install()) {
    clearInterval(installPoll)
    installObserver.disconnect()
  }
}, 500)
if (install()) {
  installObserver.disconnect()
  clearInterval(installPoll)
}
})()
