import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActiveIndicator,
  ChartDrawing,
  ChartType,
  DrawingPoint,
  DrawingToolType,
  OHLCVBar,
  PinePlotOutput,
  PineSignalOutput,
  ThemeMode,
} from '../types/trading';
import { analyzeSmc, computeIndicator, getIndicatorDef } from '../lib/indicators';
import { buildFootprintCandles, computeVolumeProfile, transformBars } from '../lib/chartTransforms';
import { formatCompact, formatPrice } from '../lib/symbols';

interface ChartCanvasProps {
  bars: OHLCVBar[];
  symbol: string;
  interval: string;
  chartType: ChartType;
  theme: ThemeMode;
  activeIndicators: ActiveIndicator[];
  showVolume: boolean;
  showSmc: boolean;
  showGrid: boolean;
  drawings: ChartDrawing[];
  selectedTool: DrawingToolType;
  onAddDrawing: (d: ChartDrawing) => void;
  onCrosshairMove?: (time: number | null, price: number | null) => void;
  syncedCrosshairTime?: number | null;
  pinePlots?: PinePlotOutput[];
  pineSignals?: PineSignalOutput[];
  compact?: boolean;
}

const SINGLE_CLICK_TOOLS = new Set<DrawingToolType>(['horizontal', 'vertical', 'text']);
const THREE_POINT_TOOLS = new Set<DrawingToolType>(['channel', 'triangle', 'pitchfork', 'fib_ext']);

function formatAxisTime(unixSec: number, interval: string): string {
  const d = new Date(unixSec * 1000);
  if (['1d', '1w', '1M'].includes(interval)) {
    return d.toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' });
  }
  if (['1s', '5s', '10s', '15s', '30s'].includes(interval)) {
    return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

export const ChartCanvas: React.FC<ChartCanvasProps> = ({
  bars,
  symbol,
  interval,
  chartType,
  theme,
  activeIndicators,
  showVolume,
  showSmc,
  showGrid,
  drawings,
  selectedTool,
  onAddDrawing,
  onCrosshairMove,
  syncedCrosshairTime,
  pinePlots = [],
  pineSignals = [],
  compact = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 800, height: 420 });

  // Viewport: how many bars visible, and pan offset from right edge (0 = latest bar visible)
  const [visibleCount, setVisibleCount] = useState<number>(compact ? 65 : 110);
  const [rightOffset, setRightOffset] = useState<number>(0);

  // Interactive pointer / crosshair state
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const dragState = useRef<{ startX: number; startOffset: number; moved: boolean } | null>(null);
  const [pendingPoints, setPendingPoints] = useState<DrawingPoint[]>([]);

  // Reset pending drawing when tool changes
  useEffect(() => {
    setPendingPoints([]);
  }, [selectedTool]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(180, Math.floor(entry.contentRect.width));
        const h = Math.max(140, Math.floor(entry.contentRect.height));
        setSize({ width: w, height: h });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const displayBars = useMemo(() => transformBars(bars, chartType), [bars, chartType]);

  // Clamp offset when bar count changes
  useEffect(() => {
    const maxOffset = Math.max(0, displayBars.length - 12);
    if (rightOffset > maxOffset) setRightOffset(maxOffset);
  }, [displayBars.length, rightOffset]);

  // Compute active indicators
  const computedOverlays = useMemo(() => {
    return activeIndicators
      .filter((ai) => ai.visible)
      .map((ai) => {
        const def = getIndicatorDef(ai.id);
        if (!def || def.placement !== 'overlay' || def.engineKey === 'smc_flag') return null;
        return { ai, def, output: computeIndicator(def, displayBars, ai.params, ai.color) };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [activeIndicators, displayBars]);

  const computedPanes = useMemo(() => {
    const panes = activeIndicators
      .filter((ai) => ai.visible)
      .map((ai) => {
        const def = getIndicatorDef(ai.id);
        if (!def || def.placement !== 'pane') return null;
        return { ai, def, output: computeIndicator(def, displayBars, ai.params, ai.color) };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const pinePanePlots = pinePlots.filter((p) => p.placement === 'pane');
    if (pinePanePlots.length > 0) {
      panes.push({
        ai: { instanceId: 'pine_pane', id: 'pine', params: {}, color: '#38BDF8', visible: true },
        def: {
          id: 'pine',
          name: 'Pine Script',
          shortName: 'Pine',
          category: 'momentum',
          placement: 'pane',
          engineKey: 'pine',
          defaultParams: {},
          defaultColor: '#38BDF8',
          description: '',
        },
        output: {
          lines: pinePanePlots.map((p) => ({ label: p.title, color: p.color, values: p.values })),
        },
      });
    }
    return panes.slice(0, compact ? 1 : 2);
  }, [activeIndicators, displayBars, pinePlots, compact]);

  const smcEnabled = showSmc || activeIndicators.some((a) => a.visible && a.id.startsWith('smc_'));
  const smcData = useMemo(() => (smcEnabled ? analyzeSmc(displayBars, 5) : null), [smcEnabled, displayBars]);

  // Compute slice geometry
  const geom = useMemo(() => {
    const total = displayBars.length;
    const count = Math.min(Math.max(15, visibleCount), Math.max(15, total));
    const endIdx = Math.max(1, total - Math.round(rightOffset));
    const startIdx = Math.max(0, endIdx - count);
    const slice = displayBars.slice(startIdx, endIdx);

    const priceAxisW = compact ? 58 : 74;
    const timeAxisH = compact ? 20 : 24;
    const subPaneCount = computedPanes.length;
    const subPaneH = subPaneCount > 0 ? Math.min(compact ? 58 : 96, Math.floor((size.height - timeAxisH) * (subPaneCount === 1 ? 0.23 : 0.36) / subPaneCount)) : 0;
    const mainH = Math.max(80, size.height - timeAxisH - subPaneCount * subPaneH);
    const plotW = Math.max(60, size.width - priceAxisW);
    const padTop = 14;
    const padBottom = showVolume ? Math.floor(mainH * 0.2) : 14;
    const pricePlotH = Math.max(40, mainH - padTop - padBottom);

    let minP = Infinity;
    let maxP = -Infinity;
    for (const b of slice) {
      if (b.low < minP) minP = b.low;
      if (b.high > maxP) maxP = b.high;
    }
    for (const ov of computedOverlays) {
      for (const ln of ov.output.lines) {
        for (let i = startIdx; i < endIdx; i++) {
          const v = ln.values[i];
          if (v !== null && Number.isFinite(v)) {
            if (v < minP) minP = v;
            if (v > maxP) maxP = v;
          }
        }
      }
    }
    if (!Number.isFinite(minP) || !Number.isFinite(maxP) || maxP <= minP) {
      minP = 0;
      maxP = 1;
    } else {
      const margin = (maxP - minP) * 0.08;
      minP -= margin;
      maxP += margin;
    }

    const barStep = slice.length > 0 ? plotW / Math.max(slice.length, 1) : 8;
    const xOfIndex = (absIdx: number) => (absIdx - startIdx + 0.5) * barStep;
    const indexOfX = (x: number) => Math.max(0, Math.min(total - 1, Math.floor(x / barStep) + startIdx));
    const yOfPrice = (p: number) => padTop + ((maxP - p) / (maxP - minP)) * pricePlotH;
    const priceOfY = (y: number) => maxP - ((y - padTop) / pricePlotH) * (maxP - minP);

    return {
      total,
      startIdx,
      endIdx,
      slice,
      priceAxisW,
      timeAxisH,
      subPaneH,
      mainH,
      plotW,
      padTop,
      padBottom,
      pricePlotH,
      minP,
      maxP,
      barStep,
      xOfIndex,
      indexOfX,
      yOfPrice,
      priceOfY,
    };
  }, [displayBars, visibleCount, rightOffset, size, showVolume, computedOverlays, computedPanes.length, compact]);

  const timeToIndex = (time: number): number => {
    if (!displayBars.length) return 0;
    let best = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < displayBars.length; i++) {
      const d = Math.abs(displayBars[i].time - time);
      if (d < bestDiff) {
        bestDiff = d;
        best = i;
      }
    }
    return best;
  };

  // Main HiDPI Canvas Draw Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size.width * dpr;
    canvas.height = size.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isDark = theme === 'dark';
    const bg = isDark ? '#0B0E14' : '#FFFFFF';
    const surface = isDark ? '#111620' : '#F8FAFC';
    const gridCol = isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.06)';
    const borderCol = isDark ? '#1F2633' : '#E2E8F0';
    const textCol = isDark ? '#8B98AE' : '#64748B';
    const bullCol = isDark ? '#0ECB81' : '#089981';
    const bearCol = isDark ? '#F6465D' : '#F23645';
    const accent = '#2962FF';

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size.width, size.height);

    if (geom.slice.length === 0) {
      ctx.fillStyle = textCol;
      ctx.font = '12px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('No OHLCV bars loaded', size.width / 2, size.height / 2);
      return;
    }

    // Horizontal price grid lines & labels
    const yTicks = compact ? 4 : 6;
    ctx.font = `${compact ? 10 : 11}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    for (let i = 0; i <= yTicks; i++) {
      const ratio = i / yTicks;
      const y = geom.padTop + ratio * geom.pricePlotH;
      const priceVal = geom.maxP - ratio * (geom.maxP - geom.minP);
      if (showGrid) {
        ctx.strokeStyle = gridCol;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, Math.round(y) + 0.5);
        ctx.lineTo(geom.plotW, Math.round(y) + 0.5);
        ctx.stroke();
      }
      ctx.fillStyle = textCol;
      ctx.fillText(formatPrice(priceVal, symbol), geom.plotW + 6, y + 4);
    }

    // Vertical time grid lines
    const xTicks = compact ? 4 : Math.max(5, Math.floor(geom.plotW / 120));
    const stepBars = Math.max(1, Math.floor(geom.slice.length / xTicks));
    ctx.textAlign = 'center';
    for (let i = 0; i < geom.slice.length; i += stepBars) {
      const x = geom.xOfIndex(geom.startIdx + i);
      if (showGrid) {
        ctx.strokeStyle = gridCol;
        ctx.beginPath();
        ctx.moveTo(Math.round(x) + 0.5, 0);
        ctx.lineTo(Math.round(x) + 0.5, size.height - geom.timeAxisH);
        ctx.stroke();
      }
      ctx.fillStyle = textCol;
      ctx.fillText(formatAxisTime(geom.slice[i].time, interval), x, size.height - 6);
    }

    // Volume Profile / Market Profile overlay
    if (chartType === 'volume_profile' || chartType === 'market_profile' || chartType === 'order_flow') {
      const vp = computeVolumeProfile(geom.slice, 26);
      const maxBarW = Math.min(180, geom.plotW * 0.28);
      for (const row of vp.rows) {
        const yTop = geom.yOfPrice(row.priceHigh);
        const yBot = geom.yOfPrice(row.priceLow);
        const h = Math.max(1.5, yBot - yTop - 1);
        const w = vp.maxVol > 0 ? (row.totalVol / vp.maxVol) * maxBarW : 0;
        const buyW = row.totalVol > 0 ? (row.buyVol / row.totalVol) * w : w * 0.5;
        if (chartType === 'market_profile') {
          const tpoW = Math.min(maxBarW, (row.tpoCount / Math.max(...vp.rows.map((r) => r.tpoCount), 1)) * maxBarW);
          ctx.fillStyle = row.isPoc ? 'rgba(245, 158, 11, 0.55)' : row.inValueArea ? 'rgba(59, 130, 246, 0.35)' : 'rgba(100, 116, 139, 0.22)';
          ctx.fillRect(geom.plotW - tpoW, yTop, tpoW, h);
        } else {
          ctx.fillStyle = row.inValueArea ? 'rgba(14, 203, 129, 0.28)' : 'rgba(14, 203, 129, 0.13)';
          ctx.fillRect(geom.plotW - w, yTop, buyW, h);
          ctx.fillStyle = row.inValueArea ? 'rgba(246, 70, 93, 0.28)' : 'rgba(246, 70, 93, 0.13)';
          ctx.fillRect(geom.plotW - w + buyW, yTop, w - buyW, h);
        }
      }
      // POC, VAH, VAL lines
      const drawLevel = (p: number, lbl: string, col: string) => {
        const y = geom.yOfPrice(p);
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = col;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(geom.plotW, y);
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = col;
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`${lbl} ${formatPrice(p, symbol)}`, 8, y - 3);
      };
      drawLevel(vp.poc, 'POC', '#F59E0B');
      drawLevel(vp.vah, 'VAH', '#3B82F6');
      drawLevel(vp.val, 'VAL', '#3B82F6');
    }

    // Clip to main price plot area
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, geom.plotW, geom.mainH);
    ctx.clip();

    // SMC Zones (Order Blocks & FVG)
    if (smcData) {
      for (const z of smcData.zones) {
        const x1 = Math.max(0, geom.xOfIndex(z.startIndex));
        const x2 = Math.min(geom.plotW, geom.xOfIndex(z.endIndex));
        if (x2 < 0 || x1 > geom.plotW) continue;
        const y1 = geom.yOfPrice(z.high);
        const y2 = geom.yOfPrice(z.low);
        const isBull = z.kind === 'OB_BULL' || z.kind === 'FVG_BULL';
        ctx.fillStyle = z.kind.startsWith('OB')
          ? isBull
            ? 'rgba(14,203,129,0.12)'
            : 'rgba(246,70,93,0.12)'
          : isBull
            ? 'rgba(59,130,246,0.10)'
            : 'rgba(245,158,11,0.10)';
        ctx.fillRect(x1, y1, Math.max(12, x2 - x1), Math.max(2, y2 - y1));
        ctx.font = '9px "JetBrains Mono", monospace';
        ctx.fillStyle = isBull ? bullCol : bearCol;
        ctx.textAlign = 'left';
        ctx.fillText(z.kind.startsWith('OB') ? 'OB' : 'FVG', x1 + 3, y1 + 9);
      }

      // Auto Support & Resistance
      for (const sr of smcData.supportLevels) {
        const y = geom.yOfPrice(sr);
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = 'rgba(14,203,129,0.45)';
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(geom.plotW, y);
        ctx.stroke();
        ctx.restore();
      }
      for (const sr of smcData.resistanceLevels) {
        const y = geom.yOfPrice(sr);
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = 'rgba(246,70,93,0.45)';
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(geom.plotW, y);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Volume bars background
    if (showVolume) {
      const maxVol = Math.max(...geom.slice.map((b) => b.volume), 1);
      const volH = geom.mainH * 0.18;
      const baseVolY = geom.mainH - 2;
      const barW = Math.max(1, geom.barStep * 0.68);
      for (let i = 0; i < geom.slice.length; i++) {
        const b = geom.slice[i];
        const x = geom.xOfIndex(geom.startIdx + i);
        const h = (b.volume / maxVol) * volH;
        ctx.fillStyle = b.close >= b.open ? 'rgba(14,203,129,0.22)' : 'rgba(246,70,93,0.22)';
        ctx.fillRect(x - barW / 2, baseVolY - h, barW, h);
      }
    }

    // Draw Chart Series
    if (chartType === 'line' || chartType === 'area' || chartType === 'baseline') {
      const baseLinePrice = geom.slice[0].close;
      const baseLineY = geom.yOfPrice(baseLinePrice);
      ctx.beginPath();
      geom.slice.forEach((b, i) => {
        const x = geom.xOfIndex(geom.startIdx + i);
        const y = geom.yOfPrice(b.close);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = chartType === 'baseline' ? (geom.slice[geom.slice.length - 1].close >= baseLinePrice ? bullCol : bearCol) : accent;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      if (chartType === 'area' || chartType === 'baseline') {
        const lastX = geom.xOfIndex(geom.startIdx + geom.slice.length - 1);
        const firstX = geom.xOfIndex(geom.startIdx);
        ctx.lineTo(lastX, chartType === 'baseline' ? baseLineY : geom.mainH);
        ctx.lineTo(firstX, chartType === 'baseline' ? baseLineY : geom.mainH);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, geom.padTop, 0, geom.mainH);
        grad.addColorStop(0, chartType === 'baseline' ? 'rgba(14,203,129,0.22)' : 'rgba(41,98,255,0.24)');
        grad.addColorStop(1, 'rgba(41,98,255,0.0)');
        ctx.fillStyle = grad;
        ctx.fill();
      }
      if (chartType === 'baseline') {
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = textCol;
        ctx.beginPath();
        ctx.moveTo(0, baseLineY);
        ctx.lineTo(geom.plotW, baseLineY);
        ctx.stroke();
        ctx.restore();
      }
    } else if (chartType === 'footprint' && geom.barStep >= 18) {
      const fp = buildFootprintCandles(geom.slice, 6);
      fp.forEach((fc, i) => {
        const x = geom.xOfIndex(geom.startIdx + i);
        const cellW = Math.max(16, geom.barStep - 4);
        fc.levels.forEach((lv) => {
          const y = geom.yOfPrice(lv.price);
          const h = Math.max(8, Math.abs(geom.yOfPrice(fc.low) - geom.yOfPrice(fc.high)) / 6);
          ctx.fillStyle =
            lv.imbalance === 'buy'
              ? 'rgba(14,203,129,0.34)'
              : lv.imbalance === 'sell'
                ? 'rgba(246,70,93,0.34)'
                : lv.delta >= 0
                  ? 'rgba(14,203,129,0.12)'
                  : 'rgba(246,70,93,0.12)';
          ctx.fillRect(x - cellW / 2, y - h / 2, cellW, h - 1);
          if (geom.barStep >= 42) {
            ctx.font = '9px "JetBrains Mono", monospace';
            ctx.fillStyle = isDark ? '#E2E8F0' : '#0F172A';
            ctx.textAlign = 'center';
            ctx.fillText(`${formatCompact(lv.bidVol)}×${formatCompact(lv.askVol)}`, x, y + 3);
          }
        });
      });
    } else {
      // Candlesticks / Hollow / Bars / Heikin Ashi / Renko / Range / Kagi / P&F / Volume Candles
      const maxVol = Math.max(...geom.slice.map((b) => b.volume), 1);
      const baseBodyW = Math.max(2, Math.min(18, geom.barStep * 0.68));
      for (let i = 0; i < geom.slice.length; i++) {
        const b = geom.slice[i];
        const x = geom.xOfIndex(geom.startIdx + i);
        const isUp = b.close >= b.open;
        const col = isUp ? bullCol : bearCol;
        const yO = geom.yOfPrice(b.open);
        const yC = geom.yOfPrice(b.close);
        const yH = geom.yOfPrice(b.high);
        const yL = geom.yOfPrice(b.low);

        const bodyW = chartType === 'volume_candles' ? Math.max(2, baseBodyW * (0.45 + (b.volume / maxVol) * 0.85)) : baseBodyW;

        if (chartType === 'bars') {
          ctx.strokeStyle = col;
          ctx.lineWidth = Math.max(1.2, Math.min(2.2, bodyW * 0.25));
          ctx.beginPath();
          ctx.moveTo(x, yH);
          ctx.lineTo(x, yL);
          ctx.moveTo(x - bodyW * 0.45, yO);
          ctx.lineTo(x, yO);
          ctx.moveTo(x, yC);
          ctx.lineTo(x + bodyW * 0.45, yC);
          ctx.stroke();
        } else if (chartType === 'point_figure') {
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.5;
          const top = Math.min(yO, yC);
          const h = Math.max(4, Math.abs(yC - yO));
          if (isUp) {
            ctx.beginPath();
            ctx.moveTo(x - bodyW * 0.35, top);
            ctx.lineTo(x + bodyW * 0.35, top + h);
            ctx.moveTo(x + bodyW * 0.35, top);
            ctx.lineTo(x - bodyW * 0.35, top + h);
            ctx.stroke();
          } else {
            ctx.beginPath();
            ctx.ellipse(x, top + h / 2, bodyW * 0.35, h / 2, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        } else {
          // Wick
          ctx.strokeStyle = col;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(Math.round(x) + 0.5, yH);
          ctx.lineTo(Math.round(x) + 0.5, yL);
          ctx.stroke();

          // Body
          const top = Math.min(yO, yC);
          const h = Math.max(1.2, Math.abs(yC - yO));
          if (chartType === 'hollow' && isUp) {
            ctx.fillStyle = bg;
            ctx.fillRect(x - bodyW / 2, top, bodyW, h);
            ctx.strokeStyle = col;
            ctx.strokeRect(x - bodyW / 2, top, bodyW, h);
          } else {
            ctx.fillStyle = col;
            ctx.fillRect(x - bodyW / 2, top, bodyW, h);
          }
        }
      }
    }

    // Draw Overlay Indicators
    for (const ov of computedOverlays) {
      for (const ln of ov.output.lines) {
        ctx.save();
        ctx.strokeStyle = ln.color;
        ctx.lineWidth = 1.4;
        if (ln.dashed) ctx.setLineDash([4, 3]);
        ctx.beginPath();
        let started = false;
        for (let i = geom.startIdx; i < geom.endIdx; i++) {
          const val = ln.values[i];
          if (val === null || !Number.isFinite(val)) {
            started = false;
            continue;
          }
          const x = geom.xOfIndex(i);
          const y = geom.yOfPrice(val);
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    // Draw Pine Script Overlay Plots
    for (const p of pinePlots.filter((pl) => pl.placement === 'overlay')) {
      ctx.save();
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      let started = false;
      for (let i = geom.startIdx; i < geom.endIdx; i++) {
        const val = p.values[i];
        if (val === null || !Number.isFinite(val)) {
          started = false;
          continue;
        }
        const x = geom.xOfIndex(i);
        const y = geom.yOfPrice(val);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    // Pine Script Buy/Sell Signal Markers
    for (const sig of pineSignals) {
      if (sig.index < geom.startIdx || sig.index >= geom.endIdx) continue;
      const x = geom.xOfIndex(sig.index);
      const y = geom.yOfPrice(sig.price) + (sig.type === 'buy' ? 12 : -12);
      ctx.fillStyle = sig.type === 'buy' ? bullCol : bearCol;
      ctx.beginPath();
      if (sig.type === 'buy') {
        ctx.moveTo(x, y - 6);
        ctx.lineTo(x - 5, y + 3);
        ctx.lineTo(x + 5, y + 3);
      } else {
        ctx.moveTo(x, y + 6);
        ctx.lineTo(x - 5, y - 3);
        ctx.lineTo(x + 5, y - 3);
      }
      ctx.closePath();
      ctx.fill();
    }

    // SMC Event Markers (BOS / CHoCH / Sweep / Div)
    if (smcData) {
      ctx.font = 'bold 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      for (const ev of smcData.events) {
        if (ev.index < geom.startIdx || ev.index >= geom.endIdx) continue;
        const x = geom.xOfIndex(ev.index);
        const y = geom.yOfPrice(ev.price);
        const isBull = ev.kind.includes('BULL') || ev.kind === 'EQL' || ev.kind === 'SWEEP_LOW';
        ctx.fillStyle = ev.kind.includes('CHOCH') ? '#F59E0B' : isBull ? bullCol : bearCol;
        ctx.fillText(ev.label, x, isBull ? y + 12 : y - 6);
      }
    }

    // Draw Saved User Drawings + Active Preview
    const symbolDrawings = drawings.filter((d) => d.symbol === symbol);
    const previewDrawing: ChartDrawing | null =
      pendingPoints.length > 0 && hoverPos
        ? {
            id: '__preview__',
            symbol,
            type: selectedTool,
            points: [
              ...pendingPoints,
              {
                time: displayBars[geom.indexOfX(hoverPos.x)]?.time ?? pendingPoints[0].time,
                price: geom.priceOfY(hoverPos.y),
              },
            ],
            color: '#3B82F6',
            lineWidth: 1.5,
          }
        : null;

    const allToDraw = previewDrawing ? [...symbolDrawings, previewDrawing] : symbolDrawings;
    for (const d of allToDraw) {
      const pts = d.points.map((pt) => ({
        x: geom.xOfIndex(timeToIndex(pt.time)),
        y: geom.yOfPrice(pt.price),
        price: pt.price,
        time: pt.time,
      }));
      if (pts.length === 0) continue;
      ctx.save();
      ctx.strokeStyle = d.color || '#3B82F6';
      ctx.lineWidth = d.lineWidth || 1.5;

      if (d.type === 'horizontal') {
        ctx.beginPath();
        ctx.moveTo(0, pts[0].y);
        ctx.lineTo(geom.plotW, pts[0].y);
        ctx.stroke();
        ctx.fillStyle = d.color;
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText(formatPrice(pts[0].price, symbol), 6, pts[0].y - 4);
      } else if (d.type === 'vertical') {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, 0);
        ctx.lineTo(pts[0].x, geom.mainH);
        ctx.stroke();
      } else if (d.type === 'text') {
        ctx.fillStyle = d.color;
        ctx.font = '12px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(d.text || 'Note', pts[0].x, pts[0].y);
      } else if (pts.length >= 2) {
        const [p1, p2] = pts;
        if (d.type === 'trendline' || d.type === 'ray' || d.type === 'regression' || d.type === 'elliott') {
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          if (d.type === 'ray' && p2.x !== p1.x) {
            const slope = (p2.y - p1.y) / (p2.x - p1.x);
            const endX = p2.x > p1.x ? geom.plotW : 0;
            ctx.lineTo(endX, p1.y + slope * (endX - p1.x));
          } else {
            ctx.lineTo(p2.x, p2.y);
          }
          ctx.stroke();
        } else if (d.type === 'rectangle') {
          ctx.fillStyle = 'rgba(59,130,246,0.12)';
          ctx.fillRect(Math.min(p1.x, p2.x), Math.min(p1.y, p2.y), Math.abs(p2.x - p1.x), Math.abs(p2.y - p1.y));
          ctx.strokeRect(Math.min(p1.x, p2.x), Math.min(p1.y, p2.y), Math.abs(p2.x - p1.x), Math.abs(p2.y - p1.y));
        } else if (d.type === 'fib_retrace' || d.type === 'fib_ext') {
          const levels = d.type === 'fib_ext' ? [0, 0.618, 1, 1.272, 1.618, 2.618] : [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
          const left = Math.min(p1.x, p2.x);
          const right = Math.max(p1.x, p2.x) + 60;
          ctx.font = '10px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          levels.forEach((lv) => {
            const p = p2.price + (p1.price - p2.price) * lv;
            const y = geom.yOfPrice(p);
            ctx.strokeStyle = lv === 0.618 || lv === 0.5 ? '#F59E0B' : 'rgba(59,130,246,0.65)';
            ctx.beginPath();
            ctx.moveTo(left, y);
            ctx.lineTo(right, y);
            ctx.stroke();
            ctx.fillStyle = isDark ? '#CBD5E1' : '#334155';
            ctx.fillText(`${(lv * 100).toFixed(1)}% (${formatPrice(p, symbol)})`, left + 4, y - 3);
          });
        } else if (d.type === 'long_pos' || d.type === 'short_pos') {
          const isLong = d.type === 'long_pos';
          const left = Math.min(p1.x, p2.x);
          const w = Math.max(50, Math.abs(p2.x - p1.x));
          const reward = Math.abs(p2.price - p1.price);
          const risk = reward * 0.5;
          const targetY = geom.yOfPrice(p2.price);
          const stopY = geom.yOfPrice(isLong ? p1.price - risk : p1.price + risk);
          ctx.fillStyle = 'rgba(14,203,129,0.18)';
          ctx.fillRect(left, Math.min(p1.y, targetY), w, Math.abs(targetY - p1.y));
          ctx.fillStyle = 'rgba(246,70,93,0.18)';
          ctx.fillRect(left, Math.min(p1.y, stopY), w, Math.abs(stopY - p1.y));
          ctx.strokeStyle = bullCol;
          ctx.beginPath();
          ctx.moveTo(left, p1.y);
          ctx.lineTo(left + w, p1.y);
          ctx.stroke();
          ctx.fillStyle = isDark ? '#E2E8F0' : '#0F172A';
          ctx.font = '10px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          ctx.fillText(`R/R 1:2.0`, left + 4, p1.y - 4);
        } else if (d.type === 'price_range' || d.type === 'date_range') {
          const deltaPct = p1.price ? ((p2.price - p1.price) / p1.price) * 100 : 0;
          ctx.fillStyle = deltaPct >= 0 ? 'rgba(14,203,129,0.12)' : 'rgba(246,70,93,0.12)';
          ctx.fillRect(Math.min(p1.x, p2.x), Math.min(p1.y, p2.y), Math.abs(p2.x - p1.x), Math.abs(p2.y - p1.y));
          ctx.fillStyle = isDark ? '#E2E8F0' : '#0F172A';
          ctx.font = '11px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`${deltaPct >= 0 ? '+' : ''}${deltaPct.toFixed(2)}%`, (p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
        } else if (d.type === 'channel' || d.type === 'triangle' || d.type === 'pitchfork' || d.type === 'gann') {
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          if (pts[2]) {
            ctx.lineTo(pts[2].x, pts[2].y);
            if (d.type === 'triangle') ctx.closePath();
          }
          ctx.stroke();
          if (d.type === 'channel' && pts[2]) {
            const dy = pts[2].y - p2.y;
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y + dy);
            ctx.lineTo(p2.x, p2.y + dy);
            ctx.stroke();
          }
          if (d.type === 'gann') {
            [0.5, 1, 2].forEach((m) => {
              ctx.beginPath();
              ctx.moveTo(p1.x, p1.y);
              ctx.lineTo(p2.x, p1.y + (p2.y - p1.y) * m);
              ctx.stroke();
            });
          }
        }
      }
      ctx.restore();
    }

    ctx.restore(); // end main clip

    // Current Price Line + Right Axis Label
    const lastBar = geom.slice[geom.slice.length - 1];
    const lastY = geom.yOfPrice(lastBar.close);
    const lastCol = lastBar.close >= lastBar.open ? bullCol : bearCol;
    if (lastY >= geom.padTop && lastY <= geom.mainH) {
      ctx.save();
      ctx.setLineDash([2, 3]);
      ctx.strokeStyle = lastCol;
      ctx.beginPath();
      ctx.moveTo(0, lastY);
      ctx.lineTo(geom.plotW, lastY);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = lastCol;
      ctx.fillRect(geom.plotW, lastY - 9, geom.priceAxisW, 18);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(formatPrice(lastBar.close, symbol), geom.plotW + 5, lastY + 3.5);
    }

    // Sub-pane Oscillators
    computedPanes.forEach((pane, pIdx) => {
      const topY = geom.mainH + pIdx * geom.subPaneH;
      ctx.fillStyle = surface;
      ctx.fillRect(0, topY, geom.plotW, geom.subPaneH);
      ctx.strokeStyle = borderCol;
      ctx.beginPath();
      ctx.moveTo(0, topY + 0.5);
      ctx.lineTo(size.width, topY + 0.5);
      ctx.stroke();

      let sMin = Infinity;
      let sMax = -Infinity;
      const collect = (arr: Array<number | null>) => {
        for (let i = geom.startIdx; i < geom.endIdx; i++) {
          const v = arr[i];
          if (v !== null && Number.isFinite(v)) {
            if (v < sMin) sMin = v;
            if (v > sMax) sMax = v;
          }
        }
      };
      pane.output.lines.forEach((l) => collect(l.values));
      if (pane.output.histogram) collect(pane.output.histogram.values);
      if (!Number.isFinite(sMin) || !Number.isFinite(sMax) || sMax <= sMin) {
        sMin = 0;
        sMax = 100;
      } else {
        const pad = (sMax - sMin) * 0.1;
        sMin -= pad;
        sMax += pad;
      }

      const sy = (val: number) => topY + 14 + ((sMax - val) / (sMax - sMin)) * Math.max(20, geom.subPaneH - 20);

      // Zero line if range crosses 0
      if (sMin < 0 && sMax > 0) {
        ctx.strokeStyle = gridCol;
        ctx.beginPath();
        ctx.moveTo(0, sy(0));
        ctx.lineTo(geom.plotW, sy(0));
        ctx.stroke();
      }

      if (pane.output.histogram) {
        const zeroY = sy(0);
        const bw = Math.max(1.5, geom.barStep * 0.6);
        for (let i = geom.startIdx; i < geom.endIdx; i++) {
          const v = pane.output.histogram.values[i];
          if (v === null) continue;
          const x = geom.xOfIndex(i);
          const y = sy(v);
          ctx.fillStyle = v >= 0 ? pane.output.histogram.posColor : pane.output.histogram.negColor;
          ctx.fillRect(x - bw / 2, Math.min(y, zeroY), bw, Math.max(1, Math.abs(y - zeroY)));
        }
      }

      for (const ln of pane.output.lines) {
        ctx.strokeStyle = ln.color;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        let started = false;
        for (let i = geom.startIdx; i < geom.endIdx; i++) {
          const v = ln.values[i];
          if (v === null || !Number.isFinite(v)) {
            started = false;
            continue;
          }
          const x = geom.xOfIndex(i);
          const y = sy(v);
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
      }

      ctx.fillStyle = textCol;
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      const latestVal = pane.output.lines[0]?.values[geom.endIdx - 1];
      ctx.fillText(
        `${pane.def.shortName} ${latestVal !== null && latestVal !== undefined ? latestVal.toFixed(2) : ''}`,
        8,
        topY + 11
      );
      ctx.fillText(sMax.toFixed(1), geom.plotW + 6, topY + 16);
      ctx.fillText(sMin.toFixed(1), geom.plotW + 6, topY + geom.subPaneH - 5);
    });

    // Borders separating axes
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(geom.plotW + 0.5, 0);
    ctx.lineTo(geom.plotW + 0.5, size.height);
    ctx.moveTo(0, size.height - geom.timeAxisH + 0.5);
    ctx.lineTo(size.width, size.height - geom.timeAxisH + 0.5);
    ctx.stroke();

    // Crosshair (local or synced)
    const activeX = hoverPos?.x ?? (syncedCrosshairTime ? geom.xOfIndex(timeToIndex(syncedCrosshairTime)) : null);
    const activeY = hoverPos?.y ?? null;
    if (activeX !== null && activeX >= 0 && activeX <= geom.plotW) {
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = isDark ? 'rgba(226,232,240,0.35)' : 'rgba(15,23,42,0.3)';
      ctx.beginPath();
      ctx.moveTo(activeX, 0);
      ctx.lineTo(activeX, size.height - geom.timeAxisH);
      if (activeY !== null && activeY >= 0 && activeY <= geom.mainH) {
        ctx.moveTo(0, activeY);
        ctx.lineTo(geom.plotW, activeY);
      }
      ctx.stroke();
      ctx.restore();

      const hoveredBar = displayBars[geom.indexOfX(activeX)];
      if (hoveredBar) {
        ctx.fillStyle = isDark ? '#1F2937' : '#0F172A';
        ctx.fillRect(activeX - 34, size.height - geom.timeAxisH, 68, geom.timeAxisH);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(formatAxisTime(hoveredBar.time, interval), activeX, size.height - 6);
      }
      if (activeY !== null && activeY <= geom.mainH) {
        const hp = geom.priceOfY(activeY);
        ctx.fillStyle = isDark ? '#1F2937' : '#0F172A';
        ctx.fillRect(geom.plotW, activeY - 9, geom.priceAxisW, 18);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText(formatPrice(hp, symbol), geom.plotW + 5, activeY + 3.5);
      }
    }
  }, [size, theme, geom, displayBars, chartType, showGrid, showVolume, smcData, computedOverlays, computedPanes, drawings, pendingPoints, hoverPos, syncedCrosshairTime, symbol, interval, pinePlots, pineSignals, compact]);

  // Pointer & Wheel Handlers
  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 12 : -12;
    setVisibleCount((prev) => Math.max(15, Math.min(Math.max(40, displayBars.length), prev + delta)));
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (selectedTool !== 'cursor') {
      const idx = geom.indexOfX(x);
      const time = displayBars[idx]?.time ?? Math.floor(Date.now() / 1000);
      const price = geom.priceOfY(y);
      const pt: DrawingPoint = { time, price };

      if (SINGLE_CLICK_TOOLS.has(selectedTool)) {
        const text = selectedTool === 'text' ? `Note @ ${formatPrice(price, symbol)}` : undefined;
        onAddDrawing({
          id: `drw_${Date.now()}`,
          symbol,
          type: selectedTool,
          points: [pt],
          color: '#3B82F6',
          lineWidth: 1.5,
          text,
        });
        return;
      }

      const next = [...pendingPoints, pt];
      const needed = THREE_POINT_TOOLS.has(selectedTool) ? 3 : 2;
      if (next.length >= needed) {
        onAddDrawing({
          id: `drw_${Date.now()}`,
          symbol,
          type: selectedTool,
          points: next,
          color: '#3B82F6',
          lineWidth: 1.6,
        });
        setPendingPoints([]);
      } else {
        setPendingPoints(next);
      }
      return;
    }

    dragState.current = { startX: e.clientX, startOffset: rightOffset, moved: false };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setHoverPos({ x, y });

    const hoveredBar = displayBars[geom.indexOfX(x)];
    onCrosshairMove?.(hoveredBar?.time ?? null, geom.priceOfY(y));

    if (dragState.current) {
      const dx = e.clientX - dragState.current.startX;
      if (Math.abs(dx) > 2) dragState.current.moved = true;
      const barShift = Math.round(dx / Math.max(geom.barStep, 2));
      const maxOffset = Math.max(0, displayBars.length - 12);
      setRightOffset(Math.max(0, Math.min(maxOffset, dragState.current.startOffset + barShift)));
    }
  };

  const handlePointerUp = () => {
    dragState.current = null;
  };

  const handlePointerLeave = () => {
    setHoverPos(null);
    onCrosshairMove?.(null, null);
  };

  const hoveredBar = hoverPos ? displayBars[geom.indexOfX(hoverPos.x)] : displayBars[displayBars.length - 1];
  const isUp = hoveredBar ? hoveredBar.close >= hoveredBar.open : true;

  return (
    <div ref={containerRef} className="relative w-full h-full select-none overflow-hidden">
      <canvas
        ref={canvasRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onDoubleClick={() => {
          setRightOffset(0);
          setVisibleCount(compact ? 65 : 110);
        }}
        className={`block w-full h-full touch-none ${selectedTool === 'cursor' ? 'cursor-crosshair' : 'cursor-cell'}`}
      />
      {/* Compact OHLCV Legend Overlay */}
      {hoveredBar && (
        <div className="pointer-events-none absolute top-2 left-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-[#0B0E14]/80 px-1.5 py-0.5 rounded">
          <span className="font-semibold text-slate-900 dark:text-slate-100">{symbol}</span>
          <span className="text-slate-400">·</span>
          <span>{interval}</span>
          <span>O <span className={isUp ? 'text-[#089981] dark:text-[#0ECB81]' : 'text-[#F23645] dark:text-[#F6465D]'}>{formatPrice(hoveredBar.open, symbol)}</span></span>
          <span>H <span className={isUp ? 'text-[#089981] dark:text-[#0ECB81]' : 'text-[#F23645] dark:text-[#F6465D]'}>{formatPrice(hoveredBar.high, symbol)}</span></span>
          <span>L <span className={isUp ? 'text-[#089981] dark:text-[#0ECB81]' : 'text-[#F23645] dark:text-[#F6465D]'}>{formatPrice(hoveredBar.low, symbol)}</span></span>
          <span>C <span className={isUp ? 'text-[#089981] dark:text-[#0ECB81]' : 'text-[#F23645] dark:text-[#F6465D]'}>{formatPrice(hoveredBar.close, symbol)}</span></span>
          {!compact && <span className="text-slate-500 dark:text-slate-400">V {formatCompact(hoveredBar.volume)}</span>}
        </div>
      )}
      {pendingPoints.length > 0 && (
        <div className="pointer-events-none absolute bottom-8 left-3 bg-[#2962FF] text-white text-[11px] px-2.5 py-1 rounded">
          {selectedTool} — точка {pendingPoints.length + 1} / {THREE_POINT_TOOLS.has(selectedTool) ? 3 : 2}
        </div>
      )}
    </div>
  );
};
