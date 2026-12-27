function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function getColor(lieProb) {
  if (lieProb >= 72) return '#ef4444';
  if (lieProb >= 56) return '#f97316';
  if (lieProb >= 40) return '#f59e0b';
  return '#10b981';
}

/**
 * Generates a high-craft 1080x1350 (4:5) PNG viral share card for Stories/WhatsApp.
 */
export async function generateShareCardBlob(analysis) {
  const width = 1080;
  const height = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Background gradient
  const bg = ctx.createRadialGradient(540, 280, 40, 540, 620, 920);
  bg.addColorStop(0, '#0f2233');
  bg.addColorStop(0.55, '#070c13');
  bg.addColorStop(1, '#04060a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle forensic grid
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.045)';
  ctx.lineWidth = 1.5;
  for (let x = 0; x < width; x += 48) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
  }
  for (let y = 0; y < height; y += 48) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
  }

  // Outer card frame
  drawRoundedRect(ctx, 56, 56, width - 112, height - 112, 48);
  ctx.fillStyle = 'rgba(11, 17, 26, 0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.28)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Logo & header
  const logo = await loadImage('/logo.webp');
  if (logo) {
    ctx.save();
    drawRoundedRect(ctx, 480, 108, 120, 120, 28);
    ctx.clip();
    ctx.drawImage(logo, 480, 108, 120, 120);
    ctx.restore();
  }

  ctx.fillStyle = '#00f0ff';
  ctx.font = '700 24px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('VOXTRUTH · LAUDO VOCAL', 540, 280);

  // Sample title
  const rawTitle = String(analysis.title || 'Análise de Voz');
  const title = rawTitle.length > 34 ? `${rawTitle.slice(0, 32)}…` : rawTitle;
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 44px system-ui, -apple-system, sans-serif';
  ctx.fillText(title, 540, 344);

  const accent = getColor(analysis.lie_probability || 0);

  // Radial probability ring
  const cx = 540;
  const cy = 580;
  const r = 160;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 28;
  ctx.stroke();

  const angle = (Math.max(0, Math.min(100, analysis.lie_probability || 0)) / 100) * Math.PI * 2;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + angle);
  ctx.strokeStyle = accent;
  ctx.lineCap = 'round';
  ctx.lineWidth = 28;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 32;
  ctx.stroke();
  ctx.restore();

  // Center percentage
  ctx.fillStyle = accent;
  ctx.font = '900 108px monospace';
  ctx.fillText(`${analysis.lie_probability ?? 0}%`, cx, cy + 20);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 24px monospace';
  ctx.fillText('RISCO / MENTIRA', cx, cy + 64);

  // Verdict pill
  drawRoundedRect(ctx, 250, 782, 580, 76, 38);
  ctx.fillStyle = `${accent}24`;
  ctx.fill();
  ctx.strokeStyle = `${accent}99`;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 32px monospace';
  ctx.fillText(analysis.verdict || 'INDÍCIO DE TENSÃO', 540, 832);

  // Truth vs Lie bar
  const barX = 130;
  const barY = 908;
  const barW = 820;
  const barH = 26;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#34d399';
  ctx.font = '700 24px monospace';
  ctx.fillText(`VERDADE: ${analysis.truth_probability ?? 0}%`, barX, barY - 16);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fb7185';
  ctx.fillText(`INCONSISTÊNCIA: ${analysis.lie_probability ?? 0}%`, barX + barW, barY - 16);

  drawRoundedRect(ctx, barX, barY, barW, barH, 13);
  ctx.fillStyle = '#1e293b';
  ctx.fill();
  const truthW = Math.max(0, Math.min(barW, ((analysis.truth_probability || 0) / 100) * barW));
  if (truthW > 0) {
    drawRoundedRect(ctx, barX, barY, truthW, barH, 13);
    ctx.fillStyle = '#10b981';
    ctx.fill();
  }

  // Emotion & telemetry grid
  ctx.textAlign = 'center';
  const m = analysis.metrics || {};
  const cards = [
    { label: 'EMOÇÃO', value: String(analysis.emotion || 'Neutro').split('/')[0].trim() },
    { label: 'TENSÃO', value: `${analysis.tension_score ?? 0}/100` },
    { label: 'JITTER', value: `${m.jitter_pct ?? 0}%` },
    { label: 'HNR', value: `${m.hnr_db ?? '—'} dB` },
  ];

  const cardW = 196;
  const gap = 16;
  const startX = (width - (cards.length * cardW + (cards.length - 1) * gap)) / 2;
  cards.forEach((c, idx) => {
    const x = startX + idx * (cardW + gap);
    drawRoundedRect(ctx, x, 990, cardW, 132, 22);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#64748b';
    ctx.font = '700 20px monospace';
    ctx.fillText(c.label, x + cardW / 2, 1034);
    ctx.fillStyle = '#f1f5f9';
    ctx.font = '800 30px system-ui, -apple-system, sans-serif';
    ctx.fillText(c.value, x + cardW / 2, 1086);
  });

  // Footer watermark
  ctx.fillStyle = '#64748b';
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('Detector de Estresse Vocal com IA Neural (Entretenimento)', 540, 1200);
  ctx.fillStyle = '#00f0ff';
  ctx.font = '800 26px monospace';
  ctx.fillText('VOXTRUTH APP', 540, 1244);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Não foi possível gerar a imagem do card.'));
    }, 'image/png', 0.95);
  });
}

export async function shareOrDownloadCard(analysis) {
  const blob = await generateShareCardBlob(analysis);
  const fileName = `voxtruth-laudo-${analysis.id || 'resultado'}.png`;
  const file = new File([blob], fileName, { type: 'image/png' });

  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({
        title: 'VoxTruth — Laudo Vocal',
        text: `Resultado no VoxTruth: ${analysis.lie_probability}% inconsistência (${analysis.verdict})`,
        files: [file],
      });
      return 'shared';
    } catch {
      // fallback to download
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return 'downloaded';
}
