# obsidian-calendar-plus

This plugin for [Obsidian](https://obsidian.md/) creates a simple Calendar view for visualizing and navigating between your daily, weekly, and monthly notes. Maintained by [AutonomousWork](https://github.com/AutonomousWork) (forked from [liamcain/obsidian-calendar-plugin](https://github.com/liamcain/obsidian-calendar-plugin)).

![screenshot-full](./images/screenshot-full.png)

## Usage

After enabling the plugin in the settings menu, you should see the calendar view appear in the right sidebar.

The plugin reads your Daily Note settings to know your date format, your daily note template location, and the location for new daily notes it creates. Click the **month and year title** in the calendar header to open or create that month's **monthly note** (`Ctrl/Cmd`-Click to open in a new split, or right-click to open the file menu when the monthly note exists).

## Features

- Go to any **daily note**.
- Create new daily notes for days that don't have one. (This is helpful for when you need to backfill old notes or if you're planning ahead for future notes! This will use your current **daily note** template, or your custom **weekend daily note** template on Saturdays and Sundays!)
- Visualize your writing. Each day includes a meter to approximate how much you've written that day.
- Use **Weekly notes** for an added organization layer! They work just like daily notes, but have their own customization options.
- Open, create, or manage **Monthly notes** directly from the calendar header: click the displayed month and year to open or create that month's note (`Ctrl/Cmd`-Click for a new split), or right-click it for Obsidian's file context menu (such as **Delete**).
- **Sync-safe, instant [Templater](https://github.com/SilentVoid13/Templater) note creation** across daily, weekly, and monthly notes: pre-renders templates in memory before creating files so synced devices never insert templates twice, and runs `tp.web` requests in parallel in the background so new notes open without lag.

## Settings

- **Start week on [default: locale]**: Configure the Calendar view to show Sunday or Monday as the first day of the week. Choosing 'locale' will set the start day to be whatever is the default for your chosen locale (`Settings > About > Language`)
- **Words per Dot [default: 400]**: Starting in version 1.3, dots reflect the word count of your files. By default, each dot represents 400 words, you can change that value to whatever you want. Set this to `0` to disable the word count entirely. **Note:** There is a max of 5 dots so that the view doesn't get too big!
- **Confirm before creating new note [default: on]**: If you don't like that a modal prompts you before creating a new note, you can turn it off.
- **Show Week Number [default: off]**: Enable this to add a new column to the calendar view showing the [Week Number](https://en.wikipedia.org/wiki/Week#Week_numbering). Clicking on these cells will open your **weekly note**.
- **Weekend daily note template**: Optional path to a template file used when creating Saturday and Sunday daily notes (supports `{{title}}`, `{{date}}`, `{{yesterday}}`, `{{tomorrow}}`, `{{time}}`, and Templater `<% ... %>` tags). When left blank, weekend daily notes fall back to your default daily note template (or matching Templater Folder / File Regex template).
- **Monthly note format [default: `YYYY-[M]MM`]**: Date format for monthly note filenames (e.g. `2026-M12`). Supports nested folder paths such as `YYYY/YYYY-[M]MM`.
- **Monthly note template**: Path to the template file used when creating a new monthly note (supports `{{title}}`, `{{date}}`, `{{date:<format>}}`, date offsets like `{{date-1M:YYYY-[M]MM}}`, `{{time}}`, and Templater `<% ... %>` tags).
- **Monthly note folder**: Folder where new monthly notes are placed (defaults to your vault root).

> **Note:** If the **Periodic Notes** plugin is installed and has Monthly Notes enabled, its monthly note settings take precedence automatically and Calendar hides its built-in monthly fields.

## Monthly Notes

Click the **month and year** title in the calendar header to open the monthly note for the displayed month, or create it from your template if it does not exist yet (respecting **Confirm before creating new note**).

- **Open in a new split**: `Ctrl/Cmd`-Click the month and year title to open or create the monthly note in a new split pane.
- **Right-click file menu**: When a monthly note exists for the displayed month, right-clicking the month and year title opens Obsidian's standard file context menu (including **Delete** and actions registered by other plugins), matching day and week cells.
- **Settings and Periodic Notes support**: Calendar includes built-in **Monthly note format** (default `YYYY-[M]MM`), **Monthly note template**, and **Monthly note folder** settings. If you use **Periodic Notes** with Monthly Notes enabled, Calendar automatically reads Periodic Notes' monthly configuration instead.
- **Template placeholders**: Monthly note templates support `{{title}}`, `{{date}}`, `{{time}}`, custom Moment formats like `{{date:MMMM YYYY}}`, date math offsets like `{{date-1M:YYYY-[M]MM}}` and `{{date+1M:YYYY-[M]MM}}`, and Templater `<% ... %>` commands.

## Templater Integration

Daily, weekly, and monthly note creation integrates directly with [Templater](https://github.com/SilentVoid13/Templater) to prevent duplicate template insertion across synced devices and remove note-opening lag from network tags.

### No duplicate templates across synced devices

In upstream Calendar, creating a note wrote an empty file or unparsed `<% ... %>` template to disk first and relied on Templater's **"Trigger Templater on new file creation"** listener to modify the file afterward. When two or more synced devices (via Obsidian Sync, iCloud, Syncthing, etc.) were open at the same time with that setting enabled, or when a template was configured in both Daily/Periodic/Calendar Note settings and Templater's Folder or File Regex Templates, both clients could react to the new file and insert the template twice.

`obsidian-calendar-plus` pre-renders both periodic `{{...}}` placeholders and Templater `<% ... %>` commands in memory before calling `vault.create`, writing the evaluated note in one atomic step:

- Synced devices receive an already-rendered note with no unparsed `<% ... %>` tags, and the local device suppresses Templater's post-create pass so neither client inserts or evaluates the template a second time.
- Frontmatter-only templates include a trailing newline after closing `---` frontmatter so Templater 2.15+ and 2.27+ do not treat the file as an empty Obsidian Bases stub and re-apply a Folder or File Regex template on another synced client.
- Template resolution works whether your template path is set in Daily Notes, Periodic Notes, or Calendar settings, or left blank there and matched through Templater's **Folder Templates** (selecting the deepest matching folder rule) or **File Regex Templates** (respecting Templater's excluded/ignored folders and Templater 2.27+ device-local trigger settings).

### Instant note opening with parallel `tp.web` calls

Templates that call `tp.web.random_picture(...)` or `tp.web.daily_quote()` normally block file creation while each HTTP request runs one after another, delaying when the new note opens in the editor.

`obsidian-calendar-plus` starts `tp.web.random_picture` and `tp.web.daily_quote` requests in parallel during pre-rendering, substitutes temporary HTML comment tokens (`<!-- calendar-web-... -->`), and creates and opens the note immediately with all local tags (`tp.file.*`, `tp.date.*`, etc.) already evaluated. Once the network requests resolve, their output is patched into the note in the background via `vault.process` without losing anything you typed while they were loading.

## Customization

The following CSS Variables can be overridden in your `obsidian.css` file.

```css
/* obsidian-calendar-plus */
/* https://github.com/AutonomousWork/obsidian-calendar-plus */

#calendar-container {
  --color-background-heading: transparent;
  --color-background-day: transparent;
  --color-background-weeknum: transparent;
  --color-background-weekend: transparent;

  --color-dot: var(--text-muted);
  --color-arrow: var(--text-muted);
  --color-button: var(--text-muted);

  --color-text-title: var(--text-normal);
  --color-text-heading: var(--text-muted);
  --color-text-day: var(--text-normal);
  --color-text-today: var(--interactive-accent);
  --color-text-weeknum: var(--text-muted);
}
```

In addition to the CSS Variables, there are some classes you can override for further customization. For example, if you don't like how bright the title is, you can override it with:

```css
#calendar-container .year {
  color: var(--text-normal);
}
```

> **Note:** It's especially important when overriding the classes to prefix them with `#calendar-container` to avoid any unexpected changes within Obsidian!

### Caution to Theme Creators

If you use "Inspect Element" on the calendar, you will notice that the CSS classes are quite illegible. For example: `.task.svelte-1lgyrog.svelte-1lgyrog`. What's going on here? The classes that begin with `svelte-` are autogenerated and are used to avoid the calendar styles affecting any other elements in the app. That being said: **ignore them!** Those CSS classes are likely to change from release to release, and your overrides _will_ break. Just target the human-readable part of the class names. So to override `task.svelte-1lgyrog.svelte-1lgyrog`, you should use `#calendar-container .task { ... }`

## Compatibility

`obsidian-calendar-plus` currently requires Obsidian v0.9.11 or above to work properly.

## Installation

You can install the plugin via the Community Plugins tab within Obsidian. Just search for "Calendar."

## FAQ

### What do the dots mean?

Each solid dot represents 400 words in your daily note. So 4 dots means you've written 1,600 words for that day! If you want to change that threshold, you can set a different value for "Words Per Dot" in the Calendar settings.

The hollow dots, on the other hand, mean that the day has incomplete tasks in it. (**Note:** There will only ever be 1 hollow dot on a particular day, regardless of the number of remaining tasks)

### How do I change the styling of the Calendar?

By default, the calendar should seamlessly match your theme, but if you'd like to further customize it, you can! In your `obsidian.css` file (inside your vault) you can configure the styling to your heart's content.

### Can I add week numbers to the calendar?

In the settings, you can enable "Show Week Numbers" to add a "week number" column to the calendar. Click on the week number to open a "weekly note".

### How do I hide the calendar plugin without disabling the plugin?

Just like other sidebar views (e.g. Backlinks, Outline), the calendar view can be closed by right-clicking on the view icon.

![how-to-close](./images/how-to-close.png)

### I accidentally closed the calendar. How do I reopen it?

If you close the calendar widget (right-clicking on the panel nav and clicking close), you can always reopen the view from the Command Palette. Just search for `Calendar: Open view`.

![how-to-reopen](./images/how-to-reopen.png)

### How do I have the calendar start on Monday?

From the Settings menu, you can toggle "Start week on Monday".

### How do I include "unformatted" words in my weekly note filenames?

If you want the weekly note format to include a word (e.g. "Week 21 of Year 2020") you can do so by surrounding the words with `[]` brackets. This tells [moment](https://momentjs.com/docs/#/displaying/format/) to ignore the words. So for the example above, you would set your format to `[Week] ww [of Year] gggg`.

### I don't like showing the week numbers but I still want to use weekly notes. Can I still use them?

You can open the current weekly note from the command palette by searching `Calendar: Open weekly Note`. This will open the weekly note for the current week.

To configure the `format`, `folder`, and `template`, you will temporarily need to toggle on "Show weekly numbers" in the settings, but if you toggle it back off, your settings will persist.

## Protips

### Embed your entire week in a weekly note

If you add the following snippet to your weekly note template, you can a seamless view of your week in a single click.

```md
## Week at a Glance

![[{{sunday:gggg-MM-DD}}]]
![[{{monday:gggg-MM-DD}}]]
![[{{tuesday:gggg-MM-DD}}]]
![[{{wednesday:gggg-MM-DD}}]]
![[{{thursday:gggg-MM-DD}}]]
![[{{friday:gggg-MM-DD}}]]
![[{{saturday:gggg-MM-DD}}]]
```

### Hover Preview

Just like the Obsidian's graph and internal links, the calendar supports page previews for your daily notes. Just hover over a cell while holding down `Ctrl/Cmd` on your keyboard!

### The calendar can be moved (and pinned!) anywhere

Just because the calendar appears in the right sidebar doesn't mean it has to stay there. Feel free to drag it to the left sidebar, or (if you have the screen real estate for it) into the main content area. If you move it out of the sidebar, the view can even be pinned; great for more advanced tile layouts!

![how-to-pin](./images/how-to-pin.png)

### Open daily notes in a new split

If you `Ctrl/Command`-Click on a note in your calendar, it will open daily note in a new split. Useful if you want to open a bunch of daily notes in a row (especially if you have the **Sliding Panes** plugin enabled!)

### Reveal open note on calendar

If you open a note from a different month, you might want to see it on the calendar view. To do so, you can run the command `Calendar: Reveal open note` from the command palette.

### Add custom styling for weekends

If you want to style weekends to be distinguishable from weekdays, you can set the `var(--color-background-weekend)` to be any color you want.

![how-to-weekend](./images/how-to-weekend.png)

### Weekly Notes (deprecated)

#### Weekly notes have a new home

The weekly note functionality has been split out into its [very own plugin](https://github.com/liamcain/obsidian-periodic-notes/). In the future, the functionality will be removed from the Calendar plugin; so if you're currently using weekly notes, I encourage you to make the switch. Don't worry, the behavior is functionally identical and will still integrate with the calendar view!

This split was inspired by the [One Thing Well](https://en.wikipedia.org/wiki/Unix_philosophy) philosophy. Plugins should be as modular. Some users might want weekly notes and have no use for a calendar view. And vice versa.

If you are currently using weekly notes within the Calendar plugin, the new Periodic Notes plugin will migrate your settings for you automatically.

### Usage

You can open **weekly notes** in 2 ways: searching `Calendar: open weekly note` in the command palette or by clicking on the week number. Weekly notes can be configured from the Calendar settings. There are 3 settings:

- **Folder:** The folder that your weekly notes go into. It can be the same or different from your daily notes. By default they are placed in your vault root.
- **Template:** Configure a template for weekly notes. Weekly notes have slightly different template tags than daily notes. See here for the list of supported [weekly note template tags](#template-tags).

> Note: The path here won't autocomplete for you, you'll need to enter the full path.

- **Format:** The date format for the weekly note filename. Defaults to `"gggg-[W]ww`. If you use `DD` in the week format, this will refer to first day of the week (Sunday or Monday, depending on your settings).

#### Template Tags

| Tag                                                                                    | Description                                                                                                                                                                                                  |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sunday`, `monday`, `tuesday`, `wednesday`, `thursday`, `friday`, `saturday`, `sunday` | Because weekly tags refer to main days, you can refer to individual days like this `{{sunday:gggg-MM-DD}}` to automatically insert the date for that particular day. Note, you must specify the date format! |
| `title`                                                                                | Works the same as the daily note `{{title}}`. It will insert the title of the note                                                                                                                           |
| `date`, `time`                                                                         | Works the same as the daily note `{{date}}` and `{{time}}`. It will insert the date and time of the first day of the week. Useful for creating a heading (e.g. `# # {{date:gggg [Week] ww}}`).               |

## See it in action

- [Nick Milo provides a nice plugin walkthrough](https://www.youtube.com/watch?v=X61wRmfZU8Y&t=1099s)
- [Santi Younger demos how Calendar + Periodic Notes can be used for weekly review](https://www.youtube.com/watch?v=T9y8JABS9_Q)
- [Filipe Donadio uses the calendar to plan his day](https://www.youtube.com/watch?v=hxf3_dXIcqc)

## Attribution

Maintained by [AutonomousWork](https://github.com/AutonomousWork). Originally created by [Liam Cain](https://github.com/liamcain) as [obsidian-calendar-plugin](https://github.com/liamcain/obsidian-calendar-plugin).
