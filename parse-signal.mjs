function visibleText(value) {
    return value.replace(/<[^>]*>/g, "").replace(/&nbsp;|&#160;|&#xA0;/gi, " ")
        .replace(/[\u00a0\u202f]/g, " ").replace(/&minus;|&#8722;|\u2212/g, "-").trim()
}

function readMetric(html, group, label, format) {
    const pair = new RegExp(
        '<div\\b[^>]*\\bclass=["\'][^"\']*\\b' + group + '__label\\b[^"\']*["\'][^>]*>' +
        '\\s*' + label + '\\s*:\\s*</div>\\s*<div\\b[^>]*\\bclass=["\'][^"\']*\\b' +
        group + '__value\\b[^"\']*["\'][^>]*>([\\s\\S]*?)</div>', "gi"
    )
    const rows = [...html.matchAll(pair)]
    if (rows.length !== 1) throw new Error("Missing or ambiguous " + label)
    const match = visibleText(rows[0][1]).match(format)
    if (!match) throw new Error("Unexpected format for " + label)
    const value = Number(match[1].replace(/[, ]/g, ""))
    if (!Number.isFinite(value)) throw new Error("Invalid " + label)
    return value
}

export function readEquityHistory(html) {
    const data = html.match(/\bvar\s+equityData\s*=\s*(\[[^\]]+\])\s*;\s*window\.equityChart\(/)
    if (!data || !/\bcurrency:\s*"USD"/.test(html)) throw new Error("Missing USD equity chart")
    const values = JSON.parse(data[1])
    if (values.length < 6 || values.length % 3 !== 0) throw new Error("Incomplete equity series")
    const points = []
    for (let i = 0; i < values.length; i += 3) {
        // MQL5 supplies timestamp, closed balance and marked-to-market equity.
        const [time, balance, equity] = values.slice(i, i + 3)
        if (!Number.isSafeInteger(time) || time <= 0 || (i && time < values[i - 3]) ||
            !Number.isFinite(balance) || !Number.isFinite(equity)) throw new Error("Invalid equity observation")
        points.push([time, equity])
    }
    if (points[0][0] === points.at(-1)[0]) throw new Error("Missing equity time range")
    return points
}

export function parseSignal(html) {
    const canonical = (html.match(/<link\b[^>]*>/gi) || []).some(tag =>
        /\brel=["']canonical["']/i.test(tag) && /\bhref=["']https:\/\/www\.mql5\.com\/en\/signals\/2397535\/?["']/i.test(tag))
    if (!canonical || !/\bhref=["']\/en\/users\/olivesandgin(?:\/seller)?["']/i.test(html)) {
        throw new Error("Unexpected MQL5 signal identity")
    }
    const number = "(?:\\d{1,3}(?:[, ]\\d{3})+|\\d+)(?:\\.\\d+)?"
    const growthPct = readMetric(html, "s-list-info", "Growth", new RegExp("^([+-]?" + number + ")\\s*%$"))
    const equityDrawdownPct = readMetric(html, "s-data-columns", "By Equity", new RegExp("^(" + number + ")\\s*%(?:\\s*\\([^()]+\\))?$"))
    const trades = readMetric(html, "s-data-columns", "Trades", /^((?:\d{1,3}(?:[, ]\d{3})+|\d+))$/)
    const profitFactor = readMetric(html, "s-data-columns", "Profit Factor", new RegExp("^(" + number + ")$"))
    if (!Number.isSafeInteger(trades)) throw new Error("Invalid trade count")
    const weeksActive = readMetric(html, "s-list-info", "Weeks", /^(\d+)$/)
    if (!Number.isSafeInteger(weeksActive)) throw new Error("Invalid account age")
    return { growthPct, equityDrawdownPct, trades, profitFactor, weeksActive, equityUsd: readEquityHistory(html) }
}
