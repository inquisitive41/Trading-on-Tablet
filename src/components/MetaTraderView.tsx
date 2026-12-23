import React, { useRef, useState } from 'react';
import { Upload, Trash2, Link2, ShieldAlert } from 'lucide-react';
import type { Language, MT5Artifact } from '../types/trading';
import { loadStored, saveStored, testCustomConnector } from '../lib/api';

const DEFAULT_ARTIFACTS: MT5Artifact[] = [
  {
    id: 'mt_1',
    fileName: 'UTIP_Breakout_EA.mq5',
    extension: '.mq5',
    kind: 'EA',
    sizeBytes: 14820,
    version: '1.2.0',
    notes: 'ATR breakout Expert Advisor template for MT5 Terminal Bridge',
    uploadedAt: Date.now() - 86400000 * 3,
    codePreview: `// MQL5 Expert Advisor Template (Execute via official MT5 Terminal Bridge)\n#property strict\ninput double Lots = 0.10;\ninput int StopLossPts = 250;\ninput int TakeProfitPts = 500;`,
  },
];

export const MetaTraderView: React.FC<{ lang: Language }> = ({ lang }) => {
  const [artifacts, setArtifacts] = useState<MT5Artifact[]>(() =>
    loadStored<MT5Artifact[]>('utip_mt5_artifacts', DEFAULT_ARTIFACTS)
  );
  const [bridgeUrl, setBridgeUrl] = useState('');
  const [bridgeStatus, setBridgeStatus] = useState<string>('');
  const [testing, setTesting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const extMatch = file.name.toLowerCase().match(/\.(mq4|mq5|ex4|ex5)$/);
    if (!extMatch) return;
    const ext = `.${extMatch[1]}` as MT5Artifact['extension'];
    const isBinary = ext === '.ex4' || ext === '.ex5';

    const saveItem = (preview?: string) => {
      const next: MT5Artifact = {
        id: `mt_${Date.now()}`,
        fileName: file.name,
        extension: ext,
        kind: file.name.toLowerCase().includes('ind') ? 'Indicator' : 'EA',
        sizeBytes: file.size,
        version: '1.0.0',
        notes: isBinary
          ? 'Compiled binary — requires official MetaTrader terminal bridge (not executed locally on Android/Web).'
          : 'MQL source artifact stored in repository.',
        uploadedAt: Date.now(),
        codePreview: preview,
      };
      const list = [next, ...artifacts];
      setArtifacts(list);
      saveStored('utip_mt5_artifacts', list);
    };

    if (isBinary) {
      saveItem(undefined);
    } else {
      const reader = new FileReader();
      reader.onload = () => saveItem(String(reader.result || '').slice(0, 600));
      reader.readAsText(file);
    }
  };

  const handleTestBridge = async () => {
    if (!bridgeUrl.trim()) return;
    setTesting(true);
    setBridgeStatus('');
    try {
      const res = await testCustomConnector(bridgeUrl.trim());
      setBridgeStatus(
        res.ok
          ? `Connected: HTTP ${res.status} (${res.latencyMs} ms)`
          : `Unreachable: ${res.error || `HTTP ${res.status}`}`
      );
    } catch {
      setBridgeStatus('Bridge validation failed');
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="p-4 lg:p-6 space-y-5 overflow-y-auto h-full">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            MetaTrader 4 / 5 API Bridge
          </h1>
          <p className="text-xs text-slate-500">
            {lang === 'ru'
              ? 'Репозиторий .mq4 / .mq5 / .ex4 / .ex5 и подключение к официальному терминалу MT5 через защищённый Bridge.'
              : 'Artifact repository for .mq4 / .mq5 / .ex4 / .ex5 and secure bridge configuration to official MT5 terminals.'}
          </p>
        </div>
        <div>
          <input ref={fileRef} type="file" accept=".mq4,.mq5,.ex4,.ex5" onChange={handleUpload} className="hidden" />
          <button
            onClick={() => fileRef.current?.click()}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded bg-[#2962FF] text-white hover:bg-[#1e53e5]"
          >
            <Upload className="w-3.5 h-3.5" />
            {lang === 'ru' ? 'Загрузить файл MT4/MT5' : 'Upload MT4/MT5 File'}
          </button>
        </div>
      </div>

      {/* Compliance note */}
      <div className="flex items-start gap-2.5 p-3.5 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] text-xs text-slate-600 dark:text-slate-300">
        <ShieldAlert className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
        <p>
          {lang === 'ru'
            ? 'Исполнение скомпилированных файлов EX4 и EX5 выполняется исключительно в официальном терминале MetaTrader на удалённом сервере или рабочей станции через API Bridge. Декомпиляция и прямой запуск бинарников на Android/Web не производятся.'
            : 'Compiled EX4 and EX5 binaries execute strictly inside an official MetaTrader terminal via the secured API Bridge. No binary decompilation or direct execution runs in the client.'}
        </p>
      </div>

      {/* Bridge connection */}
      <div className="p-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <Link2 className="w-4 h-4 text-[#2962FF]" />
          {lang === 'ru' ? 'Подключение к MT5 Terminal Bridge' : 'Connect MT5 Terminal Bridge'}
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={bridgeUrl}
            onChange={(e) => setBridgeUrl(e.target.value)}
            placeholder="https://mt5-bridge.your-domain.com/health"
            className="flex-1 px-3 py-2 text-xs font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#2962FF]"
          />
          <button
            onClick={handleTestBridge}
            disabled={testing}
            className="px-4 py-2 text-xs font-medium rounded border border-slate-200 dark:border-[#1F2633] hover:bg-slate-100 dark:hover:bg-[#171D2A] whitespace-nowrap"
          >
            {testing ? '...' : lang === 'ru' ? 'Проверить соединение' : 'Test Bridge'}
          </button>
        </div>
        {bridgeStatus && <div className="text-xs font-mono text-slate-500">{bridgeStatus}</div>}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-[#1F2633]/60 text-xs">
          <div>
            <div className="text-slate-500 text-[11px]">Equity</div>
            <div className="font-mono text-slate-400 mt-0.5">— ({lang === 'ru' ? 'нет связи' : 'offline'})</div>
          </div>
          <div>
            <div className="text-slate-500 text-[11px]">Balance</div>
            <div className="font-mono text-slate-400 mt-0.5">—</div>
          </div>
          <div>
            <div className="text-slate-500 text-[11px]">{lang === 'ru' ? 'Открытые позиции' : 'Open Positions'}</div>
            <div className="font-mono text-slate-400 mt-0.5">0</div>
          </div>
          <div>
            <div className="text-slate-500 text-[11px]">{lang === 'ru' ? 'Аккаунты MT5' : 'MT5 Accounts'}</div>
            <div className="font-mono text-slate-400 mt-0.5">0</div>
          </div>
        </div>
      </div>

      {/* Stored artifacts table */}
      <div className="rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-[#1F2633] text-xs font-semibold text-slate-900 dark:text-slate-100">
          {lang === 'ru' ? 'Хранилище советников и индикаторов' : 'Stored Expert Advisors & Indicators'} ({artifacts.length})
        </div>
        <div className="divide-y divide-slate-100 dark:divide-[#1F2633]/60">
          {artifacts.map((a) => (
            <div key={a.id} className="p-4 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {a.fileName}{' '}
                    <span className="font-normal text-slate-500">
                      · {a.kind} · v{a.version} · {(a.sizeBytes / 1024).toFixed(1)} KB
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{a.notes}</div>
                </div>
                <button
                  onClick={() => {
                    const next = artifacts.filter((x) => x.id !== a.id);
                    setArtifacts(next);
                    saveStored('utip_mt5_artifacts', next);
                  }}
                  className="p-1.5 text-slate-400 hover:text-[#F6465D]"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              {a.codePreview && (
                <pre className="p-2.5 rounded bg-[#0B0E14] text-[#94A3B8] text-[10px] font-mono overflow-x-auto">
                  {a.codePreview}
                </pre>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
