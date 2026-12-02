# Rychlejší inference: 16bitový akumulátor a vysvětlivky na obrazovce

Všechny tři varianty teď používají 16bitový akumulátor (naměřená maxima se do něj vejdou) a po skončení vykreslí na Spectrum obrazovku vysvětlivky: co je vlevo, kde je predikce a skutečnost, model, přesnost, čas a odkaz.

| Metrika | int8 16bit | ternární 16bit | 2bit 16bit |
|---|---|---|---|
| Přesnost na Z80 (180 obrázků) | 175/180 = 97,22 % | 163/180 = 90,56 % | 160/180 = 88,89 % |
| Shoda s referencí exportovaného modelu | 180/180 | 180/180 | 180/180 |
| Průměr T-stavů na inferenci | 981 972 | 380 054 | 280 813 |
| Čas na inferenci @ 3,5 MHz | 280,56 ms | 108,59 ms | 80,23 ms |
| Zrychlení proti int8 16bit | 1,00× | 2,58× | 3,50× |
| Kód včetně vysvětlivek | 1374 B | 1342 B | 1335 B |
| nn.tap | fast-int8.tap | fast-ternary.tap | fast-twobit.tap |

## Co se změnilo proti 24bitové verzi

| Model | 24bit T-stavů | 16bit T-stavů | Úspora |
|---|---|---|---|
| int8 | 1 037 904 | 981 972 | 5,4 % |
| ternární | 398 814 | 380 054 | 4,7 % |

Zúžení akumulátoru tedy pomáhá, ale ne dramaticky. Většinu času stále žere násobení nebo práce s pamětí.

## 2bitová varianta: víc úrovní neznamená automaticky líp

Afinní 2bitová kvantizace (4 úrovně na tensor, různé zero-pointy) dosáhla na exportovaném modelu 88,89 % na testovací sadě. Je to míň než ternární QAT (91,11 %), i když má víc úrovní. Na vině je pravděpodobně kombinace vysoké sparsity (~73 % nulových vah) a toho, že se QAT usadila v jiném minimu. Kvantizační křivka tedy není monotónní.

Poznámka k poctivosti: trénovací skript hlásí test accuracy 89,33 %, ale exportovaný `model_2bit.bin` dává při nezávislém přepočtu 88,89 % (rozdíl 2 obrázky z 450). Pro Z80 a web používáme hodnotu z exportovaného artefaktu a referenci `reference_2bit_bin.json`, proti které sedí všech 180 predikcí.

## Vysvětlivky v programu

Po zpracování 180 obrázků program vykreslí:
- vlevo poslední testovací číslici 8×8 zvětšenou na 64×64,
- pod ní predikci a skutečnou hodnotu jako číslice,
- text: model, přesnost, čas, odkaz a HOTOVO.

Font 5×7 je vlastní bitmapa v programu, nikoli převzatá ROM. Text je tedy součástí `.tap` a poběží i bez Basicu a bez ROM rutin.

Poznámka k opravě: první verze měla v datech 7 bajtů na znak místo 8 (text se posouval) a znak „0“ měl index 0, takže fungoval jako terminátor řetězce. Obojí je opravené; obsah obrazovky ověřujeme dekódováním glyphů zpět na text.