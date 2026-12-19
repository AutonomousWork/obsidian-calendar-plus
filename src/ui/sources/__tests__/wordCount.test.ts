import moment from "moment";
import { TFile } from "obsidian";
import { getDateUID } from "obsidian-daily-notes-interface";

import { defaultSettings } from "src/settings";
import { wordCountSource } from "src/ui/sources";
import { dailyNotes, settings } from "src/ui/stores";

function makeTFile(path: string): TFile {
  const parts = path.split("/");
  const name = parts[parts.length - 1];
  return Object.assign(Object.create(TFile.prototype) as TFile, {
    path,
    name,
    basename: name.replace(/\.md$/, ""),
    extension: "md",
  });
}

function repeatWords(count: number): string {
  return Array.from({ length: count }, () => "word").join(" ");
}

describe("wordCountSource default words per dot", () => {
  beforeEach(() => {
    settings.set(defaultSettings);
    dailyNotes.set({});
  });

  afterEach(() => {
    settings.set(defaultSettings);
    dailyNotes.set(null);
  });

  test("defaults wordsPerDot to 400 in defaultSettings and renders one dot per 400 words", async () => {
    expect(defaultSettings.wordsPerDot).toBe(400);

    const date799 = moment("2026-12-18", "YYYY-MM-DD");
    const date800 = moment("2026-12-19", "YYYY-MM-DD");
    const file799 = makeTFile("Daily/2026-12-18.md");
    const file800 = makeTFile("Daily/2026-12-19.md");

    const contents: Record<string, string> = {
      [file799.path]: repeatWords(799),
      [file800.path]: repeatWords(800),
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).app = {
      vault: {
        cachedRead: async (file: TFile) => contents[file.path],
      },
    };

    dailyNotes.set({
      [getDateUID(date799, "day")]: file799,
      [getDateUID(date800, "day")]: file800,
    });

    const meta799 = await wordCountSource.getDailyMetadata(date799);
    const meta800 = await wordCountSource.getDailyMetadata(date800);

    expect(meta799.dots).toEqual([{ color: "default", isFilled: true }]);
    expect(meta800.dots).toEqual([
      { color: "default", isFilled: true },
      { color: "default", isFilled: true },
    ]);
  });

  test("falls back to 400 words per dot when wordsPerDot setting is cleared (undefined)", async () => {
    const date = moment("2026-12-19", "YYYY-MM-DD");
    const file = makeTFile("Daily/2026-12-19.md");

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).app = {
      vault: {
        cachedRead: async () => repeatWords(800),
      },
    };

    settings.set({
      ...defaultSettings,
      wordsPerDot: undefined,
    });
    dailyNotes.set({
      [getDateUID(date, "day")]: file,
    });

    const meta = await wordCountSource.getDailyMetadata(date);
    expect(meta.dots).toEqual([
      { color: "default", isFilled: true },
      { color: "default", isFilled: true },
    ]);
  });
});
