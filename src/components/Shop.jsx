import { useState } from "react";
import { SHOP_HORSES, STALL_PRICE, horsePrice } from "../app/shopItems.js";
import { COAT_PRESETS, DEFAULT_HORSE_TYPE_ID, horseTypeById } from "../game/horseTypes.js";
import { HorseThumb } from "./HorseThumb.jsx";
import { horseRatings, horseRole } from "./horseText.js";

const formatCoins = (value) => new Intl.NumberFormat("ru-RU").format(value);

/** Horses for coins. Every card says what the horse is better at and, if it can't be bought, why. */
export function Shop({ profile, selectedHorse, onBuyHorse, t }) {
  const [confirming, setConfirming] = useState(null);
  const [coatId, setCoatId] = useState(null);
  const coins = profile.coins ?? 0;
  const ownsType = (typeId) => profile.ownedHorses.some((horse) => horse.typeId === typeId);
  const hasFreeStall = profile.stableCapacity > profile.ownedHorses.length;
  const mine = horseRatings(horseTypeById(selectedHorse.typeId), t);

  return (
    <div className="shop">
      <p className="screen-note">
        {hasFreeStall
          ? t(`У тебя есть свободное место, поэтому конь дешевле на ${STALL_PRICE}.`, `Сенде бос орын бар, сондықтан ат ${STALL_PRICE} монетаға арзан.`, `You have a free stall, so a horse costs ${STALL_PRICE} less.`, `Сенде бош орун бар, ошондуктан ат ${STALL_PRICE} тыйынга арзан.`)
          : t("Место в конюшне входит в цену коня.", "Қорадағы орын аттың бағасына кіреді.", "A stall is included in the price.", "Атканадагы орун аттын баасына кирет.")}
      </p>

      {SHOP_HORSES.filter((item) => item.typeId !== DEFAULT_HORSE_TYPE_ID || !ownsType(item.typeId)).map((item) => {
        const type = horseTypeById(item.typeId);
        const owned = ownsType(item.typeId);
        const price = horsePrice(item, profile);
        const missing = price - coins;
        const choosing = confirming === item.typeId;
        return (
          <article key={item.typeId} className="shop-card">
            <HorseThumb typeId={item.typeId} coatId={choosing ? coatId : profile.ownedHorses.find((horse) => horse.typeId === item.typeId)?.coatId} />
            <div className="shop-card-body">
              <header>
                <strong>{item.name}</strong>
                <span>{horseRole(type, t)}</span>
              </header>
              <dl className="ratings">
                {horseRatings(type, t).map((row, index) => {
                  const diff = row.value - mine[index].value;
                  return (
                    <div key={row.label}>
                      <dt>{row.label}</dt>
                      <dd>{row.value}{diff !== 0 && <em className={diff > 0 ? "up" : "down"}>{diff > 0 ? `+${diff}` : diff}</em>}</dd>
                    </div>
                  );
                })}
              </dl>
              {owned ? (
                <p className="shop-state">{t("Уже в твоей конюшне", "Сенің қораңда бар", "Already in your stable", "Сенин атканаңда бар")}</p>
              ) : choosing ? (
                <>
                  <div className="coats" role="group" aria-label={t("Масть", "Түсі", "Coat", "Түсү")}>
                    {COAT_PRESETS.map((coat) => (
                      <button key={coat.id} type="button" className={coat.id === coatId ? "active" : ""} style={{ background: coat.coat }}
                        aria-label={coat.label} aria-pressed={coat.id === coatId} onClick={() => setCoatId(coat.id)} />
                    ))}
                  </div>
                  <div className="pm-pair">
                    <button type="button" className="btn-line" onClick={() => setConfirming(null)}>{t("Отмена", "Бас тарту", "Cancel", "Жокко чыгаруу")}</button>
                    <button type="button" className="btn-gold" onClick={() => onBuyHorse(item.typeId, coatId)}>
                      {t("Купить", "Сатып алу", "Buy", "Сатып алуу")} · {formatCoins(price)}<i className="coin" />
                    </button>
                  </div>
                </>
              ) : (
                <button type="button" className="btn-gold" disabled={missing > 0} onClick={() => { setConfirming(item.typeId); setCoatId(type.defaultCoatId); }}>
                  {missing > 0
                    ? <>{t("Не хватает", "Жетпейді", "You need", "Жетпейт")} {formatCoins(missing)}<i className="coin" /></>
                    : <>{t("Выбрать", "Таңдау", "Choose", "Тандоо")} · {formatCoins(price)}<i className="coin" /></>}
                </button>
              )}
              {missing > 0 && !owned && <p className="shop-state">{t("Цена", "Бағасы", "Price", "Баасы")} {formatCoins(price)}. {t("Монеты дают за матчи", "Монета матч үшін беріледі", "You earn coins in matches", "Тыйын матчтар үчүн берилет")}</p>}
            </div>
          </article>
        );
      })}
      <p className="screen-note">{t("Цифры рядом: разница с конём", "Жанындағы сан: мына атпен айырмасы", "Small numbers compare with", "Жанындагы сан: бул ат менен айырмасы")} {selectedHorse.name}</p>
    </div>
  );
}
