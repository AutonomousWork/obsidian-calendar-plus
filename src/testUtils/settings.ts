import type { ISettings } from "src/settings";

export function getDefaultSettings(
  overrides: Partial<ISettings> = {}
): ISettings {
  return Object.assign(
    {},
    {
      weekStart: "sunday",
      shouldConfirmBeforeCreate: false,
      wordsPerDot: 50,
      weekendNoteTemplate: "",
      showWeeklyNote: false,
      weeklyNoteFolder: "",
      monthlyNoteFormat: "",
      monthlyNoteTemplate: "",
      monthlyNoteFolder: "",
      weeklyNoteFormat: "",
      weeklyNoteTemplate: "",
    },
    overrides
  );
}
