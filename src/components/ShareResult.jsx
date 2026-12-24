import { useEffect, useRef, useState } from "react";

/* ──────────────────────────────────────────────────────────────
   ShareResult  —  share match outcome as an image card
   Props:
     visible     — boolean, show/hide
     onClose     — () => void
     result      — { won, draw, scoreBlue, scoreRed, goals, tackles,
                     possession, goalType, teamSize, matchMinutes }
     riderName   — string
     horseName   — string
     t           — (ru, kz, en) => string
   ────────────────────────────────────────────────────────────── */

const CANVAS_W = 1080;
const CANVAS_H_STORY  = 1920;
const CANVAS_H_SQUARE = 1080;

const BACKGROUND = "./images/modes/home-bg.webp";

function loadImage(src) {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

export function ShareResult({ visible, onClose, result, riderName = "", horseName = "", t }) {
  const [format, setFormat] = useState("story"); // "story" | "square"
  const canvasRef = useRef(null);
  const height = format === "story" ? CANVAS_H_STORY : CANVAS_H_SQUARE;

  useEffect(() => {
    if (!visible) return undefined;
    let current = true;
    Promise.all([loadImage(BACKGROUND), document.fonts.ready]).then(([image]) => {
      const context = current && canvasRef.current?.getContext("2d");
      if (context) drawCard(context, CANVAS_W, height, { ...result, image, riderName, horseName, t });
    });
    return () => { current = false; };
  }, [visible, height]);

  if (!visible) return null;

  const title = t("Поделиться", "Бөлісу", "Share", "Бөлүшүү");
  const invite = t("Сыграй против меня!", "Маған қарсы ойна!", "Play against me!", "Мага каршы ойно!");
  const canFileShare = typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [new File([], "test.png", { type: "image/png" })] });

  const getPng = () => new Promise((resolve) => canvasRef.current.toBlob(resolve, "image/png"));

  async function savePicture() {
    const url = URL.createObjectURL(await getPng());
    const link = document.createElement("a");
    link.href = url;
    link.download = "kokpar-result.png";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  async function sendPicture() {
    try {
      const file = new File([await getPng()], "kokpar-result.png", { type: "image/png" });
      await navigator.share({ files: [file], title: "Кокпар 3D", text: invite, url: "https://kokpar.online" });
    } catch (error) {
      if (error?.name !== "AbortError") savePicture(); // AbortError: closed the share sheet on purpose
    }
  }

  return (
    <div className="shr" role="dialog" aria-modal="true" aria-label={title}>
      <div className="shr-card">
        <canvas ref={canvasRef} className="shr-preview" width={CANVAS_W} height={height} />
        <div className="shr-side">
          <header className="sh">
            <button type="button" className="sh-back" onClick={onClose} aria-label={t("Назад", "Артқа", "Back", "Артка")}>‹</button>
            <h2>{title}</h2>
          </header>
          <div className="mo-row">
            {[["story", t("Для сторис", "Сторис үшін", "For stories", "Сторис үчүн")], ["square", t("Для поста", "Пост үшін", "For a post", "Пост үчүн")]].map(([id, label]) => (
              <button key={id} type="button" className={`mo-option${format === id ? " active" : ""}`} aria-pressed={format === id} onClick={() => setFormat(id)}><strong>{label}</strong></button>
            ))}
          </div>
          {canFileShare && (
            <button type="button" className="qm-play" onClick={sendPicture}>{t("Отправить", "Жіберу", "Send", "Жөнөтүү")}</button>
          )}
          <button type="button" className={canFileShare ? "btn-line" : "qm-play"} onClick={savePicture}>{t("Сохранить", "Сақтау", "Save", "Сактоо")}</button>
          <div className="pm-pair">
            <a className="btn-line" target="_blank" rel="noopener noreferrer" href={`https://t.me/share/url?url=https://kokpar.online&text=${encodeURIComponent(invite)}`}>Telegram</a>
            <a className="btn-line" target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`${invite} https://kokpar.online`)}`}>WhatsApp</a>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The picture: match art on top, the result and the player's numbers below. */
function drawCard(ctx, w, h, { image, won, draw, scoreBlue, scoreRed, goals, tackles, possession, teamSize, matchMinutes, riderName, horseName, t }) {
  const story = h > w;
  const text = (value, x, y, font, color = "#fff", align = "center") => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(value, x, y);
  };

  ctx.fillStyle = "#0a0704";
  ctx.fillRect(0, 0, w, h);
  if (image) {
    const areaH = story ? h * 0.62 : h;
    const scale = Math.max(w / image.width, areaH / image.height);
    ctx.drawImage(image, (w - image.width * scale) / 2, 0, image.width * scale, image.height * scale);
    const fade = ctx.createLinearGradient(0, 0, 0, areaH);
    fade.addColorStop(0, "rgba(10,7,4,.35)");
    fade.addColorStop(story ? 0.85 : 0.6, "rgba(10,7,4,.96)");
    fade.addColorStop(1, "#0a0704");
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, w, h);
  }

  // Everything below is laid out from the outcome line
  const top = story ? 920 : 350;
  text(t("КОКПАР 3D", "КӨКПАР 3D", "KOKPAR 3D", "КӨК БӨРҮ 3D"), w / 2, story ? 190 : 100, `700 ${story ? 64 : 46}px Oswald, sans-serif`);
  const outcome = won ? t("ПОБЕДА", "ЖЕҢІС", "VICTORY", "ЖЕҢИШ") : draw ? t("НИЧЬЯ", "ТЕҢ ОЙЫН", "DRAW", "ТЕҢ ОЮН") : t("ПОРАЖЕНИЕ", "ЖЕҢІЛІС", "DEFEAT", "ЖЕҢИЛҮҮ");
  text(outcome, w / 2, top, `700 ${story ? 150 : 120}px Oswald, sans-serif`, won ? "#e8920a" : "#fff");

  const boxW = 290;
  const boxH = story ? 270 : 220;
  const boxY = top + 60;
  [[scoreBlue, "#1f76b0", w / 2 - boxW - 10], [scoreRed, "#bb3527", w / 2 + 10]].forEach(([score, color, x]) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, boxY, boxW, boxH);
    text(String(score), x + boxW / 2, boxY + boxH * 0.79, `700 ${story ? 220 : 180}px Oswald, sans-serif`);
  });

  let y = boxY + boxH + (story ? 90 : 64);
  text([riderName, horseName].filter(Boolean).join(" · "), w / 2, y, "600 44px Manrope, sans-serif");
  text(`${teamSize}×${teamSize} · ${matchMinutes} ${t("мин", "мин", "min")}`, w / 2, y + 54, "500 34px Manrope, sans-serif", "rgba(255,255,255,.7)");

  y += story ? 210 : 160;
  [
    [goals, t("Голы", "Голдар", "Goals", "Голдор")],
    [tackles, t("Отборы", "Тартып алу", "Steals", "Тартып алуу")],
    [`${possession}%`, t("Владение", "Иелік", "Possession", "Ээлик")]
  ].forEach(([value, label], index) => {
    const x = w / 2 + (index - 1) * 300;
    text(String(value), x, y, "600 84px Oswald, sans-serif");
    text(label, x, y + 46, "500 32px Manrope, sans-serif", "rgba(255,255,255,.75)");
  });

  text("kokpar.online", w / 2, h - (story ? 130 : 50), `700 ${story ? 60 : 42}px Oswald, sans-serif`, "#e8920a");
}
