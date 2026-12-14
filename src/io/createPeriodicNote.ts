import type { DurationInputArg2, Moment } from "moment";
import * as obsidian from "obsidian";
import { App, normalizePath, Notice, TFile } from "obsidian";
import type { IPeriodicNoteSettings } from "obsidian-daily-notes-interface";

export type PeriodicGranularity = "day" | "week" | "month";

const RUN_MODE_CREATE_NEW_FROM_TEMPLATE = 0;
const TEMPLATER_LOCAL_SETTINGS_KEY = "templater-local-settings";
const TEMPLATER_ON_CREATE_GUARD_MS = 500;

type TemplaterTemplateValue =
  | string
  | {
      template?: string;
      insert_enabled?: boolean;
      create_enabled?: boolean;
    };

interface ITemplaterFolderRule {
  folder: string;
  template: TemplaterTemplateValue;
}

interface ITemplaterRegexRule {
  regex: string;
  template: TemplaterTemplateValue;
}

interface ITemplaterIgnoredFolder {
  folder: string;
}

interface ITemplaterSettings {
  trigger_on_file_creation?: boolean;
  trigger_on_file_creation_mode?: "folder" | "regex" | "none" | string;
  enable_folder_templates?: boolean;
  folder_templates?: ITemplaterFolderRule[];
  enable_file_regex_templates?: boolean;
  file_regex_templates?: ITemplaterRegexRule[];
  file_templates?: ITemplaterRegexRule[];
  templates_folder?: string;
  excluded_folders?: string[];
  empty_file_folder_excludes?: string[];
  ignore_folders_on_creation?: Array<string | ITemplaterIgnoredFolder>;
}

interface ITemplaterParser {
  parse_commands?: (
    content: string,
    functionsScope: Record<string, unknown>
  ) => Promise<string>;
}

interface ITemplaterEngine {
  files_with_pending_templates?: Set<string>;
  current_functions_object?: unknown;
  parser?: ITemplaterParser;
  functions_generator?: {
    teardown?: () => Promise<void>;
  };
  create_running_config?: (
    templateFile: TFile | undefined,
    targetFile: TFile,
    runMode: number
  ) => unknown;
  parse_template?: (config: unknown, templateContent: string) => Promise<string>;
  get_new_file_template_for_file?: (
    file: TFile
  ) => TemplaterTemplateValue | undefined;
  get_new_file_template_for_folder?: (
    folder: unknown,
    extension?: string
  ) => TemplaterTemplateValue | undefined;
}

interface ITemplaterPlugin {
  settings?: ITemplaterSettings;
  templater?: ITemplaterEngine;
}

function getTemplaterPlugin(app: App): ITemplaterPlugin | null {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pluginManager = (app as any).plugins;
  if (!pluginManager) {
    return null;
  }
  if (typeof pluginManager.getPlugin === "function") {
    return pluginManager.getPlugin("templater-obsidian") || null;
  }
  if (pluginManager.enabledPlugins) {
    return pluginManager.enabledPlugins.has("templater-obsidian")
      ? pluginManager.plugins?.["templater-obsidian"] || null
      : null;
  }
  return pluginManager.plugins?.["templater-obsidian"] || null;
}

function isTriggerOnFileCreationEnabled(
  app: App,
  settings?: ITemplaterSettings
): boolean {
  // Templater 2.27+ stores trigger_on_file_creation in device-local storage;
  // older versions stored it directly in plugin settings.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const localSettings = (app as any).loadLocalStorage?.(
    TEMPLATER_LOCAL_SETTINGS_KEY
  );
  if (typeof localSettings?.trigger_on_file_creation === "boolean") {
    return localSettings.trigger_on_file_creation;
  }
  return Boolean(settings?.trigger_on_file_creation);
}

function unwrapTemplatePath(value: TemplaterTemplateValue | undefined): string {
  if (!value) {
    return "";
  }
  if (typeof value === "string") {
    return value.trim();
  }
  if (value.create_enabled === false) {
    return "";
  }
  return typeof value.template === "string" ? value.template.trim() : "";
}

function getNotePath(folder: string, filename: string): string {
  const withExt = filename.endsWith(".md") ? filename : `${filename}.md`;
  const raw = folder ? `${folder}/${withExt}` : withExt;
  return normalizePath(raw);
}

async function ensureFolderExists(app: App, filePath: string): Promise<void> {
  const segments = filePath.split("/").slice(0, -1).filter(Boolean);
  let current = "";
  for (const segment of segments) {
    current = current ? `${current}/${segment}` : segment;
    if (!app.vault.getAbstractFileByPath(current)) {
      await app.vault.createFolder(current);
    }
  }
}

function createTargetFileStub(
  app: App,
  normalizedPath: string,
  initialContent: string
): TFile {
  const parts = normalizedPath.split("/");
  const name = parts[parts.length - 1];
  const basename = name.replace(/\.md$/i, "");
  const dir = parts.slice(0, -1).join("/");
  const parent =
    (dir ? app.vault.getAbstractFileByPath(dir) : app.vault.getRoot?.()) || {
      path: dir || "/",
      name: dir.split("/").pop() || "",
      children: [],
      parent: null,
      vault: app.vault,
      isRoot: () => !dir,
    };
  const now = Date.now();

  const stub = Object.create(TFile.prototype) as TFile;
  return Object.assign(stub, {
    vault: app.vault,
    path: normalizedPath,
    name,
    basename,
    extension: "md",
    parent,
    stat: {
      ctime: now,
      mtime: now,
      size: initialContent.length,
    },
  });
}

function resolveTemplateFile(app: App, template: string): TFile | null {
  const trimmed = template?.trim();
  if (!trimmed) {
    return null;
  }
  const normalized = normalizePath(trimmed);
  if (!normalized || normalized === "/") {
    return null;
  }

  const linked = app.metadataCache.getFirstLinkpathDest(normalized, "");
  if (linked instanceof TFile) {
    return linked;
  }

  const direct =
    app.vault.getAbstractFileByPath(normalized) ??
    (normalized.endsWith(".md")
      ? null
      : app.vault.getAbstractFileByPath(`${normalized}.md`));
  return direct instanceof TFile ? direct : null;
}

function isInNonEmptyFolder(filePath: string, folderPath: string): boolean {
  const trimmed = folderPath?.trim();
  if (!trimmed) {
    return false;
  }
  const normalizedFolder = normalizePath(trimmed);
  if (!normalizedFolder || normalizedFolder === "/") {
    return false;
  }
  return filePath.startsWith(`${normalizedFolder}/`);
}

function resolveTemplaterAutoTemplatePath(
  app: App,
  templaterPlugin: ITemplaterPlugin,
  targetFile: TFile
): string | null {
  const settings = templaterPlugin?.settings;
  if (!settings || !isTriggerOnFileCreationEnabled(app, settings)) {
    return null;
  }

  const filePath = targetFile.path;
  if (
    settings.templates_folder &&
    isInNonEmptyFolder(filePath, settings.templates_folder)
  ) {
    return null;
  }

  const excludedFolders: string[] = [
    ...(settings.excluded_folders || []),
    ...(settings.empty_file_folder_excludes || []),
    ...(settings.ignore_folders_on_creation || []).map((item) =>
      typeof item === "string" ? item : item?.folder || ""
    ),
  ];
  if (excludedFolders.some((folder) => isInNonEmptyFolder(filePath, folder))) {
    return null;
  }

  const mode = settings.trigger_on_file_creation_mode;
  const regexEnabled =
    mode === "regex" ||
    (mode === undefined && Boolean(settings.enable_file_regex_templates));
  const folderEnabled =
    mode === "folder" ||
    (mode === undefined && Boolean(settings.enable_folder_templates));

  if (mode === "none") {
    return null;
  }

  if (
    regexEnabled &&
    typeof templaterPlugin.templater?.get_new_file_template_for_file ===
      "function"
  ) {
    try {
      const matched = unwrapTemplatePath(
        templaterPlugin.templater.get_new_file_template_for_file(targetFile)
      );
      if (matched) {
        return matched;
      }
    } catch {
      // Fall back to direct settings lookup below.
    }
  }

  if (
    folderEnabled &&
    typeof templaterPlugin.templater?.get_new_file_template_for_folder ===
      "function"
  ) {
    try {
      const matched = unwrapTemplatePath(
        templaterPlugin.templater.get_new_file_template_for_folder(
          targetFile.parent,
          targetFile.extension
        )
      );
      if (matched) {
        return matched;
      }
    } catch {
      // Fall back to direct settings lookup below.
    }
  }

  const regexRules =
    settings.file_templates || settings.file_regex_templates || [];
  if (regexEnabled && Array.isArray(regexRules)) {
    for (const rule of regexRules) {
      const templatePath = unwrapTemplatePath(rule?.template);
      if (!rule?.regex || !templatePath) {
        continue;
      }
      try {
        if (new RegExp(rule.regex).test(filePath)) {
          return templatePath;
        }
      } catch {
        // Ignore malformed user regexes, matching Templater's tolerance.
      }
    }
  }

  if (folderEnabled && Array.isArray(settings.folder_templates)) {
    let bestTemplate: string | null = null;
    let bestSpecificity = -1;

    for (const rule of settings.folder_templates) {
      const templatePath = unwrapTemplatePath(rule?.template);
      if (!templatePath) {
        continue;
      }
      const normalizedFolder = normalizePath(rule.folder?.trim() || "/");
      if (normalizedFolder === "/") {
        if (bestSpecificity < 0) {
          bestSpecificity = 0;
          bestTemplate = templatePath;
        }
      } else if (
        filePath.startsWith(`${normalizedFolder}/`) &&
        normalizedFolder.length > bestSpecificity
      ) {
        bestSpecificity = normalizedFolder.length;
        bestTemplate = templatePath;
      }
    }

    if (bestTemplate) {
      return bestTemplate;
    }
  }

  return null;
}

function getDaysOfWeek(): string[] {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const momentFn = window.moment as any;
  const localeData = momentFn.localeData?.();
  let weekStart: number =
    localeData?.firstDayOfWeek?.() ?? localeData?._week?.dow ?? 0;

  const daysOfWeek = [
    "sunday",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
  ];
  while (weekStart > 0) {
    daysOfWeek.push(daysOfWeek.shift());
    weekStart--;
  }
  return daysOfWeek;
}

function applyPeriodicPlaceholders(
  granularity: PeriodicGranularity,
  templateContents: string,
  date: Moment,
  format: string,
  filename: string
): string {
  const now = window.moment();
  let result = templateContents
    .replace(/{{\s*date\s*}}/gi, filename)
    .replace(/{{\s*time\s*}}/gi, now.format("HH:mm"))
    .replace(/{{\s*title\s*}}/gi, filename)
    .replace(
      /{{\s*(date|time)\s*(([+-]\d+)([yqmwdhs]))?\s*(:.+?)?}}/gi,
      (_, _timeOrDate, calc, timeDelta, unit, momentFormat) => {
        const currentNow = window.moment();
        const currentDate = date.clone().set({
          hour: currentNow.get("hour"),
          minute: currentNow.get("minute"),
          second: currentNow.get("second"),
        });
        if (calc) {
          currentDate.add(
            parseInt(timeDelta, 10),
            unit as DurationInputArg2
          );
        }
        if (momentFormat) {
          return currentDate.format(momentFormat.substring(1).trim());
        }
        return currentDate.format(format);
      }
    );

  if (granularity === "day") {
    result = result
      .replace(
        /{{\s*yesterday\s*}}/gi,
        date.clone().subtract(1, "day").format(format)
      )
      .replace(
        /{{\s*tomorrow\s*}}/gi,
        date.clone().add(1, "day").format(format)
      );
  } else if (granularity === "week") {
    const daysOfWeek = getDaysOfWeek();
    result = result.replace(
      /{{\s*(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\s*:(.*?)}}/gi,
      (_, dayOfWeek: string, momentFormat: string) => {
        const day = daysOfWeek.indexOf(dayOfWeek.toLowerCase());
        return date.clone().weekday(day).format(momentFormat.trim());
      }
    );
  }

  return result;
}

function ensureBodyBeyondFrontmatter(content: string): string {
  if (!content) {
    return content;
  }
  // Templater 2.15+ treats files with 0 characters after YAML frontmatter
  // (`content.length - getFrontMatterInfo(content).contentStart === 0`) as
  // uninitialized Obsidian Bases stubs and still inserts Folder/Regex templates.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const getFrontMatterInfo = (obsidian as any).getFrontMatterInfo;
  if (typeof getFrontMatterInfo === "function") {
    const info = getFrontMatterInfo(content);
    if (info?.exists && content.length - (info.contentStart ?? 0) === 0) {
      return `${content}\n`;
    }
    return content;
  }
  if (/^---\r?\n[\s\S]*?\r?\n---\r?\n?$/.test(content)) {
    return `${content}\n`;
  }
  return content;
}

interface IDeferredWebTask {
  token: string;
  promise: Promise<string>;
}

interface IPreRenderResult {
  content: string;
  deferredTasks: IDeferredWebTask[];
}

const DEFERRED_WEB_FUNCTIONS = ["random_picture", "daily_quote"] as const;
const wrappedWebObjects = new WeakSet<Record<string, unknown>>();

function wrapScopeWithDeferredWeb(
  scope: Record<string, unknown>,
  nonce: string,
  deferredTasks: IDeferredWebTask[]
): Record<string, unknown> {
  if (!scope || typeof scope !== "object") {
    return scope;
  }

  const wrapWebObject = (
    webObj: Record<string, unknown>
  ): Record<string, unknown> => {
    if (wrappedWebObjects.has(webObj)) {
      return webObj;
    }
    let hasWrappedFn = false;
    const clonedWeb: Record<string, unknown> = { ...webObj };

    for (const fnName of DEFERRED_WEB_FUNCTIONS) {
      const origFn = webObj[fnName];
      if (typeof origFn !== "function") {
        continue;
      }
      hasWrappedFn = true;
      clonedWeb[fnName] = (...args: unknown[]): string => {
        const token = `<!-- calendar-web-${nonce}-${deferredTasks.length} -->`;
        const promise = Promise.resolve()
          .then(() => origFn.apply(webObj, args))
          .then((val: unknown) => (typeof val === "string" ? val : ""))
          .catch((err: unknown) => {
            console.error(`Failed to resolve tp.web.${fnName}:`, err);
            return "";
          });
        deferredTasks.push({ token, promise });
        return token;
      };
    }

    if (!hasWrappedFn) {
      return webObj;
    }
    wrappedWebObjects.add(clonedWeb);
    return clonedWeb;
  };

  if (scope.web && typeof scope.web === "object") {
    const nextWeb = wrapWebObject(scope.web as Record<string, unknown>);
    return nextWeb === scope.web ? scope : { ...scope, web: nextWeb };
  }

  const tp = scope.tp as Record<string, unknown> | undefined;
  if (tp && typeof tp === "object" && tp.web && typeof tp.web === "object") {
    const nextWeb = wrapWebObject(tp.web as Record<string, unknown>);
    return nextWeb === tp.web
      ? scope
      : { ...scope, tp: { ...tp, web: nextWeb } };
  }

  return scope;
}

async function applyDeferredWebTasks(
  app: App,
  targetFile: TFile,
  deferredTasks: IDeferredWebTask[]
): Promise<void> {
  if (!deferredTasks.length) {
    return;
  }

  const resolved = await Promise.all(
    deferredTasks.map(async ({ token, promise }) => ({
      token,
      value: await promise,
    }))
  );

  if (!app.vault.getAbstractFileByPath(targetFile.path)) {
    return;
  }

  const replaceTokens = (data: string): string => {
    let updated = data;
    for (const { token, value } of resolved) {
      updated = updated.replace(token, () => value);
    }
    return updated;
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const vaultAny = app.vault as any;
  if (typeof vaultAny.process === "function") {
    await vaultAny.process(targetFile, replaceTokens);
  } else {
    const current = await app.vault.read(targetFile);
    const updated = replaceTokens(current);
    if (updated !== current) {
      await app.vault.modify(targetFile, updated);
    }
  }
}

async function preRenderWithTemplater(
  app: App,
  templaterPlugin: ITemplaterPlugin | null,
  templateFile: TFile | null,
  targetFile: TFile,
  content: string
): Promise<IPreRenderResult> {
  const engine = templaterPlugin?.templater;
  if (
    !engine ||
    typeof engine.create_running_config !== "function" ||
    typeof engine.parse_template !== "function" ||
    !content.includes("<%")
  ) {
    return { content, deferredTasks: [] };
  }

  const deferredTasks: IDeferredWebTask[] = [];
  const nonce = `${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;

  const { vault } = app;
  const hadOwnRead = Object.prototype.hasOwnProperty.call(vault, "read");
  const hadOwnCachedRead = Object.prototype.hasOwnProperty.call(
    vault,
    "cachedRead"
  );
  const origRead = vault.read;
  const origCachedRead = vault.cachedRead;

  const parser = engine.parser;
  const origParseCommands = parser?.parse_commands;
  const hadOwnParseCommands = Boolean(
    parser && Object.prototype.hasOwnProperty.call(parser, "parse_commands")
  );

  // Guard reads against targetFile before it exists on disk so Templater's
  // dynamic file module (`tp.file.content`) resolves cleanly without ENOENT.
  vault.read = ((file: TFile) =>
    file === targetFile || file?.path === targetFile.path
      ? Promise.resolve(content)
      : origRead.call(vault, file)) as typeof vault.read;
  vault.cachedRead = ((file: TFile) =>
    file === targetFile || file?.path === targetFile.path
      ? Promise.resolve(content)
      : origCachedRead.call(vault, file)) as typeof vault.cachedRead;

  if (parser && typeof origParseCommands === "function") {
    parser.parse_commands = (
      templateText: string,
      functionsScope: Record<string, unknown>
    ) => {
      const wrappedScope = wrapScopeWithDeferredWeb(
        functionsScope,
        nonce,
        deferredTasks
      );
      if (engine.current_functions_object === functionsScope) {
        engine.current_functions_object = wrappedScope;
      }
      return origParseCommands.call(parser, templateText, wrappedScope);
    };
  }

  try {
    const runningConfig = engine.create_running_config(
      templateFile ?? undefined,
      targetFile,
      RUN_MODE_CREATE_NEW_FROM_TEMPLATE
    );
    const rendered = await engine.parse_template(runningConfig, content);
    if (!engine.files_with_pending_templates?.size) {
      await engine.functions_generator?.teardown?.();
    }
    return {
      content: typeof rendered === "string" ? rendered : content,
      deferredTasks,
    };
  } catch (err) {
    console.error("Failed to pre-render Templater template:", err);
    return { content, deferredTasks: [] };
  } finally {
    if (parser && typeof origParseCommands === "function") {
      if (hadOwnParseCommands) {
        parser.parse_commands = origParseCommands;
      } else {
        delete parser.parse_commands;
      }
    }
    if (hadOwnRead) {
      vault.read = origRead;
    } else {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      delete (vault as any).read;
    }
    if (hadOwnCachedRead) {
      vault.cachedRead = origCachedRead;
    } else {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      delete (vault as any).cachedRead;
    }
  }
}

function getGranularityLabel(granularity: PeriodicGranularity): string {
  if (granularity === "day") return "daily";
  if (granularity === "week") return "weekly";
  return "monthly";
}

/**
 * Creates a daily, weekly, or monthly note in a single atomic `vault.create`
 * call with both periodic `{{...}}` placeholders and Templater `<% ... %>`
 * commands pre-rendered in memory.
 *
 * Writing the already-evaluated non-empty content on initial creation ensures
 * neither the local client nor a second synced Obsidian client triggers
 * Templater's `on_file_creation` template insertion twice.
 */
export async function createPeriodicNote(
  granularity: PeriodicGranularity,
  date: Moment,
  noteSettings: IPeriodicNoteSettings
): Promise<TFile> {
  const app = window.app;
  const { vault } = app;
  const format = noteSettings.format;
  const folder = noteSettings.folder?.trim() || "";
  const configuredTemplate = noteSettings.template?.trim() || "";

  const filename = date.format(format);
  const normalizedPath = getNotePath(folder, filename);

  try {
    await ensureFolderExists(app, normalizedPath);

    const templaterPlugin = getTemplaterPlugin(app);
    const initialTargetStub = createTargetFileStub(app, normalizedPath, "");

    let templatePathToLoad = configuredTemplate;
    if (!templatePathToLoad && templaterPlugin) {
      templatePathToLoad =
        resolveTemplaterAutoTemplatePath(
          app,
          templaterPlugin,
          initialTargetStub
        ) || "";
    }

    let templateFile: TFile | null = null;
    let templateContents = "";
    let foldInfo: unknown = null;

    if (templatePathToLoad && normalizePath(templatePathToLoad) !== "/") {
      templateFile = resolveTemplateFile(app, templatePathToLoad);
      if (templateFile) {
        templateContents = await vault.cachedRead(templateFile);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        foldInfo = (app as any).foldManager?.load?.(templateFile) ?? null;
      } else {
        const label = getGranularityLabel(granularity);
        console.error(
          `Failed to read the ${label} note template '${templatePathToLoad}'`
        );
        new Notice(`Failed to read the ${label} note template`);
      }
    }

    const withPlaceholders = applyPeriodicPlaceholders(
      granularity,
      templateContents,
      date,
      format,
      filename
    );

    const targetStub = createTargetFileStub(
      app,
      normalizedPath,
      withPlaceholders
    );
    const { content: rendered, deferredTasks } = await preRenderWithTemplater(
      app,
      templaterPlugin,
      templateFile,
      targetStub,
      withPlaceholders
    );
    const finalContents = templateFile
      ? ensureBodyBeyondFrontmatter(rendered)
      : rendered;

    // Also suppress local Templater's 300ms `on_file_creation` pass on Client A
    // so it doesn't issue a redundant `vault.modify` after the file opens.
    const pendingSet = templaterPlugin?.templater?.files_with_pending_templates;
    const addedPending = Boolean(pendingSet && !pendingSet.has(normalizedPath));
    if (addedPending) {
      pendingSet.add(normalizedPath);
    }

    let backgroundDone = Promise.resolve();
    try {
      const createdFile = await vault.create(normalizedPath, finalContents);
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (app as any).foldManager?.save?.(createdFile, foldInfo);
      } catch (foldErr) {
        console.error("Failed to save fold info:", foldErr);
      }
      if (deferredTasks.length > 0) {
        backgroundDone = applyDeferredWebTasks(
          app,
          createdFile,
          deferredTasks
        ).catch((webErr) => {
          console.error("Failed to apply deferred tp.web content:", webErr);
        });
      }
      return createdFile;
    } finally {
      if (addedPending) {
        const releaseGuard = () => {
          const timer = setTimeout(
            () => pendingSet.delete(normalizedPath),
            TEMPLATER_ON_CREATE_GUARD_MS
          );
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (timer as any)?.unref?.();
        };
        backgroundDone.then(releaseGuard, releaseGuard);
      }
    }
  } catch (err) {
    console.error(`Failed to create file: '${normalizedPath}'`, err);
    new Notice("Unable to create new file.");
    return null;
  }
}
