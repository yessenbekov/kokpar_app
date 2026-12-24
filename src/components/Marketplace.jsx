import { useEffect, useState } from "react";
import { Loader2, ShoppingBag, X } from "lucide-react";
import { itemById, SHOP_HORSES } from "../app/shopItems.js";
import { fetchActiveListings, fetchMyListings, purchaseListing } from "../app/marketplaceStore.js";

function formatCoins(value) {
  return new Intl.NumberFormat("ru-RU").format(value);
}

const SLOT_LABELS = {
  saddle: ["Седло", "Ер", "Saddle", "Ээр"],
  bridle: ["Узда", "Жүген", "Bridle", "Жүгөн"],
  blanket: ["Попона", "Тоқым", "Blanket", "Токум"],
  legWraps: ["Бинты", "Байлау", "Leg wraps", "Байлам"]
};

function slotLabel(slot, t) {
  return SLOT_LABELS[slot] ? t(...SLOT_LABELS[slot]) : slot;
}

function horseTypeName(typeId) {
  const horse = SHOP_HORSES.find((h) => h.typeId === typeId);
  if (horse) return horse.name;
  if (typeId === "argymak") return "Арғымақ";
  return typeId ?? "";
}

function tierStars(tier) {
  return "★".repeat(Math.max(1, Math.min(tier ?? 1, 5)));
}

function ListingCard({ t, listing, profile, onPurchase, onCancel, isOwn }) {
  const [confirmBuy, setConfirmBuy] = useState(false);
  const [buying, setBuying] = useState(false);
  const [buyError, setBuyError] = useState("");

  const item = listing.item_type === "equipment" ? itemById(listing.item_id) : null;
  const canAfford = profile.coins >= listing.price;

  async function handleBuy() {
    if (!confirmBuy) {
      setConfirmBuy(true);
      return;
    }
    setBuying(true);
    setBuyError("");
    try {
      const result = await purchaseListing(listing.id);
      onPurchase(result, listing.price);
    } catch (err) {
      setBuyError(err.message ?? t("Купить не вышло", "Сатып алу сәтсіз", "Purchase failed", "Сатып алуу ишке ашкан жок"));
      setConfirmBuy(false);
    } finally {
      setBuying(false);
    }
  }

  return (
    <div className="listing-card">
      <div className="listing-card-type">
        {listing.item_type === "equipment"
          ? slotLabel(listing.slot_key, t)
          : t("Конь", "Ат", "Horse", "Ат")}
      </div>
      <div className="listing-card-name">
        {listing.item_type === "equipment"
          ? (item?.name ?? listing.item_id)
          : `${horseTypeName(listing.horse_type_id)} · ${listing.horse_name}`}
      </div>
      {listing.item_type === "equipment" && item && (
        <div className="listing-card-tier">{tierStars(item.tier)}</div>
      )}
      {listing.item_type === "horse" && (
        <div className="listing-card-tier">{t("Уровень", "Деңгей", "Level", "Деңгээл")} {listing.horse_level ?? 1}</div>
      )}
      <div className="listing-card-seller">{t("Продаёт", "Сатушы", "Seller", "Сатуучу")}: {listing.seller_name}</div>
      <div className="listing-card-price">
        <strong>{formatCoins(listing.price)}</strong><i className="coin" />
      </div>

      {buyError && <div className="listing-buy-error">{buyError}</div>}

      {isOwn ? (
        <button
          type="button"
          className="listing-cancel-btn"
          onClick={() => onCancel(listing.id)}
        >
          {t("Снять с продажи", "Сатудан алу", "Take off sale", "Сатуудан алуу")}
        </button>
      ) : confirmBuy ? (
        <div className="listing-confirm-row">
          <span>{t("Купить за", "Сатып алу:", "Buy for", "Сатып алуу:")} {formatCoins(listing.price)}<i className="coin" />?</span>
          <button
            type="button"
            className="listing-confirm-yes"
            onClick={handleBuy}
            disabled={buying}
          >
            {buying ? "…" : t("Да", "Иә", "Yes", "Ооба")}
          </button>
          <button
            type="button"
            className="listing-confirm-no"
            onClick={() => { setConfirmBuy(false); setBuyError(""); }}
            disabled={buying}
          >
            {t("Нет", "Жоқ", "No", "Жок")}
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="listing-buy-btn"
          onClick={handleBuy}
          disabled={!canAfford}
          
        >
          {canAfford
            ? t("Купить", "Сатып алу", "Buy", "Сатып алуу")
            : <>{t("Не хватает", "Жетпейді", "You need", "Жетпейт")} {formatCoins(listing.price - profile.coins)}<i className="coin" /></>}
        </button>
      )}
    </div>
  );
}

function SellModal({ t, draft, onSubmit, onCancel }) {
  const [price, setPrice] = useState(draft.defaultPrice ?? 200);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const item = draft.itemType === "equipment" ? itemById(draft.itemId) : null;
  const label = draft.itemType === "equipment"
    ? (item?.name ?? draft.itemId ?? "")
    : (draft.horseName ?? "");

  async function handleSubmit(e) {
    e.preventDefault();
    const parsedPrice = Math.round(Number(price));
    if (!parsedPrice || parsedPrice < 1) {
      setError(t("Введи цену от 1 монеты", "Бағаны 1 монетадан бастап жаз", "Enter a price of 1 coin or more", "Бааны 1 тыйындан баштап жаз"));
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await onSubmit(draft.itemType, draft.itemId ?? null, draft.slotKey ?? null, draft.horseId ?? null, parsedPrice);
    } catch (err) {
      setError(err.message ?? t("Не вышло, попробуй ещё раз", "Болмады, қайта көр", "That failed, try again", "Болбоду, кайра көр"));
      setSubmitting(false);
    }
  }

  return (
    <div className="listing-form-overlay">
      <div className="listing-form-modal">
        <div className="listing-form-header">
          <ShoppingBag size={16} strokeWidth={2.4} />
          <span>{t("Выставить на продажу", "Сатуға қою", "Put up for sale", "Сатууга коюу")}</span>
          <button type="button" className="listing-form-close" onClick={onCancel} aria-label={t("Закрыть", "Жабу", "Close", "Жабуу")}>
            <X size={15} strokeWidth={2.5} />
          </button>
        </div>
        <div className="listing-form-item">{label}</div>
        {item && (
          <div className="listing-form-slot">
            {slotLabel(item.slot, t)} · {tierStars(item.tier)}
          </div>
        )}
        <form onSubmit={handleSubmit} className="listing-form-body">
          <input
            type="number"
            min="1"
            step="1"
            className="listing-price-input"
            placeholder={t("Цена в монетах", "Бағасы, монета", "Price in coins", "Баасы, тыйын")}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            aria-label={t("Цена", "Бағасы", "Price", "Баасы")}
            autoFocus
          />
          {error && <div className="listing-buy-error">{error}</div>}
          <div className="listing-form-actions">
            <button type="submit" className="listing-submit-btn" disabled={submitting}>
              {submitting ? t("Выставляем…", "Қойылуда…", "Listing…", "Коюлууда…") : t("Выставить", "Сатуға қою", "List it", "Коюу")}
            </button>
            <button type="button" className="listing-cancel-btn" onClick={onCancel} disabled={submitting}>
              {t("Отмена", "Бас тарту", "Cancel", "Жокко чыгаруу")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function Marketplace({ t, signedIn, onSignIn, profile, listingDraft, onPurchase, onListItem, onCancelListing }) {
  const [tab, setTab] = useState("browse");
  const [listings, setListings] = useState([]);
  const [myListings, setMyListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filterType, setFilterType] = useState("all");
  const [activeDraft, setActiveDraft] = useState(listingDraft ?? null);

  // Open sell modal when listingDraft prop changes
  useEffect(() => {
    if (listingDraft) {
      setActiveDraft(listingDraft);
    }
  }, [listingDraft]);

  async function loadListings() {
    setLoading(true);
    setError("");
    try {
      const [all, mine] = await Promise.all([fetchActiveListings(), fetchMyListings()]);
      setListings(all);
      setMyListings(mine);
    } catch (err) {
      setError(err.message ?? t("Не загрузилось", "Жүктелмеді", "Could not load", "Жүктөлгөн жок"));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadListings();
  }, [tab]);

  const myIds = new Set(myListings.map((l) => l.id));

  const filteredListings = listings.filter((l) => {
    if (filterType === "equipment") return l.item_type === "equipment";
    if (filterType === "horse") return l.item_type === "horse";
    return true;
  });

  async function handlePurchase(result, cost) {
    onPurchase?.(result, cost);
    await loadListings();
  }

  async function handleCancel(listingId) {
    try {
      await onCancelListing?.(listingId);
      await loadListings();
    } catch (err) {
      setError(err.message ?? t("Снять не вышло", "Алынбады", "Could not remove", "Алынган жок"));
    }
  }

  async function handleListItem(itemType, itemId, slotKey, horseId, price) {
    await onListItem?.(itemType, itemId, slotKey, horseId, price);
    setActiveDraft(null);
    await loadListings();
  }

  if (!signedIn) {
    return (
      <div className="empty">
        <strong>{t("Рынок между игроками", "Ойыншылар базары", "Player market", "Оюнчулар базары")}</strong>
        <span>{t("Войди в аккаунт, чтобы покупать и продавать коней.", "Ат сатып алу және сату үшін аккаунтқа кір.", "Sign in to buy and sell horses.", "Ат сатып алуу жана сатуу үчүн аккаунтка кир.")}</span>
        <button type="button" className="qm-play" onClick={onSignIn}>{t("Войти", "Кіру", "Sign in", "Кирүү")}</button>
      </div>
    );
  }

  return (
    <div className="marketplace-panel">
      {activeDraft && (
        <SellModal
          t={t}
          draft={activeDraft}
          onSubmit={handleListItem}
          onCancel={() => setActiveDraft(null)}
        />
      )}

      <div className="marketplace-header">
        <div className="marketplace-tabs">
          <button
            type="button"
            className={tab === "browse" ? "market-filter-btn active" : "market-filter-btn"}
            onClick={() => setTab("browse")}
          >
            {t("Все лоты", "Барлық лот", "All offers", "Бардык лот")}
          </button>
          <button
            type="button"
            className={tab === "mine" ? "market-filter-btn active" : "market-filter-btn"}
            onClick={() => setTab("mine")}
          >
            {t("Мои", "Менікі", "Mine", "Меники")} {myListings.length > 0 && `(${myListings.length})`}
          </button>
        </div>
      </div>

      {tab === "browse" && (
        <>
          <div className="market-filter-row">
            {[["all", t("Всё", "Бәрі", "All", "Баары")], ["equipment", t("Снаряжение", "Жабдық", "Gear", "Жабдык")], ["horse", t("Кони", "Аттар", "Horses", "Аттар")]].map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={filterType === key ? "market-filter-btn active" : "market-filter-btn"}
                onClick={() => setFilterType(key)}
              >
                {label}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="marketplace-loading">
              <Loader2 size={20} strokeWidth={2.2} className="spin-icon" />
              <span>{t("Загружаем…", "Жүктелуде…", "Loading…", "Жүктөлүүдө…")}</span>
            </div>
          ) : error ? (
            <div className="marketplace-error">{error}</div>
          ) : filteredListings.length === 0 ? (
            <div className="marketplace-empty">{t("Сейчас никто ничего не продаёт", "Қазір ешкім ештеңе сатпайды", "Nothing is on sale right now", "Азыр эч ким эч нерсе сатпайт")}</div>
          ) : (
            <div className="listing-grid">
              {filteredListings.map((listing) => (
                <ListingCard
                  t={t}
                  key={listing.id}
                  listing={listing}
                  profile={profile}
                  onPurchase={handlePurchase}
                  onCancel={handleCancel}
                  isOwn={myIds.has(listing.id)}
                />
              ))}
            </div>
          )}
        </>
      )}

      {tab === "mine" && (
        <>
          {loading ? (
            <div className="marketplace-loading">
              <Loader2 size={20} strokeWidth={2.2} className="spin-icon" />
              <span>{t("Загружаем…", "Жүктелуде…", "Loading…", "Жүктөлүүдө…")}</span>
            </div>
          ) : error ? (
            <div className="marketplace-error">{error}</div>
          ) : myListings.length === 0 ? (
            <div className="marketplace-empty">{t("Ты пока ничего не продаёшь. Коня можно выставить из его карточки.", "Сен әзірге ештеңе сатпайсың. Атты оның карточкасынан сатуға қоюға болады.", "You are not selling anything. A horse can be listed from its card.", "Сен азырынча эч нерсе сатпайсың. Атты анын карточкасынан коюуга болот.")}</div>
          ) : (
            <div className="listing-grid">
              {myListings.map((listing) => (
                <ListingCard
                  t={t}
                  key={listing.id}
                  listing={listing}
                  profile={profile}
                  onPurchase={handlePurchase}
                  onCancel={handleCancel}
                  isOwn={true}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
