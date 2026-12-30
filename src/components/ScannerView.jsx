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
  CheckCircle2,
  MessageSquareText,
  SlidersHorizontal,
  Plus,
  X,
  Trash2,
} from 'lucide-react';
import LiveVisualizer from './LiveVisualizer.jsx';
import ResultView from './ResultView.jsx';
import SessionView from './SessionView.jsx';
import { startRealtimeCapture, analyzeAudioFile } from '../audio/voiceAnalyzer.js';
import { isEmotionModelLoaded, isEmotionModelCached, loadEmotionModel } from '../audio/emotionModel.js';
import { api } from '../api.js';
import { demoStorage } from '../utils/demoStorage.js';

function formatTimer(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function ScannerView({ demoMode = false, storageAdapter = null, onSaved }) {
  const store = storageAdapter || (demoMode ? demoStorage : api);
  const [mode, setMode] = useState('record'); // 'record' | 'upload' | 'session'
  const [title, setTitle] = useState('');
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const [errorKind, setErrorKind] = useState('error'); // 'error' | 'no_speech'
  const [result, setResult] = useState(null);
  const [resultAudioUrl, setResultAudioUrl] = useState(null);
  const [analyser, setAnalyser] = useState(null);
  const [neuralStatus, setNeuralStatus] = useState(isEmotionModelLoaded() ? 'ready' : 'idle');
  const [progressInfo, setProgressInfo] = useState(null);
  const [telemetry, setTelemetry] = useState({
    energy: 0,
    pitch: 0,
    tension: 16,
  });

  // Voice calibration baselines (isolated per user)
  const [baselines, setBaselines] = useState([]);
  const [selectedBaselineId, setSelectedBaselineId] = useState('');
  const [showCalibModal, setShowCalibModal] = useState(false);
  const [calibLabel, setCalibLabel] = useState('');
  const [calibRecording, setCalibRecording] = useState(false);
  const [calibSaving, setCalibSaving] = useState(false);
  const [calibError, setCalibError] = useState('');
  const calibRef = useRef(null);

  const sessionRef = useRef(null);
  const timerRef = useRef(null);
  const fileInputRef = useRef(null);

  const selectedBaseline = baselines.find((b) => String(b.id) === String(selectedBaselineId)) || null;

  function clearResultAudio() {
    setResultAudioUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }

  useEffect(() => {
    let active = true;
    store.listBaselines()
      .then((res) => { if (active) setBaselines(res.baselines || []); })
      .catch(() => {});

    if (!isEmotionModelLoaded()) {
      (async () => {
        const cached = await isEmotionModelCached();
        if (!active || !cached) return;
        setNeuralStatus('loading');
        try {
          await loadEmotionModel();
          if (active) setNeuralStatus('ready');
        } catch {
          if (active) setNeuralStatus('idle');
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
      if (calibRef.current) {
        calibRef.current.stop().catch(() => {});
        calibRef.current = null;
      }
    };
  }, []);

  async function saveAnalysis(report, fallbackTitle, audioBlobOrFile = null) {
    const cleanTitle = title.trim() || fallbackTitle;
    // Strip internal blob before sending JSON to server
    const { _audioBlob, ...cleanReport } = report;
    const savedRes = await store.createAnalysis({
      ...cleanReport,
      title: cleanTitle,
    });
    const finalReport = savedRes.analysis;
    clearResultAudio();
    const playable = audioBlobOrFile || _audioBlob;
    if (playable) {
      setResultAudioUrl(URL.createObjectURL(playable));
    }
    setResult(finalReport);
    setTitle('');
    if (onSaved) onSaved(finalReport);
  }

  async function handleStartRecording() {
    setError('');
    setErrorKind('error');
    setResult(null);
    clearResultAudio();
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
        baseline: selectedBaseline,
        onProgress: (info) => {
          setProgressInfo(info);
          if (info?.stage === 'downloading') setNeuralStatus('loading');
          if (info?.stage === 'ready') setNeuralStatus('ready');
        },
      });
      setNeuralStatus('ready');
      const timestampLabel = `Gravação ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
      await saveAnalysis(report, timestampLabel);
    } catch (err) {
      setErrorKind(err?.code === 'INSUFFICIENT_SPEECH' ? 'no_speech' : 'error');
      setError(err.message || 'Erro ao analisar o áudio na rede neural.');
    } finally {
      setProcessing(false);
      setProgressInfo(null);
    }
  }

  async function processUploadedFile(file) {
    if (!file) return;
    setError('');
    setErrorKind('error');
    setResult(null);
    clearResultAudio();
    setProcessing(true);
    setProgressInfo(null);

    try {
      const report = await analyzeAudioFile(file, {
        baseline: selectedBaseline,
        onProgress: (info) => {
          setProgressInfo(info);
          if (info?.stage === 'downloading') setNeuralStatus('loading');
          if (info?.stage === 'ready') setNeuralStatus('ready');
        },
      });
      setNeuralStatus('ready');
      const baseName = file.name.replace(/\.[^/.]+$/, '').slice(0, 60) || 'Áudio do WhatsApp';
      await saveAnalysis(report, baseName, file);
    } catch (err) {
      setErrorKind(err?.code === 'INSUFFICIENT_SPEECH' ? 'no_speech' : 'error');
      setError(err.message || 'Falha ao processar o arquivo de áudio na rede neural.');
    } finally {
      setProcessing(false);
      setProgressInfo(null);
    }
  }

  async function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    await processUploadedFile(file);
  }

  // Pick up audio shared directly from WhatsApp via Android Web Share Target API
  useEffect(() => {
    if (demoMode || typeof window === 'undefined' || typeof caches === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('shared') !== '1') return;

    // Clean query string immediately so reload doesn't re-run analysis
    params.delete('shared');
    const cleanUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', cleanUrl);

    (async () => {
      try {
        const cache = await caches.open('voxtruth-shared-v1');
        const res = await cache.match('/__shared_audio__');
        if (!res) return;
        const rawName = res.headers.get('X-Shared-Filename') || 'audio-whatsapp.ogg';
        const fileName = decodeURIComponent(rawName);
        const contentType = res.headers.get('Content-Type') || 'audio/ogg';
        const blob = await res.blob();
        // Immediately purge transient cache entry so no audio lingers across accounts
        await cache.delete('/__shared_audio__');
        const sharedFile = new File([blob], fileName, { type: contentType });
        await processUploadedFile(sharedFile);
      } catch {
        // ignore
      }
    })();
  }, []);

  async function handleStartCalibration() {
    if (!calibLabel.trim()) {
      setCalibError('Digite um nome para identificar esta voz (ex: João).');
      return;
    }
    setCalibError('');
    try {
      const cap = await startRealtimeCapture();
      calibRef.current = cap;
      setCalibRecording(true);
    } catch (err) {
      setCalibError(err.message || 'Sem acesso ao microfone.');
    }
  }

  async function handleStopCalibration() {
    if (!calibRef.current) return;
    setCalibRecording(false);
    setCalibSaving(true);
    setCalibError('');
    const cap = calibRef.current;
    calibRef.current = null;

    try {
      const report = await cap.stop();
      const m = report.metrics || {};
      const res = await store.createBaseline({
        label: calibLabel.trim(),
        pitch_mean_hz: m.pitch_mean_hz || 0,
        jitter_pct: m.jitter_pct || 0,
        shimmer_pct: m.shimmer_pct || 0,
        hnr_db: m.hnr_db || 0,
        micro_tremor: m.micro_tremor || 0,
        pause_ratio_pct: m.pause_ratio_pct || 0,
        tension_score: report.tension_score || 0,
      });
      setBaselines((prev) => [res.baseline, ...prev]);
      setSelectedBaselineId(String(res.baseline.id));
      setCalibLabel('');
      setShowCalibModal(false);
    } catch (err) {
      setCalibError(err.message || 'Erro ao calibrar voz.');
    } finally {
      setCalibSaving(false);
    }
  }

  async function handleDeleteBaseline(id) {
    try {
      await store.deleteBaseline(id);
      setBaselines((prev) => prev.filter((b) => b.id !== id));
      if (String(selectedBaselineId) === String(id)) setSelectedBaselineId('');
    } catch {
      // ignore
    }
  }

  if (result) {
    return (
      <ResultView
        analysis={result}
        audioUrl={resultAudioUrl}
        demoMode={demoMode}
        onBack={() => {
          setResult(null);
          clearResultAudio();
        }}
      />
    );
  }

  const tensionBarColor =
    telemetry.tension >= 70
      ? 'from-amber-500 to-rose-500'
      : telemetry.tension >= 45
        ? 'from-emerald-400 to-amber-400'
        : 'from-cyan-400 to-emerald-400';

  const isDownloading = progressInfo?.stage === 'downloading' && typeof progressInfo?.progress === 'number';

  return (
    <div className="space-y-4 pb-6">
      {/* Compact neural engine status pill */}
      {neuralStatus === 'ready' ? (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-200">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>Rede Neural SER Ativa (Wav2Vec2)</span>
          </div>
          <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-mono-tabular uppercase text-emerald-300">
            7 Emoções
          </span>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-cyan-500/25 bg-slate-950/70 px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs font-medium text-cyan-200 min-w-0">
            <Cpu className={`h-4 w-4 text-cyan-400 shrink-0 ${neuralStatus === 'loading' ? 'animate-spin' : ''}`} />
            <span className="truncate">
              {neuralStatus === 'loading'
                ? 'Preparando IA Neural SER...'
                : 'IA Neural Wav2Vec2 SER (ativa ao analisar)'}
            </span>
          </div>
          <span className="shrink-0 rounded-full bg-cyan-500/15 px-2 py-0.5 text-[10px] font-mono-tabular uppercase text-cyan-300">
            Auto
          </span>
        </div>
      )}

      {/* 3-way mode selector */}
      <div
        data-tour="mode-switch"
        className="grid grid-cols-3 gap-1 rounded-2xl border border-slate-800/90 bg-slate-950/80 p-1"
      >
        <button
          type="button"
          disabled={recording || processing}
          onClick={() => { setMode('record'); setError(''); }}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-[11px] font-semibold transition ${
            mode === 'record'
              ? 'bg-cyan-500/15 text-cyan-200 ring-1 ring-cyan-400/35'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Mic className="h-3.5 w-3.5" />
          Gravar
        </button>
        <button
          type="button"
          disabled={recording || processing}
          onClick={() => { setMode('upload'); setError(''); }}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-[11px] font-semibold transition ${
            mode === 'upload'
              ? 'bg-cyan-500/15 text-cyan-200 ring-1 ring-cyan-400/35'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Upload className="h-3.5 w-3.5" />
          WhatsApp
        </button>
        <button
          type="button"
          disabled={recording || processing}
          onClick={() => { setMode('session'); setError(''); }}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-[11px] font-semibold transition ${
            mode === 'session'
              ? 'bg-cyan-500/15 text-cyan-200 ring-1 ring-cyan-400/35'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <MessageSquareText className="h-3.5 w-3.5" />
          Sessão P&amp;R
        </button>
      </div>

      {/* Voice Baseline Calibration Selector */}
      <div
        data-tour="baseline-bar"
        className="flex items-center gap-2 rounded-2xl border border-slate-800/85 bg-slate-950/65 px-3 py-2"
      >
        <SlidersHorizontal className="h-4 w-4 text-cyan-400 shrink-0" />
        <select
          value={selectedBaselineId}
          disabled={recording || processing}
          onChange={(e) => setSelectedBaselineId(e.target.value)}
          className="flex-1 min-w-0 bg-transparent text-xs text-slate-200 outline-none"
        >
          <option value="" className="bg-slate-900">Sem calibração (análise geral)</option>
          {baselines.map((b) => (
            <option key={b.id} value={b.id} className="bg-slate-900">
              Baseline: {b.label} ({Math.round(b.pitch_mean_hz)} Hz)
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={recording || processing}
          onClick={() => { setCalibError(''); setShowCalibModal(true); }}
          className="shrink-0 inline-flex items-center gap-1 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1.5 text-[10px] font-semibold text-cyan-200 active:scale-95"
        >
          <Plus className="h-3 w-3" />
          Calibrar
        </button>
      </div>

      {mode === 'session' ? (
        <SessionView
          demoMode={demoMode}
          storageAdapter={store}
          selectedBaseline={selectedBaseline}
          onSaved={onSaved}
        />
      ) : (
        <>
          {/* Optional subject title */}
          <div>
            <input
              type="text"
              maxLength={80}
              disabled={recording || processing}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Identificação opcional (ex: Pergunta 1 — João)"
              className="w-full rounded-2xl border border-slate-800/90 bg-slate-950/70 px-4 py-3 text-sm text-white placeholder-slate-500 outline-none focus:border-cyan-400/60 focus:ring-2 focus:ring-cyan-400/15 transition disabled:opacity-50"
            />
          </div>

          {error && (
            <div
              className={`flex items-start gap-2.5 rounded-2xl border p-3.5 text-xs leading-relaxed ${
                errorKind === 'no_speech'
                  ? 'border-amber-500/35 bg-amber-500/10 text-amber-100'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
              }`}
            >
              <AlertCircle
                className={`h-4 w-4 shrink-0 mt-0.5 ${
                  errorKind === 'no_speech' ? 'text-amber-400' : 'text-rose-400'
                }`}
              />
              <div>
                {errorKind === 'no_speech' && (
                  <p className="font-semibold text-amber-300 mb-0.5">
                    Fala insuficiente detectada
                  </p>
                )}
                <span>{error}</span>
              </div>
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
                  <div className="w-full max-w-xs space-y-2">
                    <p className="font-display text-sm font-semibold text-white">
                      {progressInfo?.text || 'Executando Rede Neural SER...'}
                    </p>
                    {isDownloading ? (
                      <div className="space-y-1">
                        <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden border border-cyan-500/20">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-200"
                            style={{ width: `${Math.max(4, progressInfo.progress)}%` }}
                          />
                        </div>
                        <p className="text-[10px] text-slate-400">
                          Preparação única da IA no aparelho — próximas análises serão instantâneas
                        </p>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">
                        Classificando emoção (Wav2Vec2) + marcadores acústicos eGeMAPS
                      </p>
                    )}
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
                      onClick={recording ? handleStopRecording : handleStartRecording}
                      className={`relative z-10 flex h-24 w-24 items-center justify-center rounded-full transition shadow-2xl active:scale-95 ${
                        recording
                          ? 'bg-gradient-to-br from-rose-500 to-red-600 shadow-rose-600/40 ring-4 ring-rose-400/25'
                          : 'bg-gradient-to-br from-cyan-400 to-emerald-500 shadow-cyan-500/35 ring-4 ring-cyan-400/20'
                      }`}
                      aria-label={recording ? 'Parar e analisar gravação' : 'Iniciar gravação de voz'}
                    >
                      {recording ? (
                        <Square className="h-8 w-8 fill-white text-white" />
                      ) : (
                        <Mic className="h-9 w-9 text-slate-950" />
                      )}
                    </button>
                  </div>
                  <div className="text-center">
                    <p className="font-display text-sm font-semibold text-white">
                      {recording ? 'Toque para encerrar e analisar' : 'Toque para gravar a voz'}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {recording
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
                    accept="audio/*,.ogg,.opus,.mp3,.m4a,.wav,.webm"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-cyan-500/30 bg-cyan-500/5 px-5 py-9 text-center hover:border-cyan-400/60 hover:bg-cyan-500/10 active:scale-[0.99] transition"
                  >
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-400/30">
                      <FileAudio className="h-7 w-7" />
                    </div>
                    <div>
                      <p className="font-display text-sm font-semibold text-white">
                        Enviar Áudio do WhatsApp ou Arquivo
                      </p>
                      <p className="text-xs text-slate-400 mt-1">
                        Suporta .ogg, .opus, .mp3, .m4a, .wav e .webm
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
              { label: 'Micro-Tremor', sub: 'Jitter & HNR' },
              { label: 'Cadência', sub: 'Pausas & Energia' },
            ].map((item) => (
              <div key={item.label} className="rounded-2xl border border-slate-800/80 bg-slate-950/50 p-2.5">
                <AudioLines className="h-4 w-4 text-cyan-400/80 mx-auto mb-1" />
                <div className="text-[11px] font-medium text-slate-200">{item.label}</div>
                <div className="text-[10px] font-mono-tabular text-slate-500">{item.sub}</div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Voice Calibration Modal */}
      {showCalibModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-3">
          <div className="w-full max-w-md rounded-3xl border border-cyan-500/30 bg-[#0b111a] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-white">
                  Calibração de Voz (5s)
                </h3>
                <p className="text-[11px] text-slate-400">
                  Salve a fala neutra para comparar desvios reais dessa pessoa.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCalibModal(false)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300 leading-relaxed">
              Peça para falar normalmente por 5 segundos: <em className="text-cyan-200">"Meu nome é [nome], hoje está um dia normal e eu estou falando naturalmente."</em>
            </div>

            <input
              type="text"
              maxLength={40}
              disabled={calibRecording || calibSaving}
              value={calibLabel}
              onChange={(e) => setCalibLabel(e.target.value)}
              placeholder="Nome da pessoa (ex: João)"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
            />

            {calibError && (
              <p className="text-xs text-amber-300">{calibError}</p>
            )}

            <button
              type="button"
              disabled={calibSaving}
              onClick={calibRecording ? handleStopCalibration : handleStartCalibration}
              className={`w-full flex items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold transition ${
                calibRecording
                  ? 'bg-rose-500 text-white'
                  : 'bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950'
              }`}
            >
              {calibSaving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Salvando linha de base...
                </>
              ) : calibRecording ? (
                <>
                  <Square className="h-4 w-4 fill-white" />
                  Parar e Salvar Calibração
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" />
                  Gravar 5s de Voz Neutra
                </>
              )}
            </button>

            {baselines.length > 0 && (
              <div className="pt-2 border-t border-slate-800 space-y-1.5 max-h-36 overflow-y-auto">
                <p className="text-[10px] font-mono-tabular uppercase text-slate-500">Salvas na sua conta</p>
                {baselines.map((b) => (
                  <div key={b.id} className="flex items-center justify-between text-xs rounded-xl bg-slate-950 px-3 py-2 border border-slate-800/80">
                    <span className="text-slate-200 truncate">{b.label} · {Math.round(b.pitch_mean_hz)} Hz</span>
                    <button
                      type="button"
                      onClick={() => handleDeleteBaseline(b.id)}
                      className="text-slate-500 hover:text-rose-400 p-1"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
