import React, { useRef, useState } from 'react';
import { Play, Upload, Download, Save, CheckCircle2, AlertTriangle, Plus } from 'lucide-react';
import type { Language, PinePlotOutput, PineScriptItem, PineSignalOutput } from '../types/trading';
import {
  DEFAULT_PINE_SCRIPTS,
  executePineScript,
  PINE_SUPPORTED_FUNCTIONS,
  PINE_UNSUPPORTED_FUNCTIONS,
  type PineExecutionResult,
} from '../lib/pineEngine';
import { fetchKlines, loadStored, saveStored } from '../lib/api';
import { downloadTextFile } from '../lib/blueprintExports';

interface PineEditorViewProps {
  lang: Language;
  symbol: string;
  onApplyToChart: (plots: PinePlotOutput[], signals: PineSignalOutput[]) => void;
}

export const PineEditorView: React.FC<PineEditorViewProps> = ({ lang, symbol, onApplyToChart }) => {
  const [scripts, setScripts] = useState<PineScriptItem[]>(() =>
    loadStored<PineScriptItem[]>('utip_pine_scripts', DEFAULT_PINE_SCRIPTS)
  );
  const [selectedId, setSelectedId] = useState<string>(scripts[0]?.id || DEFAULT_PINE_SCRIPTS[0].id);
  const [code, setCode] = useState<string>(scripts[0]?.code || DEFAULT_PINE_SCRIPTS[0].code);
  const [paramOverrides, setParamOverrides] = useState<Record<string, number>>({});
  const [result, setResult] = useState<PineExecutionResult | null>(null);
  const [running, setRunning] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const selectedScript = scripts.find((s) => s.id === selectedId) || scripts[0];

  const handleSelect = (item: PineScriptItem) => {
    setSelectedId(item.id);
    setCode(item.code);
    setParamOverrides({});
    setResult(null);
  };

  const handleSave = () => {
    const updated = scripts.map((s) =>
      s.id === selectedId
        ? {
            ...s,
            code,
            version: s.version + 1,
            updatedAt: Date.now(),
            history: [{ version: s.version, savedAt: s.updatedAt, code: s.code }, ...s.history].slice(0, 8),
          }
        : s
    );
    setScripts(updated);
    saveStored('utip_pine_scripts', updated);
    setStatusMsg(lang === 'ru' ? 'Версия сохранена' : 'Version saved');
    setTimeout(() => setStatusMsg(''), 2000);
  };

  const handleNew = () => {
    const next: PineScriptItem = {
      id: `pine_${Date.now()}`,
      name: `Custom Indicator ${scripts.length + 1}`,
      version: 1,
      enabledOnChart: false,
      updatedAt: Date.now(),
      history: [],
      code: `//@version=5\nindicator("Custom SMA", overlay=true)\nlen = input.int(20, "Period")\ns = ta.sma(close, len)\nplot(s, title="SMA", color=#2962FF)`,
    };
    const nextList = [next, ...scripts];
    setScripts(nextList);
    saveStored('utip_pine_scripts', nextList);
    handleSelect(next);
  };

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      const item: PineScriptItem = {
        id: `pine_${Date.now()}`,
        name: file.name,
        version: 1,
        code: content,
        updatedAt: Date.now(),
        history: [],
        enabledOnChart: false,
      };
      const nextList = [item, ...scripts];
      setScripts(nextList);
      saveStored('utip_pine_scripts', nextList);
      handleSelect(item);
    };
    reader.readAsText(file);
  };

  const handleRun = async () => {
    setRunning(true);
    setStatusMsg('');
    try {
      const k = await fetchKlines(symbol, '1h', 240);
      const exec = executePineScript(code, k.bars, paramOverrides);
      setResult(exec);
      onApplyToChart(exec.plots, exec.signals);
      setStatusMsg(
        lang === 'ru'
          ? `Выполнено на ${symbol} (${exec.executionMs} мс) — добавлено на график`
          : `Executed on ${symbol} (${exec.executionMs} ms) — applied to chart`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Execution failed');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="h-full flex flex-col lg:flex-row min-h-0">
      {/* Left script library */}
      <aside className="lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] flex flex-col">
        <div className="p-3 border-b border-slate-200 dark:border-[#1F2633] flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">Pine Script v5 / v6</span>
          <button onClick={handleNew} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-[#171D2A] text-slate-500">
            <Plus className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-[#1F2633]/60">
          {scripts.map((s) => (
            <button
              key={s.id}
              onClick={() => handleSelect(s)}
              className={`w-full text-left px-3 py-2.5 text-xs transition-colors ${
                s.id === selectedId
                  ? 'bg-[#2962FF]/12 text-[#2962FF] font-medium'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#171D2A]'
              }`}
            >
              <div className="truncate">{s.name}</div>
              <div className="text-[10px] text-slate-500 font-mono">v{s.version}</div>
            </button>
          ))}
        </div>
        <div className="p-3 border-t border-slate-200 dark:border-[#1F2633] space-y-1.5">
          <input ref={fileRef} type="file" accept=".pine,.txt" onChange={handleUpload} className="hidden" />
          <button
            onClick={() => fileRef.current?.click()}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 text-xs rounded border border-slate-200 dark:border-[#1F2633] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#171D2A]"
          >
            <Upload className="w-3.5 h-3.5" />
            {lang === 'ru' ? 'Загрузить .pine' : 'Upload .pine'}
          </button>
        </div>
      </aside>

      {/* Center Editor */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-slate-900 dark:text-slate-100">{selectedScript?.name}</span>
            <span className="text-slate-500 font-mono">· {symbol} 1h</span>
            {statusMsg && <span className="text-[#089981] dark:text-[#0ECB81]">{statusMsg}</span>}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={handleSave}
              className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-[#1F2633] hover:bg-slate-100 dark:hover:bg-[#171D2A]"
            >
              <Save className="w-3.5 h-3.5" />
              {lang === 'ru' ? 'Сохранить' : 'Save'}
            </button>
            <button
              onClick={() => downloadTextFile(`${selectedScript?.name.replace(/\s+/g, '_') || 'script'}.pine`, code)}
              className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-[#1F2633] hover:bg-slate-100 dark:hover:bg-[#171D2A]"
            >
              <Download className="w-3.5 h-3.5" />
              .pine
            </button>
            <button
              onClick={handleRun}
              disabled={running}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-[#2962FF] text-white hover:bg-[#1e53e5] disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              {running ? '...' : lang === 'ru' ? 'Запустить на графике' : 'Run on Chart'}
            </button>
          </div>
        </div>

        <textarea
          value={code}
          onChange={(e) => setCode(e.target.value)}
          spellCheck={false}
          className="flex-1 w-full p-4 font-mono text-xs leading-relaxed bg-[#0B0E14] text-[#E2E8F0] focus:outline-none resize-none"
        />

        {/* Diagnostics output */}
        <div className="h-44 border-t border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] overflow-y-auto p-3 text-xs space-y-1.5">
          <div className="font-semibold text-slate-800 dark:text-slate-200">
            {lang === 'ru' ? 'Консоль проверки и результатов' : 'Validation & Execution Output'}
          </div>
          {!result && (
            <p className="text-slate-500">
              {lang === 'ru'
                ? 'Нажмите «Запустить на графике», чтобы выполнить Pine-совместимый движок на реальных свечах.'
                : 'Click "Run on Chart" to evaluate using the local Pine-compatible execution engine.'}
            </p>
          )}
          {result && (
            <>
              <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300">
                {result.name} ({result.version}) · {result.plots.length} plots · {result.signals.length} signals · {result.executionMs} ms
              </div>
              {result.diagnostics.map((d, idx) => (
                <div key={idx} className="flex items-start gap-2 text-[11px] font-mono">
                  {d.severity === 'error' || d.severity === 'warning' ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B] shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#38BDF8] shrink-0 mt-0.5" />
                  )}
                  <span className="text-slate-600 dark:text-slate-300">
                    L{d.line}: {d.message}
                  </span>
                </div>
              ))}
            </>
          )}
        </div>
      </div>

      {/* Right compatibility + inputs */}
      <aside className="lg:w-72 shrink-0 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] overflow-y-auto p-4 space-y-5 text-xs">
        {result && result.inputs.length > 0 && (
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-slate-100 mb-2">
              {lang === 'ru' ? 'Параметры input()' : 'Script Inputs'}
            </h3>
            <div className="space-y-2">
              {result.inputs.map((inp) => (
                <label key={inp.varName} className="flex items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-400 truncate">{inp.title}</span>
                  <input
                    type="number"
                    value={paramOverrides[inp.varName] ?? inp.defaultValue}
                    onChange={(e) => setParamOverrides((prev) => ({ ...prev, [inp.varName]: Number(e.target.value) }))}
                    className="w-20 px-2 py-1 text-right font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]"
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        <div>
          <h3 className="font-semibold text-slate-900 dark:text-slate-100 mb-2">
            {lang === 'ru' ? 'Поддерживаемые функции' : 'Supported Subset'}
          </h3>
          <div className="flex flex-wrap gap-1 font-mono text-[10px] text-[#089981] dark:text-[#0ECB81]">
            {PINE_SUPPORTED_FUNCTIONS.map((f) => (
              <span key={f} className="after:content-['·'] after:ml-1 after:text-slate-500 last:after:content-none">
                {f}
              </span>
            ))}
          </div>
        </div>

        <div>
          <h3 className="font-semibold text-slate-900 dark:text-slate-100 mb-1.5">
            {lang === 'ru' ? 'Ограничения совместимости' : 'Unsupported / Limitations'}
          </h3>
          <p className="text-[11px] text-slate-500 mb-2">
            {lang === 'ru'
              ? 'Собственный движок UTIP не заявляет 100% совместимость с закрытым компилятором TradingView:'
              : 'UTIP does not claim 100% compatibility with proprietary TradingView runtime:'}
          </p>
          <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400 font-mono">
            {PINE_UNSUPPORTED_FUNCTIONS.map((u) => (
              <li key={u}>— {u}</li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
};
