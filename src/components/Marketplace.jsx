import { useEffect, useState } from "react";
import { itemById } from "../app/shopItems.js";
import { fetchActiveListings, fetchMyListings, purchaseListing } from "../app/marketplaceStore.js";
import { horseTypeById } from "../game/horseTypes.js";
import { HorseThumb } from "./HorseThumb.jsx";
import { horseRatings, horseRole } from "./horseText.js";

const formatCoins = (value) => new Intl.NumberFormat("ru-RU").format(value);

const SLOTS = {
  saddle: { name: ["Седло", "Ер", "Saddle", "Ээр"], gain: ["Конь скачет быстрее", "Ат жылдамырақ шабады", "The horse runs faster", "Ат ылдамыраак чабат"] },
  bridle: { name: ["Узда", "Жүген", "Bridle", "Жүгөн"], gain: ["Конь лучше поворачивает", "Ат жақсырақ бұрылады", "The horse turns better", "Ат жакшыраак бурулат"] },
  blanket: { name: ["Попона", "Тоқым", "Blanket", "Токум"], gain: ["Конь меньше устаёт", "Ат аз шаршайды", "The horse tires less", "Ат аз чарчайт"] },
  legWraps: { name: ["Бинты", "Байлау", "Leg wraps", "Байлам"], gain: ["Конь сильнее в борьбе", "Ат күресте мықтырақ", "The horse is stronger in a fight", "Ат күрөштө күчтүүрөөк"] }
};

const slotText = (slot, key, t) => (SLOTS[slot] ? t(...SLOTS[slot][key]) : "");

// The server answers in English
function marketError(err, t) {
  const message = err?.message ?? "";
  if (/not found or sold/i.test(message)) return t("Этот лот уже купили или сняли", "Бұл лотты алып қойған не алып тастаған", "This offer is already gone", "Бул лотту сатып алышкан же алып салышкан");
  if (/not enough coins/i.test(message)) return t("Не хватает монет", "Монета жетпейді", "Not enough coins", "Тыйын жетпейт");
  if (/last horse/i.test(message)) return t("Последнего коня продать нельзя", "Соңғы атты сатуға болмайды", "You can't sell your last horse", "Акыркы атты сатууга болбойт");
  return t("Не вышло, попробуй ещё раз", "Болмады, қайта көр", "That failed, try again", "Болбоду, кайра көр");
}

function HorseFacts({ listing, compareWith, t }) {
  const record = listing.horse_record ?? {};
  const mine = compareWith && horseRatings(horseTypeById(compareWith.typeId), t);
  return (
    <>
      <p className="shop-state">
        {t("Уровень", "Деңгей", "Level", "Деңгээл")} {listing.horse_level ?? 1}
        {" · "}{t("матчей", "матч", "matches", "матч")}: {record.matches ?? 0}
        {" · "}{t("побед", "жеңіс", "wins", "жеңиш")}: {record.wins ?? 0}
      </p>
      <dl className="ratings">
        {horseRatings(horseTypeById(listing.horse_type_id), t).map((row, index) => {
          const diff = mine ? row.value - mine[index].value : 0;
          return (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd>{row.value}{diff !== 0 && <em className={diff > 0 ? "up" : "down"}>{diff > 0 ? `+${diff}` : diff}</em>}</dd>
            </div>
          );
        })}
      </dl>
    </>
  );
}

function ListingCard({ t, listing, coins, selectedHorse, onPurchase, onCancel, isOwn }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const isHorse = listing.item_type === "horse";
  const item = isHorse ? null : itemById(listing.item_id);
  const type = isHorse ? horseTypeById(listing.horse_type_id) : null;
  const missing = listing.price - coins;

  async function run(action) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(marketError(err, t));
      setConfirming(false);
      setBusy(false);
    }
  }

  return (
    <article className="shop-card">
      {isHorse && <HorseThumb typeId={listing.horse_type_id} coatId={listing.horse_coat_id ?? undefined} />}
      <div className="shop-card-body">
        <header>
          <strong>{isHorse ? listing.horse_name : item?.name ?? slotText(listing.slot_key, "name", t)}</strong>
          <span>{isHorse
            ? `${type.name} · ${horseRole(type, t)}`
            : slotText(listing.slot_key, "name", t)}</span>
          <b className="lot-price">{formatCoins(listing.price)}<i className="coin" /></b>
        </header>

        {isHorse
          ? <HorseFacts listing={listing} compareWith={isOwn ? null : selectedHorse} t={t} />
          : <p className="shop-state">{slotText(listing.slot_key, "gain", t)}{item && ` · ${t("уровень", "деңгей", "level", "деңгээл")} ${item.tier}/3`}</p>}
        {!isOwn && <p className="shop-state">{t("Продаёт", "Сатушы", "Sold by", "Сатуучу")} {listing.seller_name}</p>}
        {error && <p className="lot-error" role="alert">{error}</p>}

        {isOwn ? (
          <button type="button" className="btn-line" disabled={busy} onClick={() => run(() => onCancel(listing.id))}>
            {t("Снять с продажи", "Сатудан алу", "Take off sale", "Сатуудан алуу")}
          </button>
        ) : confirming ? (
          <div className="pm-pair">
            <button type="button" className="btn-line" disabled={busy} onClick={() => setConfirming(false)}>{t("Отмена", "Бас тарту", "Cancel", "Жокко чыгаруу")}</button>
            <button type="button" className="btn-gold" disabled={busy} onClick={() => run(() => onPurchase(listing))}>
              {busy
                ? t("Покупаем…", "Сатып алынуда…", "Buying…", "Сатып алынууда…")
                : <>{t("Да, купить", "Иә, сатып алу", "Yes, buy", "Ооба, сатып алуу")} · {formatCoins(listing.price)}<i className="coin" /></>}
            </button>
          </div>
        ) : (
          <button type="button" className="btn-gold" disabled={missing > 0} onClick={() => setConfirming(true)}>
            {missing > 0
              ? <>{t("Не хватает", "Жетпейді", "You need", "Жетпейт")} {formatCoins(missing)}<i className="coin" /></>
              : t("Купить", "Сатып алу", "Buy", "Сатып алуу")}
          </button>
        )}
      </div>
    </article>
  );
}

function SellDialog({ t, draft, onSubmit, onClose }) {
  const [price, setPrice] = useState(draft.defaultPrice ?? 200);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const isHorse = draft.itemType === "horse";
  const name = isHorse ? draft.horseName : itemById(draft.itemId)?.name;

  async function handleSubmit(event) {
    event.preventDefault();
    const coins = Math.round(Number(price));
    if (!coins || coins < 1) {
      setError(t("Введи цену от 1 монеты", "Бағаны 1 монетадан бастап жаз", "Enter a price of 1 coin or more", "Бааны 1 тыйындан баштап жаз"));
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await onSubmit(draft.itemType, draft.itemId ?? null, draft.slotKey ?? null, draft.horseId ?? null, coins);
    } catch (err) {
      setError(marketError(err, t));
      setSubmitting(false);
    }
  }

  return (
    <div className="sell-overlay" role="dialog" aria-modal="true" aria-label={t("Продать", "Сату", "Sell", "Сатуу")}>
      <form className="pm" onSubmit={handleSubmit}>
        <h2>{t("Продать", "Сату", "Sell", "Сатуу")}: {name}</h2>
        <p>{isHorse
          ? t("Конь сразу уйдёт из конюшни на рынок. Пока его не купили, продажу можно отменить. Снаряжение и связь с конём не сохранятся.", "Ат қорадан бірден базарға шығады. Сатып алғанша сатудан алуға болады. Жабдығы мен атпен байланыс сақталмайды.", "The horse leaves your stable for the market right away. Until someone buys it, you can take it back. Its gear and your bond are not kept.", "Ат атканадан дароо базарга чыгат. Сатып алганга чейин кайра алса болот. Жабдыгы жана ат менен байланыш сакталбайт.")
          : t("Вещь сразу уйдёт на рынок. Пока её не купили, продажу можно отменить.", "Зат бірден базарға шығады. Сатып алғанша сатудан алуға болады.", "The item goes to the market right away. Until someone buys it, you can take it back.", "Буюм дароо базарга чыгат. Сатып алганга чейин кайра алса болот.")}</p>
        <label className="sell-price">
          <span>{t("Цена", "Бағасы", "Price", "Баасы")}</span>
          <input type="number" inputMode="numeric" min="1" step="1" value={price} onChange={(event) => setPrice(event.target.value)} autoFocus />
          <i className="coin" />
        </label>
        {error && <p className="lot-error" role="alert">{error}</p>}
        <div className="pm-pair">
          <button type="button" className="btn-line" onClick={onClose} disabled={submitting}>{t("Отмена", "Бас тарту", "Cancel", "Жокко чыгаруу")}</button>
          <button type="submit" className="btn-gold" disabled={submitting}>
            {submitting ? t("Выставляем…", "Қойылуда…", "Listing…", "Коюлууда…") : t("Выставить", "Сатуға қою", "List it", "Коюу")}
          </button>
        </div>
      </form>
    </div>
  );
}

export function Marketplace({ t, signedIn, onSignIn, profile, selectedHorse, listingDraft, onDraftClose, onPurchase, onListItem, onCancelListing, onGoToStable }) {
  // After putting something up for sale the player sees it among their own offers
  const [tab, setTab] = useState(listingDraft ? "mine" : "browse");
  const [filter, setFilter] = useState("all");
  const [listings, setListings] = useState([]);
  const [myListings, setMyListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState("");

  async function loadListings() {
    setFailed(false);
    try {
      const [all, mine] = await Promise.all([fetchActiveListings(), fetchMyListings()]);
      setListings(all);
      setMyListings(mine);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (signedIn) loadListings();
  }, [signedIn, tab]);

  if (!signedIn) {
    return (
      <div className="empty">
        <strong>{t("Рынок между игроками", "Ойыншылар базары", "Player market", "Оюнчулар базары")}</strong>
        <span>{t("Войди в аккаунт, чтобы покупать и продавать коней.", "Ат сатып алу және сату үшін аккаунтқа кір.", "Sign in to buy and sell horses.", "Ат сатып алуу жана сатуу үчүн аккаунтка кир.")}</span>
        <button type="button" className="qm-play" onClick={onSignIn}>{t("Войти", "Кіру", "Sign in", "Кирүү")}</button>
      </div>
    );
  }

  const myIds = new Set(myListings.map((listing) => listing.id));
  const offers = listings.filter((listing) => !myIds.has(listing.id));
  // The filter only appears when there is something to tell apart
  const mixed = new Set(offers.map((listing) => listing.item_type)).size > 1;
  const shown = tab === "mine" ? myListings : offers.filter((listing) => !mixed || filter === "all" || listing.item_type === filter);

  async function handlePurchase(listing) {
    const result = await purchaseListing(listing.id);
    await onPurchase(result, listing.price);
    setNotice(listing.item_type === "horse"
      ? t(`${listing.horse_name} теперь в твоей конюшне`, `${listing.horse_name} енді сенің қораңда`, `${listing.horse_name} is now in your stable`, `${listing.horse_name} эми сенин атканаңда`)
      : t("Куплено. Надеть можно в карточке коня", "Сатып алынды. Аттың карточкасында кигізуге болады", "Bought. Put it on from the horse's card", "Сатып алынды. Аттын карточкасынан кийгизсе болот"));
    await loadListings();
  }

  async function handleCancel(listingId) {
    await onCancelListing(listingId);
    await loadListings();
  }

  async function handleListItem(...draft) {
    await onListItem(...draft);
    setTab("mine");
    await loadListings();
  }

  function openTab(id) {
    setNotice("");
    setTab(id);
  }

  const segment = (id, active, label, onClick) => (
    <button key={id} type="button" className={active ? "active" : ""} aria-pressed={active} onClick={onClick}>{label}</button>
  );

  return (
    <div className="shop market">
      {listingDraft && <SellDialog t={t} draft={listingDraft} onSubmit={handleListItem} onClose={onDraftClose} />}

      <div className="market-bar">
        <div className="segments">
          {segment("browse", tab === "browse", t("Купить", "Сатып алу", "Buy", "Сатып алуу"), () => openTab("browse"))}
          {segment("mine", tab === "mine", `${t("Мои продажи", "Менің сатуым", "My offers", "Менин сатуум")}${myListings.length ? ` · ${myListings.length}` : ""}`, () => openTab("mine"))}
        </div>
        {tab === "browse" && mixed && (
          <div className="segments">
            {segment("all", filter === "all", t("Всё", "Бәрі", "All", "Баары"), () => setFilter("all"))}
            {segment("horse", filter === "horse", t("Кони", "Аттар", "Horses", "Аттар"), () => setFilter("horse"))}
            {segment("equipment", filter === "equipment", t("Снаряжение", "Жабдық", "Gear", "Жабдык"), () => setFilter("equipment"))}
          </div>
        )}
      </div>

      {notice && (
        <div className="market-notice" role="status">
          <span>{notice}</span>
          <button type="button" className="btn-line" onClick={onGoToStable}>{t("Мои кони", "Аттарым", "My horses", "Аттарым")}</button>
        </div>
      )}

      {loading ? (
        <p className="screen-note">{t("Загружаем…", "Жүктелуде…", "Loading…", "Жүктөлүүдө…")}</p>
      ) : failed ? (
        <div className="empty">
          <strong>{t("Рынок не загрузился", "Базар жүктелмеді", "The market did not load", "Базар жүктөлгөн жок")}</strong>
          <span>{t("Проверь интернет и попробуй ещё раз.", "Интернетті тексеріп, қайта көр.", "Check your connection and try again.", "Интернетти текшерип, кайра көр.")}</span>
          <button type="button" className="btn-line" onClick={() => { setLoading(true); loadListings(); }}>{t("Повторить", "Қайталау", "Try again", "Кайталоо")}</button>
        </div>
      ) : shown.length === 0 ? (
        <div className="empty">
          <strong>{tab === "mine" ? t("Ты ничего не продаёшь", "Сен ештеңе сатпайсың", "You are not selling anything", "Сен эч нерсе сатпайсың") : t("Сейчас ничего не продают", "Қазір ештеңе сатылмайды", "Nothing is on sale right now", "Азыр эч нерсе сатылбайт")}</strong>
          <span>{t("Своего коня можно выставить из его карточки в «Мои кони».", "Өз атыңды «Аттарым» бөліміндегі карточкасынан сатуға қоясың.", "You can sell your own horse from its card in My horses.", "Өз атыңды «Аттарым» бөлүмүндөгү карточкасынан сатууга коёсуң.")}</span>
          <button type="button" className="btn-line" onClick={onGoToStable}>{t("Мои кони", "Аттарым", "My horses", "Аттарым")}</button>
        </div>
      ) : (
        <>
          {shown.map((listing) => (
            <ListingCard
              key={listing.id}
              t={t}
              listing={listing}
              coins={profile.coins ?? 0}
              selectedHorse={selectedHorse}
              onPurchase={handlePurchase}
              onCancel={handleCancel}
              isOwn={tab === "mine"}
            />
          ))}
          {tab === "browse" && (
            <p className="screen-note">
              {shown.some((listing) => listing.item_type === "horse") && <>{t("Цифры рядом: разница с конём", "Жанындағы сан: мына атпен айырмасы", "Small numbers compare with", "Жанындагы сан: бул ат менен айырмасы")} {selectedHorse.name}. </>}
              {t("Своего коня можно продать из его карточки.", "Өз атыңды карточкасынан сатуға болады.", "You can sell your own horse from its card.", "Өз атыңды карточкасынан сатса болот.")}
            </p>
          )}
        </>
      )}
    </div>
  );
}
