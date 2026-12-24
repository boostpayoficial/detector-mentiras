import React, { useEffect, useRef } from 'react';

export default function LiveVisualizer({ analyser, active, tension = 20 }) {
  const canvasRef = useRef(null);
  const rafRef = useRef(null);
  const phaseRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    const timeData = analyser ? new Uint8Array(analyser.fftSize) : null;
    const freqData = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;

    function getAccentColor(t) {
      if (t >= 70) return '#ef4444';
      if (t >= 48) return '#f59e0b';
      return '#00f0ff';
    }

    function draw() {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Subtle tactical grid
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.06)';
      ctx.lineWidth = 1;
      for (let x = 24; x < width; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.14)';
      ctx.beginPath();
      ctx.moveTo(0, height / 2);
      ctx.lineTo(width, height / 2);
      ctx.stroke();

      const accent = getAccentColor(tension);

      if (active && analyser && timeData && freqData) {
        analyser.getByteFrequencyData(freqData);
        analyser.getByteTimeDomainData(timeData);

        // Background frequency bars
        const barCount = 36;
        const step = Math.floor(freqData.length / barCount);
        const barWidth = (width / barCount) - 3;

        for (let i = 0; i < barCount; i++) {
          const val = freqData[i * step] / 255;
          const barHeight = Math.max(3, val * height * 0.65);
          const x = i * (width / barCount) + 1.5;
          const y = height - barHeight;

          const grad = ctx.createLinearGradient(0, y, 0, height);
          grad.addColorStop(0, `${accent}55`);
          grad.addColorStop(1, 'rgba(0, 240, 255, 0.04)');
          ctx.fillStyle = grad;
          ctx.fillRect(x, y, Math.max(2, barWidth), barHeight);
        }

        // Foreground oscilloscope wave
        ctx.save();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2.4;
        ctx.shadowColor = accent;
        ctx.shadowBlur = 12;
        ctx.beginPath();

        const sliceWidth = width / timeData.length;
        let x = 0;
        for (let i = 0; i < timeData.length; i++) {
          const v = (timeData[i] - 128) / 128;
          const y = height / 2 + v * (height * 0.44);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
          x += sliceWidth;
        }
        ctx.stroke();
        ctx.restore();
      } else {
        // Standby calm radar waveform
        phaseRef.current += 0.035;
        ctx.save();
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.45)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        for (let x = 0; x <= width; x += 3) {
          const norm = x / width;
          const envelope = Math.sin(norm * Math.PI);
          const wave =
            Math.sin(norm * 18 + phaseRef.current) * 6 +
            Math.sin(norm * 37 - phaseRef.current * 1.4) * 3;
          const y = height / 2 + wave * envelope;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      }

      rafRef.current = requestAnimationFrame(draw);
    }

    rafRef.current = requestAnimationFrame(draw);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [analyser, active, tension]);

  return (
    <div className="relative h-36 w-full rounded-2xl overflow-hidden border border-slate-800/90 bg-[#04070b]">
      <canvas ref={canvasRef} className="h-full w-full block" />
      <div className="pointer-events-none absolute top-2.5 left-3 flex items-center gap-2 text-[10px] font-mono-tabular uppercase tracking-widest text-slate-500">
        <span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-rose-500 animate-pulse' : 'bg-cyan-400/60'}`} />
        {active ? 'Capturando Sinal Vocal' : 'Osciloscópio em Standby'}
      </div>
      <div className="pointer-events-none absolute top-2.5 right-3 text-[10px] font-mono-tabular text-slate-500">
        FFT 1024 · Meyda
      </div>
    </div>
  );
}
