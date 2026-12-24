/** How to add the game to the home screen by hand. The first step is always opening the site in the right browser. */
export function installSteps(phone, t) {
  return phone === "ios"
    ? [
        t("Открой kokpar.online в Safari", "kokpar.online сайтын Safari-де аш", "Open kokpar.online in Safari", "kokpar.online сайтын Safari'де ач"),
        t("Нажми «Поделиться», это квадрат со стрелкой вверх. Если его не видно, сначала нажми ⋯", "«Бөлісу» батырмасын бас, ол жоғары жебесі бар шаршы. Көрінбесе, алдымен ⋯ бас", "Tap Share, the square with an arrow pointing up. If you can't see it, tap ⋯ first", "«Бөлүшүү» баскычын бас, ал өйдө жебеси бар чарчы. Көрүнбөсө, адегенде ⋯ бас"),
        t("Выбери «На экран „Домой“» и «Добавить»", "«Басты экранға» тармағын, сосын «Қосу» дегенді таңда", "Choose Add to Home Screen, then Add", "«Башкы экранга», андан кийин «Кошууну» танда")
      ]
    : [
        t("Открой kokpar.online в Chrome", "kokpar.online сайтын Chrome-да аш", "Open kokpar.online in Chrome", "kokpar.online сайтын Chrome'до ач"),
        t("Открой меню ⋮ справа вверху", "Оң жақ жоғарыдағы ⋮ мәзірін аш", "Open the ⋮ menu at the top right", "Оң жактагы жогорку ⋮ менюну ач"),
        t("Выбери «Добавить на главный экран» и «Установить»", "«Басты экранға қосу», сосын «Орнату» дегенді таңда", "Choose Add to Home screen, then Install", "«Башкы экранга кошуу», андан кийин «Орнотууну» танда")
      ];
}
