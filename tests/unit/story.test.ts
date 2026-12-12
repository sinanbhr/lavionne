import { describe, expect, it } from "vitest";
import { parseStory, titleParts } from "@/lib/story";

const body = `# Her detay bir sanat.

## Doğadan ilham aldık. Ellerimizle şekillendirdik.

LA VIONNE, güzelliğin küçük detaylarda saklı olduğu inancıyla doğdu.

Bizim için bir mum yalnızca ışık değildir.

## Doğanın saflığı, insan elinin zarafeti.
Mumlarımızda %100 doğal soya wax kullanıyoruz.

## Bir üründen daha fazlası.

Özenle hazırlanan mumlarımız.`;

describe("Hikâyemiz metni", () => {
  it("başlıklara göre bölümlere ayrılır, paragrafsız başlık atlanır", () => {
    const s = parseStory(body);
    expect(s.map((x) => x.title)).toEqual(["Doğadan ilham aldık. Ellerimizle şekillendirdik.", "Doğanın saflığı, insan elinin zarafeti.", "Bir üründen daha fazlası."]);
    expect(s[0]!.paras).toHaveLength(2);
    expect(s[1]!.paras[0]).toContain("soya wax");
  });
  it("başlıksız metin tek bölüm olur", () => {
    expect(parseStory("Bir.\n\nİki.")).toEqual([{ title: null, paras: ["Bir.", "İki."] }]);
  });
  it("başlık italik parçaya bölünür", () => {
    expect(titleParts("Doğanın saflığı, insan elinin zarafeti.")).toEqual(["Doğanın saflığı, ", "insan elinin zarafeti."]);
    expect(titleParts("Bir üründen daha fazlası.")).toEqual(["Bir üründen ", "daha fazlası."]);
  });
});
