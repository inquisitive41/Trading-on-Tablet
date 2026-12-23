import React, { useRef, useState } from 'react';
import { Play, Upload, Download, Shield } from 'lucide-react';
import type { Language, PythonScriptItem } from '../types/trading';
import { fetchKlines, loadStored, saveStored } from '../lib/api';
import { runBacktest } from '../lib/backtester';
import { DOCKER_COMPOSE_YML, downloadTextFile, FASTAPI_BACKEND_SPEC } from '../lib/blueprintExports';

const DEFAULT_PYTHON_SCRIPTS: PythonScriptItem[] = [
  {
    id: 'py_ema',
    name: 'ema_crossover_bot.py',
    strategyType: 'ema_cross',
    params: { fast: 12, slow: 26 },
    updatedAt: Date.now(),
    code: `import pandas as pd
import numpy as np

class EmaCrossoverStrategy:
    """UTIP Sandboxed Python Strategy Template"""
    def __init__(self, fast=12, slow=26):
        self.fast = fast
        self.slow = slow

    def generate_signals(self, df: pd.DataFrame) -> pd.Series:
        ema_fast = df["close"].ewm(span=self.fast, adjust=False).mean()
        ema_slow = df["close"].ewm(span=self.slow, adjust=False).mean()
        signal = np.where(ema_fast > ema_slow, 1, -1)
        return pd.Series(signal, index=df.index)
`,
  },
  {
    id: 'py_zscore',
    name: 'zscore_stat_arb.py',
    strategyType: 'zscore_mean_rev',
    params: { window: 24, entryZ: 1.8 },
    updatedAt: Date.now(),
    code: `import pandas as pd

def zscore_mean_reversion(df: pd.DataFrame, window=24, entry_z=1.8):
    mean = df["close"].rolling(window).mean()
    std = df["close"].rolling(window).std()
    z = (df["close"] - mean) / std
    return z.apply(lambda v: 1 if v <= -entry_z else (-1 if v >= entry_z else 0))
`,
  },
  {
    id: 'py_ml',
    name: 'ml_volatility_regime.py',
    strategyType: 'bb_squeeze',
    params: { window: 20, mult: 2.0 },
    updatedAt: Date.now(),
    code: `import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier

def build_features(df: pd.DataFrame):
    df["ret"] = df["close"].pct_change()
    df["vol_20"] = df["ret"].rolling(20).std() * np.sqrt(365)
    df["rsi_proxy"] = df["ret"].rolling(14).apply(lambda x: (x > 0).mean())
    return df.dropna()
`,
  },
];

const SUPPORTED_LIBS = [
  { name: 'NumPy', license: 'BSD-3', role: 'Vectorized arrays & linear algebra' },
  { name: 'Pandas', license: 'BSD-3', role: 'OHLCV DataFrames & resampling' },
  { name: 'SciPy', license: 'BSD-3', role: 'Optimization & statistics' },
  { name: 'TA-Lib', license: 'BSD', role: '150+ C-accelerated indicators' },
  { name: 'Backtrader', license: 'GPL-3', role: 'Event-driven backtesting' },
  { name: 'VectorBT', license: 'Apache-2.0', role: 'Fast vectorized parameter sweeps' },
  { name: 'Zipline-reloaded', license: 'Apache-2.0', role: 'Institutional equity pipelines' },
  { name: 'Scikit-learn', license: 'BSD-3', role: 'ML regime & feature models' },
  { name: 'PyTorch', license: 'BSD-3', role: 'Deep learning sequence forecasting' },
  { name: 'TensorFlow', license: 'Apache-2.0', role: 'Neural network training' },
];

export const PythonIdeView: React.FC<{ lang: Language; symbol: string }> = ({ lang, symbol }) => {
  const [scripts, setScripts] = useState<PythonScriptItem[]>(() =>
    loadStored<PythonScriptItem[]>('utip_py_scripts', DEFAULT_PYTHON_SCRIPTS)
  );
  const [selectedId, setSelectedId] = useState(scripts[0]?.id || 'py_ema');
  const current = scripts.find((s) => s.id === selectedId) || scripts[0];
  const [code, setCode] = useState(current.code);
  const [output, setOutput] = useState<string>('');
  const [running, setRunning] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const item: PythonScriptItem = {
        id: `py_${Date.now()}`,
        name: file.name,
        strategyType: 'ema_cross',
        params: { fast: 12, slow: 26 },
        code: String(reader.result || ''),
        updatedAt: Date.now(),
      };
      const next = [item, ...scripts];
      setScripts(next);
      saveStored('utip_py_scripts', next);
      setSelectedId(item.id);
      setCode(item.code);
    };
    reader.readAsText(file);
  };

  const handleSimulate = async () => {
    setRunning(true);
    setOutput(lang === 'ru' ? `Загрузка исторических свечей ${symbol} (1h)...` : `Fetching ${symbol} (1h) OHLCV...`);
    try {
      const k = await fetchKlines(symbol, '1h', 250);
      const res = runBacktest(k.bars, {
        symbol,
        interval: '1h',
        strategyId: current.strategyType,
        initialCapital: 10000,
        positionSizePct: 50,
        commissionPct: 0.06,
        spreadBps: 2,
        slippageBps: 3,
        stopLossPct: 2,
        takeProfitPct: 4,
        trailingStopPct: 0,
        paramA: current.params.fast || current.params.window || 12,
        paramB: current.params.slow || Math.round((current.params.entryZ || 2) * 10) || 26,
        paramC: 0,
      });
      const m = res.metrics;
      setOutput(
        [
          `UTIP Strategy Evaluator (live ${k.source} data: ${k.bars.length} bars of ${symbol} 1h)`,
          `Strategy template : ${current.name} -> mapped kernel [${current.strategyType}]`,
          `Initial Capital   : $10,000.00`,
          `Final Equity      : $${m.finalEquity.toFixed(2)} (${m.netProfitPct >= 0 ? '+' : ''}${m.netProfitPct.toFixed(2)}%)`,
          `Trades            : ${m.totalTrades} | Win Rate: ${m.winRate.toFixed(1)}% | Profit Factor: ${m.profitFactor.toFixed(2)}`,
          `Max Drawdown      : ${m.maxDrawdownPct.toFixed(2)}% | Sharpe: ${m.sharpeRatio.toFixed(2)} | Sortino: ${m.sortinoRatio.toFixed(2)}`,
          ``,
          `Note: Arbitrary CPython execution runs strictly inside the isolated Docker worker`,
          `(network_mode: none, 512MB RAM, 1.0 CPU, read_only FS) when deployed with backend.`,
        ].join('\n')
      );
    } catch (err) {
      setOutput(`Error: ${err instanceof Error ? err.message : 'Simulation failed'}`);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="h-full flex flex-col lg:flex-row min-h-0">
      <aside className="lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] flex flex-col">
        <div className="p-3 border-b border-slate-200 dark:border-[#1F2633] text-xs font-semibold text-slate-900 dark:text-slate-100">
          Python Trading IDE
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-[#1F2633]/60">
          {scripts.map((s) => (
            <button
              key={s.id}
              onClick={() => {
                setSelectedId(s.id);
                setCode(s.code);
              }}
              className={`w-full text-left px-3 py-2.5 text-xs font-mono ${
                s.id === selectedId
                  ? 'bg-[#2962FF]/12 text-[#2962FF] font-semibold'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#171D2A]'
              }`}
            >
              {s.name}
            </button>
          ))}
        </div>
        <div className="p-3 border-t border-slate-200 dark:border-[#1F2633] space-y-1.5">
          <input ref={fileRef} type="file" accept=".py" onChange={handleUpload} className="hidden" />
          <button
            onClick={() => fileRef.current?.click()}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 text-xs rounded border border-slate-200 dark:border-[#1F2633] hover:bg-slate-50 dark:hover:bg-[#171D2A]"
          >
            <Upload className="w-3.5 h-3.5" />
            {lang === 'ru' ? 'Загрузить .py' : 'Upload .py'}
          </button>
          <button
            onClick={() => downloadTextFile('docker-compose.yml', DOCKER_COMPOSE_YML)}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 text-[11px] rounded border border-slate-200 dark:border-[#1F2633] text-slate-500 hover:text-slate-900 dark:hover:text-slate-200"
          >
            <Download className="w-3 h-3" />
            Docker Sandbox Spec
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]">
          <span className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100">{current.name} · {symbol}</span>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => downloadTextFile(current.name, code)}
              className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-[#1F2633]"
            >
              <Download className="w-3.5 h-3.5" />
              .py
            </button>
            <button
              onClick={() => downloadTextFile('utip_fastapi_worker.py', FASTAPI_BACKEND_SPEC)}
              className="px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-[#1F2633]"
            >
              FastAPI
            </button>
            <button
              onClick={handleSimulate}
              disabled={running}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-[#2962FF] text-white hover:bg-[#1e53e5]"
            >
              <Play className="w-3.5 h-3.5" />
              {lang === 'ru' ? 'Тестировать на данных' : 'Run Strategy Test'}
            </button>
          </div>
        </div>
        <textarea
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            const next = scripts.map((s) => (s.id === selectedId ? { ...s, code: e.target.value } : s));
            setScripts(next);
            saveStored('utip_py_scripts', next);
          }}
          spellCheck={false}
          className="flex-1 w-full p-4 font-mono text-xs leading-relaxed bg-[#0B0E14] text-[#E2E8F0] focus:outline-none resize-none"
        />
        <pre className="h-44 border-t border-slate-200 dark:border-[#1F2633] bg-[#0d111a] text-[#CBD5E1] p-3 text-[11px] font-mono overflow-auto">
          {output || (lang === 'ru' ? 'Готово к запуску стратегии на живых OHLCV данных...' : 'Ready to evaluate strategy on live OHLCV bars...')}
        </pre>
      </div>

      <aside className="lg:w-72 shrink-0 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] overflow-y-auto p-4 space-y-4 text-xs">
        <div className="p-3 rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14] space-y-1.5">
          <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
            <Shield className="w-3.5 h-3.5 text-[#0ECB81]" />
            {lang === 'ru' ? 'Политика песочницы' : 'Sandbox Isolation'}
          </div>
          <p className="text-[11px] text-slate-500">
            {lang === 'ru'
              ? 'Изоляция каждого процесса · 512 МБ RAM · 1 CPU · Таймаут 10 с · Запрет прямой сети.'
              : 'Per-process container · 512 MB RAM · 1 CPU · 10s timeout · Outbound network disabled.'}
          </p>
        </div>

        <div>
          <h3 className="font-semibold text-slate-900 dark:text-slate-100 mb-2">
            {lang === 'ru' ? 'Библиотеки (Open Source)' : 'Supported Libraries'}
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-[#1F2633]/60">
            {SUPPORTED_LIBS.map((lib) => (
              <div key={lib.name} className="py-1.5">
                <div className="flex justify-between font-mono text-[11px]">
                  <span className="text-slate-900 dark:text-slate-100">{lib.name}</span>
                  <span className="text-slate-400">{lib.license}</span>
                </div>
                <div className="text-[10px] text-slate-500">{lib.role}</div>
              </div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
};
