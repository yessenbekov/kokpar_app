import { useEffect, useState } from "react";
import { getInstallPrompt, isInPwa, isIos, onInstallPromptAvailable } from "../app/pwa.js";
import { SPONSORS } from "../app/sponsors.js";

const EMAIL = "talgat.yessenbekov@gmail.com";
const CARD = "4400 4302 9438 5213";
const INSTAGRAM = "https://instagram.com/kokpar.online";

function List({ items }) {
  return <ul className="ab-list">{items.map((item) => <li key={item}>{item}</li>)}</ul>;
}

function CopyButton({ text, t }) {
  const [state, setState] = useState("");

  useEffect(() => {
    if (!state) return undefined;
    const timer = setTimeout(() => setState(""), 1800);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("done");
    } catch {
      setState("failed"); // no clipboard access: the text itself can be selected
    }
  }

  return (
    <button type="button" className="btn-line" onClick={copy}>
      {state === "done"
        ? t("Скопировано", "Көшірілді", "Copied", "Көчүрүлдү")
        : state === "failed"
          ? t("Выдели вручную", "Қолмен белгіле", "Select it by hand", "Колуң менен белгиле")
          : t("Скопировать", "Көшіру", "Copy", "Көчүрүү")}
    </button>
  );
}

function Install({ t }) {
  const [phone, setPhone] = useState(() => (isIos() ? "ios" : "android"));
  const [prompt, setPrompt] = useState(() => getInstallPrompt());

  useEffect(() => onInstallPromptAvailable(setPrompt), []);

  async function install() {
    prompt.prompt();
    await prompt.userChoice;
    setPrompt(null); // the browser lets it be shown only once
  }

  const steps = phone === "ios"
    ? [
        t("Открой kokpar.online в Safari", "kokpar.online сайтын Safari-де аш", "Open kokpar.online in Safari", "kokpar.online сайтын Safari'де ач"),
        t("Нажми «Поделиться», это квадрат со стрелкой вверх", "«Бөлісу» батырмасын бас, ол жоғары жебесі бар шаршы", "Tap Share, the square with an arrow pointing up", "«Бөлүшүү» баскычын бас, ал өйдө жебеси бар чарчы"),
        t("Выбери «На экран „Домой“» и «Добавить»", "«Басты экранға» тармағын, сосын «Қосу» дегенді таңда", "Choose Add to Home Screen, then Add", "«Башкы экранга», андан кийин «Кошууну» танда")
      ]
    : [
        t("Открой kokpar.online в Chrome", "kokpar.online сайтын Chrome-да аш", "Open kokpar.online in Chrome", "kokpar.online сайтын Chrome'до ач"),
        t("Открой меню ⋮ справа вверху", "Оң жақ жоғарыдағы ⋮ мәзірін аш", "Open the ⋮ menu at the top right", "Оң жактагы жогорку ⋮ менюну ач"),
        t("Выбери «Добавить на главный экран» и «Установить»", "«Басты экранға қосу», сосын «Орнату» дегенді таңда", "Choose Add to Home screen, then Install", "«Башкы экранга кошуу», андан кийин «Орнотууну» танда")
      ];

  return (
    <section>
      <h3>{t("Установи на телефон", "Телефонға орнат", "Install it on your phone", "Телефонго орнот")}</h3>
      <p>{t("Игра откроется с иконки и на весь экран, без адресной строки.", "Ойын белгішеден, мекенжай жолағынсыз, толық экранда ашылады.", "The game opens from an icon and fills the screen, with no address bar.", "Оюн белгичеден, дарек сабы жок, толук экранда ачылат.")}</p>
      {prompt ? (
        <button type="button" className="btn-gold" onClick={install}>{t("Установить", "Орнату", "Install", "Орнотуу")}</button>
      ) : (
        <>
          <div className="tabs" role="tablist">
            {[["ios", "iPhone"], ["android", "Android"]].map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={phone === id} className={phone === id ? "active" : ""} onClick={() => setPhone(id)}>{label}</button>
            ))}
          </div>
          <ol className="ab-steps">{steps.map((step) => <li key={step}>{step}</li>)}</ol>
        </>
      )}
    </section>
  );
}

export function AboutGame({ t, onPlay }) {
  const partners = SPONSORS.filter((sponsor) => sponsor.logo);

  return (
    <div className="tab-pane">
      <div className="ab">
        <header className="ab-hero">
          <img src="/images/about/stadium.webp" alt="" />
          <div>
            <h3>{t("Көкпар в твоём телефоне", "Көкпар телефоныңда", "Kokpar on your phone", "Көк бөрү телефонуңда")}</h3>
            <p>{t(
              "Народная конная игра в 3D: подними серке, отбейся от соперников и забрось его в казан. Играть можно сразу в браузере, бесплатно.",
              "Ұлттық ат ойыны 3D форматында: серкені көтер, қарсыластардан қорған, қазанға таста. Браузерде бірден, тегін ойнауға болады.",
              "The traditional horseback game in 3D: pick up the serke, fend off your rivals and throw it into the kazan. Play right in the browser, for free.",
              "Элдик ат оюну 3D форматта: серкени көтөр, атаандаштардан корго, казанга ташта. Браузерде дароо, акысыз ойносо болот."
            )}</p>
            <button type="button" className="btn-gold" onClick={onPlay}>{t("Играть", "Ойнау", "Play", "Ойноо")}</button>
          </div>
        </header>

        <section>
          <h3>{t("Уже в игре", "Ойында қазір бар", "In the game now", "Оюнда азыр бар")}</h3>
          <List items={[
            t("Матчи от 1×1 до 5×5 против компьютера", "Компьютерге қарсы 1×1-ден 5×5-ке дейінгі матчтар", "Matches from 1×1 to 5×5 against the computer", "Компьютерге каршы 1×1ден 5×5ке чейинки матчтар"),
            t("Комнаты для игры с друзьями по ссылке", "Достармен сілтеме арқылы ойнайтын бөлмелер", "Rooms to play with friends by link", "Достор менен шилтеме аркылуу ойноочу бөлмөлөр"),
            t("Две арены: крытый стадион и степь", "Екі арена: жабық стадион және дала", "Two arenas: an indoor stadium and the steppe", "Эки арена: жабык стадион жана талаа"),
            t("Своя конюшня, снаряжение и рынок между игроками", "Өз атқораң, ер-тұрман және ойыншылар арасындағы базар", "Your own stable, gear and a market between players", "Өз атканаң, ат жабдык жана оюнчулар арасындагы базар")
          ]} />
        </section>

        <section>
          <h3>{t("Что дальше", "Әрі қарай не болады", "What comes next", "Мындан ары эмне болот")}</h3>
          <List items={[
            t("Дерево развития: новые кони и снаряжение за матчи", "Даму ағашы: матчтар үшін жаңа аттар мен ер-тұрман", "A progression tree: new horses and gear for playing", "Өнүгүү дарагы: матчтар үчүн жаңы аттар жана жабдык"),
            t("Рейтинг игроков", "Ойыншылар рейтингі", "Player rankings", "Оюнчулар рейтинги"),
            t("Больше пород, арен и снаряжения", "Көбірек тұқым, арена және ер-тұрман", "More breeds, arenas and gear", "Көбүрөөк тукум, арена жана жабдык"),
            t("Приложения для iPhone и Android", "iPhone және Android қосымшалары", "Apps for iPhone and Android", "iPhone жана Android колдонмолору")
          ]} />
          <a className="btn-line" href={INSTAGRAM} target="_blank" rel="noopener noreferrer">{t("Следить в Instagram", "Instagram-да бақылау", "Follow on Instagram", "Instagram'дан көз салуу")}</a>
        </section>

        <section>
          <h3>{t("Спонсоры арены", "Арена демеушілері", "Arena sponsors", "Арена демөөрчүлөрү")}</h3>
          <div className="ab-sponsors">
            {partners.map((sponsor) => (
              <div key={sponsor.logo} style={{ background: sponsor.background, color: sponsor.text }}>
                <img src={sponsor.logo} alt="" />
                <strong>{sponsor.lines.map((line) => <span key={line}>{line}</span>)}</strong>
              </div>
            ))}
          </div>
          <p>{t(
            "Здесь может быть и твой бренд: на щитах у поля, больших экранах и на песке арены.",
            "Мұнда сенің брендің де бола алады: алаң жиегіндегі тақталарда, үлкен экрандарда және арена құмында.",
            "Your brand can be here too: on the boards by the field, the big screens and the arena sand.",
            "Бул жерде сенин брендиң да боло алат: талаа четиндеги такталарда, чоң экрандарда жана арена кумунда."
          )}</p>
          <a className="btn-line" href={`mailto:${EMAIL}?subject=${encodeURIComponent(t("Спонсорство Көкпар", "Көкпар демеушілігі", "Kokpar sponsorship", "Көк бөрү демөөрчүлүгү"))}`}>{t("Стать спонсором", "Демеуші болу", "Become a sponsor", "Демөөрчү болуу")}</a>
        </section>

        {!isInPwa() && <Install t={t} />}

        <section>
          <h3>{t("Кто делает игру", "Ойынды кім жасайды", "Who makes the game", "Оюнду ким жасайт")}</h3>
          <p>{t(
            "Меня зовут Талгат. Я делаю Көкпар один, в свободное время, без студии и инвесторов. Поэтому каждое сообщение от игроков доходит прямо до меня.",
            "Менің атым Талғат. Көкпарды бос уақытымда, студиясыз және инвесторсыз жалғыз жасаймын. Сондықтан ойыншылардың әр хабары тікелей маған жетеді.",
            "My name is Talgat. I make Kokpar alone, in my free time, without a studio or investors, so every message from players reaches me directly.",
            "Менин атым Талгат. Көк бөрүнү бош убактымда, студиясыз жана инвесторсуз жалгыз жасайм. Ошондуктан оюнчулардын ар бир билдирүүсү түз мага жетет."
          )}</p>
          <p>{t("Нашёл ошибку или есть идея? Напиши:", "Қате таптың ба, идеяң бар ма? Жаз:", "Found a bug or have an idea? Write to me:", "Ката таптыңбы, идеяң барбы? Жаз:")}</p>
          <div className="ab-copy"><a href={`mailto:${EMAIL}`}>{EMAIL}</a><CopyButton text={EMAIL} t={t} /></div>
        </section>

        <section>
          <h3>{t("Поддержать", "Қолдау көрсету", "Support the game", "Колдоо көрсөтүү")}</h3>
          <p>{t(
            "Можно перевести любую сумму на карту. Деньги идут на серверы, модели и музыку. Преимущества в игре это не даёт.",
            "Картаға кез келген соманы аударуға болады. Ақша серверлерге, модельдерге және музыкаға жұмсалады. Ойында артықшылық бермейді.",
            "You can transfer any amount to the card. The money goes to servers, models and music. It gives no advantage in the game.",
            "Картага каалаган сумманы которсо болот. Акча серверлерге, моделдерге жана музыкага жумшалат. Оюнда артыкчылык бербейт."
          )}</p>
          <div className="ab-copy"><span><b>{CARD}</b>Талгат Е.</span><CopyButton text={CARD.replaceAll(" ", "")} t={t} /></div>
        </section>
      </div>
    </div>
  );
}
