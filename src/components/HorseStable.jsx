import { useEffect, useState } from "react";
import { Check, Pencil, Trash2, X } from "lucide-react";
import { horseTypeById } from "../game/horseTypes.js";
import { itemById } from "../app/shopItems.js";
import { HorseThumb } from "./HorseThumb.jsx";
import { horseRatings, horseRole } from "./horseText.js";
import { HorseViewer3D } from "./HorseViewer3D.jsx";

function recordRowsFor(record = {}, t) {
  return [
    [t("Матчи",  "Матчтар", "Matches"), record.matches ?? 0],
    [t("Победы", "Жеңістер","Wins"),    record.wins ?? 0],
    [t("Голы",   "Голдар",  "Goals"),   record.goals ?? 0],
    [t("Отборы", "Алулар",  "Steals"),  record.steals ?? 0],
  ];
}

function equipSlots(t) {
  return [
    ["saddle", t("Седло", "Ер", "Saddle", "Ээр")],
    ["bridle", t("Узда", "Жүген", "Bridle", "Жүгөн")],
    ["blanket", t("Попона", "Тоқым", "Blanket", "Токум")],
    ["legWraps", t("Бинты", "Байлау", "Leg wraps")],
  ];
}

export function HorseStable({
  horseId,
  ownedHorses = [],
  profile,
  onHorseChange,
  onHorseRename,
  onHorseDelete,
  onEquipItem,
  onListEquipment,
  onListHorse,
  onEquipFromInventory,
  onGoToShop,
  onGoToMatch,
  onCardOpenChange,
  t: _t,
}) {
  const t = _t ?? ((ru) => ru);
  const stableHorses = ownedHorses.length > 0 ? ownedHorses : [];
  const selectedOwnedHorse = stableHorses.find((h) => h.id === horseId) ?? stableHorses[0];
  const selectedHorse = horseTypeById(selectedOwnedHorse?.typeId);
  const canDelete = stableHorses.length > 1;

  const [showCard, setShowCard] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(selectedOwnedHorse?.name ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [equipPickerId, setEquipPickerId] = useState(null);

  useEffect(() => {
    setEditing(false);
    setDraftName(selectedOwnedHorse?.name ?? "");
    setConfirmDelete(false);
  }, [selectedOwnedHorse?.id, selectedOwnedHorse?.name]);

  useEffect(() => {
    onCardOpenChange?.(showCard);
  }, [showCard]);

  function submitName(e) {
    e.preventDefault();
    const next = draftName.trim();
    if (!next || !selectedOwnedHorse) return;
    onHorseRename?.(selectedOwnedHorse.id, next);
    setEditing(false);
  }

  function handleDelete() {
    onHorseDelete?.(selectedOwnedHorse.id);
    setConfirmDelete(false);
    setShowCard(false);
  }

  /* ───────────────────────────────────────────
     1e — Horse card screen
  ─────────────────────────────────────────── */
  if (showCard && selectedOwnedHorse) {
    const horse = selectedHorse;
    const owned = selectedOwnedHorse;
    const equipment = owned.equipment ?? {};
    const statRows = horseRatings(horse, t);
    const hasGear = Object.values(equipment).some(Boolean) || (profile?.inventory ?? []).length > 0;
    const xpPct = Math.round((owned.xp / 100) * 100);
    const recordRows = recordRowsFor(owned.record, t);
    const EQUIP_SLOTS = equipSlots(t);

    return (
      <div className="horse-card-screen">

        {/* Hero 300px */}
        <div className="horse-card-hero">
          <div className="horse-card-hero-bg" />
          <HorseViewer3D coatId={owned.coatId} />

          {/* Floating back button */}
          <button
            type="button"
            className="horse-card-back"
            onClick={() => setShowCard(false)}
          >‹</button>

          {/* Gradient overlay with horse info */}
          <div className="horse-card-hero-overlay">
            <div className="horse-card-breed">{horse.name} · {horseRole(horse, t)}</div>
            <div className="horse-card-name-row">
              {editing ? (
                <form className="horse-name-form" onSubmit={submitName} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <input
                    aria-label={t("Имя лошади", "Жылқы аты", "Horse name")}
                    maxLength={24}
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    style={{ background: "rgba(0,0,0,.5)", border: "1px solid rgba(208,160,48,.4)", borderRadius: 6, padding: "4px 8px", color: "#f2e2b8", font: "600 18px Oswald, sans-serif", width: 140 }}
                    autoFocus
                  />
                  <button type="submit" style={{ background: "none", border: "none", color: "#f0c347", cursor: "pointer" }}><Check size={16} strokeWidth={2.7} /></button>
                  <button type="button" style={{ background: "none", border: "none", color: "rgba(214,178,110,.7)", cursor: "pointer" }} onClick={() => setEditing(false)}><X size={16} strokeWidth={2.7} /></button>
                </form>
              ) : (
                <>
                  <span className="horse-card-name">{owned.name}</span>
                  <button type="button" className="horse-card-edit-btn" onClick={() => { setDraftName(owned.name); setEditing(true); }}>
                    <Pencil size={13} strokeWidth={2.4} />
                  </button>
                </>
              )}
            </div>
            <div className="horse-card-traits">
              <span>{t("Связь", "Байланыс", "Bond")} {owned.bond ?? 0}/100</span>
            </div>
          </div>
        </div>

        {/* Scrollable content */}
        <div className="horse-card-content">

          {/* XP row */}
          <div className="horse-card-xp-row">
            <span className="horse-card-xp-label">{t("Уровень", "Деңгей", "Level", "Деңгээл")} {owned.level}</span>
            <span className="horse-card-xp-bar">
              <span className="horse-card-xp-fill" style={{ width: `${xpPct}%` }} />
            </span>
            <span className="horse-card-xp-val">{owned.xp} / 100</span>
          </div>

          <dl className="ratings">
            {statRows.map((row) => (
              <div key={row.label}>
                <dt>{row.label}</dt>
                <dd><i style={{ "--fill": `${row.value}%` }} />{row.value}</dd>
              </div>
            ))}
          </dl>

          <dl className="res-stats res-stats--four">
            {recordRows.map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            ))}
          </dl>

          <div className="horse-card-panels">
            {hasGear && (
            <div className="horse-card-panel">
              <div className="horse-card-panel-title">{t("Экипировка", "Жабдық", "Equipment")}</div>
              <div className="horse-card-panel-grid">
                {EQUIP_SLOTS.map(([key, label]) => {
                  const equippedId = equipment[key];
                  const item = equippedId ? itemById(equippedId) : null;
                  return (
                    <div
                      key={key}
                      className={item ? "horse-card-panel-cell equipped" : "horse-card-panel-cell empty"}
                    >
                      <div className="horse-card-panel-cell-label">{label}</div>
                      {item ? (
                        <div className="horse-card-panel-cell-val equipped-name">{item.name}</div>
                      ) : (
                        <div className="horse-card-panel-cell-val empty-val">{t("пусто", "бос", "empty")}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            )}
          </div>

          {/* Inventory */}
          {(profile?.inventory ?? []).length > 0 && (
            <div className="horse-card-inventory">
              <div className="horse-card-panel-title">{t("Инвентарь", "Инвентарь", "Inventory")}</div>
              {(profile.inventory ?? []).map((itemId) => {
                const it = itemById(itemId);
                if (!it) return null;
                return (
                  <div className="horse-card-inv-item" key={itemId}>
                    <span>{it.name}</span>
                    <div style={{ display: "flex", gap: 6 }}>
                      {equipPickerId === itemId ? (
                        <>
                          {EQUIP_SLOTS.map(([k, l]) => (
                            <button key={k} type="button" className="horse-card-inv-btn" onClick={() => { onEquipFromInventory?.(owned.id, k, itemId); setEquipPickerId(null); }}>{l}</button>
                          ))}
                          <button type="button" className="horse-card-inv-btn" onClick={() => setEquipPickerId(null)}><X size={12} /></button>
                        </>
                      ) : (
                        <>
                          <button type="button" className="horse-card-inv-btn" onClick={() => setEquipPickerId(itemId)}>{t("Надеть", "Кию", "Equip")}</button>
                          <button type="button" className="horse-card-inv-btn sell" onClick={() => onListEquipment?.(null, it.slot, itemId)}>{t("На торги", "Аукционға", "List")}</button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Delete */}
          {canDelete && (
            confirmDelete ? (
              <div className="horse-delete-confirm">
                <span>{t(`${owned.name} пропадёт, монеты не вернутся. Удалить?`, `${owned.name} жойылады, монета қайтарылмайды. Жою керек пе?`, `${owned.name} will be gone and coins are not returned. Delete?`, `${owned.name} жок болот, тыйын кайтарылбайт. Өчүрөсүңбү?`)}</span>
                <button type="button" className="horse-delete-yes" onClick={handleDelete}>{t("Удалить", "Жою", "Delete")}</button>
                <button type="button" onClick={() => setConfirmDelete(false)}>{t("Отмена", "Болдырмау", "Cancel")}</button>
              </div>
            ) : (
              <button type="button" className="horse-delete-trigger" onClick={() => setConfirmDelete(true)}>
                <Trash2 size={14} strokeWidth={2.3} />
                <span>{t("Удалить лошадь", "Жылқыны жою", "Delete horse")}</span>
              </button>
            )
          )}

          <div style={{ height: 16 }} />
        </div>

        {/* Footer */}
        <div className="horse-card-footer">
          {canDelete && (
            <button type="button" className="btn-line" onClick={() => onListHorse?.(owned.id)}>{t("Продать", "Сату", "Sell", "Сатуу")}</button>
          )}
          <button type="button" className="qm-play" onClick={() => { setShowCard(false); onGoToMatch?.(); }}>{t("Играть", "Ойнау", "Play", "Ойноо")}</button>
        </div>
      </div>
    );
  }

  /* ───────────────────────────────────────────
     1d — Stable list screen
  ─────────────────────────────────────────── */
  return (
    <div className="stable-list">
      {stableHorses.map((ownedHorse) => {
        const horse = horseTypeById(ownedHorse.typeId);
        const active = selectedOwnedHorse?.id === ownedHorse.id;
        return (
          <button
            key={ownedHorse.id}
            type="button"
            className={`horse-row${active ? " active" : ""}`}
            onClick={() => { onHorseChange(ownedHorse.id); setShowCard(true); }}
          >
            <HorseThumb typeId={ownedHorse.typeId} coatId={ownedHorse.coatId} />
            <span className="horse-row-info">
              <strong>{ownedHorse.name}</strong>
              <span>{horse.name} · {horseRole(horse, t)}</span>
              <span className="horse-row-xp">
                <i style={{ "--fill": `${ownedHorse.xp}%` }} />
                {t("уровень", "деңгей", "level", "деңгээл")} {ownedHorse.level}
              </span>
            </span>
            {active && <em>{t("В седле", "Ерттеулі", "Saddled", "Токулган")}</em>}
          </button>
        );
      })}

      <button className="btn-line" type="button" onClick={onGoToShop}>
        {t("Купить нового коня", "Жаңа ат сатып алу", "Buy a new horse", "Жаңы ат сатып алуу")}
      </button>
    </div>
  );
}
