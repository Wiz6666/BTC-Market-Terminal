<div align="center">

# ₿ BTC Market Terminal

**Live Bitcoin order flow, spot vs. perpetual CVD, open interest and Hyperliquid whale tracking.**

[![version](https://img.shields.io/github/v/release/Wiz6666/BTC-Market-Terminal?label=version&color=orange)](https://github.com/Wiz6666/BTC-Market-Terminal/releases/latest) [![Terminal checks](https://github.com/Wiz6666/BTC-Market-Terminal/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/Wiz6666/BTC-Market-Terminal/actions/workflows/check.yml) ![JavaScript Vanilla](https://img.shields.io/badge/JavaScript-Vanilla-F7DF1E?logo=javascript&logoColor=black) ![HTML5 Single File](https://img.shields.io/badge/HTML5-Single_File-E34F26?logo=html5&logoColor=white) ![WebSocket Realtime](https://img.shields.io/badge/WebSocket-Realtime-00b894) ![Backend Not Required](https://img.shields.io/badge/Backend-Not_Required-3498db) [![GitHub Stars](https://img.shields.io/github/stars/Wiz6666/BTC-Market-Terminal?style=flat&label=stars)](https://github.com/Wiz6666/BTC-Market-Terminal/stargazers)

**[Launch terminal ↗](https://wiz6666.github.io/BTC-Market-Terminal/#main)　·　[Download v5.1.0](https://github.com/Wiz6666/BTC-Market-Terminal/releases/download/v5.1.0/index.html)　·　[Changelog](CHANGELOG.md)　·　[简体中文](README.md)**

One HTML file. No build, account, backend or API key for core market data. The interface is in Chinese.

</div>

[![BTC Market Terminal showing multiple timeframes, spot and perpetual CVD, regional premiums, large trades and funding](assets/guide/terminal.png)](https://wiz6666.github.io/BTC-Market-Terminal/#main)

## Start here

| Open a live view | What to look for | Detailed reference in Chinese |
| --- | --- | --- |
| [资金面 · Markets](https://wiz6666.github.io/BTC-Market-Terminal/#main) | Compare taker flow, open interest and regional premiums over five rolling windows. | [Market indicators](README.md#01-资金面) |
| [订单流 · Order flow](https://wiz6666.github.io/BTC-Market-Terminal/#flow) | Align spot and perpetual CVD, open interest, long/short ratios and funding on one crosshair. | [Chart mechanics](README.md#02-订单流) |
| [交易员 · Traders](https://wiz6666.github.io/BTC-Market-Terminal/#trader) | Compare public position snapshots with the timing of published messages. | [Position changes](README.md#03-交易员) |
| [巨鲸 · Whales](https://wiz6666.github.io/BTC-Market-Terminal/#whale) | Track public Hyperliquid addresses and inspect their completed trades. | [Wallet filters](README.md#04-巨鲸) |

Open **订单流**, select **合约 vs 现货** and move the pointer across the chart. Drag to pan, scroll to zoom and double-click to return to the latest candles. Select **仅收线** to exclude the unfinished candle. Open **市场明细** to check which markets contributed, then **导出逐根 CSV** to export a row per candle and market.

![Four synchronized Bitcoin charts with a crosshair and sample times](assets/guide/hover.png)

## Reading the charts

**Delta** is taker buy value minus taker sell value in USD for one candle. **Cumulative volume delta (CVD)** sums those differences from the selected anchor. The market overview uses rolling windows ending now. The order flow view uses candle boundaries. Match both the time range and the included markets before comparing totals.

| Control | What changes |
| --- | --- |
| 视野起点 | Starts CVD at the left edge. Panning can change the baseline. |
| 每日 / 每周 | Resets at 00:00 UTC daily or on Monday. The chart clock uses UTC+8. |
| 共同区间 | Temporarily uses one-minute candles to compare overlapping market histories. |
| 比金额 / 比走势 | Switches between one shared USD scale and separate scales. Values stay the same. |
| 币安仅 USDT | Restricts the Binance perpetual component to BTCUSDT. |
| 模块 | Choose visible cards and header fields independently. Drag a card by its ⠿ handle. |

> [!NOTE]
> The header monitors **12 live feeds** across eight exchanges. CVD offers **21 selectable markets** and initially selects Binance spot and perpetuals. A market with incomplete coverage drops out of that interval. The three lower panels and the reference candles use Binance BTCUSDT perpetuals regardless of the CVD selection.

## Public traders and Hyperliquid wallets

**交易员持仓** compares consecutive account snapshots. **交易员信号** groups public messages by source. A check mark means observed prices overlapped a quoted range. It cannot establish that an order filled.

<p align="center">
  <img src="assets/guide/changes.png" width="580" alt="A public account with position size, entry, mark price and recent changes">
</p>

**Hyperliquid 大户** tracks large positions and addresses discovered from trades, rankings or manual entries. **聪明巨鲸** screens historical fills for completed trades, win rate and profit factor. Both lists can include the same address. Check **BTC 计入** for the current sample and **24 小时可比** for the subset with a usable position a day earlier.

![Hyperliquid addresses and the BTC holdings comparison](assets/guide/history.png)

## Alerts and local data

The alert log checks BTC price changes after 15 and 60 minutes. Each horizon has its own sample count. Missing prices are excluded from that horizon. Keep the tab running to receive new alerts. Muting audio leaves logging enabled.

- The browser connects to public exchange endpoints. Hyperliquid receives queried wallet addresses. The public trader feed uses a third-party proxy.
- Preferences, history and watchlists use browser storage and stay separate across origins. The optional ETF data sources can store keys in plain text in localStorage. Manual Farside table import needs no key.
- This is a read-only research dashboard. It does not sign orders or need a wallet seed phrase. Market feeds may have gaps and public positions can omit hedges elsewhere.

The main dashboard shares one market snapshot across five time windows. Order flow updates the live candles incrementally. See the [changelog](CHANGELOG.md) for the benchmark results and the [replay script](benchmarks/refresh.cjs) for the timing method.

**Upgrading from v5.0.0** · Reopen the dashboard in the same browser at the same origin. This release reads v2 and v3 market caches and writes v4 snapshots to IndexedDB. If you switch back to v5.0.0, the earlier app cannot load v4 snapshots and may need to rebuild market history.

## Run locally

Download [index.html](https://github.com/Wiz6666/BTC-Market-Terminal/releases/download/v5.1.0/index.html) and open it in a modern browser. Only this file is required. Live data still needs a network connection.

For a local HTTP origin, run these commands with Git and Python 3 installed.

```sh
git clone https://github.com/Wiz6666/BTC-Market-Terminal.git
cd BTC-Market-Terminal
python3 -m http.server 8756 --bind 127.0.0.1
```

Open [localhost](http://127.0.0.1:8756/). On Windows, use `py -3` in place of `python3`. Any static host can serve the same file.

## Contribute

Run `node --test` from the repository root with Node.js 20 or later to check the calculations and documentation offline. For discrepancies, [open an issue](https://github.com/Wiz6666/BTC-Market-Terminal/issues/new) with the view, timezone, interval, anchor and actual market list. Remove keys, aliases and wallet details before sharing.

[Full Chinese reference](README.md#目录) · [Data sources](README.md#数据来源与更新机制) · [Releases](https://github.com/Wiz6666/BTC-Market-Terminal/releases) · [Live terminal](https://wiz6666.github.io/BTC-Market-Terminal/#main)
