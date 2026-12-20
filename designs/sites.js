const main = document.querySelector("main"),
  nav = document.querySelector("nav");
const names = [
  "За хребтом",
  "Бульк!",
  "Side B",
  "Литеры",
  "Орбита",
  "Форма",
  "Мисо",
  "Пиксель",
  "Гербарий",
  "Сдвиг",
  ...extras.map((x) => x[0]),
];
const tags = [
  "Путеводитель",
  "Газировка",
  "Музыка",
  "Шрифты",
  "Планетарий",
  "Постеры",
  "Рамен-бар",
  "Таймер",
  "Ботанические принты",
  "Фестиваль",
  ...extras.map((x) => x[1]),
];
const $ = (s) => main.querySelector(s);
const repeat = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join("");
const svg = (body, view = "0 0 600 600") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}" aria-hidden="true">${body}</svg>`;
const noise = `<filter id="grain"><feTurbulence baseFrequency=".7" numOctaves="3" stitchTiles="stitch"/></filter><rect width="100%" height="100%" filter="url(#grain)" opacity=".24" style="mix-blend-mode:overlay"/>`;
const buttons = (labels) =>
  labels.map((v, i) => `<button data-i="${i}">${v}</button>`).join("");
function choose(fn) {
  const list = main.querySelectorAll("[data-i]");
  function select(i) {
    list.forEach((b, j) => b.setAttribute("aria-pressed", j === i));
    fn(i);
  }
  list.forEach((b, i) => (b.onclick = () => select(i)));
  select(0);
}
let seed;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
function mountain() {
  main.innerHTML =
    "<header><b>▲▲ За хребтом</b>Пешие маршруты</header><article><small></small><h1></h1><p></p></article><footer>" +
    buttons(["01 Алтай", "02 Кавказ", "03 Саяны"]) +
    "</footer>";
  choose((i) => {
    seed = i + 45;
    const colors = [
      ["#ffac72", "#ef6748", "#b24648", "#742e46", "#421f39", "#201931"],
      ["#ffda93", "#c1977a", "#737e81", "#445773", "#203957", "#0b1c34"],
      ["#ffd791", "#86b59d", "#488a85", "#276569", "#144551", "#082330"],
    ][i];
    $("small").textContent = [
      "Аккемское озеро",
      "К Ачипсинским водопадам",
      "Висячий камень",
    ][i];
    $("h1").textContent = ["Белуха", "Ачишхо", "Ергаки"][i];
    if (i === 1) $("small").textContent = "К Ачипсинским водопадам";
    $("p").textContent = [
      "6 дней　 /　 64 км　 /　 июль — август",
      "2 дня　 /　 19 км　 /　 июнь — сентябрь",
      "1 день　 /　 14 км　 /　 июль — август",
    ][i];
    $("svg")?.remove();
    main.insertAdjacentHTML(
      "afterbegin",
      svg(
        `<rect width="1500" height="900" fill="${colors[0]}"/><circle cx="${matchMedia("(max-width:740px)").matches ? 867 : 1030}" cy="295" r="189" fill="#fff2b6"/>` +
          repeat(5, (k) => {
            let y = 0;
            const pts = repeat(501, (j) => {
              y = y * 0.95 + rnd() * 14 - 7;
              const x = j * 3;
              return (
                x +
                "," +
                (485 +
                  k * 80 +
                  y +
                  Math.sin(j * 0.037 + k * 7) * 48 +
                  Math.cos(j * 0.082) * 10 -
                  190 * Math.max(0, 1 - Math.abs(x - 1030 + k * 82) / 360)) +
                " "
              );
            });
            return `<polygon points="0,920 ${pts}1500,920" fill="${colors[k + 1]}"/>`;
          }) +
          noise,
        "0 0 1500 900",
      ).replace("<svg ", '<svg preserveAspectRatio="xMidYMid slice" '),
    );
  });
}
function soda() {
  main.innerHTML =
    "<header><b>Бульк!®</b>Фруктовая газировка　✷　330 мл</header><section><div><h1>Бульк!</h1><p></p>" +
    buttons(["Манго", "Лайм", "Гуава"]) +
    '</div><aside><em>100%<br>сок*</em><div class="can"><b>Бульк!</b><div class="face">◕‿◕</div>FRUIT SODA</div></aside></section><footer>* В основе — сок прямого отжима</footer>';
  choose((i) => {
    main.style.background = ["#ffc933", "#caff60", "#ff97b6"][i];
    main.style.setProperty("--ink", ["#fc5827", "#26b953", "#ae50ff"][i]);
    $("p").textContent = [
      "Спелое манго и щепотка чили.",
      "Кислый лайм и свежая мята.",
      "Розовая гуава и лепестки роз.",
    ][i];
    $(".face").textContent = ["◕‿◕", ">‿<", "♥‿♥"][i];
  });
}
let audio, tick;
function music() {
  main.innerHTML =
    '<header><b>◍ Side B</b>Синтезатор　 /　 Stereo</header><section><aside><div class="disc"><div>Side B<br>✳</div></div></aside><article><small>EP 01　 /　 Полночь</small><h1>Тихий ток</h1><button id="play">▶　Слушать</button>' +
    buttons(["01　Тихий ток", "02　Дальний свет", "03　После пяти"]) +
    "</article></section>";
  let song = 0,
    n = 0;
  function stop() {
    clearInterval(tick);
    audio?.close();
    audio = null;
    $("#play").textContent = "▶　Слушать";
    $(".disc").classList.remove("on");
  }
  function play() {
    audio = new AudioContext();
    function note() {
      const o = audio.createOscillator(),
        g = audio.createGain(),
        t = audio.currentTime;
      o.frequency.value =
        [110, 146.83, 98][song] *
        2 **
          ([
            [0, 7, 12, 15, 19, 15, 12, 7],
            [12, 7, 10, 14, 17, 7, 10, 14],
            [0, 12, 16, 19, 23, 19, 16, 7],
          ][song][n++ % 8] /
            12);
      o.connect(g).connect(audio.destination);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.12, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
      o.start();
      o.stop(t + 1.7);
    }
    note();
    tick = setInterval(note, [320, 235, 420][song]);
    $("#play").textContent = "Ⅱ　Пауза";
    $(".disc").classList.add("on");
  }
  $("#play").onclick = () => (audio ? stop() : play());
  choose((i) => {
    song = i;
    n = 0;
    $("h1").textContent = ["Тихий ток", "Дальний свет", "После пяти"][i];
    main.style.setProperty("--accent", ["#ff815e", "#c3a9ff", "#a1ffc2"][i]);
    if (audio) {
      stop();
      play();
    }
  });
}
function type() {
  main.innerHTML =
    "<header><b>Литеры.</b>Тестовая наборная</header><section>" +
    buttons(["Unbounded", "Prata", "Marck Script", "Oswald"]) +
    '</section><input aria-label="Наберите текст" value="Привет!" maxlength="30"><footer><label>Кегль　<input type="range" min="4" max="25" value="16"></label><button id="inv">◐ Инверсия</button></footer>';
  choose((i) => ($("input").style.fontFamily = ["U", "P", "M", "O"][i]));
  $("input[type=range]").oninput = (e) =>
    ($("input").style.fontSize = e.target.value + "vw");
  $("#inv").onclick = () => main.classList.toggle("inverse");
}
function space() {
  main.innerHTML =
    "<canvas></canvas><header><b>◉　ОРБИТА</b>Солнечная система</header><article><small></small><h1></h1><p></p></article><footer>" +
    buttons(["Юпитер", "Нептун", "Венера"]) +
    "</footer>";
  const c = $("canvas"),
    ctx = c.getContext("2d");
  c.width = c.height = 1200;
  choose((i) => {
    seed = 9;
    $("small").textContent = [
      "05　 /　 Газовый гигант",
      "08　 /　 Ледяной гигант",
      "02　 /　 Земная группа",
    ][i];
    $("h1").textContent = ["Юпитер", "Нептун", "Венера"][i];
    $("p").innerHTML =
      "Средний радиус<br><strong>" +
      ["69 911", "24 622", "6 052"][i] +
      " км</strong>";
    const data = ctx.createImageData(1200, 1200);
    for (let y = -600; y < 600; y++)
      for (let x = -600; x < 600; x++) {
        const r = 570,
          z = Math.sqrt(r * r - x * x - y * y);
        if (!z) continue;
        const a =
          y +
          0.12 * z +
          5 * Math.sin(x / 54 + y / 22) +
          2 * Math.cos(x / 23 - y / 11) +
          Math.sin(x / 9 + y / 4);
        const band =
          Math.sin(a / 31) +
          0.42 * Math.cos(a / 9) +
          0.25 * Math.sin(a / 3) +
          0.14 * Math.sin(a * 2);
        const light = Math.max(0.035, (z * 0.5 - x * 0.77 - y * 0.41) / r);
        const b =
          (0.81 + band * [0.17, 0.055, 0.12][i] + rnd() * 0.085) * light;
        const col = [
          [255, 191 + band * 21, 143 + band * 28],
          [54, 136, 250],
          [250, 184, 80],
        ][i];
        data.data.set(
          [...col.map((v) => v * b), 255],
          ((y + 600) * 1200 + x + 600) * 4,
        );
      }
    ctx.putImageData(data, 0, 0);
  });
}
function download() {
  const a = document.createElement("a");
  a.download = "print.svg";
  a.href =
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent($("svg").outerHTML);
  a.click();
}
function poster() {
  main.innerHTML =
    "<article><b>◒ Форма</b><h1>Плакат<br>за минуту</h1><p>Выберите палитру</p>" +
    buttons(["Кино", "Море", "Лес"]) +
    '<div><button id="mix">⤨　Смешать</button><button id="save">Скачать SVG ↓</button></div></article><aside></aside>';
  seed = 147;
  let palette;
  function draw() {
    $("aside").innerHTML = svg(
      '<rect width="600" height="800" fill="#fffae9"/>' +
        repeat(12, (j) => {
          const c = palette[Math.floor(rnd() * 3)];
          return `<g transform="translate(${(j % 3) * 180 + 30} ${Math.floor(j / 3) * 180 + 40}) rotate(${90 * Math.floor(rnd() * 4)} 90 90)" fill="${c}">${['<circle cx="90" cy="90" r="90"/>', '<path d="M0 0H180L0 180Z"/>', '<path d="M0 0A180 180 0 0 1 180 180H0Z"/>', repeat(6, (k) => `<rect x="${k * 30}" width="16" height="180"/>`)][Math.floor(rnd() * 4)]}</g>`;
        }),
      "0 0 600 800",
    );
  }
  choose((i) => {
    palette = [
      ["#ed371c", "#172023", "#ffb700"],
      ["#142fbc", "#00abc2", "#f599bc"],
      ["#254834", "#89ac47", "#ed7c34"],
    ][i];
    draw();
  });
  $("#mix").onclick = draw;
  $("#save").onclick = download;
}
function ramen() {
  main.innerHTML =
    "<header><b>ミソ　МИСО</b>Рамен-бар　 /　 Меню</header><section><aside></aside><article>" +
    buttons(["Сёю", "Тантан", "Сио"]) +
    '<h1></h1><p></p><strong></strong><div><button id="minus" aria-label="Убрать порцию">−</button><output></output><button id="plus" aria-label="Добавить порцию">+</button></div></article></section>';
  const count = [0, 0, 0],
    prices = [590, 640, 520];
  let dish;
  function update() {
    $("output").textContent = count[dish] + " шт.";
    $("#minus").disabled = !count[dish];
    $("strong").textContent =
      (count[dish] ? "Итого " + count[dish] * prices[dish] : prices[dish]) +
      " ₽";
  }
  $("#plus").onclick = () => {
    count[dish]++;
    update();
  };
  $("#minus").onclick = () => {
    count[dish]--;
    update();
  };
  choose((i) => {
    dish = i;
    update();
    $("h1").textContent = ["Сёю", "Тантан", "Сио"][i];
    $("p").textContent = [
      "Куриный бульон, соевый соус, яйцо, нори и зелёный лук.",
      "Острый бульон с кунжутной пастой, чили, яйцом и нори.",
      "Лёгкий бульон с морской солью, яйцо, лук и водоросли.",
    ][i];
    seed = 18;
    $("aside").innerHTML = svg(
      `<circle cx="300" cy="300" r="278" fill="#22201b" stroke="#fff1d2" stroke-width="15"/><circle cx="300" cy="300" r="241" fill="${["#a33f14", "#ea4018", "#db9131"][i]}"/>` +
        repeat(
          31,
          (j) =>
            `<ellipse cx="300" cy="300" rx="${140 + rnd() * 80}" ry="${70 + rnd() * 110}" transform="rotate(${j * 13} 300 300)" fill="none" stroke="#602909" stroke-width="14"/><ellipse cx="300" cy="300" rx="${150 + rnd() * 65}" ry="132" transform="rotate(${j * 13} 300 300)" fill="none" stroke="#ffce69" stroke-width="8"/>`,
        ) +
        repeat(
          3,
          (j) =>
            `<rect x="310" y="58" width="115" height="172" fill="#233328" stroke="#111" stroke-width="5" transform="rotate(${j * 24} 300 300)"/>`,
        ) +
        repeat(
          2,
          (j) =>
            `<g transform="translate(${174 + j * 110} ${312 + j * 110}) rotate(-39)"><ellipse rx="68" ry="89" fill="#fff3cd" stroke="#492009" stroke-width="5"/><circle cy="9" r="44" fill="#ff7900"/><path d="M-25 0Q-20 -17 -7 -16" stroke="white" fill="none" stroke-width="8"/></g>`,
        ) +
        repeat(
          40,
          (j) =>
            `<ellipse cx="${360 + rnd() * 110}" cy="${300 + rnd() * 122}" rx="14" ry="11" stroke="#216032" stroke-width="8" fill="#a5ce49"/>`,
        ),
    );
  });
}
function timer() {
  main.innerHTML =
    "<header><b>PIXEL.EXE</b>★ FOCUS</header><article><div>" +
    buttons(["Фокус", "Отдых"]) +
    '</div><h1></h1><button id="start"></button><button id="reset">Сброс</button></article>' +
    svg(
      repeat(
        65,
        (j) =>
          `<rect x="${j * 20}" y="${260 - 20 * Math.round(3 * Math.sin(j / 6) + 2 * Math.cos(j / 4))}" width="21" height="250" fill="#7e65bd"/>`,
      ) +
        repeat(
          65,
          (j) =>
            `<rect x="${j * 20}" y="${330 - 20 * Math.round(3 * Math.sin(j / 7 + 2))}" width="21" height="210" fill="#433482"/>`,
        ) +
        repeat(
          6,
          (j) =>
            `<path transform="translate(${j * 229 + 24} ${(j % 2) * 74 + 22})" fill="#ffdfef" d="M0 50h20V30h20V10h60v20h20v20h30v20H0Z"/>`,
        ),
      "0 0 1300 480",
    );
  let duration, left, end;
  function render() {
    $("h1").textContent = [Math.floor(left / 60), left % 60]
      .map((n) => String(n).padStart(2, "0"))
      .join(":");
    $("#start").textContent = end ? "Пауза" : left ? "Старт" : "Ещё раз";
  }
  function reset() {
    clearInterval(tick);
    left = duration;
    end = 0;
    render();
  }
  choose((i) => {
    duration = i ? 300 : 1500;
    reset();
  });
  $("#reset").onclick = reset;
  $("#start").onclick = () => {
    if (end) {
      clearInterval(tick);
      end = 0;
    } else {
      left ||= duration;
      end = Date.now() + left * 1000;
      tick = setInterval(() => {
        left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
        if (!left) {
          clearInterval(tick);
          end = 0;
        }
        render();
      }, 200);
    }
    render();
  };
}
function flower() {
  main.innerHTML =
    '<header>Коллекция принтов<b>Гербарий</b><button>Скачать SVG ↓</button></header><aside></aside><footer><button aria-label="Предыдущий">←</button><article><h1></h1><i></i></article><button aria-label="Следующий">→</button></footer>';
  let id = 0;
  function draw() {
    const [bg, ink, name, latin, n] = [
      ["#172f28", "#ebc588", "Георгин", "Dahlia", 21],
      ["#482337", "#ffa3bb", "Пион", "Paeonia", 13],
      ["#243359", "#d2dffb", "Астра", "Aster", 33],
    ][id];
    main.style.background = bg;
    main.style.color = ink;
    $("h1").textContent = name;
    $("i").textContent = latin;
    $("aside").innerHTML = svg(
      `<rect width="600" height="600" fill="${bg}"/><g transform="translate(300 300)" stroke="${ink}" stroke-width=".85" fill="${bg}">` +
        repeat(
          8,
          (k) =>
            `<g transform="rotate(${k * 11}) scale(${0.82 ** k})">` +
            repeat(
              n,
              (j) =>
                `<g transform="rotate(${(360 * j) / n})">` +
                repeat(
                  10,
                  (m) =>
                    `<path d="M0 0 Q${((85 - m * 8) * 21) / n} -216 0 -${282 - m * 3} Q-${((85 - m * 8) * 21) / n} -216 0 0Z"/>`,
                ) +
                "</g>",
            ) +
            "</g>",
        ) +
        repeat(
          90,
          (j) =>
            `<circle transform="rotate(${137.5 * j})" cx="${Math.sqrt(j) * 5}" r="2" fill="${ink}"/>`,
        ) +
        "</g>",
    );
  }
  $("header button").onclick = download;
  $("footer button").onclick = () => {
    id = (id + 2) % 3;
    draw();
  };
  $("footer button:last-child").onclick = () => {
    id = (id + 1) % 3;
    draw();
  };
  draw();
}
function fest() {
  main.innerHTML =
    "<header><b>✳ СДВИГ 27</b>Казань　 /　 Цех № 4</header><section><h1>СДВИГ</h1><aside>Фестиваль<br>новой музыки</aside></section><footer>" +
    buttons(["18 июня", "19 июня", "Мой план"]) +
    "</footer><article></article>";
  const acts = ["Стекло", "Полюс", "Эфир", "Север", "Кварц", "Маяк"],
    picked = new Set();
  let day;
  function render() {
    $("article").innerHTML =
      acts
        .map((name, i) =>
          day === 2
            ? picked.has(i)
              ? row(name, i)
              : ""
            : Math.floor(i / 3) === day
              ? row(name, i)
              : "",
        )
        .join("") || "<p>Добавьте выступления кнопкой «+» в программе.</p>";
    main.querySelectorAll("article button").forEach(
      (b) =>
        (b.onclick = () => {
          const i = +b.value;
          if (picked.has(i)) picked.delete(i);
          else picked.add(i);
          render();
          (
            $('button[value="' + i + '"]') || $("footer button:last-child")
          ).focus({ preventScroll: true });
        }),
    );
  }
  function row(name, i) {
    return `<button value="${i}" aria-pressed="${picked.has(i)}"><small>${18 + Math.floor(i / 3)}.06　 ${18 + (i % 3) * 2}:00</small>${name}<span>${picked.has(i) ? "✓" : "+"}</span></button>`;
  }
  choose((i) => {
    day = i;
    render();
  });
}
let galleryY = 0;
function route() {
  if (main.classList.contains("s0")) galleryY = scrollY;
  clearInterval(tick);
  audio?.close();
  audio = null;
  const id = Number(location.hash.slice(1));
  const n = Number.isInteger(id) && id > 0 && id <= names.length ? id : 0;
  main.removeAttribute("style");
  main.className = "s" + n + (n > 10 ? " extra" : "");
  nav.hidden = !n;
  document.title = names[n - 1] || "30 сайтов";
  if (!n) {
    main.innerHTML =
      "<header><h1>30 сайтов<span>.</span></h1><p><button id=jump>Новые 11 — 30 ↓</button></p></header><section>" +
      repeat(
        names.length,
        (i) =>
          `<a href="#${i + 1}"><img width="720" height="450" src="${i + 1}.jpg" alt=""><div><b>${names[i]}</b>${tags[i]} ↗</div></a>`,
      ) +
      "</section>";
    const firstNew = main.querySelectorAll("a")[10];
    $("#jump").onclick = () => {
      firstNew.focus();
      firstNew.scrollIntoView({ block: "start" });
    };
  } else {
    nav.querySelector("span").textContent = n + " / " + names.length + "";
    document.querySelector("#prev").href =
      "#" + (n === 1 ? names.length : n - 1);
    document.querySelector("#next").href = "#" + ((n % names.length) + 1);
    [
      mountain,
      soda,
      music,
      type,
      space,
      poster,
      ramen,
      timer,
      flower,
      fest,
      ...extras.map((x) => x[2]),
    ][n - 1]();
  }
  scrollTo(0, n ? 0 : galleryY);
}
onhashchange = route;
onkeydown = (e) => {
  if (e.altKey || e.ctrlKey) return;
  if (e.key === "Escape") location.hash = "";
  if (e.target.matches("input")) return;
  if (e.key === "ArrowRight")
    location.hash = nav.hidden ? 1 : document.querySelector("#next").hash;
  if (e.key === "ArrowLeft")
    location.hash = nav.hidden
      ? names.length
      : document.querySelector("#prev").hash;
};
route();
