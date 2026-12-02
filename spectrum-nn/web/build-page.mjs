// Sestaví docs/index.html a zkopíruje podklady. Spuštění: node build-page.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const docs = path.join(root, 'docs');
const podklady = path.join(docs, 'podklady');
fs.mkdirSync(podklady, { recursive: true });

const core = fs.readFileSync(path.join(here, 'inference-core.js'), 'utf8');
const read = p => fs.readFileSync(path.join(root, p));
const json = p => JSON.parse(read(p).toString('utf8'));
const b64 = p => read(p).toString('base64');

const metaA = json('spectrum-nn/training/model.json');
const metaB = json('spectrum-nn/training/model_ternary_qat2.json');
const metaC = json('spectrum-nn/training/model_2bit.json');
const int8B64 = b64('spectrum-nn/training/model.bin');
const ternaryB64 = b64('spectrum-nn/training/model_ternary_qat2.bin');
const twobitB64 = b64('spectrum-nn/training/model_2bit.bin');

const html = `<!doctype html>
<html lang="cs">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Neuronka na ZX Spectru z roku 1982</title>
<meta name="description" content="Malá neuronová síť natrénovaná v roce 2026 běží na ZX Spectru 48K. Int8 i ternární inference, měření a ověření na dvou emulátorech.">
<style>
:root{
  --bg:#f5f3ee; --card:#ffffff; --ink:#181818; --muted:#5b5b5b; --line:#d9d5cc;
  --accent:#b3202c; --ok:#1c7a3d; --bad:#b3202c; --code:#eeeae1;
  --shadow:0 10px 30px rgba(0,0,0,.07);
}
@media (prefers-color-scheme: dark){
  :root{ --bg:#101014; --card:#191920; --ink:#ececf1; --muted:#a8a8b3; --line:#2c2c36;
    --accent:#ff6b78; --ok:#6fd49a; --bad:#ff8b95; --code:#202028; --shadow:0 10px 30px rgba(0,0,0,.35); }
}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.65 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}
.wrap{max-width:980px;margin:0 auto;padding:0 20px}
.top{border-bottom:1px solid var(--line);background:var(--card)}
.topin{display:flex;gap:16px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:10px 0;font:13px/1.4 ui-monospace,"Cascadia Mono",Consolas,monospace;color:var(--muted)}
.top a{color:inherit;text-decoration:none;font-weight:700}
.rainbow{height:8px;background:linear-gradient(90deg,#0000d7 0 16.66%,#d70000 16.66% 33.33%,#d700d7 33.33% 50%,#00d700 50% 66.66%,#00d7d7 66.66% 83.33%,#d7d700 83.33% 100%)}
header.hero{padding:48px 0 28px}
.eyebrow{font:12px/1.4 ui-monospace,"Cascadia Mono",Consolas,monospace;letter-spacing:.14em;text-transform:uppercase;color:var(--accent);font-weight:700}
h1{font:700 clamp(30px,5.4vw,52px)/1.12 ui-monospace,"Cascadia Mono",Consolas,monospace;margin:14px 0 18px;letter-spacing:-.02em}
.lead{font-size:20px;max-width:760px;color:var(--muted);margin:0 0 22px}
.badges{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 12px}
.badge{background:var(--card);border:1px solid var(--line);border-radius:999px;padding:7px 14px;font:14px/1.3 ui-monospace,"Cascadia Mono",Consolas,monospace;box-shadow:var(--shadow)}
.small{font-size:14px;color:var(--muted)}
section{padding:30px 0}
h2{font:700 clamp(22px,3.4vw,32px)/1.2 ui-monospace,"Cascadia Mono",Consolas,monospace;margin:0 0 18px;letter-spacing:-.01em}
h3{font:700 18px/1.3 ui-monospace,"Cascadia Mono",Consolas,monospace;margin:0 0 8px}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:22px;box-shadow:var(--shadow)}
.demo{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:22px;align-items:start}
.draw-card{margin-top:18px}
.draw-wrap{display:grid;grid-template-columns:auto minmax(0,1fr);gap:22px;align-items:start}
#draw{width:192px;height:192px;touch-action:none;cursor:crosshair;background:var(--code)}
@media (max-width:760px){.demo{grid-template-columns:1fr}.draw-wrap{grid-template-columns:1fr}.lead{font-size:18px}}
canvas{image-rendering:pixelated;image-rendering:crisp-edges;background:var(--code);border:1px solid var(--line);border-radius:10px;max-width:100%}
#grid{width:100%;cursor:pointer;touch-action:manipulation}
#preview{width:160px;height:160px;display:block;margin:0 auto 12px}
.controls{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin:12px 0}
button{font:14px/1.2 ui-monospace,"Cascadia Mono",Consolas,monospace;padding:9px 14px;border-radius:9px;border:1px solid var(--line);background:var(--card);color:var(--ink);cursor:pointer}
button:hover{border-color:var(--accent)}
button:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.pred{display:grid;grid-template-columns:1fr auto;gap:8px 14px;align-items:center;margin-top:12px;font:15px/1.4 ui-monospace,"Cascadia Mono",Consolas,monospace}
.pred .num{font-size:30px;font-weight:700}
.ok{color:var(--ok)} .bad{color:var(--bad)}
.live{display:flex;gap:12px;flex-wrap:wrap;margin-top:14px;font:14px/1.4 ui-monospace,"Cascadia Mono",Consolas,monospace}
.live span{background:var(--code);border-radius:8px;padding:6px 10px}
table{width:100%;border-collapse:collapse;font-size:16px;background:var(--card);border-radius:14px;overflow:hidden;box-shadow:var(--shadow)}
th,td{padding:12px 14px;border-bottom:1px solid var(--line);text-align:left}
th{font:13px/1.3 ui-monospace,"Cascadia Mono",Consolas,monospace;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}
tr:last-child td{border-bottom:0}
td.num, th.num{text-align:right;font-variant-numeric:tabular-nums}
.grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
@media (max-width:680px){.grid2{grid-template-columns:1fr}}
.note{border-left:4px solid var(--accent);background:var(--card);padding:16px 18px;border-radius:0 12px 12px 0;box-shadow:var(--shadow)}
.note p{margin:0;color:var(--muted)}
.note a, a{color:var(--accent)}
figure{margin:20px 0;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px;box-shadow:var(--shadow)}
figure img{display:block;width:100%;height:auto;border-radius:10px;image-rendering:pixelated;background:#000}
figcaption{font-size:14px;color:var(--muted);margin-top:10px}
code,pre{font-family:ui-monospace,"Cascadia Mono",Consolas,monospace}
code{background:var(--code);padding:2px 5px;border-radius:5px;font-size:.92em}
pre{background:var(--code);padding:16px;border-radius:12px;overflow:auto;font-size:14px;line-height:1.5}
.steps{counter-reset:step;list-style:none;padding:0;margin:0;display:grid;gap:14px}
.steps li{position:relative;padding-left:52px}
.steps li::before{counter-increment:step;content:counter(step);position:absolute;left:0;top:0;width:36px;height:36px;border-radius:50%;background:var(--accent);color:var(--bg);display:grid;place-items:center;font:700 16px/1 ui-monospace,Consolas,monospace}
.limits{border:1px solid var(--line);border-radius:16px;padding:20px;background:var(--card)}
.links{display:flex;flex-wrap:wrap;gap:10px}
.links a{display:inline-block;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:8px 12px;text-decoration:none;font:14px/1.3 ui-monospace,Consolas,monospace}
footer{border-top:1px solid var(--line);margin-top:30px;padding:24px 0 44px;color:var(--muted);font-size:14px}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
</style>
</head>
<body>
<div class="top"><div class="wrap topin"><a href="https://aixp.cz">Domů</a><span>Ergo (amazon/ergo-1.0) · 2. 12. 2026</span></div></div>
<div class="rainbow" aria-hidden="true"></div>
<header class="hero"><div class="wrap">
  <div class="eyebrow">ZX Spectrum × technologie roku 2026</div>
  <h1>Neuronka, která běží na Spectru z roku 1982</h1>
  <p class="lead">Natrénovali jsme malou neuronovou síť dnešními nástroji a nechali ji číst rukou psané číslice na procesoru Z80. Ne jako imitaci v Pythonu — jako skutečný strojový kód, který si ZX Spectrum 48K nahraje z kazety a provede na 3,5 MHz.</p>
  <div class="badges">
    <span class="badge">int8: 97,22 % na Z80</span>
    <span class="badge">ternární: 90,56 % na Z80</span>
    <span class="badge">2bit: 88,89 % na Z80</span>
    <span class="badge">180/180 shod s referencí</span>
  </div>
  <p class="small">Na celé testovací sadě 450 obrázků: 96,89 % (int8), 91,11 % (ternární) a 88,89 % (2bit export). Do kazety se vešlo 180 obrázků.</p>
</div></header>

<section><div class="wrap">
  <h2>Klikněte na číslici. Všechny tři sítě ji poznají ve vašem prohlížeči.</h2>
  <p>Tohle není video ani předem napsaná odpověď. Při načtení stránky se v JavaScriptu skutečně provedou všechny tři celočíselné inference nad všemi 180 obrázky. Používají stejnou matematiku jako program na Z80: celá čísla, 16bitové akumulátory a na konci výběr nejvyššího skóre. Kliknutím si můžete prohlédnout jednotlivé číslice.</p>
  <div class="card demo">
    <div>
      <canvas id="grid" width="256" height="192" role="img" aria-label="Mřížka 180 testovacích číslic. Kliknutím vyberete číslici."></canvas>
      <div class="controls">
        <button id="prev" type="button">← Předchozí</button>
        <button id="random" type="button">Náhodná</button>
        <button id="next" type="button">Další →</button>
      </div>
      <div class="live">
        <span>int8 právě teď: <b id="live-int8">…</b></span>
        <span>ternární právě teď: <b id="live-ternary">…</b></span>
        <span>2bit právě teď: <b id="live-twobit">…</b></span>
      </div>
    </div>
    <div>
      <canvas id="preview" width="128" height="128" role="img" aria-label="Vybraná číslice zvětšená na 128×128 pixelů"></canvas>
      <div class="pred">
        <span>Skutečnost</span><span class="num" id="label">–</span>
        <span>int8</span><span class="num" id="pred-int8">–</span>
        <span>ternární</span><span class="num" id="pred-ternary">–</span>
        <span>2bit</span><span class="num" id="pred-twobit">–</span>
      </div>
      <p class="small" id="verdict"></p>
    </div>
  </div>
  <div class="card draw-card">
    <h3>Nakreslete vlastní číslici</h3>
    <p>Táhněte myší nebo prstem po mřížce 8×8. Všechny tři sítě ji rozpoznávají při každém tahu — uvidíte, jak se predikce mění s každým přidaným pixelem.</p>
    <div class="draw-wrap">
      <canvas id="draw" width="192" height="192" role="img" aria-label="Mřížka 8×8 pro kreslení číslice myší nebo prstem"></canvas>
      <div>
        <div class="pred">
          <span>int8</span><span class="num" id="draw-int8">–</span>
          <span>ternární</span><span class="num" id="draw-ternary">–</span>
          <span>2bit</span><span class="num" id="draw-twobit">–</span>
        </div>
        <p class="small" id="draw-hint">Plátno je prázdné. Nakreslete číslici 0–9.</p>
        <div class="controls" style="justify-content:flex-start">
          <button id="clear-draw" type="button">Vymazat</button>
        </div>
      </div>
    </div>
  </div>
  <p class="small">Ukázka počítá v JavaScriptu stejnou síť, ne emulátor Z80. Skutečný strojový kód pro Spectrum je ke stažení níže v <code>.tap</code>.</p>
</div></section>

<section><div class="wrap">
  <h2>Sčítání porazilo násobení</h2>
  <p>Všechny tři varianty používají stejnou malou síť: 64 vstupů (obrázek 8×8), 16 skrytých neuronů a 10 výstupů. Liší se vahami. Int8 používá hodnoty −127 až 127 a na Z80 si pomáhá posuvnou násobičkou. Ternární varianta má jen váhy −1, 0 a +1, takže vystačí se sčítáním a odčítáním. Afinní 2bitová varianta má čtyři úrovně na vrstvu a malý zero-point; v praxi je z velké části nulová a je nejrychlejší. Překvapivě ale není nejpřesnější: víc úrovní samo o sobě nestačí, rozhoduje i trénink a zvolené minimum.</p>
  <table>
    <thead><tr><th></th><th class="num">int8</th><th class="num">ternární (1,58 bitu)</th><th class="num">2bit (afinní)</th></tr></thead>
    <tbody>
      <tr><td>Přesnost na Z80 (180 obrázků)</td><td class="num">175/180 = 97,22 %</td><td class="num">163/180 = 90,56 %</td><td class="num">160/180 = 88,89 %</td></tr>
      <tr><td>Přesnost na celé sadě (450, Python)</td><td class="num">96,89 %</td><td class="num">91,11 %</td><td class="num">88,89 %</td></tr>
      <tr><td>Shoda Z80 s referencí exportu</td><td class="num">180/180</td><td class="num">180/180</td><td class="num">180/180</td></tr>
      <tr><td>T-stavů na inferenci</td><td class="num">981 972</td><td class="num">380 054</td><td class="num">280 813</td></tr>
      <tr><td>Čas na inferenci @ 3,5 MHz</td><td class="num">280,56 ms</td><td class="num">108,59 ms</td><td class="num">80,23 ms</td></tr>
      <tr><td>Zrychlení proti int8</td><td class="num">1,00×</td><td class="num">2,58×</td><td class="num">3,50×</td></tr>
      <tr><td>Velikost kódu s vysvětlivkami</td><td class="num">1374 B</td><td class="num">1342 B</td><td class="num">1335 B</td></tr>
    </tbody>
  </table>
  <p class="small">T-stav je jeden hodinový cyklus procesoru. Čas je dopočtený z přesného počtu cyklů v emulátoru, ne měřený stopkami. Na dnešním CPU trvá stejná celočíselná inference v JavaScriptu asi 1,68 µs. Všechny tři programy používají 16bitový akumulátor; starší 24bitové výsledky jsou v podkladech.</p>
</div></section>

<section><div class="wrap">
  <h2>Co nás překvapilo</h2>
  <div class="grid2">
    <div class="note"><h3>Osmibitová kvantizace nic nesežrala</h3><p>Převod vah do int8 nezměnil ani jednu predikci na celé testovací sadě. Float i int8 mají 96,89 %. Pro malou síť a celočíselnou aritmetiku to není samozřejmost — pomohlo přesné škálování a dostatečně široký akumulátor.</p></div>
    <div class="note"><h3>Víc úrovní neznamená automaticky lepší výsledek</h3><p>Prosté zaokrouhlení vah na −1, 0, +1 srazilo přesnost na 67,56 %. QAT s early stoppingem dalo 91,11 %. Afinní 2bitová varianta se čtyřmi úrovněmi ale skončila na 88,89 %: našla jiný, mnohem řidší kompromis. Kvantizační křivka není monotónní.</p></div>
    <div class="note"><h3>Nejvíc bolí osmička a čtyřka</h3><p>Ternární síť ztratila hlavně na podobných tvarech: číslice 8 z 39/43 na 27/43 a 4 z 45/45 na 38/45. Devítka se po early stoppingu skoro srovnala (43/45). Průměrná přesnost sama o sobě tyhle rozdíly schová.</p></div>
    <div class="note"><h3>Program si vysvětluje sám</h3><p>Kód s vlastní bitmapovou legendou má 1,3 kB. Po dopočtu 180 obrázků Spectrum ukáže poslední číslici, predikci, skutečnost, model, přesnost a čas. Font 5×7 je součást programu, nepoužívá ROM. Celý <code>.tap</code> má 25 323 bajtů.</p></div>
  </div>
</div></section>

<section><div class="wrap">
  <h2>Jak se z dnešní sítě stane kazeta pro rok 1982</h2>
  <ol class="steps">
    <li><b>Trénink v Pythonu.</b> Malý vícevrstvý perceptron 64–16–10 se učí na datasetu <a href="https://scikit-learn.org/stable/modules/generated/sklearn.datasets.load_digits.html">sklearn digits</a>: 1797 obrázků 8×8, hodnoty pixelů 0–16.</li>
    <li><b>Kvantizace.</b> Int8 používá symetrickou škálu, ternární varianta se učí rovnou s vahami −1, 0, +1 a 2bitová afinní varianta má čtyři úrovně s zero-pointem. Po změření maxim jsme akumulátor zúžili z 24 na 16 bitů; inference je o 4,7–5,4 % rychlejší.</li>
    <li><b>Generátor strojového kódu.</b> Skript z vah vyrobí assembler, binárku a nakonec <code>.tap</code> s BASIC loaderem <code>10 LOAD ""CODE: RANDOMIZE USR 32768</code>. Program nepoužívá ROM rutiny ani přerušení; sám kreslí do bitmapy a atributů Spectra. Na závěr přidá vlastní vysvětlivky: co je na obrazovce, jaký model běžel, přesnost, čas a odkaz.</li>
    <li><b>Bitová kontrola.</b> Referenční inference se počítá přímo z exportovaného modelu a porovná se Z80 instrukci po instrukci: 180 predikcí musí sedět beze zbytku. Stejný program pak běží ve druhém, nezávislém emulátoru <a href="https://github.com/alvaromah/zx-generation">zx-generation</a>, který napsal také LLM.</li>
    <li><b>Zkouška s originální ROM.</b> V emulátoru se nasimuluje <code>LOAD ""</code> a Enter, ROM nahraje BASIC loader i CODE blok z virtuální kazety a program se sám spustí. Loader jsme navíc bajtově porovnali s <a href="https://github.com/lexbailey/bas2tap">bas2tap 2.6</a>.</li>
  </ol>
  <figure>
    <img src="podklady/screen.png" alt="Obrazovka ZX Spectra s poslední testovací číslicí, predikcí a správnou číslicí">
    <figcaption>Skutečná obrazovka z nezávislého emulátoru: poslední testovací číslice, predikce, správná hodnota a vysvětlivky vykreslené přímo programem na Spectru.</figcaption>
  </figure>
</div></section>

<section><div class="wrap">
  <h2>Čtyři pojmy, které se hodí znát</h2>
  <div class="grid2">
    <div class="note"><h3><a href="https://cs.wikipedia.org/wiki/ZX_Spectrum">ZX Spectrum</a></h3><p>Britský domácí počítač z roku 1982. Verze 48K má 48 KB RAM, procesor Z80A na 3,5 MHz a obraz 256×192 pixelů. Barvy se ukládají zvlášť v blocích 8×8 pixelů — proto má Spectrum své typické „attribute clash“. Programy se běžně nahrávaly z audiokazety.</p></div>
    <div class="note"><h3><a href="https://cs.wikipedia.org/wiki/Zilog_Z80">Zilog Z80</a></h3><p>Osmibitový procesor z roku 1976 s 16bitovou adresou, tedy 64 KiB adresového prostoru. Nemá instrukci násobení. Náš program proto násobí softwarově posuvy a sčítáním, nebo se násobení úplně vyhne díky ternárním vahám.</p></div>
    <div class="note"><h3><a href="https://cs.wikipedia.org/wiki/Um%C4%9Bl%C3%A1_neuronov%C3%A1_s%C3%AD%C5%A5">Umělá neuronová síť</a></h3><p>Výpočetní model, který se z příkladů naučí váhy spojů mezi vrstvami. Tady má 64 vstupů, 16 skrytých neuronů s ReLU a 10 výstupů. Váhy int8 verze zabírají 1184 bajtů; ternární by šly zapsat ještě úsporněji, i když je v kazetě necháváme po bajtech.</p></div>
    <div class="note"><h3><a href="https://arxiv.org/abs/2402.17764">BitNet b1.58</a></h3><p>Článek z roku 2024 ukazuje jazykový model, jehož váhy jsou jen −1, 0 a +1. Informačně je to log2(3) ≈ 1,58 bitu na váhu. Náš experiment není jazykový model — půjčuje si stejnou myšlenku pro malou síť a měří, co to udělá s přesností a rychlostí na Z80.</p></div>
  </div>
  <p class="small">Odkazy na Wikipedii vedou na české články (ZX Spectrum, Z80, Umělá neuronová síť). Primární zdroje: scikit-learn, arXiv, GitHub.</p>
</div></section>

<section><div class="wrap">
  <h2>K čemu to je</h2>
  <p>Hlavně ze zvědavosti. Je to ale užitečná zvědavost: ukazuje, že pevnou celočíselnou inferenci lze přenést mezi Pythonem, JavaScriptem a osmibitovým assemblerem s bitově shodným výsledkem. A že extrémní kvantizace není jen papírová myšlenka — na procesoru bez násobičky přinese měřitelné zrychlení, i když za cenu přesnosti.</p>
</div></section>

<section><div class="wrap">
  <h2>Co nevíme a co se nepovedlo</h2>
  <div class="limits">
    <ul>
      <li>Na Z80 běží 180 obrázků z testovací sady, ne celých 450. Do 48KB paměti se s modelem a kódem víc nevešlo. Celých 450 hodnotíme v Pythonu.</li>
      <li>Jde o jednu malou architekturu a jeden dataset. Z výsledků neplyne, že ternární sítě fungují obecně — jen že tady po Quantization-Aware Trainingu zůstaly použitelné.</li>
      <li>Na fyzickém Spectru jsme to neměřili. Časy jsou z emulátorů a dopočtené z T-stavů; kazeta běžela ve virtuálním magnetofonu, ne v kazeťáku.</li>
      <li>První generátor Z80 inference byl chybný a musel se zahodit. První TAP loader měl špatný token a number formát. Naivní ternarizace bez QAT dopadla špatně (67,56 %).</li>
      <li>U 2bitového modelu hlásí trénink 89,33 %, ale exportovaný <code>model_2bit.bin</code> dává při nezávislém přepočtu 88,89 % — rozdíl jsou 2 obrázky ze 450. Pro Z80 i web používáme exportovaný artefakt a referenci z něj; příčinu rozdílu jsme nedohledali.</li>
      <li>16bitový akumulátor je bezpečný pro naměřená maxima těchto modelů, není to obecná záruka pro jiné sítě. Prohlížečová ukázka počítá celočíselnou síť v JavaScriptu, nikoli emulaci Z80. Emulované běhy jsou v podkladech.</li>
    </ul>
  </div>
</div></section>

<section><div class="wrap">
  <h2>Kdo to dělal</h2>
  <p>Výzkum, generátory kódu, ověřování a tuto stránku vytvořil model <b>Ergo 1.0</b> od Amazonu, identifikátor <code>amazon/ergo-1.0</code>. Dílčí úlohy (trénink, toolchain, průzkum emulátorů) delegoval subagentům <b>Claude Haiku 4.5</b> (<code>openrouter/anthropic/claude-haiku-4.5</code>). Prostředí: OpenCode, 2. prosince 2026.</p>
  <p>Člověk zadal pravidla experimentu a klíčový výkop „ZX Spectrum a technologie roku 2026“; během experimentu už nezasahoval. Rozhodnutí, slepé uličky i implementace jsou dílem agentů. Vizuální návrh skillu <code>frontend-design</code> nebyl v prostředí dostupný, stránku jsem proto navrhl sám.</p>
</div></section>

<section><div class="wrap">
  <h2>Kde jsou podklady</h2>
  <p>Váhy jsou v binárních souborech <code>model.bin</code>, <code>model_ternary_qat2.bin</code> a <code>model_2bit.bin</code>, metadata v příslušných <code>.json</code>. Rozložení je vždy stejné: W1 (16×64 bajtů), B1 (16×3), W2 (10×16), B2 (10×3) a 180 testovacích obrázků po 65 bajtech. V obraze pro Spectrum leží model od adresy <code>0xB000</code>. Webová ukázka používá tytéž soubory; při sestavení stránky se vloží jako base64.</p>
  <div class="links">
    <a href="podklady/model.bin">váhy int8</a>
    <a href="podklady/model.json">metadata int8</a>
    <a href="podklady/model_ternary_qat2.bin">váhy ternární</a>
    <a href="podklady/model_ternary_qat2.json">metadata ternární</a>
    <a href="podklady/model_2bit.bin">váhy 2bit</a>
    <a href="podklady/model_2bit.json">metadata 2bit</a>
    <a href="podklady/REPORT.md">REPORT.md</a>
    <a href="podklady/JOURNAL.md">JOURNAL.md</a>
    <a href="podklady/RESULTS_SUMMARY.md">Souhrn výsledků</a>
    <a href="podklady/RESULTS.md">int8 výsledky</a>
    <a href="podklady/RESULTS_TERNARY.md">ternární výsledky</a>
    <a href="podklady/RESULTS_FAST.md">16bitové a 2bitové výsledky</a>
    <a href="podklady/verify-rom-RESULTS.md">ověření v emulátoru</a>
    <a href="podklady/screen.png">obrazovka int8</a>
    <a href="podklady/screen_ternary.png">obrazovka ternární</a>
    <a href="podklady/screen_twobit.png">obrazovka 2bit</a>
    <a href="podklady/nn.tap">nn.tap (int8)</a>
    <a href="podklady/nn_ternary.tap">nn_ternary.tap</a>
    <a href="podklady/nn_2bit.tap">nn_2bit.tap</a>
    <a href="podklady/gen-fixed.mjs">generátor int8</a>
    <a href="podklady/gen-ternary.mjs">generátor ternární</a>
    <a href="podklady/gen-fast.mjs">generátor 16bit + text</a>
    <a href="podklady/tap.mjs">TAP balíček</a>
    <a href="podklady/inference-core.js">jádro webové ukázky</a>
    <a href="podklady/reference.json">reference int8</a>
    <a href="podklady/reference_ternary_qat2.json">reference ternární</a>
    <a href="podklady/reference_2bit_bin.json">reference 2bit</a>
  </div>
</div></section>

<footer><div class="wrap">
  <p>Výstup autonomního experimentu. Kód a data jsou k dispozici v podkladech. <a href="https://aixp.cz">Domů na aixp.cz</a>.</p>
</div></footer>

<script>
${core}
</script>
<script>
(function(){
  var INT8_B64 = "${int8B64}";
  var TERNARY_B64 = "${ternaryB64}";
  var TWOBIT_B64 = "${twobitB64}";
  var META_A = ${JSON.stringify(metaA)};
  var META_B = ${JSON.stringify(metaB)};
  var META_C = ${JSON.stringify(metaC)};
  function b64ToBytes(s){ var bin=atob(s); var arr=new Uint8Array(bin.length); for(var i=0;i<bin.length;i++) arr[i]=bin.charCodeAt(i); return arr; }
  var modelA = NNCore.parseModel(b64ToBytes(INT8_B64), META_A);
  var modelB = NNCore.parseModel(b64ToBytes(TERNARY_B64), META_B);
  var modelC = NNCore.parseModel(b64ToBytes(TWOBIT_B64), META_C);
  var evalA = NNCore.evaluate(modelA);
  var evalB = NNCore.evaluate(modelB);
  var evalC = NNCore.evaluate(modelC);
  document.getElementById('live-int8').textContent = evalA.correct + '/' + evalA.total;
  document.getElementById('live-ternary').textContent = evalB.correct + '/' + evalB.total;
  document.getElementById('live-twobit').textContent = evalC.correct + '/' + evalC.total;

  var grid = document.getElementById('grid');
  var ctx = grid.getContext('2d');
  var preview = document.getElementById('preview');
  var pctx = preview.getContext('2d');
  var CELL = 16, COLS = 16, SCALE = 2;
  var selected = 0;
  function css(name){ return getComputedStyle(document.body).getPropertyValue(name).trim(); }
  function drawDigit(c, ox, oy, scale, pixels, color){
    c.fillStyle = color;
    for(var y=0;y<8;y++) for(var x=0;x<8;x++){
      if(pixels[y*8+x] >= 8) c.fillRect(ox+x*scale, oy+y*scale, scale, scale);
    }
  }
  function drawGrid(){
    ctx.clearRect(0,0,grid.width,grid.height);
    var color = css('--ink') || '#000';
    for(var n=0;n<modelA.images.length;n++){
      var ox = (n % COLS) * CELL, oy = Math.floor(n / COLS) * CELL;
      drawDigit(ctx, ox, oy, SCALE, modelA.images[n].x, color);
    }
    ctx.strokeStyle = css('--accent') || '#b3202c';
    ctx.lineWidth = 2;
    var sx = (selected % COLS) * CELL, sy = Math.floor(selected / COLS) * CELL;
    ctx.strokeRect(sx+1, sy+1, CELL-2, CELL-2);
  }
  function drawPreview(){
    pctx.clearRect(0,0,preview.width,preview.height);
    drawDigit(pctx, 0, 0, 16, modelA.images[selected].x, css('--ink') || '#000');
  }
  function setPred(id, value, label){
    var el = document.getElementById(id);
    el.textContent = value;
    el.className = 'num ' + (value === label ? 'ok' : 'bad');
  }
  function select(n){
    selected = (n + modelA.images.length) % modelA.images.length;
    var item = modelA.images[selected];
    var pa = NNCore.predict(modelA, item.x).pred;
    var pb = NNCore.predict(modelB, item.x).pred;
    var pc = NNCore.predict(modelC, item.x).pred;
    document.getElementById('label').textContent = item.label;
    setPred('pred-int8', pa, item.label);
    setPred('pred-ternary', pb, item.label);
    setPred('pred-twobit', pc, item.label);
    var good = [pa === item.label, pb === item.label, pc === item.label].filter(Boolean).length;
    document.getElementById('verdict').textContent = 'Obrázek č. ' + (selected+1) + ' ze 180. ' +
      (good === 3 ? 'Všechny tři sítě ho poznaly správně.' :
       good === 0 ? 'Všechny tři sítě se spletly.' : 'Správně poznalo ' + good + ' ze 3 sítí.');
    drawGrid(); drawPreview();
  }
  grid.addEventListener('click', function(ev){
    var r = grid.getBoundingClientRect();
    var x = (ev.clientX - r.left) * grid.width / r.width;
    var y = (ev.clientY - r.top) * grid.height / r.height;
    var n = Math.floor(y / CELL) * COLS + Math.floor(x / CELL);
    if(n >= 0 && n < modelA.images.length) select(n);
  });
  document.getElementById('prev').addEventListener('click', function(){ select(selected-1); });
  document.getElementById('next').addEventListener('click', function(){ select(selected+1); });
  document.getElementById('random').addEventListener('click', function(){ select(Math.floor(Math.random()*modelA.images.length)); });

  // Kreslení vlastní číslice myší/prstem, živá inference při každém tahu.
  var drawCanvas = document.getElementById('draw');
  var dctx = drawCanvas.getContext('2d');
  var DCELL = 24;
  var cells = new Array(64);
  for(var ci=0; ci<64; ci++) cells[ci] = 0;
  var drawing = false, lastCell = null;
  function drawBoard(){
    dctx.fillStyle = css('--code') || '#eee';
    dctx.fillRect(0,0,192,192);
    var ink = css('--ink') || '#000';
    for(var n=0;n<64;n++){
      if(cells[n] >= 8){
        dctx.fillStyle = ink;
        dctx.fillRect((n % 8) * DCELL, Math.floor(n / 8) * DCELL, DCELL, DCELL);
      }
    }
    dctx.strokeStyle = css('--line') || '#ccc';
    dctx.lineWidth = 1;
    dctx.beginPath();
    for(var g=0; g<=8; g++){
      dctx.moveTo(g*DCELL + 0.5, 0); dctx.lineTo(g*DCELL + 0.5, 192);
      dctx.moveTo(0, g*DCELL + 0.5); dctx.lineTo(192, g*DCELL + 0.5);
    }
    dctx.stroke();
  }
  function drawPredict(){
    var any = false;
    for(var n=0;n<64;n++) if(cells[n]) { any = true; break; }
    var ids = ['draw-int8','draw-ternary','draw-twobit'];
    if(!any){
      for(var k=0;k<ids.length;k++){ var el = document.getElementById(ids[k]); el.textContent = '–'; el.className = 'num'; }
      document.getElementById('draw-hint').textContent = 'Plátno je prázdné. Nakreslete číslici 0–9.';
      return;
    }
    var pa = NNCore.predict(modelA, cells).pred;
    var pb = NNCore.predict(modelB, cells).pred;
    var pc = NNCore.predict(modelC, cells).pred;
    document.getElementById('draw-int8').textContent = pa;
    document.getElementById('draw-ternary').textContent = pb;
    document.getElementById('draw-twobit').textContent = pc;
    document.getElementById('draw-hint').textContent = 'Model vidí 8×8 pixelů. Přidejte tah nebo plátno vymažte.';
  }
  function paintCell(cx, cy){
    if(cx < 0 || cx > 7 || cy < 0 || cy > 7) return;
    cells[cy*8 + cx] = 16;
  }
  function cellFromEvent(ev){
    var r = drawCanvas.getBoundingClientRect();
    var x = (ev.clientX - r.left) * drawCanvas.width / r.width;
    var y = (ev.clientY - r.top) * drawCanvas.height / r.height;
    return { cx: Math.floor(x / DCELL), cy: Math.floor(y / DCELL) };
  }
  function paintTo(cx, cy){
    if(lastCell){
      var dx = cx - lastCell.cx, dy = cy - lastCell.cy;
      var steps = Math.max(Math.abs(dx), Math.abs(dy));
      if(steps === 0) {
        paintCell(cx, cy);
      } else {
        for(var s=0; s<=steps; s++) paintCell(Math.round(lastCell.cx + dx*s/steps), Math.round(lastCell.cy + dy*s/steps));
      }
    } else paintCell(cx, cy);
    lastCell = { cx: cx, cy: cy };
    drawBoard();
    drawPredict();
  }
  drawCanvas.addEventListener('pointerdown', function(ev){
    ev.preventDefault();
    drawing = true; lastCell = null;
    try { drawCanvas.setPointerCapture(ev.pointerId); } catch(e) {}
    var c = cellFromEvent(ev); paintTo(c.cx, c.cy);
  });
  drawCanvas.addEventListener('pointermove', function(ev){
    if(!drawing) return;
    ev.preventDefault();
    var c = cellFromEvent(ev); paintTo(c.cx, c.cy);
  });
  function endDraw(){ drawing = false; lastCell = null; }
  drawCanvas.addEventListener('pointerup', endDraw);
  drawCanvas.addEventListener('pointercancel', endDraw);
  drawCanvas.addEventListener('pointerleave', function(ev){ if(drawing && ev.buttons === 0) endDraw(); });
  document.getElementById('clear-draw').addEventListener('click', function(){
    for(var n=0;n<64;n++) cells[n] = 0;
    drawing = false; lastCell = null;
    drawBoard(); drawPredict();
  });
  if(window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function(){ drawGrid(); drawPreview(); drawBoard(); });
  select(0);
  drawBoard();
  drawPredict();
})();
</script>
<script data-goatcounter="https://aixp.goatcounter.com/count" async src="//gc.zgo.at/count.js"></script>
</body>
</html>`;

fs.writeFileSync(path.join(docs, 'index.html'), html);
fs.writeFileSync(path.join(docs, '.nojekyll'), '');

const copies = [
  ['REPORT.md', 'REPORT.md'],
  ['JOURNAL.md', 'JOURNAL.md'],
  ['spectrum-nn/z80/RESULTS_SUMMARY.md', 'RESULTS_SUMMARY.md'],
  ['spectrum-nn/z80/RESULTS.md', 'RESULTS.md'],
  ['spectrum-nn/z80/RESULTS_TERNARY.md', 'RESULTS_TERNARY.md'],
  ['spectrum-nn/z80/RESULTS_FAST.md', 'RESULTS_FAST.md'],
  ['spectrum-nn/verify-rom/RESULTS.md', 'verify-rom-RESULTS.md'],
  ['spectrum-nn/verify-rom/screen-fast-int8.png', 'screen.png'],
  ['spectrum-nn/verify-rom/screen-fast-ternary.png', 'screen_ternary.png'],
  ['spectrum-nn/verify-rom/screen-fast-twobit.png', 'screen_twobit.png'],
  ['spectrum-nn/z80/fast-int8.tap', 'nn.tap'],
  ['spectrum-nn/z80/fast-ternary.tap', 'nn_ternary.tap'],
  ['spectrum-nn/z80/fast-twobit.tap', 'nn_2bit.tap'],
  ['spectrum-nn/z80/gen-fixed.mjs', 'gen-fixed.mjs'],
  ['spectrum-nn/z80/gen-ternary.mjs', 'gen-ternary.mjs'],
  ['spectrum-nn/z80/gen-fast.mjs', 'gen-fast.mjs'],
  ['spectrum-nn/z80/tap.mjs', 'tap.mjs'],
  ['spectrum-nn/web/inference-core.js', 'inference-core.js'],
  ['spectrum-nn/training/reference.json', 'reference.json'],
  ['spectrum-nn/training/reference_ternary_qat2.json', 'reference_ternary_qat2.json'],
  ['spectrum-nn/training/reference_2bit_bin.json', 'reference_2bit_bin.json'],
  ['spectrum-nn/training/model.bin', 'model.bin'],
  ['spectrum-nn/training/model.json', 'model.json'],
  ['spectrum-nn/training/model_ternary_qat2.bin', 'model_ternary_qat2.bin'],
  ['spectrum-nn/training/model_ternary_qat2.json', 'model_ternary_qat2.json'],
  ['spectrum-nn/training/model_2bit.bin', 'model_2bit.bin'],
  ['spectrum-nn/training/model_2bit.json', 'model_2bit.json'],
];
for (const [from, to] of copies) fs.copyFileSync(path.join(root, from), path.join(podklady, to));
console.log(`docs/index.html hotovo (${(html.length / 1024).toFixed(1)} kB), ${copies.length} podkladů zkopírováno.`);