import moment from "moment";
import { TFile } from "obsidian";

import { tryToCreateDailyNote } from "src/io/dailyNotes";
import { tryToCreateMonthlyNote } from "src/io/monthlyNotes";
import { tryToCreateWeeklyNote } from "src/io/weeklyNotes";
import { getDefaultSettings } from "src/testUtils/settings";

interface FakeVaultEntry {
  file: TFile;
  content: string;
}

function makeTFile(path: string, content: string): TFile {
  const parts = path.split("/");
  const name = parts[parts.length - 1];
  const basename = name.replace(/\.md$/, "");
  const dir = parts.slice(0, -1).join("/");
  return Object.assign(Object.create(TFile.prototype) as TFile, {
    path,
    name,
    basename,
    extension: "md",
    parent: { path: dir || "/", name: dir.split("/").pop() || "" },
    stat: { ctime: 1700000000000, mtime: 1700000000000, size: content.length },
  });
}

function setupFakeEnvironment(options: {
  files?: Record<string, string>;
  dailyNotes?: { format?: string; folder?: string; template?: string };
  periodicNotes?: Record<
    string,
    { enabled: boolean; format?: string; folder?: string; template?: string }
  >;
  templater?: {
    enabled?: boolean;
    triggerOnFileCreation?: boolean;
    enableFolderTemplates?: boolean;
    folderTemplates?: Array<{ folder: string; template: string }>;
    enableFileRegexTemplates?: boolean;
    fileRegexTemplates?: Array<{ regex: string; template: string }>;
    templatesFolder?: string;
    excludedFolders?: string[];
  };
}) {
  const store = new Map<string, FakeVaultEntry>();
  const folders = new Set<string>([""]);

  Object.entries(options.files || {}).forEach(([path, content]) => {
    const dirParts = path.split("/").slice(0, -1);
    let acc = "";
    for (const part of dirParts) {
      acc = acc ? `${acc}/${part}` : part;
      folders.add(acc);
    }
    store.set(path, { file: makeTFile(path, content), content });
  });

  let clientAOnCreateTriggers = 0;
  let clientBOnCreateTriggers = 0;

  const templaterCfg = options.templater;
  const parseTemplate = jest.fn(
    async (
      config: { target_file: TFile; template_file?: TFile; run_mode: number },
      templateContent: string
    ) => {
      // Simulate Templater reading target_file during dynamic template setup
      // (like InternalModuleFile's tp.file.content / tp.file.title / tp.file.folder)
      const existingContent = await window.app.vault.read(config.target_file);
      return templateContent
        .replace(/<%\s*tp\.file\.title\s*%>/g, config.target_file.basename)
        .replace(/<%\s*tp\.file\.path\(\)\s*%>/g, config.target_file.path)
        .replace(
          /<%\s*tp\.file\.folder\(true\)\s*%>/g,
          config.target_file.parent?.path || "/"
        )
        .replace(/<%\s*tp\.file\.content\.length\s*%>/g, String(existingContent.length))
        .replace(/<%\s*tp\.date\.now\("YYYY-MM-DD"\)\s*%>/g, "2026-12-13");
    }
  );

  const simulateTemplaterOnFileCreation = (
    initialPath: string,
    initialContent: string,
    whichClient: "A" | "B"
  ) => {
    if (!templaterCfg?.enabled || !templaterCfg.triggerOnFileCreation) {
      return;
    }
    if (initialContent.length > 0) {
      if (/<%[\s\S]*?%>/.test(initialContent)) {
        if (whichClient === "A") clientAOnCreateTriggers++;
        else clientBOnCreateTriggers++;
      }
    } else if (
      templaterCfg.enableFolderTemplates &&
      (templaterCfg.folderTemplates || []).some((rule) =>
        rule.folder === "/" || rule.folder === ""
          ? true
          : initialPath.startsWith(`${rule.folder}/`)
      )
    ) {
      if (whichClient === "A") clientAOnCreateTriggers++;
      else clientBOnCreateTriggers++;
    }
  };

  const openFile = jest.fn().mockResolvedValue(undefined);
  const leaf = { openFile };
  const saveFold = jest.fn();

  const templaterPlugin =
    templaterCfg?.enabled === false
      ? null
      : templaterCfg
      ? {
          settings: {
            trigger_on_file_creation: templaterCfg.triggerOnFileCreation ?? true,
            enable_folder_templates: templaterCfg.enableFolderTemplates ?? false,
            folder_templates: templaterCfg.folderTemplates ?? [],
            enable_file_regex_templates:
              templaterCfg.enableFileRegexTemplates ?? false,
            file_regex_templates: templaterCfg.fileRegexTemplates ?? [],
            templates_folder: templaterCfg.templatesFolder ?? "",
            excluded_folders: templaterCfg.excludedFolders ?? [],
          },
          templater: {
            create_running_config: jest.fn(
              (template_file: TFile, target_file: TFile, run_mode: number) => ({
                template_file,
                target_file,
                run_mode,
              })
            ),
            parse_template: parseTemplate,
          },
        }
      : null;

  const periodicNotesPlugin = options.periodicNotes
    ? { settings: options.periodicNotes }
    : null;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (window as any).moment = moment;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (window as any).app = {
    vault: {
      getRoot: () => ({
        path: "/",
        name: "",
        children: [],
        parent: null,
        isRoot: () => true,
      }),
      getAbstractFileByPath: (path: string) => {
        if (store.has(path)) {
          return store.get(path).file;
        }
        if (folders.has(path)) {
          return { path, name: path.split("/").pop() || "" };
        }
        return null;
      },
      createFolder: jest.fn(async (dir: string) => {
        folders.add(dir);
      }),
      cachedRead: jest.fn(async (file: TFile) => {
        const entry = store.get(file?.path);
        if (!entry) {
          throw new Error(`ENOENT: ${file?.path}`);
        }
        return entry.content;
      }),
      read: jest.fn(async (file: TFile) => {
        const entry = store.get(file?.path);
        if (!entry) {
          throw new Error(`ENOENT: ${file?.path}`);
        }
        return entry.content;
      }),
      create: jest.fn(async (path: string, content: string) => {
        const file = makeTFile(path, content);
        store.set(path, { file, content });
        // Client A sees vault.on("create"), and Sync delivers the exact initial
        // created snapshot to Client B's vault.on("create") listener.
        simulateTemplaterOnFileCreation(path, content, "A");
        simulateTemplaterOnFileCreation(path, content, "B");
        return file;
      }),
      modify: jest.fn(),
    },
    metadataCache: {
      getFirstLinkpathDest: (linkpath: string) => {
        if (store.has(linkpath)) {
          return store.get(linkpath).file;
        }
        if (store.has(`${linkpath}.md`)) {
          return store.get(`${linkpath}.md`).file;
        }
        return null;
      },
      getFileCache: () => null,
    },
    foldManager: {
      load: () => ({ folds: [] }),
      save: saveFold,
    },
    workspace: {
      getUnpinnedLeaf: () => leaf,
      splitActiveLeaf: () => leaf,
    },
    internalPlugins: {
      getPluginById: (id: string) => {
        if (id === "daily-notes") {
          return {
            enabled: true,
            instance: {
              options: {
                format: options.dailyNotes?.format ?? "YYYY-MM-DD",
                folder: options.dailyNotes?.folder ?? "",
                template: options.dailyNotes?.template ?? "",
              },
            },
          };
        }
        return null;
      },
      plugins: {
        "daily-notes": {
          enabled: true,
        },
      },
    },
    plugins: {
      getPlugin: (id: string) => {
        if (id === "templater-obsidian") return templaterPlugin;
        if (id === "periodic-notes") return periodicNotesPlugin;
        return null;
      },
      plugins: {
        ...(templaterPlugin ? { "templater-obsidian": templaterPlugin } : {}),
        ...(periodicNotesPlugin ? { "periodic-notes": periodicNotesPlugin } : {}),
      },
    },
  };

  return {
    store,
    openFile,
    parseTemplate,
    getTriggers: () => ({
      clientA: clientAOnCreateTriggers,
      clientB: clientBOnCreateTriggers,
    }),
  };
}

describe("periodic note creation with Templater", () => {
  test("daily note with template configured in both Daily Notes and Templater Folder Templates pre-renders atomically without triggering on_file_creation on either client", async () => {
    const env = setupFakeEnvironment({
      files: {
        "Templates/Daily.md":
          "---\ndate: {{date}}\nprev: {{yesterday}}\n---\n# <% tp.file.title %>\nFolder: <% tp.file.folder(true) %>\nToday: <% tp.date.now(\"YYYY-MM-DD\") %>",
      },
      dailyNotes: {
        format: "YYYY-MM-DD",
        folder: "Daily",
        template: "Templates/Daily",
      },
      templater: {
        enabled: true,
        triggerOnFileCreation: true,
        enableFolderTemplates: true,
        folderTemplates: [{ folder: "Daily", template: "Templates/Daily.md" }],
      },
    });

    const date = moment("2026-12-15", "YYYY-MM-DD");
    await tryToCreateDailyNote(date, false, getDefaultSettings());

    const created = env.store.get("Daily/2026-12-15.md");
    expect(created).toBeDefined();
    expect(created.content).toBe(
      "---\ndate: 2026-12-15\nprev: 2026-12-14\n---\n# 2026-12-15\nFolder: Daily\nToday: 2026-12-13"
    );
    expect(window.app.vault.create).toHaveBeenCalledTimes(1);
    expect(window.app.vault.modify).not.toHaveBeenCalled();
    expect(env.getTriggers()).toEqual({ clientA: 0, clientB: 0 });
    expect(env.openFile).toHaveBeenCalledWith(created.file, { active: true });
  });

  test("weekly note pre-renders weekday placeholders and Templater tags in one atomic create without triggering on_file_creation on either client", async () => {
    const env = setupFakeEnvironment({
      files: {
        "Templates/Weekly.md":
          "# {{title}}\nMonday: {{monday:YYYY-MM-DD}}\nHeading: <% tp.file.title %> (<% tp.file.path() %>)",
      },
      periodicNotes: {
        weekly: {
          enabled: true,
          format: "gggg-[W]ww",
          folder: "Weekly",
          template: "Templates/Weekly.md",
        },
      },
      templater: {
        enabled: true,
        triggerOnFileCreation: true,
        enableFolderTemplates: true,
        folderTemplates: [{ folder: "Weekly", template: "Templates/Weekly.md" }],
      },
    });

    const startOfWeek = moment("2026-12-13", "YYYY-MM-DD").startOf("week");
    await tryToCreateWeeklyNote(startOfWeek, false, getDefaultSettings());

    const created = env.store.get("Weekly/2026-W51.md");
    expect(created).toBeDefined();
    expect(created.content).toBe(
      "# 2026-W51\nMonday: 2026-12-14\nHeading: 2026-W51 (Weekly/2026-W51.md)"
    );
    expect(window.app.vault.create).toHaveBeenCalledTimes(1);
    expect(window.app.vault.modify).not.toHaveBeenCalled();
    expect(env.getTriggers()).toEqual({ clientA: 0, clientB: 0 });
  });

  test("monthly note pre-renders Calendar monthly template and Templater tags in one atomic create without triggering on_file_creation on either client", async () => {
    const env = setupFakeEnvironment({
      files: {
        "Templates/Monthly.md":
          "# {{date:MMMM YYYY}}\nNote: <% tp.file.title %>\nFolder: <% tp.file.folder(true) %>",
      },
      templater: {
        enabled: true,
        triggerOnFileCreation: true,
        enableFolderTemplates: true,
        folderTemplates: [
          { folder: "Monthly", template: "Templates/Monthly.md" },
        ],
      },
    });

    const startOfMonth = moment("2026-12-01", "YYYY-MM-DD");
    await tryToCreateMonthlyNote(
      startOfMonth,
      false,
      getDefaultSettings({
        monthlyNoteFolder: "Monthly",
        monthlyNoteTemplate: "Templates/Monthly.md",
      })
    );

    const created = env.store.get("Monthly/2026-M12.md");
    expect(created).toBeDefined();
    expect(created.content).toBe(
      "# December 2026\nNote: 2026-M12\nFolder: Monthly"
    );
    expect(window.app.vault.create).toHaveBeenCalledTimes(1);
    expect(window.app.vault.modify).not.toHaveBeenCalled();
    expect(env.getTriggers()).toEqual({ clientA: 0, clientB: 0 });
  });

  test("resolves deepest matching Templater Folder Template when periodic note template setting is blank", async () => {
    const env = setupFakeEnvironment({
      files: {
        "Templates/Root.md": "Root <% tp.file.title %>",
        "Templates/Journal.md": "Journal <% tp.file.title %>",
        "Templates/DailySub.md": "Deep <% tp.file.title %>",
        "Templates/Other.md": "Other <% tp.file.title %>",
      },
      dailyNotes: {
        format: "YYYY-MM-DD",
        folder: "Journal/Daily",
        template: "",
      },
      templater: {
        enabled: true,
        triggerOnFileCreation: true,
        enableFolderTemplates: true,
        folderTemplates: [
          { folder: "/", template: "Templates/Root.md" },
          { folder: "Journal", template: "Templates/Journal.md" },
          { folder: "Journal/Daily", template: "Templates/DailySub.md" },
          { folder: "Journal/DailyExtra", template: "Templates/Other.md" },
        ],
      },
    });

    await tryToCreateDailyNote(
      moment("2026-12-15", "YYYY-MM-DD"),
      false,
      getDefaultSettings()
    );

    const created = env.store.get("Journal/Daily/2026-12-15.md");
    expect(created).toBeDefined();
    expect(created.content).toBe("Deep 2026-12-15");
    expect(env.getTriggers()).toEqual({ clientA: 0, clientB: 0 });
  });

  test("resolves Templater File Regex Template and respects Templater excluded folders", async () => {
    const env = setupFakeEnvironment({
      files: {
        "Templates/RegexMonthly.md": "Regex Month: <% tp.file.title %>",
      },
      templater: {
        enabled: true,
        triggerOnFileCreation: true,
        enableFileRegexTemplates: true,
        fileRegexTemplates: [
          { regex: "^Monthly/.*-M\\d{2}\\.md$", template: "Templates/RegexMonthly.md" },
        ],
        excludedFolders: ["Archive"],
      },
    });

    await tryToCreateMonthlyNote(
      moment("2026-12-01", "YYYY-MM-DD"),
      false,
      getDefaultSettings({
        monthlyNoteFolder: "Monthly",
        monthlyNoteTemplate: "",
      })
    );

    expect(env.store.get("Monthly/2026-M12.md")?.content).toBe(
      "Regex Month: 2026-M12"
    );

    await tryToCreateMonthlyNote(
      moment("2026-11-01", "YYYY-MM-DD"),
      false,
      getDefaultSettings({
        monthlyNoteFolder: "Archive/Monthly",
        monthlyNoteTemplate: "",
      })
    );

    expect(env.store.get("Archive/Monthly/2026-M11.md")?.content).toBe("");
  });

  test("handles nested subfolder formats and works cleanly when Templater is not installed", async () => {
    const env = setupFakeEnvironment({
      files: {
        "Templates/Daily.md": "Date: {{date:YYYY-MM-DD}} | Next: {{tomorrow}}",
      },
      dailyNotes: {
        format: "YYYY/MM/YYYY-MM-DD",
        folder: "Journal",
        template: "Templates/Daily.md",
      },
    });

    await tryToCreateDailyNote(
      moment("2026-12-15", "YYYY-MM-DD"),
      false,
      getDefaultSettings()
    );

    expect(window.app.vault.createFolder).toHaveBeenCalledWith("Journal");
    expect(window.app.vault.createFolder).toHaveBeenCalledWith("Journal/2026");
    expect(window.app.vault.createFolder).toHaveBeenCalledWith(
      "Journal/2026/12"
    );
    expect(env.store.get("Journal/2026/12/2026-12-15.md")?.content).toBe(
      "Date: 2026-12-15 | Next: 2026/12/2026-12-16"
    );
  });

  test("falls back gracefully and restores vault.read if Templater throws during pre-render", async () => {
    const env = setupFakeEnvironment({
      files: {
        "Templates/Broken.md": "# {{date}}\n<% broken() %>",
        "Other.md": "intact",
      },
      dailyNotes: {
        format: "YYYY-MM-DD",
        folder: "Daily",
        template: "Templates/Broken.md",
      },
      templater: {
        enabled: true,
        triggerOnFileCreation: true,
      },
    });
    env.parseTemplate.mockRejectedValueOnce(new Error("boom"));
    const consoleSpy = jest
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    await tryToCreateDailyNote(
      moment("2026-12-15", "YYYY-MM-DD"),
      false,
      getDefaultSettings()
    );

    consoleSpy.mockRestore();

    expect(env.store.get("Daily/2026-12-15.md")?.content).toBe(
      "# 2026-12-15\n<% broken() %>"
    );
    await expect(
      window.app.vault.read(env.store.get("Other.md").file)
    ).resolves.toBe("intact");
  });

  test("supports Templater 2.27+ local settings, trigger_on_file_creation_mode, and frontmatter-only templates", async () => {
    const env = setupFakeEnvironment({
      files: {
        "Templates/FrontmatterOnly.md": "---\ndate: <% tp.file.title %>\n---\n",
      },
      dailyNotes: {
        format: "YYYY-MM-DD",
        folder: "Daily",
        template: "",
      },
      templater: {
        enabled: true,
        triggerOnFileCreation: false,
      },
    });

    // Configure Templater 2.27+ shape: localStorage toggle + mode + object template rule
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const appAny = window.app as any;
    appAny.loadLocalStorage = (key: string) =>
      key === "templater-local-settings"
        ? { trigger_on_file_creation: true }
        : null;
    const tpPlugin = appAny.plugins.getPlugin("templater-obsidian");
    tpPlugin.settings = {
      trigger_on_file_creation_mode: "folder",
      folder_templates: [
        {
          folder: "Daily",
          template: {
            template: "Templates/FrontmatterOnly.md",
            insert_enabled: true,
            create_enabled: true,
          },
        },
      ],
      ignore_folders_on_creation: [{ folder: "Ignored" }],
    };

    await tryToCreateDailyNote(
      moment("2026-12-15", "YYYY-MM-DD"),
      false,
      getDefaultSettings()
    );

    const created = env.store.get("Daily/2026-12-15.md");
    expect(created).toBeDefined();
    // Includes a trailing newline beyond closing frontmatter so Templater 2.27+'s
    // `content.length - getFrontMatterInfo(content).contentStart === 0` Bases check
    // does not re-trigger folder templates on synced clients.
    expect(created.content).toBe("---\ndate: 2026-12-15\n---\n\n");
  });

  test("opens note immediately without waiting on tp.web calls, fires tp.web requests in parallel, and patches results via vault.process without losing user edits", async () => {
    let resolvePic: (val: string) => void;
    let resolveQuote: (val: string) => void;
    const picPromise = new Promise<string>((r) => {
      resolvePic = r;
    });
    const quotePromise = new Promise<string>((r) => {
      resolveQuote = r;
    });

    const randomPicture = jest.fn(() => picPromise);
    const dailyQuote = jest.fn(() => quotePromise);

    const env = setupFakeEnvironment({
      files: {
        "Templates/WebDaily.md":
          "# <% tp.file.title %>\n<% tp.web.random_picture(\"400x400\", \"forest\") %>\n<% tp.web.daily_quote() %>\n## Notes\n- ",
      },
      dailyNotes: {
        format: "YYYY-MM-DD",
        folder: "Daily",
        template: "Templates/WebDaily.md",
      },
      templater: {
        enabled: true,
        triggerOnFileCreation: true,
        enableFolderTemplates: true,
        folderTemplates: [
          { folder: "Daily", template: "Templates/WebDaily.md" },
        ],
      },
    });

    // Wire realistic Templater `parser.parse_commands` + `vault.process`
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const appAny = window.app as any;
    const tpEngine = appAny.plugins.getPlugin("templater-obsidian").templater;
    tpEngine.parser = {
      parse_commands: jest.fn(
        async (
          text: string,
          scope: {
            file: { title: string };
            web: {
              random_picture: (...args: unknown[]) => Promise<string> | string;
              daily_quote: (...args: unknown[]) => Promise<string> | string;
            };
          }
        ) => {
          // Simulate sequential `await` tag evaluation just like Templater's WASM renderer
          let out = text.replace(/<%\s*tp\.file\.title\s*%>/g, scope.file.title);
          if (out.includes("tp.web.random_picture")) {
            const pic = await scope.web.random_picture("400x400", "forest");
            out = out.replace(
              /<%\s*tp\.web\.random_picture\("400x400",\s*"forest"\)\s*%>/,
              () => pic
            );
          }
          if (out.includes("tp.web.daily_quote")) {
            const quote = await scope.web.daily_quote();
            out = out.replace(/<%\s*tp\.web\.daily_quote\(\)\s*%>/, () => quote);
          }
          return out;
        }
      ),
    };
    tpEngine.parse_template = jest.fn(
      async (config: { target_file: TFile }, content: string) =>
        tpEngine.parser.parse_commands(content, {
          file: { title: config.target_file.basename },
          web: { random_picture: randomPicture, daily_quote: dailyQuote },
        })
    );
    appAny.vault.process = jest.fn(
      async (file: TFile, fn: (data: string) => string) => {
        const entry = env.store.get(file.path);
        entry.content = fn(entry.content);
        return entry.content;
      }
    );

    // 1. Creation + file open should complete immediately BEFORE network promises settle!
    await tryToCreateDailyNote(
      moment("2026-12-16", "YYYY-MM-DD"),
      false,
      getDefaultSettings()
    );

    const created = env.store.get("Daily/2026-12-16.md");
    expect(created).toBeDefined();
    expect(env.openFile).toHaveBeenCalledWith(created.file, { active: true });

    // Both HTTP requests were kicked off in parallel without waiting for the first to finish
    expect(randomPicture).toHaveBeenCalledTimes(1);
    expect(dailyQuote).toHaveBeenCalledTimes(1);

    // Initial synced file already has rendered title, zero `<% ... %>` tags, and triggers neither client
    expect(created.content).toContain("# 2026-12-16");
    expect(created.content).not.toContain("<%");
    expect(env.getTriggers()).toEqual({ clientA: 0, clientB: 0 });

    // Simulate user typing into the open editor before HTTP requests finish
    created.content += "typed while loading";

    // 2. Resolve both network calls (including `$&` to verify literal replacement)
    resolvePic("![forest](https://images.unsplash.com/photo-1)");
    resolveQuote("> [!quote] Earn $& save\n> — Author");
    await new Promise((r) => setTimeout(r, 10));

    expect(appAny.vault.process).toHaveBeenCalledTimes(1);
    expect(created.content).toBe(
      "# 2026-12-16\n![forest](https://images.unsplash.com/photo-1)\n> [!quote] Earn $& save\n> — Author\n## Notes\n- typed while loading"
    );
  });

  test("uses weekendNoteTemplate for Saturday and Sunday daily notes (regardless of Monday week start) and falls back to default daily/Templater templates when blank", async () => {
    const env = setupFakeEnvironment({
      files: {
        "Templates/Weekday.md":
          "Weekday {{date}} (prev {{yesterday}}) | <% tp.file.title %>",
        "Templates/Weekend.md":
          "Weekend {{date}} (next {{tomorrow}}) | <% tp.file.title %>",
      },
      dailyNotes: {
        format: "YYYY-MM-DD",
        folder: "Daily",
        template: "Templates/Weekday",
      },
      templater: {
        enabled: true,
        triggerOnFileCreation: true,
        enableFolderTemplates: true,
        folderTemplates: [{ folder: "Daily", template: "Templates/Weekday.md" }],
      },
    });

    const origDow = moment.localeData().firstDayOfWeek();
    moment.updateLocale("en", { week: { dow: 1 } });
    try {
      const withWeekendSettings = getDefaultSettings({
        weekStart: "monday",
        weekendNoteTemplate: "Templates/Weekend",
      });

      // Friday (2026-12-18), Saturday (2026-12-19), Sunday (2026-12-20), Monday (2026-12-21)
      await tryToCreateDailyNote(
        moment("2026-12-18", "YYYY-MM-DD"),
        false,
        withWeekendSettings
      );
      await tryToCreateDailyNote(
        moment("2026-12-19", "YYYY-MM-DD"),
        false,
        withWeekendSettings
      );
      await tryToCreateDailyNote(
        moment("2026-12-20", "YYYY-MM-DD"),
        false,
        withWeekendSettings
      );
      await tryToCreateDailyNote(
        moment("2026-12-21", "YYYY-MM-DD"),
        false,
        withWeekendSettings
      );

      expect(env.store.get("Daily/2026-12-18.md")?.content).toBe(
        "Weekday 2026-12-18 (prev 2026-12-17) | 2026-12-18"
      );
      expect(env.store.get("Daily/2026-12-19.md")?.content).toBe(
        "Weekend 2026-12-19 (next 2026-12-20) | 2026-12-19"
      );
      expect(env.store.get("Daily/2026-12-20.md")?.content).toBe(
        "Weekend 2026-12-20 (next 2026-12-21) | 2026-12-20"
      );
      expect(env.store.get("Daily/2026-12-21.md")?.content).toBe(
        "Weekday 2026-12-21 (prev 2026-12-20) | 2026-12-21"
      );
      expect(env.getTriggers()).toEqual({ clientA: 0, clientB: 0 });

      // Blank / whitespace weekendNoteTemplate falls back to default daily template on weekends
      await tryToCreateDailyNote(
        moment("2026-12-26", "YYYY-MM-DD"),
        false,
        getDefaultSettings({ weekendNoteTemplate: "   " })
      );
      expect(env.store.get("Daily/2026-12-26.md")?.content).toBe(
        "Weekday 2026-12-26 (prev 2026-12-25) | 2026-12-26"
      );

      // And when both weekendNoteTemplate and dailyNotes.template are blank, Templater Folder Template still resolves on weekends
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window.app as any).internalPlugins.getPluginById = () => ({
        enabled: true,
        instance: {
          options: { format: "YYYY-MM-DD", folder: "Daily", template: "" },
        },
      });
      await tryToCreateDailyNote(
        moment("2026-12-27", "YYYY-MM-DD"),
        false,
        getDefaultSettings({ weekendNoteTemplate: "" })
      );
      expect(env.store.get("Daily/2026-12-27.md")?.content).toBe(
        "Weekday 2026-12-27 (prev 2026-12-26) | 2026-12-27"
      );
    } finally {
      moment.updateLocale("en", { week: { dow: origDow } });
    }
  });
});
