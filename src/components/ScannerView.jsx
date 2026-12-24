import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  Square,
  Upload,
  AlertCircle,
  Loader2,
  AudioLines,
  Activity,
  FileAudio,
  Cpu,
  Download,
  Lock,
  CheckCircle2,
} from 'lucide-react';
import LiveVisualizer from './LiveVisualizer.jsx';
import ResultView from './ResultView.jsx';
import { startRealtimeCapture, analyzeAudioFile } from '../audio/voiceAnalyzer.js';
import { isEmotionModelLoaded, isEmotionModelCached, loadEmotionModel } from '../audio/emotionModel.js';
import { api } from '../api.js';

function formatTimer(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function ScannerView({ onSaved }) {
  const [mode, setMode] = useState('record'); // 'record' | 'upload'
  const [title, setTitle] = useState('');
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [analyser, setAnalyser] = useState(null);
  const [neuralStatus, setNeuralStatus] = useState(isEmotionModelLoaded() ? 'ready' : 'idle'); // 'idle' | 'loading' | 'ready' | 'error'
  const [progressInfo, setProgressInfo] = useState(null);
  const [telemetry, setTelemetry] = useState({
    energy: 0,
    pitch: 0,
    tension: 16,
  });

  const sessionRef = useRef(null);
  const timerRef = useRef(null);
  const fileInputRef = useRef(null);

  const modelReady = neuralStatus === 'ready';

  useEffect(() => {
    let active = true;
    if (!isEmotionModelLoaded()) {
      (async () => {
        const cached = await isEmotionModelCached();
        if (!active || !cached) return;
        // Silently warm up from browser Cache API — no re-download!
        setNeuralStatus('loading');
        setProgressInfo({ stage: 'loading', progress: 100, text: 'Carregando modelo do cache local...' });
        try {
          await loadEmotionModel();
          if (active) {
            setNeuralStatus('ready');
            setProgressInfo(null);
          }
        } catch {
          if (active) {
            setNeuralStatus('idle');
            setProgressInfo(null);
          }
        }
      })();
    }

    return () => {
      active = false;
      if (timerRef.current) clearInterval(timerRef.current);
      if (sessionRef.current) {
        sessionRef.current.stop().catch(() => {});
        sessionRef.current = null;
      }
    };
  }, []);

  async function handleDownloadModel() {
    if (neuralStatus === 'loading' || neuralStatus === 'ready') return;
    setError('');
    setNeuralStatus('loading');
    setProgressInfo({ stage: 'downloading', progress: 4, text: 'Iniciando download do modelo neural...' });
    try {
      await loadEmotionModel((info) => setProgressInfo(info));
      setNeuralStatus('ready');
      setProgressInfo(null);
    } catch (err) {
      setNeuralStatus('error');
      setProgressInfo(null);
      setError(err?.message || 'Não foi possível baixar o modelo neural. Verifique sua conexão e tente novamente.');
    }
  }

  async function saveAnalysis(report, fallbackTitle) {
    const cleanTitle = title.trim() || fallbackTitle;
    const savedRes = await api.createAnalysis({
      ...report,
      title: cleanTitle,
    });
    const finalReport = savedRes.analysis;
    setResult(finalReport);
    setTitle('');
    if (onSaved) onSaved(finalReport);
  }

  async function handleStartRecording() {
    if (!modelReady) {
      setError('Baixe o modelo neural IA primeiro para liberar a gravação.');
      return;
    }

    setError('');
    setResult(null);
    setSeconds(0);
    setTelemetry({ energy: 0, pitch: 0, tension: 16 });

    try {
      const session = await startRealtimeCapture((live) => {
        setTelemetry({
          energy: live.energy,
          pitch: live.pitch,
          tension: live.tension,
        });
      });
      sessionRef.current = session;
      setAnalyser(session.analyser);
      setRecording(true);

      timerRef.current = setInterval(() => {
        setSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      setError(err.message || 'Não foi possível acessar o microfone.');
    }
  }

  async function handleStopRecording() {
    if (!sessionRef.current) return;
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    setRecording(false);
    setProcessing(true);
    setProgressInfo(null);
    setAnalyser(null);

    const activeSession = sessionRef.current;
    sessionRef.current = null;

    try {
      const report = await activeSession.stop({
        onProgress: (info) => setProgressInfo(info),
      });
      const timestampLabel = `Gravação ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
      await saveAnalysis(report, timestampLabel);
    } catch (err) {
      setError(err.message || 'Erro ao analisar o áudio na rede neural.');
    } finally {
      setProcessing(false);
      setProgressInfo(null);
    }
  }

  async function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file) return;

    if (!modelReady) {
      setError('Baixe o modelo neural IA primeiro para analisar arquivos de áudio.');
      return;
    }

    setError('');
    setResult(null);
    setProcessing(true);
    setProgressInfo(null);

    try {
      const report = await analyzeAudioFile(file, {
        onProgress: (info) => setProgressInfo(info),
      });
      const baseName = file.name.replace(/\.[^/.]+$/, '').slice(0, 60) || 'Áudio do WhatsApp';
      await saveAnalysis(report, baseName);
    } catch (err) {
      setError(err.message || 'Falha ao processar o arquivo de áudio na rede neural.');
    } finally {
      setProcessing(false);
      setProgressInfo(null);
    }
  }

  if (result) {
    return (
      <ResultView
        analysis={result}
        onBack={() => setResult(null)}
      />
    );
  }

  const tensionBarColor =
    telemetry.tension >= 70
      ? 'from-amber-500 to-rose-500'
      : telemetry.tension >= 45
        ? 'from-emerald-400 to-amber-400'
        : 'from-cyan-400 to-emerald-400';

  return (
    <div className="space-y-4 pb-6">
      {/* Neural Model Required Banner / CTA */}
      {!modelReady ? (
        <div className="relative rounded-3xl border border-cyan-400/45 bg-gradient-to-br from-cyan-500/15 via-slate-950/90 to-emerald-500/10 p-4 shadow-[0_0_32px_-12px_rgba(0,240,255,0.5)] space-y-3 overflow-hidden">
          <div className="scanline-overlay absolute inset-0 opacity-30" />

          <div className="relative flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-300">
              <Cpu className={`h-5 w-5 ${neuralStatus === 'loading' ? 'animate-spin' : ''}`} />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-sm font-bold text-white">
                {neuralStatus === 'loading'
                  ? 'Baixando Rede Neural SER...'
                  : 'Ative a Inteligência Neural'}
              </h2>
              <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
                Baixe o modelo <strong className="text-cyan-200">Wav2Vec2 SER 7 emoções (~180 MB)</strong> uma única vez para liberar a gravação e análise de áudios. Ele fica salvo no aparelho.
              </p>
            </div>
          </div>

          {neuralStatus === 'loading' ? (
            <div className="relative space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[11px] font-mono-tabular text-cyan-200">
                <span>{progressInfo?.text || 'Carregando modelo...'}</span>
                <span>{progressInfo?.progress ?? 0}%</span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-slate-900 overflow-hidden border border-cyan-500/25">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-200"
                  style={{ width: `${Math.max(4, progressInfo?.progress || 4)}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="relative">
              <span className="pointer-events-none absolute inset-0 rounded-2xl bg-cyan-400/35 animate-pulse-ring" />
              <button
                type="button"
                onClick={handleDownloadModel}
                className="relative z-10 w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 px-4 py-3.5 text-sm font-bold text-slate-950 shadow-[0_8px_28px_-6px_rgba(0,240,255,0.65)] active:scale-[0.98] transition"
              >
                <Download className="h-4.5 w-4.5 animate-bounce" />
                {neuralStatus === 'error' ? 'Tentar Baixar Modelo Novamente' : 'Baixar Modelo Neural IA'}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-200">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>Rede Neural SER Ativa (Wav2Vec2)</span>
          </div>
          <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-mono-tabular uppercase text-emerald-300">
            100% Neural
          </span>
        </div>
      )}

      {/* Mode selector */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-800/90 bg-slate-950/80 p-1">
        <button
          type="button"
          disabled={recording || processing}
          onClick={() => { setMode('record'); setError(''); }}
          className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold transition ${
            mode === 'record'
              ? 'bg-cyan-500/15 text-cyan-200 ring-1 ring-cyan-400/35'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Mic className="h-3.5 w-3.5" />
          Gravar Voz
        </button>
        <button
          type="button"
          disabled={recording || processing}
          onClick={() => { setMode('upload'); setError(''); }}
          className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold transition ${
            mode === 'upload'
              ? 'bg-cyan-500/15 text-cyan-200 ring-1 ring-cyan-400/35'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Upload className="h-3.5 w-3.5" />
          Áudio WhatsApp
        </button>
      </div>

      {/* Optional subject title */}
      <div>
        <input
          type="text"
          maxLength={80}
          disabled={!modelReady || recording || processing}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Identificação opcional (ex: Pergunta 1 — João)"
          className="w-full rounded-2xl border border-slate-800/90 bg-slate-950/70 px-4 py-3 text-sm text-white placeholder-slate-500 outline-none focus:border-cyan-400/60 focus:ring-2 focus:ring-cyan-400/15 transition disabled:opacity-50"
        />
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200 leading-relaxed">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Main console */}
      <div className="panel-forensic rounded-3xl p-4 space-y-4 relative overflow-hidden">
        <div className="scanline-overlay absolute inset-0 opacity-30" />

        <div className="relative space-y-4">
          <LiveVisualizer
            analyser={analyser}
            active={recording}
            tension={telemetry.tension}
          />

          {/* Real-time Tension / Inconsistency Bar */}
          <div className="rounded-2xl border border-slate-800/80 bg-[#05090f] p-3.5 space-y-2">
            <div className="flex items-center justify-between text-[11px] font-mono-tabular">
              <span className="inline-flex items-center gap-1.5 text-slate-300 uppercase tracking-wider">
                <Activity className="h-3.5 w-3.5 text-cyan-400" />
                Nível de Tensão / Inconsistência
              </span>
              <span className="font-bold text-white">{recording ? telemetry.tension : 0}%</span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-800/90 overflow-hidden relative">
              <div
                className={`h-full rounded-full bg-gradient-to-r ${tensionBarColor} transition-all duration-150`}
                style={{ width: `${recording ? telemetry.tension : 0}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-500 pt-0.5">
              <span>PITCH: {recording && telemetry.pitch ? `${telemetry.pitch} Hz` : '-- Hz'}</span>
              <span>ENERGIA: {recording ? `${telemetry.energy}%` : '--'}</span>
              <span>TEMPO: {formatTimer(seconds)}</span>
            </div>
          </div>

          {processing ? (
            <div className="py-7 flex flex-col items-center justify-center text-center gap-3">
              <div className="relative flex h-16 w-16 items-center justify-center rounded-full border border-cyan-400/40 bg-cyan-500/10">
                <Loader2 className="h-7 w-7 text-cyan-300 animate-spin" />
              </div>
              <div className="w-full max-w-xs space-y-1">
                <p className="font-display text-sm font-semibold text-white">
                  {progressInfo?.text || 'Executando Rede Neural SER...'}
                </p>
                <p className="text-xs text-slate-400">
                  Classificando emoção (Wav2Vec2) + marcadores acústicos
                </p>
              </div>
            </div>
          ) : mode === 'record' ? (
            <div className="flex flex-col items-center py-3 gap-3">
              <div className="relative">
                {recording && (
                  <span className="absolute inset-0 rounded-full bg-rose-500/35 animate-pulse-ring" />
                )}
                <button
                  type="button"
                  disabled={!modelReady}
                  onClick={recording ? handleStopRecording : handleStartRecording}
                  className={`relative z-10 flex h-24 w-24 items-center justify-center rounded-full transition shadow-2xl ${
                    !modelReady
                      ? 'bg-slate-800 border border-slate-700 text-slate-500 cursor-not-allowed opacity-70'
                      : recording
                        ? 'bg-gradient-to-br from-rose-500 to-red-600 shadow-rose-600/40 ring-4 ring-rose-400/25 active:scale-95'
                        : 'bg-gradient-to-br from-cyan-400 to-emerald-500 shadow-cyan-500/35 ring-4 ring-cyan-400/20 active:scale-95'
                  }`}
                  aria-label={recording ? 'Parar e analisar gravação' : 'Iniciar gravação de voz'}
                >
                  {!modelReady ? (
                    <Lock className="h-8 w-8" />
                  ) : recording ? (
                    <Square className="h-8 w-8 fill-white text-white" />
                  ) : (
                    <Mic className="h-9 w-9 text-slate-950" />
                  )}
                </button>
              </div>
              <div className="text-center">
                <p className="font-display text-sm font-semibold text-white">
                  {!modelReady
                    ? 'Gravação bloqueada'
                    : recording
                      ? 'Toque para encerrar e analisar'
                      : 'Toque para gravar a voz'}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {!modelReady
                    ? 'Baixe o modelo neural acima para liberar'
                    : recording
                      ? `Capturando em tempo real (${formatTimer(seconds)}) — fale por 5 a 15s`
                      : 'Recomendado: 5 a 15 segundos de fala natural'}
                </p>
              </div>
            </div>
          ) : (
            <div className="py-2">
              <input
                ref={fileInputRef}
                type="file"
                disabled={!modelReady}
                accept="audio/*,.ogg,.opus,.mp3,.m4a,.wav,.webm"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={!modelReady}
                onClick={() => fileInputRef.current?.click()}
                className={`w-full flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-5 py-9 text-center transition ${
                  !modelReady
                    ? 'border-slate-800 bg-slate-950/50 opacity-60 cursor-not-allowed'
                    : 'border-cyan-500/30 bg-cyan-500/5 hover:border-cyan-400/60 hover:bg-cyan-500/10 active:scale-[0.99]'
                }`}
              >
                <div
                  className={`flex h-14 w-14 items-center justify-center rounded-2xl ring-1 ${
                    !modelReady
                      ? 'bg-slate-800 text-slate-500 ring-slate-700'
                      : 'bg-cyan-500/15 text-cyan-300 ring-cyan-400/30'
                  }`}
                >
                  {!modelReady ? <Lock className="h-7 w-7" /> : <FileAudio className="h-7 w-7" />}
                </div>
                <div>
                  <p className="font-display text-sm font-semibold text-white">
                    {!modelReady ? 'Upload bloqueado' : 'Enviar Áudio do WhatsApp ou Arquivo'}
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    {!modelReady
                      ? 'Baixe o modelo neural acima para analisar áudios'
                      : 'Suporta .ogg, .opus, .mp3, .m4a, .wav e .webm'}
                  </p>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Quick tips */}
      <div className="grid grid-cols-3 gap-2.5 text-center">
        {[
          { label: 'Rede Neural', sub: 'Wav2Vec2 SER' },
          { label: 'Micro-Tremor', sub: 'Jitter & F0' },
          { label: 'Cadência', sub: 'Pausas & Energia' },
        ].map((item) => (
          <div key={item.label} className="rounded-2xl border border-slate-800/80 bg-slate-950/50 p-2.5">
            <AudioLines className="h-4 w-4 text-cyan-400/80 mx-auto mb-1" />
            <div className="text-[11px] font-medium text-slate-200">{item.label}</div>
            <div className="text-[10px] font-mono-tabular text-slate-500">{item.sub}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
