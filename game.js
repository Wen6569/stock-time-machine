// Trading rules shared by the browser and the optional AI service.
(function (root) {
  const data = typeof module === 'object' && module.exports ? require('./case-data.js') : root.StockCaseData;
  const marketSource = { label: '臺灣證券交易所個股日成交資訊', url: 'https://www.twse.com.tw/zh/trading/historical/stock-day.html' };
  const labels = { buy: '買進', hold: '觀望', sell: '賣出' };
  const startCash = 100000;
  const institutionalFields = ['foreign', 'trust', 'dealer', 'total'];
  const peerNames = { 2303: '聯電 2303', 2454: '聯發科 2454' };
  const focus = [
    ['事件前觀察', 'trend'], ['檢查新公告', 'event'], ['台積電與同業', 'peers'],
    ['法人買賣超', 'flows'], ['估值與部位', 'valuation'], ['開盤風險', 'gap'],
  ];
  const format = value => new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 }).format(value);
  const growth = value => (value > 0 ? '+' : '') + value.toFixed(1) + '%';
  function revenueChange(value) {
    if (value === null || Math.abs(value) < 0.05) return '大致持平';
    return (value > 0 ? '增加 ' : '減少 ') + Math.abs(value).toFixed(1) + '%';
  }
  const prices = data.daily.map(([
    date, open, high, low, close, volume, benchmark, umc, mtk, pe, pb, yieldPct,
    fiscalQuarter, dividendYear, foreign, trust, dealer, total,
  ]) => ({ date, open, high, low, close, volume, benchmark, peers: { 2303: umc, 2454: mtk },
    valuation: { pe, pb, yieldPct, fiscalQuarter, dividendYear }, institutions: { foreign, trust, dealer, total } }));
  const byDate = Object.fromEntries(prices.map(row => [row.date, row]));
  const periods = ['第一季', '第二季', '第三季', '第四季'];
  const monthly = data.monthly.map((item, index) => {
    const [year, month] = item.period.split('-');
    const prior = data.monthly[index - 1];
    const metrics = [['合併營收', format(item.amount / 100) + ' 億元'], ['年增率', growth(item.growth)]];
    const monthChange = prior ? percentChange(item.amount, prior.amount) : null;
    if (monthChange !== null) metrics.push(['月增率', growth(monthChange)]);
    const summary = '台積電 ' + Number(month) + ' 月合併營收為新台幣 ' + format(item.amount / 100) +
      ' 億元，較去年同月' + revenueChange(item.growth) +
      (monthChange === null ? '' : '，較上月' + revenueChange(monthChange)) + '。';
    return { ...item, kind: '月營收', title: year + ' 年 ' + Number(month) + ' 月營收', metrics, summary };
  });
  const quarterly = data.quarterly.map(item => {
    const [year, quarter] = item.period.split('-Q');
    const quarterName = periods[Number(quarter) - 1];
    const nextQuarter = (quarter === '4' ? '隔年' : '') + periods[Number(quarter) % 4];
    const revenueRange = item.revenueGuidance.split('-').map(bound => format(Number(bound) * 10)).join(' 至 ');
    const summary = '台積電' + quarterName + '合併營收約新台幣 ' + format(item.revenueNt) +
      ' 億元，較去年同期' + revenueChange(item.growth) + '。本季毛利率為 ' + item.gross.toFixed(1) +
      '%，稀釋每股盈餘為 ' + item.eps.toFixed(2) + ' 元。';
    return { ...item, kind: '財報', title: year + ' 年' + quarterName + '財報',
      metrics: [['合併營收', format(item.amount) + ' 十億美元'], ['毛利率', item.gross.toFixed(1) + '%'],
        ['稀釋每股盈餘', 'NT$' + item.eps.toFixed(2)], ['營業利益率', item.operating.toFixed(1) + '%']],
      summary,
      guidance: '台積電預期' + nextQuarter + (/^\d/.test(item.demandOutlook) ? ' ' : '') + item.demandOutlook +
        '，並估計合併營收介於 ' + revenueRange + ' 億美元。',
    };
  });
  const announcements = [...monthly, ...quarterly].sort((a, b) => a.date.localeCompare(b.date));

  function percentChange(current, previous) {
    return (current - previous) / previous * 100;
  }

  function buildCase({ id, name, dates, eventDate, historyStart, finalDate }) {
    const rounds = dates.map((date, index) => ({
      date, offset: index * 10, time: '23:59', label: focus[index][0], focus: focus[index][1],
    }));
    const casePrices = prices.filter(row => row.date >= historyStart && row.date <= finalDate);
    const tradeDays = casePrices.slice(20);
    const firstDate = dates[0];
    const event = announcements.find(item => item.date === eventDate &&
      item.kind === (id.endsWith('revenue') ? '月營收' : '財報'));
    const title = '台積電案例｜' + name;

    function fundamentals(date) {
      return {
        monthly: monthly.filter(item => item.date <= date).slice(-12),
        quarterly: quarterly.filter(item => item.date <= date).slice(-4),
      };
    }

    function periodAt(day) {
      const end = tradeDays.findIndex(row => row.date === day);
      const start = Math.max(0, end - 10);
      const rows = end === 0 ? [] : tradeDays.slice(start + 1, end + 1);
      const from = tradeDays[start].date;
      const releases = announcements.filter(item => item.date > from && item.date <= day);
      return { from, to: day, rows, releases,
        stockMove: percentChange(byDate[day].close, byDate[from].close),
        benchmarkMove: percentChange(byDate[day].benchmark, byDate[from].benchmark),
      };
    }

    function visible(round) {
      const cutoff = rounds[round]?.date ?? finalDate;
      return casePrices.filter(row => row.date <= cutoff);
    }

    function indicators(round) {
      const history = visible(round);
      const last = history.at(-1);
      const recent = history.slice(-5);
      const average = (list, field) => list.length ? list.reduce((sum, row) => sum + row[field], 0) / list.length : null;
      const averageVolume = history.length >= 6 ? average(history.slice(-6, -1), 'volume') : null;
      const ma5 = recent.length === 5 ? average(recent, 'close') : null;
      const ma20 = history.length >= 20 ? average(history.slice(-20), 'close') : null;
      return {
        date: last.date, close: last.close, startDate: recent[0].date,
        dayMove: percentChange(last.close, history.at(-2).close),
        periodMove: percentChange(last.close, recent[0].close),
        ma5, maDistance: ma5 ? percentChange(last.close, ma5) : null,
        ma20, ma20Distance: ma20 ? percentChange(last.close, ma20) : null,
        volume: last.volume, averageVolume,
        dayHigh: last.high, dayLow: last.low,
        dayRange: (last.high - last.low) / history.at(-2).close * 100,
        volumeRatio: averageVolume ? last.volume / averageVolume : null,
        low: Math.min(...recent.map(row => row.close)), high: Math.max(...recent.map(row => row.close)),
        recent,
      };
    }

    function research(round) {
      const cutoff = rounds[round].date;
      const history = visible(round);
      const current = history.at(-1);
      const five = history.slice(-5);
      const windows = [['day', history.at(-2)], ['fiveDays', five[0]], ['twentyDays', history.at(-20)]];
      const comparison = Object.fromEntries(windows.map(([key, baseline]) => {
        const stock = percentChange(current.close, baseline.close);
        const benchmark = percentChange(current.benchmark, baseline.benchmark);
        return [key, { start: baseline.date, stock, benchmark, spread: stock - benchmark }];
      }));
      const peers = Object.entries(peerNames).map(([symbol, name]) => ({
        name,
        ...Object.fromEntries(windows.map(([key, baseline]) => [key, percentChange(current.peers[symbol], baseline.peers[symbol])])),
      }));
      return {
        date: cutoff,
        comparison: { indexClose: current.benchmark, stockClose: current.close, ...comparison },
        peers,
        valuation: current.valuation,
        institutions: {
          today: current.institutions,
          start: five[0].date,
          fiveDays: Object.fromEntries(institutionalFields.map(key => [
            key, five.reduce((sum, row) => sum + row.institutions[key], 0),
          ])),
        },
      };
    }

    function initial() {
      return { round: 0, cash: startCash, shares: 0, lots: [], realized: 0, thesis: null, log: [], curve: [{ date: rounds[0].date, assets: startCash }] };
    }

    function stateRows(state) {
      return state.settled ? casePrices.filter(row => row.date <= state.settled.date) : visible(state.round);
    }

    function settle(state) {
      if (state.settled) return state;
      return { ...state, settled: { ...state.curve.at(-1), early: state.round < rounds.length } };
    }

    function recordThesis(state, direction, reason) {
      if (state.round !== 0 || state.settled || !['up', 'down'].includes(direction)) return state;
      return { ...state, thesis: { direction, reason: reason.trim().slice(0, 200) } };
    }

    function followThrough(state) {
      if (!state.settled) return null;
      const anchor = tradeDays[0];
      const path = tradeDays.filter(row => row.date <= state.settled.date).map(row => ({
        date: row.date, close: row.close,
        stock: percentChange(row.close, anchor.close),
        benchmark: percentChange(row.benchmark, anchor.benchmark),
      }));
      const firstFill = tradeDays[1];
      const holdShares = Math.floor(startCash / firstFill.open);
      const passiveAssets = firstFill.date <= state.settled.date
        ? startCash + holdShares * (byDate[state.settled.date].close - firstFill.open)
        : startCash;
      return { anchor, firstFill, holdShares, passiveAssets, path };
    }

    function position(state) {
      const close = stateRows(state).at(-1).close;
      const lots = state.lots.map(lot => {
        const cost = lot.price * lot.quantity;
        const pnl = (close - lot.price) * lot.quantity;
        return { ...lot, cost, pnl, returnPct: pnl / cost * 100 };
      });
      const cost = lots.reduce((sum, lot) => sum + lot.cost, 0);
      const marketValue = close * state.shares;
      const unrealized = marketValue - cost;
      return { close, lots, cost, marketValue, unrealized, returnPct: cost ? unrealized / cost * 100 : null,
        average: state.shares ? cost / state.shares : null, realized: state.realized };
    }

    function allowed(state, action) {
      if (!Object.hasOwn(labels, action) || state.settled || state.round >= rounds.length) return false;
      if (action === 'sell') return state.shares > 0;
      if (action === 'buy') return state.cash > 0;
      return true;
    }

    function play(state, action, reason, quantity) {
      const cleanReason = typeof reason === 'string' ? reason.trim() : '';
      if (cleanReason.length > 400 || (!cleanReason && action !== 'hold')) throw new Error('買進或賣出時，請輸入 1 至 400 字的決策理由。');
      if (!allowed(state, action)) throw new Error('這個操作目前不可用。');
      if (action !== 'hold' && (!Number.isSafeInteger(quantity) || quantity <= 0)) throw new Error('請輸入大於零的整數股數。');
      if (action === 'sell' && quantity > state.shares) throw new Error('賣出股數不能超過目前持股。');
      const round = rounds[state.round];
      const fill = tradeDays[round.offset + 1];
      const reveal = rounds[state.round + 1]?.date ?? finalDate;
      const delta = action === 'buy' ? quantity : action === 'sell' ? -quantity : 0;
      const expired = delta > 0 && delta > Math.floor(state.cash / fill.open);
      const shares = state.shares + (expired ? 0 : delta);
      const cash = state.cash - (expired ? 0 : delta * fill.open);
      let lots = state.lots;
      let realized = 0;
      if (delta > 0 && !expired) lots = [...lots, { date: fill.date, price: fill.open, quantity: delta }];
      if (delta < 0) {
        let remaining = -delta;
        lots = state.lots.flatMap(entry => {
          const sold = Math.min(entry.quantity, remaining);
          remaining -= sold;
          realized += (fill.open - entry.price) * sold;
          return sold < entry.quantity ? [{ ...entry, quantity: entry.quantity - sold }] : [];
        });
      }
      const assets = cash + shares * byDate[reveal].close;
      const nextState = {
        round: state.round + 1, cash, shares, lots, realized: state.realized + realized, thesis: state.thesis,
        log: [...state.log, { round: state.round, action, reason: cleanReason, quantity: Math.abs(delta), fill: delta && !expired ? { date: fill.date, open: fill.open } : null, expired, assets, realized }],
        curve: [...state.curve, { date: reveal, assets }],
      };
      return nextState.round === rounds.length ? settle(nextState) : nextState;
    }

    function context(round) {
      const selected = rounds[round];
      const period = periodAt(selected.date);
      const history = fundamentals(selected.date);
      const marketRows = period.rows.length ? period.rows : visible(round).slice(-6);
      return {
        cutoff: selected.date + ' ' + selected.time + '（台灣時間）',
        caseTitle: title,
        market: { label: marketSource.label, from: period.rows.length ? period.from : marketRows[0].date,
          rows: marketRows.map(({ date, open, high, low, close, volume, benchmark }) =>
            ({ date, open, high, low, close, volume, benchmark })) },
        newAnnouncements: period.releases,
        publishedFundamentals: history,
        indicators: indicators(round),
        research: research(round),
      };
    }

    return { id, title, name, event, rounds, labels, marketSource, startCash, finalDate, visible, stateRows, settle,
      initial, allowed, play, context, position, indicators, research, fundamentals, periodAt, followThrough, recordThesis };
  }

  const cases = data.cases.map(buildCase);
  function drawCase(currentId, random = Math.random, played = new Set()) {
    const otherCases = cases.filter(candidate => candidate.id !== currentId);
    const unplayed = otherCases.filter(candidate => !played.has(candidate.id));
    const pool = unplayed.length ? unplayed : otherCases;
    return pool[Math.floor(random() * pool.length)];
  }
  const game = { ...cases[0], cases, drawCase };
  if (typeof module === 'object' && module.exports) module.exports = game;
  else root.StockGame = game;
})(globalThis);
