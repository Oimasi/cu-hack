const extras = [
  ["Пелагия", "Глубины", deepSea],
  ["Меридиан", "Мировое время", watchFace],
  ["Экспресс", "Железная дорога", train],
  ["Бит-бокс", "Драм-машина", beats],
  ["Éther", "Парфюмерия", scent],
  ["Кварталы", "Городской конструктор", city],
  ["Сгиб", "Оригами", fold],
  ["Корочка", "Пиццерия", pizza],
  ["Иллюзия", "Оп-арт", optical],
  ["За окном", "Погода", weather],
  ["Kickflip", "Скейт-шоп", deck],
  ["Оракул", "Карты дня", oracle],
  ["Колер", "Палитры", swatch],
  ["Бюро 45", "Планировки", blueprint],
  ["Ча Дао", "Чайная", tea],
  ["После двух", "Неон", neon],
  ["Клик", "Клавиатуры", keys],
  ["Тихий пруд", "Сад кои", pond],
  ["Этюд", "Шахматы", chess],
  ["Полюс", "Северное сияние", lights],
];
function head(brand, caption) {
  return "<header><b>" + brand + "</b><span>" + caption + "</span></header>";
}
function control(label, min, max, value) {
  return `<label>${label} <input type="range" min="${min}" max="${max}" value="${value}"></label>`;
}
function updateRange(f) {
  const input = $("input");
  input.oninput = () => f(+input.value);
  input.oninput();
}
function color(c) {
  main.style.setProperty("--c", c);
}
function dots(n, size = 600) {
  seed = 476;
  return repeat(
    n,
    () =>
      `<circle cx="${rnd() * size}" cy="${rnd() * size}" r="${rnd() * 2}" fill="white" opacity="${rnd()}"/>`,
  );
}
function deepSea() {
  main.innerHTML =
    head("◎ Пелагия", "Атлас глубин") +
    "<article><h1></h1><p></p></article><aside></aside><footer>" +
    control("Погружение", 0, 100, 23) +
    "<output></output></footer>";
  updateRange((v) => {
    const i = Math.floor(v / 34);
    color(["#65f7ff", "#f39aff", "#ff784b"][i]);
    $("output").textContent = v * 10 + " м";
    $("h1").textContent = ["Лагуна", "Сумерки", "Бездна"][i];
    $("p").textContent = [
      "Свет проникает сквозь толщу воды.",
      "Здесь почти исчезают краски.",
      "В темноте вспыхивают живые огни.",
    ][i];
    $("aside").innerHTML = svg(
      dots(330) +
        `<g transform="rotate(${v * 0.32 - 20} 300 300)" fill="none" stroke="currentColor">` +
        repeat(
          46,
          (j) =>
            `<path opacity=".6" stroke-width="${j % 4 ? 1 : 3}" d="M${145 + j * 7} 240 q${40 * Math.sin(j + v)} 70 0 135 t${50 * Math.sin(j)} ${90 + (j % 7) * 18}"/>`,
        ) +
        repeat(
          38,
          (j) =>
            `<ellipse cx="300" cy="${240 - 4 * j}" rx="${190 * Math.sqrt(1 - (j / 38) ** 2)}" ry="${56 - j}" opacity=".72"/>`,
        ) +
        repeat(
          29,
          (j) =>
            `<path d="M300 75 Q${j * 19 + 34} 114 ${120 + j * 13} 253" opacity=".55"/>`,
        ) +
        "</g>",
    );
  });
}
function watchFace() {
  main.innerHTML =
    head("Меридиан", "Мировое время") +
    "<section><aside></aside><article><h1></h1><output></output><div>" +
    buttons(["Москва", "Токио", "Лондон"]) +
    "</div></article></section>";
  let zone;
  function draw() {
    const t = new Date().toLocaleTimeString("en-GB", { timeZone: zone }),
      [h, m, s] = t.split(":").map(Number);
    $("output").textContent = t;
    $("aside").innerHTML = svg(
      repeat(
        60,
        (j) =>
          `<path transform="rotate(${6 * j} 300 300)" stroke="#20201f" stroke-width="${j % 5 ? 3 : 12}" d="M300 18v${j % 5 ? 20 : 52}"/>`,
      ) +
        [h * 30 + m / 2, m * 6, s * 6]
          .map(
            (a, j) =>
              `<path transform="rotate(${a} 300 300)" stroke="${j === 2 ? "#fe3519" : "#20201f"}" stroke-width="${[24, 15, 6][j]}" d="M300 345V${[145, 85, 40][j]}"/>`,
          )
          .join("") +
        '<circle cx="300" cy="300" r="17" fill="#fe3519"/>',
    );
  }
  choose((i) => {
    zone = ["Europe/Moscow", "Asia/Tokyo", "Europe/London"][i];
    $("h1").textContent = ["Москва", "Токио", "Лондон"][i];
    draw();
  });
  tick = setInterval(draw, 1000);
}
function train() {
  main.innerHTML =
    head("➟ Экспресс", "Летнее расписание · 2027") +
    "<section><article><small>Плацкарт　 /　 Вагон 07</small><h1>Москва <i>➝</i> <span></span></h1><footer><strong></strong><span>12 июля</span><span>Место 23</span></footer></article><aside>№ 017<br><div></div>014 762 325</aside></section><footer>Куда едем?<div>" +
    buttons(["Казань", "Псков", "Сочи"]) +
    "</div></footer>";
  choose((i) => {
    $("h1 span").textContent = ["Казань", "Псков", "Сочи"][i];
    $("strong").textContent = ["08:20", "13:47", "21:15"][i];
  });
}
function beats() {
  main.innerHTML =
    head("БИТ-БОКС", "BB–08　 /　 120 BPM") +
    "<article></article><footer><button>▶ Играть</button><button>Очистить</button></footer>";
  const rows = ["Бочка", "Малый", "Хэт", "Том"];
  $("article").innerHTML = rows
    .map(
      (r, j) =>
        "<div>" +
        r +
        repeat(
          8,
          (k) =>
            `<button aria-label="${r} ${k + 1}" aria-pressed="${[[0, 3, 4], [2, 6], [1, 3, 5, 7], [5]][j].includes(k)}"></button>`,
        ) +
        "</div>",
    )
    .join("");
  const pads = [...main.querySelectorAll("article button")];
  pads.forEach(
    (b) =>
      (b.onclick = () => (b.ariaPressed = String(b.ariaPressed !== "true"))),
  );
  $("footer button:last-child").onclick = () =>
    pads.forEach((b) => (b.ariaPressed = "false"));
  let n = 0;
  function hit() {
    pads.forEach((b, i) => {
      b.classList.toggle("now", i % 8 === n);
      if (i % 8 !== n || b.ariaPressed === "false") return;
      const t = audio.currentTime,
        o = audio.createOscillator(),
        g = audio.createGain(),
        r = i >> 3;
      o.type = ["sine", "triangle", "square", "sine"][r];
      o.frequency.setValueAtTime([145, 420, 7100, 250][r], t);
      o.frequency.exponentialRampToValueAtTime(
        [43, 120, 4000, 96][r],
        t + 0.09,
      );
      g.gain.setValueAtTime([0.33, 0.16, 0.025, 0.18][r], t);
      g.gain.exponentialRampToValueAtTime(
        0.0001,
        t + [0.28, 0.13, 0.045, 0.32][r],
      );
      o.connect(g).connect(audio.destination);
      o.start();
      o.stop(t + 0.35);
    });
    n = (n + 1) % 8;
  }
  $("footer button").onclick = (e) => {
    if (audio) {
      clearInterval(tick);
      audio.close();
      audio = null;
      pads.forEach((b) => b.classList.remove("now"));
      e.target.textContent = "▶ Играть";
    } else {
      audio = new AudioContext();
      hit();
      tick = setInterval(hit, 250);
      e.target.textContent = "Ⅱ Пауза";
    }
  };
}
function scent() {
  main.innerHTML =
    head("ÉTHER", "Парфюмерная вода　 /　 50 мл") +
    "<h1></h1><aside><div>ÉTHER<br><small>PARIS</small></div></aside><footer><p></p><div>" +
    buttons(["01", "02", "03"]) +
    "</div></footer>";
  choose((i) => {
    color(["#b35924", "#75549b", "#246755"][i]);
    $("h1").textContent = ["Ambre", "Violette", "Vert"][i];
    $("p").textContent = [
      "Янтарь, мёд и табак",
      "Ирис, фиалка и пудра",
      "Шалфей, мох и ветивер",
    ][i];
  });
}
function city() {
  main.innerHTML =
    head("▥ Кварталы", "Конструктор города") +
    "<aside></aside><footer>" +
    control("Этажность", 1, 12, 8) +
    "<button>Новая застройка ↗</button></footer>";
  let plan = 9;
  function draw(v) {
    seed = plan;
    $("aside").innerHTML = svg(
      repeat(81, (j) => {
        const x = j % 9,
          y = Math.floor(j / 9),
          h = x === 4 || y === 5 ? 0 : Math.floor(1 + rnd() * v);
        return (
          `<g transform="translate(${500 + (x - y) * 53} ${215 + (x + y) * 26})" stroke="#122247" stroke-width="1.5"><path d="M0 26l48 -24v${-h * 21}l-48 24Z" fill="#3754ae"/><path d="M0 26l-48 -24v${-h * 21}l48 24Z" fill="#fff3cd"/>` +
          repeat(
            h,
            (k) =>
              `<path d="M-39 ${1 - k * 21}l31 15" stroke="#162347" stroke-dasharray="6 4" stroke-width="7"/>`,
          ) +
          `<path transform="translate(0 ${-h * 21})" d="M0 26L-48 2 0 -22 48 2Z" fill="${h ? (h > 5 ? "#ff785f" : "#ffe19c") : "#152350"}"/></g>`
        );
      }),
      "0 -90 1000 790",
    );
  }
  updateRange(draw);
  $("button").onclick = () => {
    plan += 754;
    draw(+$("input").value);
  };
}
function fold() {
  main.innerHTML =
    head("Сгиб", "Бумажная мастерская") +
    "<section><article><h1>Лиса</h1><p></p>" +
    buttons(["1", "2", "3"]) +
    "</article><aside></aside></section>";
  choose((i) => {
    $("p").textContent = [
      "Сложите квадрат по диагонали.",
      "Загните уголки вверх, чтобы получились уши.",
      "Переверните и нарисуйте мордочку.",
    ][i];
    $("aside").innerHTML = svg(
      [
        '<path fill="#ed6638" d="M300 40L560 300 300 560 40 300Z"/><path d="M40 300H560" stroke="white" stroke-width="4" stroke-dasharray="12"/>',
        '<path fill="#ee6639" d="M15 215H585L300 525Z"/><path fill="#a83623" d="M15 215L264 328 130 90ZM585 215L336 328 470 90Z"/>',
        '<path fill="#ad331f" d="M85 325L85 42 300 235 515 42V325Z"/><path fill="#f4622a" d="M300 540L40 205 300 166 560 205Z"/><path fill="#ff985a" d="M300 166V540L40 205Z"/><path fill="#fff4e8" d="M300 540L118 305 300 485 482 305Z"/><path fill="#271c1d" d="M152 258l73 22 -28 18ZM448 258l-73 22 28 18ZM260 487H340L300 540Z"/>',
      ][i],
    );
  });
  $("article button:last-child").click();
}
function pizza() {
  main.innerHTML =
    head("Корочка!", "Пицца　 /　 32 см") +
    "<section><aside></aside><article><h1>Своя<br>пицца</h1><div>" +
    buttons(["Салями", "Оливки", "Базилик"]) +
    "</div><output></output></article></section>";
  const set = [true, true, true];
  function draw() {
    seed = 66;
    $("aside").innerHTML = svg(
      '<circle cx="300" cy="300" r="281" fill="#e79436" stroke="#952e14" stroke-width="12"/><circle cx="300" cy="300" r="249" fill="#ffdc72" stroke="#d33e13" stroke-width="15"/>' +
        repeat(
          180,
          () =>
            `<circle transform="rotate(${rnd() * 360} 300 300)" cx="300" cy="${60 + rnd() * 240}" r="${rnd() * 8}" fill="#f4ad30"/>`,
        ) +
        set
          .map((on, k) =>
            on
              ? repeat(
                  [16, 28, 12][k],
                  (j) =>
                    `<g transform="rotate(${j * 137.5 + k * 47} 300 300) translate(300 ${300 - 52 * Math.sqrt(j + 1) * [1, 0.8, 1.2][k]})">${['<circle r="41" fill="#c73119" stroke="#9e2610" stroke-width="5"/><path d="M-12 -14h9M4 20h8M16 -5h6" stroke="#fa8051" stroke-width="8"/>', '<circle r="12" fill="none" stroke="#302020" stroke-width="10"/>', '<path fill="#37823a" d="M0 35Q-50 0 0 -35Q50 0 0 35" stroke="#275222" stroke-width="3"/><path d="M0 35V-22" stroke="#a3c631" stroke-width="3"/>'][k]}</g>`,
                )
              : "",
          )
          .join(""),
    );
    $("output").textContent =
      390 + set.reduce((s, v, j) => s + v * [120, 60, 40][j], 0) + " ₽";
    main
      .querySelectorAll("button")
      .forEach((b, j) => (b.ariaPressed = String(set[j])));
  }
  main.querySelectorAll("button").forEach(
    (b, j) =>
      (b.onclick = () => {
        set[j] = !set[j];
        draw();
      }),
  );
  draw();
}
function optical() {
  main.innerHTML =
    head("О/О", "Оптическая лаборатория") +
    "<aside></aside><footer>" +
    control("Закручивание", -100, 100, 58) +
    "<button>Скачать SVG ↓</button></footer>";
  updateRange(
    (v) =>
      ($("aside").innerHTML = svg(
        '<rect width="600" height="600" fill="white"/>' +
          repeat(
            72,
            (j) =>
              `<rect x="${4 * j}" y="${4 * j}" width="${600 - 8 * j}" height="${600 - 8 * j}" transform="rotate(${j * v * 0.042} 300 300)" fill="${j % 2 ? "white" : "black"}"/>`,
          ),
      )),
  );
  $("button").onclick = download;
}
function weather() {
  main.innerHTML =
    head("За окном", "Прогноз на выходные") +
    "<aside></aside><article><h1></h1><p></p></article><footer>" +
    buttons(["Пятница", "Суббота", "Воскресенье"]) +
    "</footer>";
  choose((i) => {
    color(["#96c9ff", "#a0adc0", "#f6ac87"][i]);
    $("h1").textContent = ["+24°", "+17°", "+21°"][i];
    $("p").textContent = [
      "Ясно, тихий ветер",
      "Ливень до обеда",
      "Переменная облачность",
    ][i];
    $("aside").innerHTML = svg(
      '<circle cx="315" cy="260" r="174" fill="#fff284"/>' +
        repeat(
          [1, 4, 2][i],
          (j) =>
            `<g fill="${i === 1 ? "#e1e8fa" : "white"}" transform="translate(${(j % 2) * 130} ${350 - j * 73})"><rect y="0" x="30" width="370" height="115" rx="58"/><circle cx="153" r="88"/><circle cx="254" r="67"/></g>`,
        ) +
        (i === 1
          ? repeat(
              18,
              (j) =>
                `<path d="M${110 + (j % 9) * 43} ${485 + Math.floor(j / 9) * 50}l-16 32" stroke="#365888" stroke-width="10"/>`,
            )
          : ""),
    );
  });
}
function deck() {
  main.innerHTML =
    head("KICKFLIP®", "Деки　 /　 Канадский клён") +
    "<h1></h1><aside></aside><footer><div>" +
    buttons(["01", "02", "03"]) +
    "</div><output></output></footer>";
  choose((i) => {
    color(["#fe512c", "#b2f232", "#a070ff"][i]);
    $("h1").textContent = ["RIPPER", "VENOM", "SPEED"][i];
    $("output").textContent = [
      "8.25″　 /　 6 900 ₽",
      "8.5″　 /　 7 200 ₽",
      "8.0″　 /　 6 500 ₽",
    ][i];
    $("aside").innerHTML = svg(
      '<clipPath id="board"><rect x="10" y="10" width="980" height="250" rx="125"/></clipPath><g clip-path="url(#board)"><rect width="1000" height="270" fill="#141414"/>' +
        [
          repeat(
            24,
            (j) =>
              `<circle cx="500" cy="135" r="${22 * j}" stroke="currentColor" fill="none" stroke-width="9"/>`,
          ),
          repeat(
            90,
            (j) =>
              `<rect x="${(j % 18) * 59}" y="${Math.floor(j / 18) * 59}" width="59" height="59" fill="${j % 2 === Math.floor(j / 18) % 2 ? "currentColor" : "black"}"/>`,
          ),
          repeat(
            34,
            (j) =>
              `<path d="M${j * 32} 0l-120 270" stroke="currentColor" stroke-width="13"/>`,
          ),
        ][i] +
        '<text x="500" y="174" text-anchor="middle" fill="white" stroke="black" stroke-width="4" font-family="U" font-size="110">KICKFLIP</text>' +
        repeat(
          8,
          (j) =>
            `<circle cx="${136 + (j % 2) * 61 + Math.floor(j / 4) * 658}" cy="${104 + (Math.floor(j / 2) % 2) * 62}" r="6" fill="white" stroke="black" stroke-width="3"/>`,
        ) +
        "</g>",
      "0 0 1000 270",
    );
  });
}
function oracle() {
  main.innerHTML =
    head("☽ Оракул", "Карта дня") +
    "<h1>Выберите карту</h1><section>" +
    buttons(["✧", "☼", "☾"]) +
    "</section><p>Загадайте вопрос и доверьтесь интуиции.</p>";
  const cards = [
    ["Звезда", "Вернитесь к идее, которую давно отложили."],
    ["Солнце", "Поделитесь хорошей новостью с другом."],
    ["Луна", "Дайте себе время обдумать решение."],
  ];
  main.querySelectorAll("button").forEach((b, j) => {
    b.setAttribute("aria-label", "Карта " + (j + 1));
    b.onclick = () => {
      main
        .querySelectorAll("button")
        .forEach((x) => (x.ariaPressed = String(x === b)));
      $("h1").textContent = cards[j][0];
      $("p").textContent = cards[j][1];
    };
  });
}
function swatch() {
  main.innerHTML =
    head("Колер.", "Нажмите на цвет, чтобы закрепить") +
    "<section>" +
    repeat(5, (j) => '<button aria-pressed="false"></button>') +
    "</section><footer><span>Пять оттенков</span><button>⟳ Другая палитра</button></footer>";
  seed = 565;
  main.querySelectorAll("section button").forEach((b, j) => {
    b.onclick = () => (b.ariaPressed = String(b.ariaPressed !== "true"));
    b.style.background = [
      "#312b51",
      "#fb6e65",
      "#ffc391",
      "#eee8ce",
      "#57958d",
    ][j];
    b.textContent = ["#312B51", "#FB6E65", "#FFC391", "#EEE8CE", "#57958D"][j];
  });
  $("footer button").onclick = () => {
    const hue = Math.floor(rnd() * 360);
    main.querySelectorAll("section button").forEach((b, j) => {
      if (b.ariaPressed === "true") return;
      const ctx = document.createElement("canvas").getContext("2d");
      ctx.fillStyle =
        "hsl(" +
        ((hue + j * 32) % 360) +
        " 67% " +
        [20, 55, 72, 88, 44][j] +
        "%)";
      b.style.background = b.textContent = ctx.fillStyle.toUpperCase();
    });
  };
}
function blueprint() {
  main.innerHTML =
    head("БЮРО 45°", "Каталог квартир") +
    "<section><aside></aside><article><h1></h1><p></p>" +
    buttons(["Студия", "Двушка", "Лофт"]) +
    "</article></section>";
  choose((i) => {
    $("h1").textContent = ["36 м²", "58 м²", "74 м²"][i];
    $("p").textContent = [
      "Окна во двор • 3 этаж",
      "Лоджия • 7 этаж",
      "Второй свет • 9 этаж",
    ][i];
    $("aside").innerHTML = svg(
      '<g stroke="white" fill="none"><path stroke-width="10" d="M70 475V80H530V475H156 M40 475H70 M70 275H215V475 M215 275V206 ' +
        ["", "M350 475V330M350 260V80", "M70 190H530M350 190V80"][i] +
        '"/><path d="M70 475v-86a86 86 0 0 1 86 86 M70 55V33M530 55V33M70 44H530M555 80H579M555 475H579M567 80V475"/><rect x="88" y="295" width="91" height="56" rx="22"/><rect x="378" y="218" width="130" height="170"/><rect x="385" y="225" width="54" height="36"/><rect x="447" y="225" width="54" height="36"/><circle cx="285" cy="354" r="44"/>' +
        repeat(
          4,
          (j) =>
            `<rect transform="rotate(${90 * j} 285 354)" x="268" y="291" width="34" height="17"/>`,
        ) +
        '</g><g fill="white" font-family="monospace" font-size="19"><text x="240" y="31">ПЛАН 0' +
        (i + 1) +
        '</text><text x="90" y="390">С/У</text><text x="377" y="449">СПАЛЬНЯ</text></g>',
      "0 0 600 515",
    );
  });
}
function tea() {
  main.innerHTML =
    head(" ча дао", "茶道") +
    "<article><h1></h1><p></p></article><aside></aside><footer>" +
    buttons(["Матча", "Улун", "Пуэр"]) +
    "</footer>";
  choose((i) => {
    color(["#829731", "#c77c17", "#6b2613"][i]);
    $("h1").textContent = ["Матча", "Улун", "Пуэр"][i];
    $("p").textContent = [
      "Бамбуковый венчик · 75 °C",
      "Цветочный настой · 90 °C",
      "Землистый аромат · 95 °C",
    ][i];
    seed = 28;
    $("aside").innerHTML = svg(
      '<circle r="280" cx="300" cy="300" fill="#dfdac2" stroke="#aaa791" stroke-width="14"/><circle r="256" cx="300" cy="300" fill="currentColor"/>' +
        repeat(
          920,
          (j) =>
            `<circle transform="rotate(${rnd() * 360} 300 300)" cx="300" cy="${52 + rnd() ** 4 * 220}" r="${rnd() * 5}" fill="none" stroke="#fff9c9" opacity="${rnd() * 0.8}"/>`,
        ) +
        noise,
    );
  });
}
function neon() {
  main.innerHTML =
    head("После двух", "Мастерская вывесок") +
    '<input value="Открыто" maxlength="11" aria-label="Надпись"><footer>' +
    buttons(["Роза", "Лёд", "Лимон"]) +
    '<button id="power">Выключить</button></footer>';
  choose((i) => color(["#ff178f", "#16ddff", "#ffc900"][i]));
  $("#power").onclick = (e) =>
    (e.target.textContent = main.classList.toggle("off")
      ? "Включить"
      : "Выключить");
}
function keys() {
  main.innerHTML =
    head("Клик_", "Механика　/　40%") +
    "<article></article><footer>" +
    buttons(["Туман", "Манго", "Космос"]) +
    "</footer>";
  $("article").innerHTML =
    ["QWERTYUIOP", "ASDFGHJKL↵", "⇧ZXCVBNM⌫?"]
      .map(
        (row) =>
          "<div>" +
          [...row].map((c) => "<button>" + c + "</button>").join("") +
          "</div>",
      )
      .join("") +
    "<div><button>Ctrl</button><button>Alt</button><button>Space</button><button>Fn</button><button>↑</button></div>";
  choose((i) => {
    color(["#aecccb", "#ff8227", "#8877ec"][i]);
    main.style.background = ["#dadcd7", "#ffe29d", "#23213a"][i];
    main.style.color = i === 2 ? "white" : "#282731";
  });
  main.querySelectorAll("article button").forEach(
    (b) =>
      (b.onclick = () => {
        main
          .querySelectorAll("article button")
          .forEach((k) => (k.ariaPressed = String(b === k)));
        $("header span").textContent = "Клавиша　[ " + b.textContent + " ]";
      }),
  );
}
function pond() {
  main.innerHTML =
    head("静　Тихий пруд", "Японский сад") +
    "<aside></aside><footer><button>＋ Добавить кои</button><output></output><button>Начать заново</button></footer>";
  let n = 3;
  function draw() {
    seed = 936;
    $("aside").innerHTML = svg(
      repeat(
        9,
        (j) =>
          `<circle cx="${(j % 3) * 510 + 30}" cy="${(j % 2) * 510 + 52}" r="${Math.floor(j / 3) * 36 + 64}" fill="none" stroke="#ffffff55" stroke-width="2"/>`,
      ) +
        repeat(
          n,
          (j) =>
            `<g transform="translate(${[185, 536, 834, 360, 745, 120, 925, 545][j]} ${[257, 157, 391, 427, 103, 480, 172, 375][j]}) rotate(${j * 123 + 40}) scale(${j < 3 ? 1 : 0.56})"><path fill="#134d52" opacity=".35" transform="translate(12 22)" d="M0 -150Q110 -125 0 155Q-110 -125 0 -150"/><path fill="#ffe7cc" d="M-25 -53L-85 -15Q-85 20 -22 5M25 -53L85 -15Q85 20 22 5M0 97Q-40 133 -44 164L0 142 44 164Q35 122 0 97"/><path fill="#fffae8" d="M0 -145C85 -140 39 15 0 139C-39 15 -85 -140 0 -145"/><g fill="${j % 3 === 1 ? "#151d25" : "#ff5526"}"><ellipse cy="-94" rx="33" ry="38"/><ellipse cx="-11" cy="-26" rx="29" ry="40"/><ellipse cx="9" cy="37" rx="17" ry="29"/></g><circle cx="-35" cy="-101" r="5"/><circle cx="35" cy="-101" r="5"/></g>`,
        ),
      "0 0 1100 600",
    );
    $("output").textContent = n + " / 8";
    $("button").disabled = n === 8;
  }
  $("button").onclick = () => {
    n++;
    draw();
  };
  $("button:last-child").onclick = () => {
    n = 3;
    draw();
  };
  draw();
}
function chess() {
  main.innerHTML =
    head("♞ Этюд", "Задача № 01") +
    "<section><article><h1>Мат <br>в один</h1><p>Ход белых. Куда поставить ферзя?</p><button>Сначала</button></article><aside></aside></section>";
  function start() {
    $("aside").innerHTML = repeat(
      64,
      (j) =>
        `<button aria-label="${"abcdefgh"[j % 8] + (8 - Math.floor(j / 8))}" class="${(j + Math.floor(j / 8)) % 2 ? "dark" : ""}">${{ 7: "♚", 21: "♔", 22: "♕" }[j] || ""}</button>`,
    );
    $("p").textContent = "Ход белых. Куда поставить ферзя?";
    main.querySelectorAll("aside button").forEach(
      (b, j) =>
        (b.onclick = () => {
          if (j !== 14) {
            $("p").textContent = "Попробуйте ещё. Ферзю нужна защита короля.";
            return;
          }
          $("aside").children[22].textContent = "";
          b.textContent = "♕";
          b.style.background = "#f8ca53";
          $("p").textContent = "Фg7#　Мат!";
          main
            .querySelectorAll("aside button")
            .forEach((x) => (x.disabled = true));
        }),
    );
  }
  $("article button").onclick = start;
  start();
}
function lights() {
  main.innerHTML =
    head("✧ Полюс", "Симулятор северного сияния") +
    "<aside></aside><article><h1>Север</h1>" +
    control("Сила сияния", 1, 100, 72) +
    "</article>";
  updateRange((v) => {
    seed = 33;
    $("aside").innerHTML = svg(
      dots(880, 1400) +
        '<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#8572ff" stop-opacity="0"/><stop offset=".74" stop-color="#2fffbf" stop-opacity=".16"/><stop offset="1" stop-color="#9affc7" stop-opacity=".94"/></linearGradient></defs>' +
        repeat(
          700,
          (j) =>
            `<rect x="${j * 2}" y="${120 + Math.sin(j / 89 + v / 75) * 87 + Math.sin(j / 37) * 65 + Math.cos(j / 18) * 23}" width="3" height="370" fill="url(#sky)" opacity="${((0.58 + rnd() * 0.42) * v) / 100}"/>`,
        ) +
        repeat(
          3,
          (j) =>
            `<polygon fill="${["#173451", "#0d223c", "#071129"][j]}" points="0,920 ${repeat(281, (k) => k * 5 + "," + (630 + j * 70 + Math.sin(k / 30 + j * 5) * 54 + rnd() * 14) + " ")}1400,920"/>`,
        ) +
        repeat(
          140,
          (j) =>
            `<path transform="translate(${j * 10} 852) scale(${0.2 + rnd() * 1.7})" d="M-19 0L0 -110L19 0Z" fill="#040b19"/>`,
        ),
      "0 0 1400 850",
    ).replace("<svg ", '<svg preserveAspectRatio="xMidYMid slice" ');
  });
}
