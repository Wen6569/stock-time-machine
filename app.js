'use strict';
const catalog = window.StockGame;
let game = catalog.cases[0];
const playedCases = new Set([game.id]);
const recentResults = new Map();
const endpoint = window.STOCK_COACH_ENDPOINT;
const $ = id => document.getElementById(id);
const fmt = n => new Intl.NumberFormat('zh-TW').format(n);
const shortDate = date => date.slice(5).replace('-', '/');
const signed = value => `${value > 0 ? '+' : value < 0 ? '−' : ''}${fmt(Math.abs(value))}`;
const signedPct = value => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(2)}%`;
const amount = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 });
const marketColor = movement => movement > 0 ? '#ad393d' : movement < 0 ? '#16734f' : '#716866';
const actionInputs = [...document.querySelectorAll('input[name="action"]')];
let state = game.initial();
let session = 0;
let activeAsk;
const coachButtons = [...document.querySelectorAll('[data-question]')];
let marketChart;
let resultChart;
let followChart;

function element(tag, content, className = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function fillTable(body, rows) {
  body.replaceChildren(...rows.map(row => {
    const tr = element('tr');
    tr.append(...row.map(cell => element('td', cell)));
    return tr;
  }));
}

function showChange(target, value, text) {
  target.className = `change ${value > 0 ? 'up' : value < 0 ? 'down' : ''}`;
  target.textContent = text;
}

function chart(canvas, tip, options) {
  let data = [];
  let selected = -1;
  let plot = {};
  const context = canvas.getContext('2d');
  function draw() {
    if (!context || !data.length || !canvas.clientWidth) return;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const scale = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    context.setTransform(scale, 0, 0, scale, 0, 0);
    const left = w < 370 ? 57 : 66;
    const right = w - 18;
    const top = 18;
    const bottom = h - (options.volume ? 74 : 30);
    const values = data.map(row => row[options.key]);
    const comparison = options.secondaryKey ? data.map(row => row[options.secondaryKey]) : [];
    const spacing = options.secondaryKey ? 2 : options.volume ? 25 : 500;
    const low = Math.floor((Math.min(...values, ...comparison) - spacing * .25) / spacing) * spacing;
    const high = Math.ceil((Math.max(...values, ...comparison) + spacing * .25) / spacing) * spacing;
    const x = index => left + index * (right - left) / Math.max(1, data.length - 1);
    const y = value => bottom - (value - low) * (bottom - top) / (high - low);
    plot = { left, right };
    context.font = '11px ui-monospace, monospace';
    context.textBaseline = 'middle';
    for (let i = 0; i <= 3; i++) {
      const value = low + (high - low) * i / 3;
      const position = y(value);
      context.strokeStyle = '#e1eae4';
      context.beginPath(); context.moveTo(left, position); context.lineTo(right, position); context.stroke();
      context.fillStyle = '#536c5e'; context.textAlign = 'right';
      context.fillText(options.secondaryKey ? value.toFixed(1) + '%' : fmt(Math.round(value)), left - 9, position);
    }
    if (options.volume) {
      const maxVolume = Math.max(...data.map(row => row.volume));
      const barWidth = Math.min(18, (right - left) / Math.max(data.length, 1) * .6);
      const barBottom = h - 24;
      data.forEach((row, i) => {
        const height = 35 * row.volume / maxVolume;
        context.fillStyle = marketColor(i ? row.close - data[i - 1].close : 0);
        context.globalAlpha = i === selected ? 0.9 : 0.42;
        context.fillRect(x(i) - barWidth / 2, barBottom - height, barWidth, height);
        context.globalAlpha = 1;
      });
    }
    if (!options.secondaryKey) {
      const fill = context.createLinearGradient(0, top, 0, bottom);
      fill.addColorStop(0, '#ffd5d966'); fill.addColorStop(1, '#fff8f422');
      context.beginPath();
      values.forEach((value, i) => i ? context.lineTo(x(i), y(value)) : context.moveTo(x(i), y(value)));
      context.lineTo(x(values.length - 1), bottom); context.lineTo(x(0), bottom); context.closePath();
      context.fillStyle = fill; context.fill();
    }
    context.lineWidth = 2.25;
    function drawLine(series, color) {
      series.slice(1).forEach((value, index) => {
        const i = index + 1;
        context.beginPath(); context.moveTo(x(i - 1), y(series[i - 1])); context.lineTo(x(i), y(value));
        context.strokeStyle = color ?? marketColor(value - series[i - 1]); context.stroke();
      });
    }
    drawLine(comparison, '#226877');
    drawLine(values, options.secondaryKey ? '#975225' : null);
    context.lineWidth = 1;
    const dates = [...new Set([0, Math.floor((data.length - 1) / 3), Math.floor((data.length - 1) * 2 / 3), data.length - 1])];
    dates.forEach(i => {
      context.fillStyle = '#536c5e'; context.textAlign = i === 0 ? 'left' : i === data.length - 1 ? 'right' : 'center';
      context.fillText(shortDate(data[i].date), x(i), h - 10);
    });
    const marker = selected >= 0 ? selected : values.length - 1;
    context.beginPath(); context.arc(x(marker), y(values[marker]), 4.5, 0, 2 * Math.PI);
    context.fillStyle = options.secondaryKey ? '#975225' : marketColor(marker ? values[marker] - values[marker - 1] : 0);
    context.fill(); context.strokeStyle = '#fff'; context.stroke();
    if (tip) {
      tip.hidden = selected < 0;
      if (selected >= 0) {
        const row = data[selected];
        const movement = selected ? '（' + signed(row.close - data[selected - 1].close) + ' 元）' : '';
        tip.textContent = `${shortDate(row.date)}｜開盤 ${fmt(row.open)} 元\n收盤 ${fmt(row.close)} 元${movement}\n成交 ${fmt(row.volume)} 股`;
        tip.style.left = `${Math.min(Math.max(6, x(selected) + 8), Math.max(6, w - 175))}px`;
        canvas.setAttribute('aria-label', tip.textContent);
      } else canvas.setAttribute('aria-label', '2330 收盤價與成交股數。用左右方向鍵查看各交易日的開盤與收盤價。');
    }
  }
  if (tip) {
    canvas.addEventListener('pointermove', event => {
      if (!data.length) return;
      const cursor = event.clientX - canvas.getBoundingClientRect().left;
      selected = Math.max(0, Math.min(data.length - 1, Math.round((cursor - plot.left) / (plot.right - plot.left) * (data.length - 1))));
      draw();
    });
    canvas.addEventListener('pointerleave', () => { selected = -1; draw(); });
    canvas.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key) || !data.length) return;
      event.preventDefault();
      selected = selected < 0 ? data.length - 1 : Math.max(0, Math.min(data.length - 1, selected + (event.key === 'ArrowLeft' ? -1 : 1)));
      draw();
    });
    canvas.addEventListener('blur', () => { selected = -1; draw(); });
  }
  new ResizeObserver(draw).observe(canvas);
  return rows => { data = rows; selected = -1; draw(); };
}

function renderMarket(rows) {
  const last = rows.at(-1);
  const move = last.close - rows.at(-2).close;
  $('market-date').textContent = last.date;
  $('last-close').textContent = fmt(last.close);
  $('opening-quote').textContent = '當日開盤 ' + fmt(last.open) + ' 元，從開盤到收盤 ' + signed(last.close - last.open) + ' 元。';
  showChange($('day-move'), move, `當日 ${signed(move)} 元`);
  $('chart-range').textContent = `${shortDate(rows[0].date)}–${shortDate(last.date)}`;
  fillTable($('price-body'), [...rows].reverse().map(r => [r.date, fmt(r.open), fmt(r.close), fmt(r.volume)]));
  marketChart(rows);
}

function renderEvent() {
  const target = $('event-body');
  const day = game.rounds[state.round].date;
  if (state.round === 0) {
    $('event-badge').textContent = '尚未解鎖';
    target.replaceChildren(element('p', '本案例的' + game.event.kind +
      '尚未公布。先用開局資料做決策，已公布的月營收與季報可在「選股檢查」查閱。', 'event-locked'));
    return;
  }
  const { releases } = game.periodAt(day);
  $('event-badge').textContent = releases.length + ' 則新公告';
  renderAnnouncements(target, releases);
}

function renderAnnouncements(target, releases) {
  target.replaceChildren(...releases.map(event => {
    const card = element('article', undefined, 'release');
    const header = element('div', undefined, 'release-heading');
    const date = element('time', event.date, 'small muted');
    date.dateTime = event.date;
    header.append(element('p', event.title, 'release-name'), date);
    card.append(header, element('p', event.summary, 'release-summary'));
    if (event.guidance) {
      const outlook = element('p', undefined, 'release-outlook');
      outlook.append(element('strong', '需求與展望'), element('span', event.guidance));
      card.append(outlook);
    }
    card.append(reportSource(event.kind === '財報' ? '完整財報公告' : '台積電官方月營收', event.source));
    return card;
  }));
  if (!releases.length) target.append(element('p', '這段期間沒有新公布的月營收或季報。', 'small muted'));
}

function renderPeriodMarket(target, period) {
  if (!period.rows.length) {
    target.replaceChildren(element('p', '首回合可展開下方行情，查看開局前 20 個交易日。', 'small muted'));
    return;
  }
  const { from, to, rows, stockMove, benchmarkMove } = period;
  const summary = element('p', undefined, 'period-summary');
  summary.append(element('strong', '本段 ' + rows.length + ' 個交易日'),
    element('span', '台積電 ' + signedPct(stockMove) + ' · 大盤 ' + signedPct(benchmarkMove)));
  target.replaceChildren(summary, element('p', '漲跌以 ' + from + ' 收盤至 ' + to + ' 收盤計算。', 'small muted'),
    reportTable(['交易日', '開盤', '最高', '最低', '收盤', '成交股數', '加權收盤'], rows.map(row =>
      [row.date, [fmt(row.open)], [fmt(row.high)], [fmt(row.low)], [fmt(row.close)], [fmt(row.volume)], [fmt(row.benchmark)]]
    ), '本段新增逐日行情'));
}

function renderFundamentals(date) {
  const { monthly, quarterly } = game.fundamentals(date);
  $('fundamental-body').replaceChildren(
    reportHeading('monthly-fundamentals-title', '近 12 個月營收'),
    reportTable(['月份', '公告日', '新台幣億元', '年增率'], [...monthly].reverse().map(item =>
      [item.period, [item.date], [fmt(item.amount / 100)], [signedPct(item.growth), item.growth]]), '已公布月營收'),
    reportHeading('quarterly-fundamentals-title', '近 4 季財報'),
    reportTable(['季度', '公告日', '毛利率', '每股盈餘（元）'], [...quarterly].reverse().map(item =>
      [item.period, [item.date], [item.gross.toFixed(1) + '%'], [item.eps.toFixed(2)]]), '已公布季度財報'));
}

function renderDecisionHints(round) {
  const { comparison, peers, valuation, institutions } = game.research(state.round);
  const indicators = game.indicators(state.round);
  const period = game.periodAt(round.date);
  const move = comparison.day;
  const five = comparison.fiveDays;
  const twenty = comparison.twentyDays;
  let question;
  let tips;
  switch (round.focus) {
    case 'trend':
      question = game.event.kind + '公布前，你會先建立部位，還是等公告？';
      tips = [
        ['research-title', '分開看兩個期間', '近 5 日收盤漲跌 ' + signedPct(five.stock) + '，近 20 日為 ' + signedPct(twenty.stock) + '。你打算用哪個期間做這次決策？'],
        ['benchmark-title', '設定重新評估的條件', '今天台積電 ' + signedPct(move.stock) + '、大盤 ' + signedPct(move.benchmark) + '。寫下一項公告後要核對的數字。'],
      ];
      break;
    case 'event': {
      const event = period.releases.find(item => item.date === game.event.date);
      question = '哪些新公告會改變你上一回合的判斷？';
      tips = [
        ['event-title', '從公告挑一項證據', event.title + '的' + event.metrics[1].join(' ') + '。若同段還有其他公告，哪個數字最能支持或推翻你的看法？'],
        ['market-title', '比對這十天的行情', '台積電 ' + signedPct(period.stockMove) + '、大盤 ' +
          signedPct(period.benchmarkMove) + '。哪幾天最值得回頭看？'],
      ];
      break;
    }
    case 'peers':
      question = '這段行情是幾家半導體股一起走，還是台積電走出不同方向？';
      tips = [
        ['peer-title', '比較相同期間', '近 5 日台積電 ' + signedPct(five.stock) + '、' + peers.map(peer => peer.name + ' ' + signedPct(peer.fiveDays)).join('、') + '。找出最接近和最分歧的表現。'],
        ['research-title', '找反例', '再看台積電量比 ' + indicators.volumeRatio.toFixed(2) + ' 倍。什麼樣的量價變化會讓你暫緩調整部位？'],
      ];
      break;
    case 'relative': {
      const spread = row => signedPct(row.spread).replace('%', ' 個百分點');
      question = '單日與近 5 日給出相同判斷嗎？哪個期間適合這次操作？';
      tips = [
        ['benchmark-title', '對照大盤', '台積電相對大盤的漲跌差，單日 ' + spread(move) + '，近 5 日 ' + spread(five) + '。'],
        ['peer-title', '找不同解釋', '若同業方向接近，你會怎麼看本次漲跌？若同業方向分歧，你需要哪個數字才能進一步判斷？'],
      ];
      break;
    }
    case 'flows': {
      const groups = [['外陸資', 'foreign'], ['投信', 'trust'], ['自營商', 'dealer']];
      const [name, key] = groups.find(([, key]) => institutions.today[key] * institutions.fiveDays[key] < 0) ?? groups[0];
      question = '今天的法人買賣超，有延續近 5 日的方向嗎？';
      tips = [
        ['institutions-title', '比較同一類法人', name + '單日 ' + signed(institutions.today[key]) +
          ' 股，近 5 日合計 ' + signed(institutions.fiveDays[key]) + ' 股。今天的數字和過去幾天的方向有何差異？'],
        ['research-title', '用量價核對', '當日股價 ' + signedPct(move.stock) + '，量比 ' + indicators.volumeRatio.toFixed(2) +
          ' 倍。這組量價會讓你調整部位或等一輪確認嗎？'],
      ];
      break;
    }
    case 'valuation': {
      const previous = game.research(state.round - 1);
      question = '估值變了，你有理由改變持股嗎？';
      tips = [
        ['valuation-title', '核對兩天的估值', shortDate(previous.date) + ' 本益比 ' + previous.valuation.pe.toFixed(2) +
          ' 倍，今天 ' + valuation.pe.toFixed(2) + ' 倍；採計季別為 ' + previous.valuation.fiscalQuarter +
          ' 與 ' + valuation.fiscalQuarter + '。一起對照這兩天的股價。'],
        ['holdings-title', '把判斷變成條件', '寫下你願意維持的股數，以及哪一個估值或股價條件會讓你加減碼。'],
      ];
      break;
    }
    case 'gap': {
      const estimate = Math.floor(state.cash / indicators.close);
      const stressed = Math.floor(state.cash / (indicators.close * 1.03));
      question = '你想下的股數，能承受下一交易日開盤跳空嗎？';
      tips = [
        ['holdings-title', '試算買單', '以現金 ' + fmt(state.cash) + ' 元估算，現價可買 ' + fmt(estimate) +
          ' 股；假設下次開盤高 3%，可買 ' + fmt(stressed) + ' 股。'],
        ['research-title', '檢查既有部位', '目前持有 ' + fmt(state.shares) + ' 股。假設開盤低 3%，持股市值約少 ' +
          amount.format(state.shares * indicators.close * 0.03) + ' 元。你會維持、縮小，還是觀望？'],
      ];
      break;
    }
  }
  $('round-question').textContent = question;
  $('decision-guide-title').textContent = '用這兩組資料做決策';
  $('decision-hints').replaceChildren(...tips.map(([target, label, text]) => {
    const item = element('li');
    const link = element('a', label);
    link.href = '#' + target;
    item.append(link, element('span', '　' + text));
    return item;
  }));
}

function renderResearch() {
  const data = game.indicators(state.round);
  $('research-date').textContent = shortDate(data.date) + ' 盤後';
  const stats = element('dl', undefined, 'holding-stats research-stats');
  const metrics = [
    ['近 5 日區間漲跌', signedPct(data.periodMove), data.periodMove],
    ['20 日均價', amount.format(data.ma20) + ' 元'],
    ['股價距 20 日均價', signedPct(data.ma20Distance), data.ma20Distance],
    ['5 日均價', data.ma5 === null ? '資料不足' : amount.format(data.ma5) + ' 元'],
    ['股價距 5 日均價', data.maDistance === null ? '資料不足' : signedPct(data.maDistance), data.maDistance],
    ['成交量相對前 5 日均量', data.volumeRatio === null ? '資料不足' : data.volumeRatio.toFixed(2) + ' 倍'],
    ['近 5 日收盤區間', fmt(data.low) + '～' + fmt(data.high) + ' 元'],
    ['最新交易日漲跌', signedPct(data.dayMove), data.dayMove],
    ['當日最高／最低', fmt(data.dayHigh) + '／' + fmt(data.dayLow) + ' 元'],
    ['當日振幅', data.dayRange.toFixed(2) + '%'],
  ];
  for (const [name, value, movement] of metrics) {
    const item = element('div');
    item.append(element('dt', name), element('dd', value, movement > 0 ? 'pnl-positive' : movement < 0 ? 'pnl-negative' : ''));
    stats.append(item);
  }
  const details = element('details', undefined, 'inline-details');
  const list = element('ul');
  for (const row of data.recent) {
    list.append(element('li', shortDate(row.date) + '｜收盤 ' + fmt(row.close) + ' 元 · 成交 ' + fmt(row.volume) + ' 股'));
  }
  details.append(element('summary', '查看近 5 日的原始數字'), list);
  const start = shortDate(data.startDate);
  $('research-body').replaceChildren(stats, element('p', '區間從 ' + start + ' 起算，包含當日。量比用當日成交量除以前 5 日均量。振幅用當日高低價差除以前收盤價。', 'small muted'), details,
    element('p', '行情來源：' + game.marketSource.label, 'small muted'));
  renderResearchReports(game.research(state.round));
}

function reportTable(columns, rows, label) {
  const wrapper = element('div', undefined, 'scroll-table');
  const table = element('table');
  table.setAttribute('aria-label', label);
  const head = element('thead');
  const header = element('tr');
  for (const title of columns) {
    const cell = element('th', title);
    cell.setAttribute('scope', 'col');
    header.append(cell);
  }
  head.append(header);
  const body = element('tbody');
  for (const [name, ...values] of rows) {
    const row = element('tr');
    const heading = element('th', name);
    heading.setAttribute('scope', 'row');
    row.append(heading);
    for (const [text, movement] of values) {
      row.append(element('td', text, movement > 0 ? 'pnl-positive' : movement < 0 ? 'pnl-negative' : ''));
    }
    body.append(row);
  }
  table.append(head, body);
  wrapper.append(table);
  return wrapper;
}

function reportSource(text, url) {
  const link = element('a', text, 'small');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function renderResearchReports(data) {
  const { comparison, valuation, institutions } = data;
  const compare = element('section', undefined, 'research-report');
  const comparisons = [['單日', comparison.day], ['近 5 日區間', comparison.fiveDays], ['近 20 日區間', comparison.twentyDays]];
  const compareRows = comparisons.map(([label, row]) => row ? [
    label + '（' + shortDate(row.start) + '–' + shortDate(data.date) + '）',
    [signedPct(row.stock), row.stock], [signedPct(row.benchmark), row.benchmark],
    [signedPct(row.spread).replace('%', ' 個百分點'), row.spread],
  ] : [label, ['資料不足'], ['—'], ['—']]);
  compare.append(reportHeading('benchmark-title', '台積電 vs. 加權指數'),
    element('p', '台積電收盤 ' + fmt(comparison.stockClose) + ' 元。加權指數收盤 ' +
      (comparison.indexClose === null ? '資料不足' : comparison.indexClose.toFixed(2) + ' 點') + '。', 'small muted'),
    reportTable(['期間', '台積電', '加權指數', '漲跌差'], compareRows, '台積電與加權指數漲跌比較'),
    element('p', '以兩者相同起訖日的收盤值計算。5 日與 20 日區間從各窗口第一個交易日的收盤起算。', 'small muted'),
    reportSource('大盤來源：證交所每日市場成交資訊', 'https://www.twse.com.tw/zh/trading/historical/fmtqik.html'));

  const peerCard = element('section', undefined, 'research-report');
  const peerRows = data.peers.map(peer => [peer.name, ...['day', 'fiveDays', 'twentyDays'].map(key =>
    peer[key] === null ? ['資料不足'] : [signedPct(peer[key]), peer[key]])]);
  peerCard.append(reportHeading('peer-title', '半導體個股對照'),
    reportTable(['個股', '單日', '近 5 日區間', '近 20 日區間'], peerRows, '半導體個股收盤漲跌比較'),
    element('p', '使用與台積電相同起訖日比較。聯電與聯發科的業務與台積電各有差異。', 'small muted'),
    reportSource('來源　證交所個股日成交資訊', game.marketSource.url));

  const valueCard = element('section', undefined, 'research-report');
  valueCard.append(reportHeading('valuation-title', shortDate(data.date) + ' 台積電估值'));
  if (valuation) {
    const figures = element('dl', undefined, 'holding-stats research-stats');
    for (const [label, value] of [
      ['本益比', valuation.pe.toFixed(2) + ' 倍'],
      ['股價淨值比', valuation.pb.toFixed(2) + ' 倍'],
      ['殖利率', valuation.yieldPct.toFixed(2) + '%'],
      ['採計財報年／季', valuation.fiscalQuarter],
    ]) {
      const cell = element('div'); cell.append(element('dt', label), element('dd', value)); figures.append(cell);
    }
    valueCard.append(figures, element('p', '財報年／季與股利年度依證交所日報（民國年）。殖利率採計股利年度為 ' + valuation.dividendYear + ' 年。', 'small muted'));
  } else valueCard.append(element('p', '這個交易日沒有估值資料。', 'small muted'));
  valueCard.append(reportSource('來源：證交所個股日估值', 'https://www.twse.com.tw/zh/trading/historical/bwibbu.html'));

  const chips = element('section', undefined, 'research-report');
  const volume = (series, key) => series ? [signed(series[key]) + ' 股', series[key]] : ['資料不足'];
  const totals = [['外陸資（不含外資自營商）', 'foreign'], ['投信', 'trust'], ['自營商', 'dealer'], ['三大法人合計', 'total']];
  chips.append(reportHeading('institutions-title', '三大法人買賣超'),
    reportTable(['法人', '當日', '近 5 個交易日'], totals.map(([name, key]) =>
      [name, volume(institutions.today, key), volume(institutions.fiveDays, key)]), '台積電法人買賣超'),
    element('p', (institutions.fiveDays ? shortDate(institutions.start) + '–' + shortDate(data.date) + '，含當日。' : '近 5 日資料未齊全。') + ' 正數為買超，負數為賣超。', 'small muted'),
    reportSource('來源：FinMind 法人資料，抽查比對證交所日報', 'https://finmind.github.io/en/tutor/TaiwanMarket/Chip/'));
  $('research-reports').replaceChildren(compare, peerCard, valueCard, chips);
}

function reportHeading(id, text) {
  const heading = element('h3', text);
  heading.id = id;
  heading.tabIndex = -1;
  return heading;
}

function renderHoldings(target, state) {
  const data = game.position(state);
  const totalPnl = state.cash + data.marketValue - game.startCash;
  const items = element('dl', undefined, 'holding-stats');
  for (const [label, value, movement] of [
    ['當回合收盤', `${fmt(data.close)} 元／股`],
    ['平均買進成本', data.average === null ? '—' : `${amount.format(data.average)} 元／股`],
    ['持股市值', `${fmt(data.marketValue)} 元`],
    ['整體報酬率', signedPct(totalPnl / game.startCash * 100), totalPnl],
    ['未實現損益', data.returnPct === null ? '—' : `${signed(data.unrealized)} 元（${signedPct(data.returnPct)}）`, data.unrealized],
    ['已實現損益', `${signed(data.realized)} 元`, data.realized],
  ]) {
    const item = element('div');
    item.append(element('dt', label), element('dd', value, movement > 0 ? 'pnl-positive' : movement < 0 ? 'pnl-negative' : ''));
    items.append(item);
  }
  if (!data.lots.length) {
    target.replaceChildren(items, element('p', '目前沒有持股。買單成交後會顯示每一筆的成交價及報酬率。', 'small muted'));
    return;
  }
  const wrapper = element('div', undefined, 'scroll-table');
  const table = element('table');
  table.setAttribute('aria-label', '仍持有的買進批次');
  const head = element('thead'); const row = element('tr');
  for (const label of ['成交日', '股數', '買進價', '當下損益', '報酬率']) {
    const th = element('th', label); th.setAttribute('scope', 'col'); row.append(th);
  }
  head.append(row);
  const body = element('tbody');
  fillTable(body, data.lots.map(lot => [shortDate(lot.date), fmt(lot.quantity), `${fmt(lot.price)} 元`, `${signed(lot.pnl)} 元`, signedPct(lot.returnPct)]));
  table.append(head, body); wrapper.append(table);
  target.replaceChildren(items, wrapper);
}

function renderTimeline() {
  const rounds = state.settled ? game.rounds.slice(0, state.round) : game.rounds;
  const current = state.settled ? rounds.length : state.round;
  const finalLabel = state.settled?.early ? '提前結算' : '第 60 日結算';
  const steps = [...rounds.map(round => '第 ' + round.offset + ' 日 · ' + round.label), finalLabel];
  $('timeline').replaceChildren(...steps.map((label, i) => {
    const item = element('li', undefined, i === current ? 'is-active' : i < current ? 'is-done' : '');
    if (i === current) item.setAttribute('aria-current', 'step');
    const number = element('span', i < current ? '✓' : i + 1, 'step-icon');
    number.setAttribute('aria-hidden', 'true');
    item.append(number, element('span', label));
    return item;
  }));
}

function practice(round, question) {
  const key = question.toLowerCase();
  const recent = game.visible(round).at(-1);
  const { quarterly } = game.fundamentals(recent.date);
  const lastReport = quarterly.at(-1);
  if (/未來|之後|明天|明日|次日|下一個|預測|一定.*漲/.test(key)) {
    return '後續行情會在鎖定決策後解鎖。你目前有哪些證據？哪一項資訊可能讓你改變看法？';
  }
  if (/公司展望|第四季/.test(key)) {
    return '已公布的財報記錄已結束季度的結果。公司展望是當時對下一季的估計。' +
      lastReport.date + ' 公布的' + lastReport.title + '提到以下展望。' + lastReport.guidance;
  }
  if (/營收成長.*獲利/.test(key)) return '營收是銷售收入，獲利還要考慮成本、費用及稅負。可以用已公布季報的毛利率和每股盈餘，檢查營收增加時獲利有沒有同向變動。';
  if (/股價.*成交量|價格.*成交量/.test(key)) {
    const data = game.indicators(round);
    if (data.volumeRatio !== null) return `近 5 日區間漲跌為 ${signedPct(data.periodMove)}，當日成交量是前 5 日均量的 ${data.volumeRatio.toFixed(2)} 倍。量比反映交易活躍度，可以搭配當日漲跌和大盤變化判斷。`;
    const previous = game.visible(round).at(-2);
    return `${shortDate(recent.date)} 收盤 ${fmt(recent.close)} 元，較前一交易日 ${signed(recent.close - previous.close)} 元，成交股數 ${signed(recent.volume - previous.volume)} 股。價格與成交量描述不同面向，單靠其中一項很難判斷誰在買賣。`;
  }
  if (/財報|eps|營收|毛利率|盈餘/.test(key)) {
    if (game.event.date > recent.date) return '本案例的' + game.event.kind + '尚未解鎖。可先看「選股檢查」裡已公布的資料。';
    return '截至本回合，最新一份季報公布於 ' + lastReport.date + '，' +
      lastReport.metrics.map(([name, value]) => name + ' ' + value).join('、') + '。';
  }
  if (/成交|量/.test(key)) return `${shortDate(recent.date)} 的成交股數是 ${fmt(recent.volume)} 股。成交量反映交易活躍程度，可以和前幾天的價格及成交量一起觀察。`;
  return '想想哪些是已公開的事實，哪些是你的推論。你還想知道過去幾期的變化、市場原本的預期，或其他同時發生的事件嗎？';
}

async function requestCoach(mode, round, message, action, signal) {
  const response = await fetch(endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ caseId: game.id, mode, round, message, action }), signal,
  });
  if (!response.ok) throw new Error(`教練服務目前無法回應（${response.status}）。`);
  const { text, model } = await response.json();
  if (typeof text !== 'string' || !text.trim()) throw new Error('教練目前沒有回傳文字。');
  return `${text}${typeof model === 'string' ? `\n\n模型：${model}` : ''}`;
}

function renderResults() {
  const { assets, date, early } = state.settled;
  $('result-status').textContent = early ? '已提前結算' : '第 60 個交易日已結算';
  $('settlement-date').textContent = date + ' 收盤結算';
  $('closing-period').hidden = early;
  if (!early) {
    const period = game.periodAt(date);
    renderPeriodMarket($('closing-market'), period);
    renderAnnouncements($('closing-events'), period.releases);
  } else {
    $('closing-market').replaceChildren();
    $('closing-events').replaceChildren();
  }
  const pnl = assets - game.startCash;
  $('result-assets').textContent = fmt(assets);
  showChange($('result-pnl'), pnl, `${signed(pnl)} 元（${pnl > 0 ? '+' : ''}${(pnl / game.startCash * 100).toFixed(2)}%）`);
  resultChart(state.curve);
  renderHoldings($('final-holding-body'), state);
  fillTable($('asset-body'), state.curve.map(row => [row.date, `${fmt(row.assets)} 元`]));
  fillTable($('final-price-body'), [...game.stateRows(state)].reverse().map(row => [row.date, fmt(row.open), fmt(row.close), fmt(row.volume)]));
  $('feedback-mode').textContent = endpoint ? '可生成 AI 回饋' : '自我檢查';
  $('feedback-log').replaceChildren(...state.log.map((entry, i) => {
    const item = element('details', undefined, 'review-item');
    item.open = i === 0;
    const title = element('summary', shortDate(game.rounds[i].date) + ' · ' + game.labels[entry.action] + '（' + tradeExecution(entry) + '）');
    const reason = element('p', entry.reason || '本回合不交易，未填理由。', 'review-reason');
    const reply = element('div', endpoint ? '點選「產生 AI 回饋」，逐筆檢視你的理由。' : '自我檢查：引用了哪一項資料？有考慮反例或不確定性嗎？哪項新資訊會讓你改變決定？', 'review-copy');
    reply.setAttribute('aria-live', 'polite');
    const actions = element('div', undefined, 'review-actions');
    if (endpoint && entry.reason) {
      const run = element('button', '產生 AI 回饋', 'outline');
      run.addEventListener('click', async () => {
        run.disabled = true; reply.textContent = '正在產生回饋…';
        try { reply.textContent = await requestCoach('review', i, entry.reason, entry.action, AbortSignal.timeout(25000)); }
        catch { reply.textContent = '暫時取不到 AI 回饋，請稍後重試。'; run.disabled = false; }
      });
      actions.append(run);
    }
    item.append(title);
    if (entry.action === 'sell' && entry.fill) item.append(element('p', `這筆交易的已實現損益 ${signed(entry.realized)} 元`, 'small muted'));
    item.append(reason, reply);
    if (actions.children.length) item.append(actions);
    return item;
  }));
  if (!state.log.length) $('feedback-log').append(element('p', '這局還沒有提交決策。', 'small muted'));
  renderFollowThrough();
}

function renderFollowThrough() {
  const data = game.followThrough(state);
  const { anchor, firstFill, holdShares, passiveAssets, path } = data;
  const { assets, date } = state.settled;
  const strategyReturn = (assets / game.startCash - 1) * 100;
  const baselineReturn = (passiveAssets / game.startCash - 1) * 100;
  const toCell = movement => [signedPct(movement), movement];
  const previous = recentResults.get(game.id);
  const previousReturn = previous ? (previous.assets / game.startCash - 1) * 100 : null;
  const comparisonRows = [
    ['你的模擬交易', toCell(strategyReturn)],
    ['首次可成交日買入並持有', firstFill.date <= date ? toCell(baselineReturn) : ['尚未到首個成交日']],
  ];
  if (previous?.date === date) comparisonRows.push(['上一次同案例的模擬交易', toCell(previousReturn)]);
  $('follow-baseline').replaceChildren(
    reportTable(['結算對照', '截至 ' + shortDate(date)], comparisonRows, '同一結算日的策略比較'),
    element('p', firstFill.date <= date
      ? '持有基準為 ' + shortDate(firstFill.date) + ' 開盤 ' + fmt(firstFill.open) + ' 元買入 ' +
        fmt(holdShares) + ' 股，餘額留現金。兩組報酬都以同一天收盤價估值。'
      : '提前結算日尚無成交。持有基準從第一回合的下一個交易日開始。', 'small muted'));
  if (previous && previous.date !== date) {
    $('follow-baseline').append(element('p', '上一次在 ' + shortDate(previous.date) + ' 結算，報酬為 ' +
      signedPct(previousReturn) + '。下次選相同結算日，兩次結果會並排顯示。', 'small muted'));
  }

  const evaluation = path[20]?.stock;
  const outlook = state.thesis;
  const verdict = !outlook ? '第一回合未留下方向。你可以用後續走勢檢查當時最重視的證據。'
    : '你預期第 20 個交易日收盤' + (outlook.direction === 'up' ? '高於' : '低於') + '起點。' +
      (evaluation === undefined ? '本局在第 20 個交易日前結算。' :
        evaluation === 0 ? '實際收盤與起點持平。' :
        (evaluation > 0) === (outlook.direction === 'up') ? '收盤方向與你的看法一致。' : '收盤方向與你的看法不同。');
  const milestones = [0, 10, 20, 30, 40, 50, 60].filter(day => day < path.length).map(day => {
    const row = path[day];
    return ['第 ' + day + ' 日 · ' + shortDate(row.date), [fmt(row.close) + ' 元'], toCell(row.stock), toCell(row.benchmark)];
  });
  $('follow-daily').replaceChildren(reportTable(['日期', '台積電收盤', '台積電漲跌', '加權指數漲跌'],
    path.map(row => [row.date, [fmt(row.close) + ' 元'], toCell(row.stock), toCell(row.benchmark)]), '截至結算日的逐日行情'));

  $('follow-details').open = false;
  $('follow-body').replaceChildren(element('p', '以首回合 ' + shortDate(anchor.date) + ' 收盤 ' + fmt(anchor.close) + ' 元為股價比較起點。', 'small muted'),
    element('p', verdict),
    ...(outlook?.reason ? [element('p', '你留下的依據　' + outlook.reason, 'review-reason')] : []),
    reportTable(['交易日', '台積電收盤', '台積電漲跌', '加權指數漲跌'], milestones, '各回合行情檢查'),
    element('p', '台積電與加權指數的漲跌都以收盤價計算，未納入股利、費用及交易稅。', 'small muted'));
  followChart(path);
}

function replay(nextCase) {
  if (state.settled) recentResults.set(game.id, state.settled);
  game = nextCase;
  playedCases.add(game.id);
  restart();
  $('main-title').focus();
}

function tradeExecution(entry) {
  if (entry.expired) return '委託 ' + fmt(entry.quantity) + ' 股，開盤時現金不足，未成交';
  if (entry.fill) return entry.fill.date + ' 開盤 ' + fmt(entry.fill.open) + ' 元 × ' + fmt(entry.quantity) + ' 股';
  return '維持原部位';
}

function render() {
  renderTimeline();
  const done = Boolean(state.settled);
  $('about-source').hidden = game.event.date > game.stateRows(state).at(-1).date;
  $('restart').disabled = !done && state.round === 0 && !$('reason').value && $('coach-output').hidden && !actionInputs.some(input => input.checked);
  $('play-view').hidden = done;
  $('result-view').hidden = !done;
  if (done) { renderResults(); return; }
  const round = game.rounds[state.round];
  const rows = game.visible(state.round);
  renderMarket(rows); renderEvent(); renderResearch();
  renderPeriodMarket($('round-market'), game.periodAt(round.date));
  renderFundamentals(round.date);
  renderDecisionHints(round);
  $('holding-date').textContent = `${shortDate(round.date)} 收盤估值`;
  renderHoldings($('holding-body'), state);
  $('round-count').textContent = (state.round + 1) + ' / ' + game.rounds.length;
  $('submit-decision').textContent = state.round === game.rounds.length - 1
    ? '鎖定決策並推進到第 60 日結算' : '鎖定決策並推進 10 個交易日';
  $('thesis-panel').hidden = state.round !== 0;
  $('trade-note').textContent = `${shortDate(round.date)} ${round.time} 決策（台灣時間）。買進／賣出用下一交易日開盤價成交。理由在買賣時必填，觀望可省略。`;
  $('assets').textContent = `${fmt(state.cash + state.shares * rows.at(-1).close)} 元`;
  $('cash').textContent = `${fmt(state.cash)} 元`;
  $('shares').textContent = `${fmt(state.shares)} 股`;
  const lastOrder = state.log.at(-1);
  $('last-order').hidden = !lastOrder;
  $('last-order').textContent = lastOrder ? '上次' + game.labels[lastOrder.action] + '｜' + tradeExecution(lastOrder) : '';
  $('buy-label').textContent = state.shares ? '加碼' : '買進';
  actionInputs.forEach(input => { input.disabled = !game.allowed(state, input.value); });
  renderQuantity();
}

function renderQuantity() {
  const action = actionInputs.find(input => input.checked)?.value;
  $('quantity-fields').hidden = action !== 'buy' && action !== 'sell';
  $('sell-all').hidden = action !== 'sell';
  if (action === 'sell') {
    $('quantity').max = String(state.shares);
    $('quantity-note').textContent = '目前持有 ' + fmt(state.shares) + ' 股。';
  } else if (action === 'buy') {
    $('quantity').removeAttribute('max');
    const estimate = Math.floor(state.cash / game.position(state).close);
    $('quantity-note').textContent = '按目前收盤價估算可買 ' + fmt(estimate) + ' 股，實際能否成交依下一交易日開盤價。';
  }
}

function clearInputs() {
  activeAsk?.abort(); activeAsk = undefined;
  $('decision-form').reset();
  $('chosen-question').textContent = '請先點選上方的一個問題。';
  coachButtons.forEach(button => button.setAttribute('aria-pressed', 'false'));
  ['decision-error', 'coach-output'].forEach(id => { $(id).hidden = true; $(id).textContent = ''; });
  const chartDetails = document.querySelector('.price-table-wrap'); chartDetails.open = false;
  $('fundamentals').open = false;
}

function showCase() {
  $('case-intro').textContent = game.title + '。從' + game.event.kind + '公布前出發，每隔 10 個交易日查看新資料並做決策。';
  $('market-source').textContent = game.marketSource.label;
  $('market-source').href = game.marketSource.url;
  $('event-source').href = game.event.source;
  $('event-source').textContent = game.event.title + '（官方公告）';
}

function restart() {
  session++;
  state = game.initial();
  $('thesis-direction').value = '';
  $('thesis-reason').value = '';
  $('thesis-reason-fields').hidden = true;
  showCase();
  clearInputs(); render(); $('announce').textContent = '已回到第一回合。';
}

marketChart = chart($('market-chart'), $('market-tip'), { key: 'close', volume: true });
resultChart = chart($('asset-chart'), null, { key: 'assets' });
followChart = chart($('follow-chart'), null, { key: 'stock', secondaryKey: 'benchmark' });
$('coach-mode').textContent = endpoint ? '即時 AI' : '固定解說';
$('coach-help').textContent = endpoint ? '請點選下方的預設問題取得 AI 回覆。' : '目前僅支援下方的預設問題，點選後顯示固定解說。';
$('about-open').addEventListener('click', () => $('about').showModal());
$('case-select').replaceChildren(...catalog.cases.map(item => {
  const option = element('option', item.name);
  option.value = item.id;
  return option;
}));
$('case-open').addEventListener('click', () => {
  $('case-select').value = game.id;
  $('case-dialog').returnValue = '';
  $('case-dialog').showModal();
});
$('case-dialog').addEventListener('close', () => {
  if ($('case-dialog').returnValue !== 'switch') return;
  const selected = catalog.cases.find(item => item.id === $('case-select').value);
  if (selected && (selected.id !== game.id || state.settled)) replay(selected);
});
$('restart').addEventListener('click', () => $('reset-dialog').showModal());
$('reset-dialog').addEventListener('close', () => { if ($('reset-dialog').returnValue === 'reset') restart(); $('reset-dialog').returnValue = ''; });
$('play-again').addEventListener('click', () => {
  if (playedCases.size === catalog.cases.length) playedCases.clear();
  const nextCase = catalog.drawCase(game.id, Math.random, playedCases);
  replay(nextCase);
  $('announce').textContent = '已切換到' + game.title + '。';
});
$('retry-case').addEventListener('click', () => replay(game));
$('thesis-direction').addEventListener('change', () => {
  $('thesis-reason-fields').hidden = !$('thesis-direction').value;
  $('restart').disabled = false;
});
function withThesis() {
  return game.recordThesis(state, $('thesis-direction').value, $('thesis-reason').value);
}
$('settle-now').addEventListener('click', () => {
  state = game.settle(withThesis());
  clearInputs(); render();
  $('announce').textContent = '已按當日收盤價提前結算。';
  $('result-title').focus();
});
for (const id of ['reason', 'quantity']) $(id).addEventListener('input', () => { $('restart').disabled = false; });
actionInputs.forEach(input => input.addEventListener('change', () => {
  $('restart').disabled = false;
  $('quantity').value = '';
  renderQuantity();
}));
$('sell-all').addEventListener('click', () => { $('quantity').value = String(state.shares); });
function advance(action, reason, quantity) {
  const error = $('decision-error');
  try { state = game.play(withThesis(), action, reason, quantity); }
  catch (err) { error.textContent = err.message; error.hidden = false; return; }
  const trade = state.log.at(-1);
  clearInputs(); render();
  $('announce').textContent = (trade.expired ? '現金不足，買單未成交。' : '') +
    (state.settled ? '已完成案例。' : '已揭曉至 ' + game.rounds[state.round].date + '，進入下一回合。');
  if (!$('result-view').hidden) $('result-title').focus();
  else $('decision-title').focus();
}
$('decision-form').addEventListener('submit', event => {
  event.preventDefault();
  const action = actionInputs.find(input => input.checked)?.value;
  const error = $('decision-error');
  if (!action) { error.textContent = '請先選擇一個操作。'; error.hidden = false; actionInputs.find(input => !input.disabled)?.focus(); return; }
  advance(action, $('reason').value, Number($('quantity').value));
});
async function askCoach(question) {
  activeAsk?.abort();
  $('chosen-question').textContent = question;
  coachButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.question === question)));
  const round = state.round;
  const currentSession = session;
  const output = $('coach-output'); output.hidden = false;
  $('restart').disabled = false;
  if (!endpoint) { output.textContent = practice(round, question); return; }
  const controller = new AbortController(); activeAsk = controller;
  const timeout = setTimeout(() => controller.abort(), 25000);
  output.textContent = '教練正在閱讀當回合資料…';
  try {
    const answer = await requestCoach('ask', round, question, undefined, controller.signal);
    if (activeAsk === controller && round === state.round && currentSession === session) output.textContent = answer;
  } catch {
    if (activeAsk === controller && round === state.round && currentSession === session) output.textContent = '暫時取不到 AI 回覆。請再點選一次問題。';
  } finally {
    clearTimeout(timeout);
    if (activeAsk === controller) activeAsk = undefined;
  }
}
coachButtons.forEach(button => button.addEventListener('click', () => askCoach(button.dataset.question)));
restart();
