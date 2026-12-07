import { describe, expect, it } from "vitest";
import { dexFromName } from "../src/lib/pokedex/match";

describe("qual Pokémon é a carta", () => {
  const cases: [string, number[]][] = [
    ["Charizard ex", [6]],
    ["Charizard (4/102) Foil 💎 Graduada", [6]],
    ["Pikachu de Ash", [25]],
    ["Team Rocket's Mewtwo ex", [150]],
    ["Mew", [151]],
    ["Mr. Mime", [122]],
    ["Mime Jr.", [439]],
    ["Nidoran ♂", [32]],
    ["Nidoran ♀", [29]],
    ["Farfetch'd de Galar", [83]],
    ["Erika's Oddish", [43]],
    ["Pikachu & Zekrom GX", [25, 644]],
    ["Ultra Ball", []],
    ["Professor Carvalho", []],
    ["Mega Charizard X ex", [6]],
  ];
  for (const [name, dex] of cases) it(name, () => expect(dexFromName(name).sort((a, b) => a - b)).toEqual([...dex].sort((a, b) => a - b)));
  it("apelido cadastrado pelo admin tem prioridade", () => expect(dexFromName("Bolinha Amarela", { "bolinha amarela": [25] })).toEqual([25]));
});
