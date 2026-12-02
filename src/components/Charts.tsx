import React from 'react';
import { PriceBar } from '../types/market';

export interface LineSeriesConfig {
  key: string;
  label: string;
  color: string;
  values: number[];
}

const LIGHT_TO_CSS_VAR: Record<string, string> = {
  '#0037B0': 'var(--chart-cobalt, #0037B0)',
  '#006C4A': 'var(--chart-bull, #006C4A)',
  '#BF0715': 'var(--chart-bear, #BF0715)',
  '#5700C0': 'var(--chart-neural, #5700C0)',
  '#92400E': 'var(--chart-warn, #92400E)',
  '#1D4ED8': 'var(--chart-blue, #1D4ED8)',
  '#747686': 'var(--chart-slate, #747686)',
  '#0284C7': 'var(--chart-sky, #0284C7)',
  '#DC2626': 'var(--chart-red, #DC2626)',
  '#059669': 'var(--chart-emerald, #059669)',
  '#7C3AED': 'var(--chart-violet, #7C3AED)',
  '#D97706': 'var(--chart-amber, #D97706)',
};

const resolveChartColor = (color: string): string =>
  LIGHT_TO_CSS_VAR[color.toUpperCase()] || LIGHT_TO_CSS_VAR[color] || color;

export const MultiLineChart: React.FC<{
  series: LineSeriesConfig[];
  labels?: string[];
  height?: number;
  yPrefix?: string;
  ySuffix?: string;
  splitIndices?: { index: number; label: string; color: string }[];
}> = ({ series, labels = [], height = 240, yPrefix = '', ySuffix = '', splitIndices = [] }) => {
  const validSeries = series.filter((s) => s.values.length > 0);
  if (validSeries.length === 0) {
    return (
      <div
        className="flex items-center justify-center border border-[#C4C5D7] bg-[#F8F9FF] rounded-lg text-xs text-[#5B5E6D]"
        style={{ height }}
      >
        No data series available
      </div>
    );
  }

  const allValues = validSeries.flatMap((s) => s.values);
  const minVal = Math.min(...allValues);
  const maxVal = Math.max(...allValues);
  const range = maxVal - minVal || 1;
  const maxLen = Math.max(...validSeries.map((s) => s.values.length), 2);

  const width = 760;
  const padLeft = 60;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const getX = (idx: number, len: number) =>
    padLeft + (idx / Math.max(1, len - 1)) * plotW;
  const getY = (val: number) =>
    padTop + plotH - ((val - minVal) / range) * plotH;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => minVal + t * range);

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mb-2.5 text-xs">
        {validSeries.map((s) => {
          const latest = s.values[s.values.length - 1];
          const strokeColor = resolveChartColor(s.color);
          return (
            <div key={s.key} className="flex items-center gap-1.5">
              <span
                className="inline-block w-3 h-0.5 rounded-full"
                style={{ backgroundColor: strokeColor }}
              />
              <span className="text-[#434655] font-medium">{s.label}:</span>
              <span className="font-mono tabular-nums font-semibold text-[#0B1C30]">
                {yPrefix}
                {typeof latest === 'number'
                  ? latest.toLocaleString(undefined, { maximumFractionDigits: 2 })
                  : '0'}
                {ySuffix}
              </span>
            </div>
          );
        })}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible border border-[#C4C5D7]/80 rounded-lg"
        style={{ height, backgroundColor: 'var(--chart-bg)' }}
      >
        {/* Horizontal grid lines */}
        {yTicks.map((tickVal, idx) => {
          const y = getY(tickVal);
          return (
            <g key={idx}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="var(--chart-grid)"
                strokeDasharray="3 3"
                strokeWidth={1}
              />
              <text
                x={padLeft - 8}
                y={y + 3.5}
                textAnchor="end"
                fill="var(--chart-axis)"
                className="font-mono text-[10px]"
              >
                {yPrefix}
                {Math.abs(tickVal) >= 1000
                  ? `${(tickVal / 1000).toFixed(1)}k`
                  : tickVal.toFixed(1)}
                {ySuffix}
              </text>
            </g>
          );
        })}

        {/* Optional chronological split lines (Train / Validation / Test) */}
        {splitIndices.map((sp, i) => {
          const x = getX(sp.index, maxLen);
          const spColor = resolveChartColor(sp.color);
          return (
            <g key={i}>
              <line
                x1={x}
                y1={padTop}
                x2={x}
                y2={padTop + plotH}
                stroke={spColor}
                strokeWidth={1.5}
                strokeDasharray="4 4"
              />
              <text
                x={x + 5}
                y={padTop + 12}
                fill={spColor}
                className="font-mono text-[10px] font-semibold"
              >
                {sp.label}
              </text>
            </g>
          );
        })}

        {/* Series Lines */}
        {validSeries.map((s, sIdx) => {
          const pts = s.values
            .map((v, i) => `${getX(i, s.values.length).toFixed(1)},${getY(v).toFixed(1)}`)
            .join(' ');

          const firstX = getX(0, s.values.length).toFixed(1);
          const lastX = getX(s.values.length - 1, s.values.length).toFixed(1);
          const areaPts = `${firstX},${padTop + plotH} ${pts} ${lastX},${padTop + plotH}`;
          const strokeColor = resolveChartColor(s.color);

          return (
            <g key={s.key}>
              {sIdx === 0 && validSeries.length === 1 && (
                <polygon points={areaPts} fill={strokeColor} fillOpacity={0.11} />
              )}
              <polyline
                fill="none"
                stroke={strokeColor}
                strokeWidth={2.2}
                strokeLinejoin="round"
                strokeLinecap="round"
                points={pts}
              />
            </g>
          );
        })}

        {/* X-axis start/mid/end labels */}
        {labels.length > 1 && (
          <>
            <text
              x={padLeft}
              y={height - 6}
              textAnchor="start"
              fill="var(--chart-axis)"
              className="font-mono text-[10px]"
            >
              {labels[0]}
            </text>
            <text
              x={padLeft + plotW / 2}
              y={height - 6}
              textAnchor="middle"
              fill="var(--chart-axis)"
              className="font-mono text-[10px]"
            >
              {labels[Math.floor(labels.length / 2)]}
            </text>
            <text
              x={width - padRight}
              y={height - 6}
              textAnchor="end"
              fill="var(--chart-axis)"
              className="font-mono text-[10px]"
            >
              {labels[labels.length - 1]}
            </text>
          </>
        )}
      </svg>
    </div>
  );
};

export const CandlestickVolumeChart: React.FC<{
  bars: PriceBar[];
  symbol: string;
  height?: number;
}> = ({ bars, symbol, height = 290 }) => {
  const displayBars = bars.slice(-45);
  if (displayBars.length === 0) {
    return (
      <div className="flex items-center justify-center h-64 border border-[#C4C5D7] bg-[#F8F9FF] rounded-lg text-xs text-[#5B5E6D]">
        No OHLCV price history available for {symbol}
      </div>
    );
  }

  const minPrice = Math.min(...displayBars.map((b) => b.low));
  const maxPrice = Math.max(...displayBars.map((b) => b.high));
  const priceRange = maxPrice - minPrice || 1;
  const maxVol = Math.max(...displayBars.map((b) => b.volume), 1);

  const width = 780;
  const padLeft = 58;
  const padRight = 16;
  const padTop = 16;
  const priceH = Math.floor(height * 0.66);
  const volTop = padTop + priceH + 12;
  const volH = height - volTop - 22;
  const plotW = width - padLeft - padRight;

  const getPriceY = (p: number) =>
    padTop + priceH - ((p - minPrice) / priceRange) * priceH;

  const stepW = plotW / displayBars.length;
  const candleW = Math.max(3, Math.min(11, stepW * 0.62));

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => minPrice + t * priceRange);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full border border-[#C4C5D7]/80 rounded-lg"
      style={{ height, backgroundColor: 'var(--chart-bg)' }}
    >
      {/* Price grid */}
      {yTicks.map((val, idx) => {
        const y = getPriceY(val);
        return (
          <g key={idx}>
            <line
              x1={padLeft}
              y1={y}
              x2={width - padRight}
              y2={y}
              stroke="var(--chart-grid)"
              strokeDasharray="3 3"
              strokeWidth={1}
            />
            <text
              x={padLeft - 8}
              y={y + 3.5}
              textAnchor="end"
              fill="var(--chart-axis)"
              className="font-mono text-[10px]"
            >
              ${val.toFixed(1)}
            </text>
          </g>
        );
      })}

      {/* Divider between OHLC and Volume */}
      <line
        x1={padLeft}
        y1={volTop - 6}
        x2={width - padRight}
        y2={volTop - 6}
        stroke="var(--chart-divider)"
        strokeWidth={1}
      />
      <text
        x={padLeft - 8}
        y={volTop + volH / 2}
        textAnchor="end"
        fill="var(--chart-axis)"
        className="font-mono text-[9px] font-semibold"
      >
        VOL
      </text>

      {/* Candlesticks & Volume bars */}
      {displayBars.map((b, i) => {
        const cx = padLeft + i * stepW + stepW / 2;
        const isBull = b.close >= b.open;
        const color = isBull ? 'var(--candle-bull)' : 'var(--candle-bear)';

        const highY = getPriceY(b.high);
        const lowY = getPriceY(b.low);
        const openY = getPriceY(b.open);
        const closeY = getPriceY(b.close);
        const bodyTop = Math.min(openY, closeY);
        const bodyH = Math.max(2, Math.abs(closeY - openY));

        const vBarH = Math.max(2, (b.volume / maxVol) * volH);
        const vBarY = volTop + volH - vBarH;

        return (
          <g key={i}>
            <line
              x1={cx}
              y1={highY}
              x2={cx}
              y2={lowY}
              stroke={color}
              strokeWidth={1.3}
            />
            <rect
              x={cx - candleW / 2}
              y={bodyTop}
              width={candleW}
              height={bodyH}
              fill={color}
              rx={1}
            />
            <rect
              x={cx - candleW / 2}
              y={vBarY}
              width={candleW}
              height={vBarH}
              fill={color}
              fillOpacity={0.34}
            />
          </g>
        );
      })}

      {/* Time labels */}
      <text
        x={padLeft}
        y={height - 5}
        textAnchor="start"
        fill="var(--chart-axis)"
        className="font-mono text-[10px]"
      >
        Tick #{displayBars[0].tick}
      </text>
      <text
        x={width - padRight}
        y={height - 5}
        textAnchor="end"
        fill="var(--chart-axis-strong)"
        className="font-mono text-[10px] font-medium"
      >
        Tick #{displayBars[displayBars.length - 1].tick} (Latest: $
        {displayBars[displayBars.length - 1].close.toFixed(2)})
      </text>
    </svg>
  );
};
