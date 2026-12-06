# T-Helper for laptops

Open `index.html` in Edge or Chrome after extracting the project ZIP. Keep the files in this folder together. This paper trading lab runs offline on CPU. It includes three trained models and their test results. Python, Android Studio and a broker account are unnecessary for this version.

## ₹100 automatic paper wallet

Opening the app replays one shared wallet across the three bundled stock models. The default balance is ₹100. At each close it ranks eligible stocks by their upward model score and breaks ties by symbol. At the next open it buys the highest-ranked affordable stock in whole shares, using at most 20% of free cash including estimated costs. It holds one position at a time and sells at the fifth close. Each BUY, SELL and unaffordable entry is visible under Wallet decisions. An unclosed holding is valued at the final close.

In the 249 archived sessions from 1 October 2024 through 30 September 2025, the lowest opening price among INFY, TCS and SBIN was ₹690.15. With ₹100, 89 sessions had eligible picks at the next open, zero purchases fit the budget and the wallet ended at ₹100. The wallet's results are separate from the three ₹1 lakh single-stock reports below.

To test later prices, select all three daily CSVs together in **Check later market data**. Name them INFY.csv, TCS.csv and SBIN.csv and include at least 99 earlier candles for warm-up. A fresh replay starts with the chosen balance over the overlapping post-test dates and requires aligned trading sessions. It uses the three fixed bundled models for comparability. Inputs are processed locally. The wallet replays supplied prices and never sends broker orders.

## Pehle kya dekhein?

1. Stock menu mein INFY, TCS ya SBIN chunein. “Trend rules” aur “Trend rules + AI” ki rows ek hi period, capital, costs aur position limit use karti hain.
2. “AI paper trades” kholein. Har entry ke saath signal ki date, agle session ki buy date, exit date aur kharchon ke baad profit ya loss dekhein.
3. Apne broker se **usi stock** ki daily OHLCV CSV export karein. “Check last candle” recent file par saved model ka paper signal dikhata hai. Signal ki tareekh CSV ki aakhri row ki hoti hai. Sample data September 2025 tak ka hai.
4. “Train & test on this CSV” us stock ke liye naya model banata hai. Pehle 60% candles training ke liye hain. Agle 20% par pehla test hota hai. Phir pehle 80% par model dobara train hota hai. Aakhri 20% par final test hota hai. Har split par outcomes ki dates alag rakhi gayi hain. Agar baar-baar aakhri result dekh kar rules badlenge, toh agla imtihaan naye data par karein.
5. Local custom model browser storage mein save hota hai jab browser iski permission deta hai. “Restore bundled model” is stock ko original saved experiment par laata hai.

The daily desktop model adapts the eight features and three-class Random Forest approach of the Kotlin project. It has its own weights, daily trading labels and trend filter. Each symbol has a separate forest. Desktop results apply to this strategy. The Android implementation is in `app/`.

## What the test measures

Features are computed after the close from 5- and 10-session returns, RSI, MACD histogram, Bollinger %B, ATR relative to price, relative volume and the 9/21 EMA spread. A forest of 35 bootstrapped decision trees (seed 421, max depth 5, minimum leaf size 20) estimates down/flat/up movement. For the five-session horizon after the signal, the label is up or down if the cost-adjusted directional move from the next open to the fifth close exceeds 0.2%, and flat otherwise. The up score is a smoothed leaf frequency; calibration has not been established.

The rules require a positive EMA spread and a positive five-session return. The AI version also requires an up score of at least 50%. A strategy can hold one long position per stock, invests up to 20% of that account in whole shares and exits at the fifth session's close. There are no short sales. Each stock and each strategy starts the evaluation with ₹1,00,000. Drawdown uses daily closing equity.

Price impact is approximated by 0.05% slippage per side and fees by 0.10% per side. Actual fees, taxes and fill prices vary. Cash earns no interest. Dividends are excluded; corporate actions and the exchange calendar are not independently reconciled. File rows are treated as observed trading sessions. Use a consistent split-adjusted series for your own studies. This version neither downloads a live feed nor routes orders.

## Archived experiment

Each third-party historical CSV contains 1,241 daily bars from 1 October 2020 to 30 September 2025. Original files and hashes are pinned in `reproduce.cjs`; the data provider's adjustment methodology was not independently verified. The repository contains model weights, test metrics and a paper trade ledger. The original CSVs stay at their source. [Historical dataset](https://github.com/Kaldhen-Lepcha/Historical-Data/tree/613ff4cc5744a401480af04e7dfd102de78aaf8b/Assignment-2)

The final training included 954 labelled examples per stock. The last training outcome was 30 September 2024. The untouched evaluation ran from 1 October 2024 to 30 September 2025. Filters, costs and the score threshold were fixed before the test.

| Stock | Rules net | Rules + AI net | AI trades | AI maximum closing drawdown |
|---|---:|---:|---:|---:|
| INFY | −₹4,568 | −₹5,344 | 15 | 5.54% |
| TCS | −₹3,041 | −₹1,739 | 6 | 2.00% |
| SBIN | −₹1,117 | +₹430 | 13 | 1.53% |

The AI version lost about ₹6,653 across three separate ₹1 lakh accounts. On these three stocks it reduced the combined loss relative to trend rules alone. That is one historical window, with two IT stocks among the three.

## CSV and reproducibility

Use unquoted, comma-separated numeric OHLCV data, oldest first. Required columns are `date,open,high,low,close,volume`. A daily midnight `timestamp` also works. Optional `symbol` values must match the selected ticker. If the column is absent, the selected ticker identifies the file. Use at least 100 candles for inspection and 500 for retraining. Imported data stays on the laptop.

To regenerate the bundled models with Node.js 20+ from this folder:

```sh
node reproduce.cjs
node --test engine.test.cjs wallet.test.cjs
node package.cjs T-Helper-Desktop.html
```

Reproduction downloads fixed source files and verifies their SHA-256. For offline reproduction, pass a folder containing the three original CSVs renamed to INFY.csv, TCS.csv and SBIN.csv. The resulting standalone HTML includes the app, the trained forests, and the report in one file.
