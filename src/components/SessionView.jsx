import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  Square,
  Plus,
  Trash2,
  Loader2,
  Trophy,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  MessageSquareText,
  Lock,
  ExternalLink,
} from 'lucide-react';
import { startRealtimeCapture } from '../audio/voiceAnalyzer.js';
import { api } from '../api.js';
import { demoStorage } from '../utils/demoStorage.js';
import { buildTrackedCheckoutUrl } from '../utils/checkoutUrl.js';

const DEFAULT_QUESTIONS = [
  'Você escondeu alguma coisa hoje?',
  'Já leu uma mensagem e fingiu que não viu?',
  'Falou a verdade na sua última desculpa?',
];

export default function SessionView({ demoMode = false, storageAdapter = null, selectedBaseline, onSaved }) {
  const store = storageAdapter || (demoMode ? demoStorage : api);
  const checkoutUrl = buildTrackedCheckoutUrl();
  const [phase, setPhase] = useState('setup'); // 'setup' | 'running' | 'done'
  const [questions, setQuestions] = useState(DEFAULT_QUESTIONS);
  const [newQ, setNewQ] = useState('');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [results, setResults] = useState([]);
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [error, setError] = useState('');
  const sessionRef = useRef(null);

  useEffect(() => {
    return () => {
      if (sessionRef.current) {
        sessionRef.current.stop().catch(() => {});
        sessionRef.current = null;
      }
    };
  }, []);

  function addQuestion() {
    const trimmed = newQ.trim();
    if (!trimmed) return;
    setQuestions((prev) => [...prev, trimmed].slice(0, 8));
    setNewQ('');
  }

  function removeQuestion(idx) {
    setQuestions((prev) => prev.filter((_, i) => i !== idx));
  }

  function startSession() {
    if (questions.length === 0) return;
    setError('');
    setResults([]);
    setCurrentIndex(0);
    setPhase('running');
  }

  async function handleStartAnswer() {
    setError('');
    try {
      const cap = await startRealtimeCapture();
      sessionRef.current = cap;
      setRecording(true);
    } catch (err) {
      setError(err.message || 'Não foi possível acessar o microfone.');
    }
  }

  async function handleStopAnswer() {
    if (!sessionRef.current) return;
    setRecording(false);
    setProcessing(true);
    setProgressText('Analisando resposta com IA...');

    const cap = sessionRef.current;
    sessionRef.current = null;
    const question = questions[currentIndex];

    try {
      const report = await cap.stop({
        baseline: selectedBaseline,
        onProgress: (info) => {
          if (info?.text) setProgressText(info.text);
        },
      });
      const savedRes = await store.createAnalysis({
        ...report,
        title: `P&R #${currentIndex + 1}: ${question.slice(0, 48)}`,
      });
      const saved = savedRes.analysis;
      if (onSaved) onSaved(saved);

      const nextResults = [...results, { question, analysis: saved }];
      setResults(nextResults);

      if (currentIndex + 1 >= questions.length) {
        setPhase('done');
      } else {
        setCurrentIndex((i) => i + 1);
      }
    } catch (err) {
      setError(err.message || 'Erro ao analisar resposta.');
    } finally {
      setProcessing(false);
      setProgressText('');
    }
  }

  if (phase === 'done') {
    const ranked = [...results].sort(
      (a, b) => (b.analysis.lie_probability || 0) - (a.analysis.lie_probability || 0),
    );
    const top = ranked[0];

    return (
      <div className="space-y-4">
        <div className="panel-forensic rounded-3xl p-5 text-center space-y-2 border border-amber-400/35">
          <Trophy className="h-9 w-9 text-amber-400 mx-auto" />
          <h3 className="font-display text-lg font-bold text-white">
            Ranking da Sessão P&amp;R
          </h3>
          {top && (
            <p className="text-xs text-slate-300">
              Maior tensão em <strong className="text-rose-300">"{top.question}"</strong> ({top.analysis.lie_probability}%)
            </p>
          )}
        </div>

        {demoMode && (
          <div className="rounded-3xl border border-cyan-400/45 bg-cyan-500/10 p-4 text-center space-y-2.5">
            <Lock className="h-6 w-6 text-cyan-300 mx-auto" />
            <p className="text-xs text-slate-200 leading-relaxed">
              Ranking concluído! Assine o <strong className="text-cyan-200">VoxTruth</strong> para revelar as porcentagens e emoções de cada resposta.
            </p>
            <a
              href={checkoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-emerald-400 py-3 text-xs font-bold text-slate-950"
            >
              Assinar e Ver Ranking
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        )}

        <div className={`space-y-2.5 ${demoMode ? 'blur-md select-none pointer-events-none' : ''}`}>
          {ranked.map((entry, idx) => (
            <div key={entry.analysis.id} className="panel-forensic rounded-2xl p-3.5 flex items-center gap-3">
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl font-mono-tabular text-xs font-bold ${
                  idx === 0
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                #{idx + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-white truncate">{entry.question}</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {entry.analysis.emotion} · {entry.analysis.verdict}
                </p>
              </div>
              <span className="font-mono-tabular text-sm font-bold text-white shrink-0">
                {entry.analysis.lie_probability}%
              </span>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setPhase('setup')}
          className="w-full flex items-center justify-center gap-2 rounded-2xl border border-cyan-400/35 bg-cyan-500/12 py-3.5 text-sm font-semibold text-cyan-200 active:scale-[0.98] transition"
        >
          <RotateCcw className="h-4 w-4" />
          Nova Sessão de Perguntas
        </button>
      </div>
    );
  }

  if (phase === 'running') {
    const q = questions[currentIndex];
    return (
      <div className="panel-forensic rounded-3xl p-5 space-y-5 text-center">
        <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-400">
          <span>PERGUNTA {currentIndex + 1} DE {questions.length}</span>
          <span className="text-cyan-300">SESSÃO P&amp;R</span>
        </div>

        <div className="rounded-2xl border border-cyan-500/25 bg-slate-950/70 p-4">
          <p className="font-display text-lg font-bold text-white leading-snug">
            "{q}"
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3 text-left text-xs text-amber-100">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {processing ? (
          <div className="py-6 flex flex-col items-center gap-2.5">
            <Loader2 className="h-8 w-8 text-cyan-300 animate-spin" />
            <p className="text-xs text-slate-300">{progressText}</p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 py-2">
            <button
              type="button"
              onClick={recording ? handleStopAnswer : handleStartAnswer}
              className={`flex h-24 w-24 items-center justify-center rounded-full shadow-2xl active:scale-95 transition ${
                recording
                  ? 'bg-gradient-to-br from-rose-500 to-red-600 ring-4 ring-rose-400/25'
                  : 'bg-gradient-to-br from-cyan-400 to-emerald-500 ring-4 ring-cyan-400/20'
              }`}
            >
              {recording ? (
                <Square className="h-8 w-8 fill-white text-white" />
              ) : (
                <Mic className="h-9 w-9 text-slate-950" />
              )}
            </button>
            <p className="text-xs text-slate-300">
              {recording ? 'Toque para encerrar e ir para a próxima' : 'Toque para gravar a resposta'}
            </p>
          </div>
        )}

        {results.length > 0 && (
          <div className="pt-2 border-t border-slate-800/80 flex items-center justify-center gap-1.5 text-[11px] text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {results.length} resposta(s) analisada(s)
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="panel-forensic rounded-3xl p-4 space-y-4">
      <div className="flex items-center gap-2">
        <MessageSquareText className="h-4.5 w-4.5 text-cyan-400" />
        <div>
          <h3 className="font-display text-sm font-bold text-white">
            Modo Pergunta &amp; Resposta
          </h3>
          <p className="text-[11px] text-slate-400">
            Monte suas perguntas, grave cada resposta e veja o ranking de tensão.
          </p>
        </div>
      </div>

      <div className="space-y-2">
        {questions.map((q, idx) => (
          <div key={idx} className="flex items-center gap-2 rounded-xl border border-slate-800/90 bg-slate-950/70 px-3 py-2.5 text-xs text-slate-200">
            <span className="font-mono-tabular text-cyan-400 font-bold shrink-0">{idx + 1}.</span>
            <span className="flex-1">{q}</span>
            <button
              type="button"
              onClick={() => removeQuestion(idx)}
              className="p-1 text-slate-500 hover:text-rose-400"
              aria-label="Remover pergunta"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <input
          type="text"
          maxLength={100}
          value={newQ}
          onChange={(e) => setNewQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addQuestion(); } }}
          placeholder="Adicionar nova pergunta..."
          className="flex-1 rounded-xl border border-slate-800 bg-slate-950 px-3 py-2.5 text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-400"
        />
        <button
          type="button"
          onClick={addQuestion}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-500/35 bg-cyan-500/15 text-cyan-200"
          aria-label="Adicionar pergunta"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>

      <button
        type="button"
        disabled={questions.length === 0}
        onClick={startSession}
        className="w-full rounded-2xl bg-gradient-to-r from-cyan-400 to-emerald-400 py-3.5 text-sm font-bold text-slate-950 shadow-[0_8px_24px_-6px_rgba(0,240,255,0.45)] active:scale-[0.98] transition disabled:opacity-50"
      >
        Iniciar Sessão ({questions.length} perguntas)
      </button>
    </div>
  );
}
