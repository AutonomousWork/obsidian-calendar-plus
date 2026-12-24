import moment from "moment";
import type { App } from "obsidian";

import type CalendarPlugin from "src/main";
import { CalendarSettingsTab, defaultSettings, ISettings } from "src/settings";
import { settings } from "src/ui/stores";

describe("CalendarSettingsTab weekend daily note template setting", () => {
  beforeEach(() => {
    settings.set(defaultSettings);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).moment = moment;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any)._bundledLocaleWeekSpec = { dow: 0 };
  });

  afterEach(() => {
    settings.set(defaultSettings);
  });

  test("defaults weekendNoteTemplate to empty string, renders Weekend daily note template even when Daily Notes and Periodic Notes are enabled, and persists edits", async () => {
    expect(defaultSettings.weekendNoteTemplate).toBe("");

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).app = {
      internalPlugins: {
        getPluginById: (id: string) =>
          id === "daily-notes" ? { enabled: true } : null,
        plugins: {
          "daily-notes": { enabled: true },
        },
      },
      plugins: {
        getPlugin: (id: string) =>
          id === "periodic-notes"
            ? {
                settings: {
                  daily: { enabled: true },
                  weekly: { enabled: true },
                  monthly: { enabled: true },
                },
              }
            : null,
        plugins: {},
      },
    };

    const savedPayloads: ISettings[] = [];
    const fakePlugin = ({
      options: {
        ...defaultSettings,
        showWeeklyNote: true,
        weekendNoteTemplate: "Templates/InitialWeekend.md",
      },
      async writeOptions(changeOpts: (s: ISettings) => Partial<ISettings>) {
        this.options = { ...this.options, ...changeOpts(this.options) };
        settings.set(this.options);
        savedPayloads.push(this.options);
      },
    } as unknown) as CalendarPlugin;

    const tab = new CalendarSettingsTab(window.app as App, fakePlugin);
    tab.display();

    const settingItems = Array.from(
      tab.containerEl.querySelectorAll(".setting-item")
    );
    const weekendSettingEl = settingItems.find(
      (el) =>
        el.querySelector(".setting-item-name")?.textContent ===
        "Weekend daily note template"
    );
    expect(weekendSettingEl).toBeDefined();

    const inputEl = weekendSettingEl?.querySelector(
      "input[type='text']"
    ) as HTMLInputElement;
    expect(inputEl).not.toBeNull();
    expect(inputEl.value).toBe("Templates/InitialWeekend.md");

    inputEl.value = "Templates/WeekendJournal.md";
    inputEl.dispatchEvent(new Event("input"));

    expect(fakePlugin.options.weekendNoteTemplate).toBe(
      "Templates/WeekendJournal.md"
    );
    expect(savedPayloads).toHaveLength(1);
    expect(savedPayloads[0].weekendNoteTemplate).toBe(
      "Templates/WeekendJournal.md"
    );
  });
});
